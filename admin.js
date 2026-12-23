/* =========================================================
   Admin Control Panel
   Open with the footer "Admin" button or Ctrl+Shift+A.
   The PIN is checked by the Apps Script backend (Script Property
   ADMIN_PIN). It is never stored in this file.
   ========================================================= */
(function admin() {
  const C = window.Commons;
  if (!C) return;
  const { Site, DEFAULT_CONFIG, POLL_API_URL, clone, same, chicagoToMs, timeRange } = C;
  const PIN_KEY = "commonsAdmin.pin"; // sessionStorage: cleared when the tab closes

  /* ---------- tiny DOM helper ---------- */
  function h(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, "");
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
    return n;
  }
  let uid = 0;
  const nextId = () => `adm-${++uid}`;

  async function api(body) {
    const res = await fetch(POLL_API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // no CORS preflight
      body: JSON.stringify(body),
    });
    return res.json();
  }

  const getPin = () => { try { return sessionStorage.getItem(PIN_KEY) || ""; } catch { return ""; } };
  const setPin = (p) => { try { p ? sessionStorage.setItem(PIN_KEY, p) : sessionStorage.removeItem(PIN_KEY); } catch { /* ignore */ } };

  function lockIcon() {
    const wrap = h("div", { class: "adm-lock", "aria-hidden": "true" });
    wrap.innerHTML = '<svg width="28" height="28" viewBox="0 0 10 10" style="shape-rendering:crispEdges"><path fill="currentColor" fill-rule="evenodd" d="M3 0h4v1H3zM2 1h1v3H2zM7 1h1v3H7zM1 4h8v6H1zM4 6h2v2H4z"/></svg>';
    return wrap;
  }

  /* =========================================================
     PIN dialog
     ========================================================= */
  const pinInput = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", class: "adm-input adm-pin", id: "adm-pin", maxlength: "64", "aria-describedby": "adm-pin-msg" });
  const pinMsg = h("p", { class: "adm-pin-msg", id: "adm-pin-msg", "aria-live": "polite" });
  const pinBtn = h("button", { type: "submit", class: "btn btn-primary" }, "Unlock");
  const pinDialog = h("dialog", { class: "adm-dialog", "aria-labelledby": "adm-pin-title" },
    h("form", { method: "dialog", class: "adm-pin-form", onsubmit: onPinSubmit },
      lockIcon(),
      h("h2", { id: "adm-pin-title" }, "Admin Access"),
      h("label", { for: "adm-pin", class: "adm-label" }, "Enter admin PIN"),
      pinInput,
      pinMsg,
      h("div", { class: "adm-row adm-row-end" },
        h("button", { type: "button", class: "btn btn-outline", onclick: () => pinDialog.close() }, "Cancel"),
        pinBtn)));
  document.body.append(pinDialog);

  async function onPinSubmit(e) {
    e.preventDefault();
    const pin = pinInput.value.trim();
    if (!pin) { pinMsg.textContent = "Enter the PIN."; return; }
    if (!POLL_API_URL) { pinMsg.textContent = "No backend URL is set, so the PIN can't be checked."; return; }
    pinBtn.disabled = true;
    pinMsg.textContent = "Checking…";
    try {
      const data = await api({ action: "checkPin", pin });
      if (data && data.ok && !data.admin) {
        pinMsg.textContent = "The Apps Script backend is out of date. Paste the new Code.gs into Apps Script and deploy a New version.";
      } else if (data && data.ok) {
        setPin(pin);
        pinDialog.close();
        openPanel();
      } else {
        pinMsg.textContent = (data && data.message) || "Wrong PIN.";
        pinInput.select();
      }
    } catch (err) {
      console.warn("PIN check failed:", err);
      pinMsg.textContent = "Couldn't reach the server. Check your connection and try again.";
    } finally {
      pinBtn.disabled = false;
    }
  }

  function requestOpen() {
    if (panel.classList.contains("open")) return;
    if (getPin()) return openPanel();
    pinInput.value = "";
    pinMsg.textContent = "";
    pinDialog.showModal();
    pinInput.focus();
  }

  document.getElementById("admin-open")?.addEventListener("click", requestOpen);
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && (e.key === "A" || e.key === "a")) {
      e.preventDefault();
      requestOpen();
    } else if (e.key === "Escape" && panel.classList.contains("open") && !pinDialog.open) {
      closePanel();
    }
  });

  /* =========================================================
     Slide-over panel
     ========================================================= */
  let draft = null;
  let activeTab = "server";
  const TABS = [
    ["server", "Server & Links"],
    ["dates", "Countdown & Dates"],
    ["text", "Page Text"],
    ["poll", "Poll Controls"],
    ["staff", "Staff"],
    ["gallery", "Gallery"],
    ["videos", "Videos"],
  ];

  const statusEl = h("p", { class: "adm-status", "aria-live": "polite" });
  const dirtyEl = h("span", { class: "adm-dirty", hidden: true }, "Unsaved changes (previewing)");
  const body = h("div", { class: "adm-body" });
  const tabBar = h("div", { class: "adm-tabs", role: "tablist" },
    TABS.map(([id, label]) => h("button", { type: "button", role: "tab", class: "adm-tab", "data-tab": id, onclick: () => showTab(id) }, label)));
  const publishBtn = h("button", { type: "button", class: "btn btn-primary", onclick: publish }, "Save & Publish Live");
  const panel = h("aside", { class: "adm-panel", "aria-label": "Admin control panel", "aria-hidden": "true" },
    h("div", { class: "adm-head" },
      h("h2", null, "Admin Control Panel"),
      h("div", { class: "adm-head-actions" },
        h("button", { type: "button", class: "adm-link", onclick: logout }, "Logout"),
        h("button", { type: "button", class: "adm-close", "aria-label": "Close admin panel", onclick: closePanel }, "×"))),
    tabBar,
    body,
    h("div", { class: "adm-foot" },
      h("div", { class: "adm-foot-row" }, dirtyEl, statusEl),
      h("div", { class: "adm-row" },
        publishBtn,
        h("button", { type: "button", class: "btn btn-outline", onclick: exportJson }, "Export Config JSON"),
        h("button", { type: "button", class: "adm-link", onclick: discard }, "Discard changes"))));
  const scrim = h("div", { class: "adm-scrim", onclick: closePanel });
  document.body.append(scrim, panel);

  function openPanel() {
    draft = clone(Site.config);
    panel.classList.add("open");
    scrim.classList.add("open");
    panel.setAttribute("aria-hidden", "false");
    document.body.classList.add("adm-lock-scroll");
    setStatus("");
    showTab(activeTab);
    updateDirty();
    panel.querySelector(".adm-close").focus();
  }

  function closePanel() {
    if (isDirty() && !confirm("Close without publishing? Your unsaved changes will be discarded.")) return;
    panel.classList.remove("open");
    scrim.classList.remove("open");
    panel.setAttribute("aria-hidden", "true");
    document.body.classList.remove("adm-lock-scroll");
    draft = null;
    Site.endPreview();
  }

  function logout() {
    setPin("");
    if (isDirty()) Site.endPreview();
    draft = clone(Site.config); // so closePanel won't ask
    closePanel();
  }

  function discard() {
    if (!isDirty()) return;
    if (!confirm("Discard all unsaved changes?")) return;
    draft = clone(Site.config);
    Site.endPreview();
    showTab(activeTab);
    updateDirty();
    setStatus("Changes discarded.");
  }

  const stripMeta = (c) => { const x = clone(c); delete x.updatedAt; return x; };
  const isDirty = () => !!draft && !same(stripMeta(draft), stripMeta(Site.config));

  function setStatus(msg, kind = "") {
    statusEl.textContent = msg;
    statusEl.dataset.kind = kind;
  }

  // Live preview on the page while editing (light debounce for typing)
  let previewTimer = null;
  function changed({ rebuild = false } = {}) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      if (isDirty()) Site.preview(draft); else Site.endPreview();
    }, 150);
    updateDirty();
    if (rebuild) showTab(activeTab, true);
  }
  function updateDirty() { dirtyEl.hidden = !isDirty(); }

  function showTab(id, keepScroll = false) {
    activeTab = id;
    const scroll = body.scrollTop;
    for (const b of tabBar.children) {
      const on = b.dataset.tab === id;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    }
    body.replaceChildren(...(RENDER[id]() || []));
    body.scrollTop = keepScroll ? scroll : 0;
  }

  /* ---------- form field helpers (bound to the draft) ---------- */
  function getPath(obj, path) { return path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj); }
  function setPath(obj, path, val) {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((o, k) => o[k], obj)[last] = val;
  }

  // field("Label", obj, "key", { type, rows, help, placeholder })
  function field(label, obj, key, opts = {}) {
    const id = nextId();
    const val = obj[key];
    let input;
    if (opts.type === "textarea") {
      input = h("textarea", { id, class: "adm-input", rows: opts.rows || 4, placeholder: opts.placeholder });
      input.value = val ?? "";
    } else if (opts.type === "checkbox") {
      input = h("input", { id, type: "checkbox", class: "adm-check" });
      input.checked = !!val;
    } else if (opts.type === "select") {
      input = h("select", { id, class: "adm-input" }, opts.options.map(([v, l]) => h("option", { value: v }, l)));
      input.value = val;
    } else {
      input = h("input", { id, type: opts.type || "text", class: "adm-input", placeholder: opts.placeholder, min: opts.min });
      input.value = val ?? "";
    }
    const read = () => (opts.type === "checkbox" ? input.checked : opts.type === "number" ? Math.max(0, Number(input.value) || 0) : input.value);
    input.addEventListener(opts.type === "checkbox" || opts.type === "select" ? "change" : "input", () => {
      obj[key] = read();
      if (opts.onChange) opts.onChange(obj[key]);
      changed({ rebuild: !!opts.rebuild });
    });
    if (opts.type === "checkbox") {
      return h("label", { class: "adm-field adm-field-check", for: id }, input, h("span", null, label), opts.help ? h("small", null, opts.help) : null);
    }
    return h("div", { class: `adm-field${opts.wide ? " adm-wide" : ""}` },
      h("label", { class: "adm-label", for: id }, label),
      input,
      opts.help ? h("small", { class: "adm-help" }, opts.help) : null);
  }

  // Editable list with add / remove / move
  function listEditor({ items, title, itemTitle, renderItem, makeNew, addLabel, minItems = 0 }) {
    const wrap = h("div", { class: "adm-list" });
    items.forEach((item, i) => {
      const move = (d) => { const j = i + d; [items[i], items[j]] = [items[j], items[i]]; changed({ rebuild: true }); };
      wrap.append(h("div", { class: "adm-item" },
        h("div", { class: "adm-item-head" },
          h("span", { class: "adm-item-title" }, itemTitle(item, i)),
          h("div", { class: "adm-item-actions" },
            h("button", { type: "button", class: "adm-icon", title: "Move up", "aria-label": `Move ${title} ${i + 1} up`, disabled: i === 0, onclick: () => move(-1) }, "↑"),
            h("button", { type: "button", class: "adm-icon", title: "Move down", "aria-label": `Move ${title} ${i + 1} down`, disabled: i === items.length - 1, onclick: () => move(1) }, "↓"),
            h("button", {
              type: "button", class: "adm-icon adm-danger", title: "Delete", "aria-label": `Delete ${title} ${i + 1}`, disabled: items.length <= minItems,
              onclick: () => { if (confirm(`Delete this ${title}?`)) { items.splice(i, 1); changed({ rebuild: true }); } },
            }, "✕"))),
        h("div", { class: "adm-item-body" }, renderItem(item, i))));
    });
    wrap.append(h("button", { type: "button", class: "btn btn-outline adm-add", onclick: () => { items.push(makeNew()); changed({ rebuild: true }); } }, addLabel));
    return wrap;
  }

  const section = (title, ...kids) => h("fieldset", { class: "adm-section" }, h("legend", null, title), ...kids);
  const note = (text) => h("p", { class: "adm-note" }, text);
  const FORMAT_HELP = "Formatting: start a line with \"- \" for a bullet, two spaces + \"- \" for a sub-bullet, **bold**, *italic*, `code`, [link](https://…).";

  /* =========================================================
     Tabs
     ========================================================= */
  const RENDER = {
    server() {
      const s = draft.server, b = draft.banner;
      return [
        section("Server",
          field("Java IP", s, "javaIp", { help: "Shown in the hero, copied by Copy IP and used for the live status check." }),
          h("div", { class: "adm-grid" },
            field("Bedrock IP", s, "bedrockIp"),
            field("Bedrock Port", s, "bedrockPort"))),
        section("Links",
          field("Discord Invite URL", s, "discordInvite", { type: "url", placeholder: "https://discord.gg/…" }),
          field("Whitelist Form URL", s, "whitelistForm", { type: "url", placeholder: "https://forms.gle/…" }),
          field("Instagram Profile URL", s, "instagram", { type: "url", placeholder: "https://www.instagram.com/…", help: "Used by the Follow us button. Leave blank to hide it." }),
          note("Links must start with https:// (or http://) or they're ignored.")),
        section("Announcement Banner",
          field("Show banner at the top of the site", b, "enabled", { type: "checkbox" }),
          field("Banner text", b, "message", { type: "textarea", rows: 2, placeholder: "e.g. Server restarting at 7:30 PM CT", help: "Supports **bold**, `code` and [links](https://…)." })),
      ];
    },

    dates() {
      const cd = draft.countdown;
      const pretty = (s) => {
        const a = chicagoToMs(s.start), z = chicagoToMs(s.end);
        if (isNaN(a) || isNaN(z)) return "Set a start and end time";
        if (z <= a) return "End must be after start";
        return timeRange(a, z);
      };
      return [
        section("Countdown Mode",
          field("Mode", cd, "mode", {
            type: "select", rebuild: true,
            options: [["auto", "Auto (Follow Schedule)"], ["live", "Force LIVE Now"], ["custom", "Custom Status Message"]],
          }),
          cd.mode === "custom" ? field("Custom message", cd, "message", { placeholder: "e.g. Next session TBD — vote in the poll!" }) : null,
          cd.mode === "live" ? note("The banner will show “Session is LIVE Now” until you switch back to Auto.") : null),
        section("Confirmed Sessions",
          note("Times are Central Time (CST/CDT). Badges and the countdown update as you edit."),
          listEditor({
            items: draft.sessions,
            title: "session",
            itemTitle: (s, i) => s.label || `Session ${i + 1}`,
            addLabel: "+ Add Session",
            makeNew: () => {
              const last = draft.sessions[draft.sessions.length - 1];
              const base = last ? new Date(chicagoToMs(last.start) + 86_400_000) : new Date();
              const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(isNaN(base) ? new Date() : base);
              const noon = new Date(`${day}T12:00:00Z`);
              const label = `${noon.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" })} ${noon.getUTCDate()}`;
              return { label, start: `${day}T18:00`, end: `${day}T21:00` };
            },
            renderItem: (s) => {
              const preview = h("small", { class: "adm-help" }, pretty(s));
              const upd = () => { preview.textContent = pretty(s); };
              return [
                field("Label", s, "label", { placeholder: "e.g. Saturday 26" }),
                h("div", { class: "adm-grid" },
                  field("Start (CT)", s, "start", { type: "datetime-local", onChange: upd }),
                  field("End (CT)", s, "end", { type: "datetime-local", onChange: upd })),
                preview,
              ];
            },
          })),
      ];
    },

    text() {
      const t = draft.text, si = t.serverInfo;
      const features = (key, title) => section(title, listEditor({
        items: t[key], title: "item",
        itemTitle: (f, i) => f.title || `Item ${i + 1}`,
        addLabel: "+ Add Item",
        makeNew: () => ({ title: "New item", body: "" }),
        renderItem: (f) => [field("Title", f, "title"), field("Text", f, "body", { type: "textarea", rows: 3 })],
      }));
      return [
        note(FORMAT_HELP),
        section("Hero",
          field("Title", t, "heroTitle"),
          field("Subtitle", t, "heroSubtitle")),
        section("Rules",
          field("Intro (optional)", t, "rulesIntro", { type: "textarea", rows: 2 }),
          listEditor({
            items: t.rules, title: "rule",
            itemTitle: (r, i) => `${i + 1}. ${r.title || "Untitled rule"}`,
            addLabel: "+ Add Rule",
            makeNew: () => ({ title: "New rule", body: "- " }),
            renderItem: (r) => [field("Title", r, "title"), field("Body", r, "body", { type: "textarea", rows: 4 })],
          }),
          field("Closing text (one paragraph per line)", t, "rulesClosing", { type: "textarea", rows: 3 })),
        section("Server Information",
          field("Life System title", si, "lifeTitle"),
          field("Life System intro", si, "lifeIntro", { type: "textarea", rows: 3 }),
          field("Lives table", si, "lifeRows", { type: "textarea", rows: 5, help: "One row per line: Lives | Color name | #swatch | #text color (optional)" }),
          field("After the table", si, "lifeAfter", { type: "textarea", rows: 3 }),
          field("Kill Penalty title", si, "killTitle"),
          field("Kill Penalty text", si, "killBody", { type: "textarea", rows: 4 }),
          field("Mods title", si, "modsTitle"),
          field("Mods text", si, "modsBody", { type: "textarea", rows: 2 })),
        features("removed", "Removed & Modified Features"),
        section("Crafting Recipe Changes", listEditor({
          items: t.crafting, title: "recipe",
          itemTitle: (r, i) => r.item || `Recipe ${i + 1}`,
          addLabel: "+ Add Recipe",
          makeNew: () => ({ item: "New item", change: "" }),
          renderItem: (r) => [field("Item", r, "item"), field("Recipe Change", r, "change", { type: "textarea", rows: 2 })],
        })),
        features("chateau", "Chateau & Dungeon"),
        features("gifts", "Gifts & Events"),
        section("Join",
          field("Join text", t, "joinText", { type: "textarea", rows: 2 })),
        section("Reset",
          h("button", {
            type: "button", class: "btn btn-outline adm-danger-btn",
            onclick: () => {
              if (!confirm("Reset ALL page text to the original defaults? (Takes effect when you Save & Publish.)")) return;
              draft.text = clone(DEFAULT_CONFIG.text);
              changed({ rebuild: true });
              setStatus("Text reset to defaults. Save & Publish to make it live.");
            },
          }, "Reset All Text to Default")),
      ];
    },

    gallery() {
      return [
        section("Photo Gallery",
          note("Paste a public HTTPS image link, or upload photos to the site's gallery folder on GitHub and enter each filename here."),
          h("a", { class: "adm-link", target: "_blank", rel: "noopener", href: "https://github.com/Jackisacar/winter-smp-site/upload/main/gallery" }, "Upload photos on GitHub"),
          note("GitHub uploads are public immediately after you commit them. Allow a minute for the preview to load. Removing a photo here only removes it from the gallery."),
          listEditor({
            items: draft.gallery, title: "photo",
            itemTitle: (photo, i) => photo.caption || "Photo " + (i + 1),
            addLabel: "+ Add Photo",
            makeNew: () => ({ url: "", caption: "" }),
            renderItem: photo => {
              const preview = h("div", { class: "adm-photo", "aria-live": "polite" });
              let timer;
              const draw = () => {
                const src = C.photoUrl(photo.url);
                if (!src) {
                  preview.textContent = photo.url.trim() ? "Use an HTTPS link or an image filename." : "Preview will appear here.";
                  return;
                }
                const img = h("img", { alt: "Photo preview", referrerpolicy: "no-referrer" });
                img.onerror = () => img.replaceWith("Image couldn't load. Check the link or wait for GitHub Pages.");
                preview.replaceChildren(img);
                img.src = src;
              };
              draw();
              return [
                field("Image link or filename", photo, "url", {
                  placeholder: "winter-spawn.png",
                  onChange: () => { clearTimeout(timer); timer = setTimeout(draw, 350); }
                }),
                preview,
                field("Caption (optional)", photo, "caption", { placeholder: "First night at spawn" }),
              ];
            },
          })),
      ];
    },

    videos() {
      return [
        section("Instagram Videos",
          note("In Instagram, open the Reel or post, tap Share, then Copy link, and paste it here. The account must be public."),
          listEditor({
            items: draft.videos, title: "video",
            itemTitle: (v, i) => v.caption || "Video " + (i + 1),
            addLabel: "+ Add Video",
            makeNew: () => ({ url: "", caption: "" }),
            renderItem: (v) => [
              field("Instagram link", v, "url", { type: "url", placeholder: "https://www.instagram.com/reel/…" }),
              field("Caption (optional)", v, "caption", { placeholder: "Session 1 highlights" }),
            ],
          })),
      ];
    },

    staff() {
      return [
        note("Names, roles and Java usernames are public. Leave the username blank for a placeholder. Skins come from MCHeads."),
        section("Meet the Staff", listEditor({
          items: draft.staff, title: "staff member",
          itemTitle: (m) => m.name || m.username || "New staff member",
          addLabel: "+ Add Staff Member",
          makeNew: () => ({ name: "", role: "", username: "" }),
          renderItem: (m) => [
            field("First name", m, "name"),
            field("Role", m, "role"),
            field("Java username", m, "username", { help: "Enter the exact name without @." }),
          ],
        })),
      ];
    },

    poll() {
      const counts = Object.fromEntries((C.poll ? C.poll.counts() : []).map((c) => [c.id, c]));
      const anyLive = Object.values(counts).some((c) => c.live);
      return [
        section("Live Results",
          note(anyLive ? "Counts are Discord + website votes from the sheet (as seen in this browser)." : "Live counts aren't loaded, so these are offline fallback numbers."),
          h("ul", { class: "adm-counts" },
            draft.poll.options.map((o) => {
              const c = counts[o.id];
              return h("li", null, h("span", null, o.label), h("strong", null, c ? `${c.count} vote${c.count === 1 ? "" : "s"}` : "new"));
            })),
          h("div", { class: "adm-row" },
            h("button", { type: "button", class: "btn btn-outline", onclick: async () => {
              setStatus("Refreshing counts…");
              const ok = C.poll && await C.poll.refresh();
              setStatus(ok ? "Counts refreshed." : "Couldn't refresh counts.", ok ? "ok" : "err");
              showTab("poll", true);
            } }, "Refresh Counts"),
            h("button", { type: "button", class: "btn btn-outline", onclick: () => {
              if (!confirm("Clear the vote lock saved in THIS browser? (It doesn't change any counts on the sheet.)")) return;
              C.poll && C.poll.clearLocal();
              setStatus("Local vote lock cleared for this browser.", "ok");
              showTab("poll", true);
            } }, "Clear Local Vote Lock"))),
        section("Poll Options",
          note("A row's votes are matched by its text, so renaming an option starts its count from the matching Discord/sheet row. Removing an option only hides it on the website."),
          listEditor({
            items: draft.poll.options, title: "option",
            itemTitle: (o, i) => o.label || `Option ${i + 1}`,
            addLabel: "+ Add Option",
            makeNew: () => ({ id: `opt${Date.now().toString(36)}`, label: "New day: (6–9PM)", seed: 0, confirmed: false }),
            renderItem: (o) => [
              field("Option text", o, "label"),
              h("div", { class: "adm-grid" },
                field("Offline fallback count", o, "seed", { type: "number", min: "0" }),
                field("Show “Confirmed” badge", o, "confirmed", { type: "checkbox" })),
            ],
          })),
      ];
    },
  };

  /* =========================================================
     Publish / export
     ========================================================= */
  async function publish() {
    const invalidPhoto = draft.gallery.findIndex(p => !C.photoUrl(p.url));
    if (invalidPhoto !== -1) {
      setStatus("Check Gallery photo " + (invalidPhoto + 1) + ". Enter an HTTPS link or image filename, or remove the empty entry.", "err");
      return;
    }
    const invalidVideo = draft.videos.findIndex(v => !C.instagramEmbed(v.url));
    if (invalidVideo !== -1) {
      setStatus("Check video " + (invalidVideo + 1) + " in the Videos tab. Paste a link to an Instagram Reel or post, or remove the empty entry.", "err");
      return;
    }
    if (draft.staff.some(m => /\s/.test(m.name.trim()))) {
      setStatus("Use first names only in the Staff tab.", "err");
      return;
    }
    if (draft.staff.some(m => !m.role.trim() || (!m.name.trim() && !m.username.trim()) ||
        (m.username.trim() && !/^[a-zA-Z0-9_]{3,16}$/.test(m.username.trim())))) {
      setStatus("Check Staff. Each member needs a role and name or username. Java usernames use 3–16 letters, numbers or underscores.", "err");
      return;
    }
    const pin = getPin();
    if (!pin) { setStatus("Session expired. Log in again.", "err"); return; }
    if (!POLL_API_URL) { setStatus("No backend URL is set.", "err"); return; }
    publishBtn.disabled = true;
    setStatus("Publishing…");
    try {
      const data = await api({ action: "saveConfig", pin, config: stripMeta(draft) });
      if (data && data.ok && !data.config) throw new Error("The Apps Script backend is out of date. Paste the new Code.gs into Apps Script and deploy a New version.");
      if (!data || !data.ok || !data.config) {
        if (data && (data.error === "bad_pin" || data.error === "locked")) setPin("");
        throw new Error((data && data.message) || (data && data.error) || "The server didn't accept the config.");
      }
      Site.commit(data.config);
      draft = clone(Site.config);
      Site.endPreview();
      updateDirty();
      setStatus("Published Live!", "ok");
    } catch (err) {
      console.warn("Publish failed:", err);
      setStatus(`Publish failed: ${err.message}. Your edits are still here.`, "err");
    } finally {
      publishBtn.disabled = false;
    }
  }

  async function exportJson() {
    try {
      await C.copyToClipboard(JSON.stringify(draft, null, 2));
      setStatus("Config JSON copied to clipboard.", "ok");
    } catch {
      setStatus("Couldn't copy to the clipboard.", "err");
    }
  }
})();
