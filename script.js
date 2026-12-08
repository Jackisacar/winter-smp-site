/* =========================================================
   POLL SYNC — Google Apps Script web app URL.
   GET returns { counts: { "<option text>": n } } (Discord + website
   votes combined); POST takes { changes: [{ option, delta }] }.
   Leave empty ("") to keep votes local to each visitor's browser.
   ========================================================= */
const POLL_API_URL = "https://script.google.com/macros/s/AKfycbyU69HVX8UixsHsy5L2g94Pwb_00K7Xb4TArNnTE7vtgIhHllcUdXTVyJj5mbB00PPmgg/exec";

/* =========================================================
   SITE CONFIG — edit these values for your server
   ========================================================= */
const CONFIG = {
  serverIp: "157.85.92.249:25368",
  discordInvite: "https://discord.gg/ReNbbhAAQ6",
  statusRefreshMs: 60_000,               // re-check status every 60 seconds
};

/* ---------- Apply config to the page ---------- */
document.getElementById("server-ip").textContent = CONFIG.serverIp;
document.getElementById("link-discord").href = CONFIG.discordInvite;

/* ---------- Copy IP ---------- */
const copyBtn = document.getElementById("copy-ip");
const copyText = copyBtn.querySelector(".btn-text");
const copyFeedback = document.getElementById("copy-feedback");

async function copyIp() {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(CONFIG.serverIp);
    } else {
      // Fallback for older browsers / non-HTTPS
      const ta = document.createElement("textarea");
      ta.value = CONFIG.serverIp;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    copyBtn.classList.add("copied");
    copyText.textContent = "Copied!";
    copyFeedback.textContent = "Server IP copied to clipboard.";
  } catch {
    copyText.textContent = "Copy failed";
    copyFeedback.textContent = "Could not copy. Please select the IP manually.";
  }
  setTimeout(() => {
    copyBtn.classList.remove("copied");
    copyText.textContent = "Copy IP";
  }, 2000);
}
copyBtn.addEventListener("click", copyIp);

/* ---------- Live server status (mcsrvstat.us v3) ---------- */
const el = {
  dot: document.querySelector(".status-dot"),
  text: document.getElementById("status-text"),
  players: document.getElementById("status-players"),
  version: document.getElementById("status-version"),
  motd: document.getElementById("status-motd"),
  updated: document.getElementById("status-updated"),
};

function setStatus(state, message) {
  el.dot.dataset.state = state;
  el.text.textContent = message;
}

const playerListEl = document.getElementById("status-player-list");
const STEVE = "https://mc-heads.net/avatar/MHF_Steve/24";

// players.list items are { name, uuid } in API v3, but accept plain strings too
function renderPlayers(list) {
  const names = (Array.isArray(list) ? list : [])
    .map((p) => (typeof p === "string" ? p : p && p.name))
    .filter((n) => typeof n === "string" && n.trim())
    .map((n) => n.trim())
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  playerListEl.replaceChildren();
  playerListEl.hidden = names.length === 0;
  for (const name of names) {
    // Bedrock (Floodgate) names start with "." — strip it for the head lookup
    const clean = name.replace(/^\.+/, "");
    const li = document.createElement("li");
    li.className = "player-pill";
    const img = document.createElement("img");
    img.width = 24;
    img.height = 24;
    img.alt = "";
    img.loading = "lazy";
    img.src = clean ? `https://mc-heads.net/avatar/${encodeURIComponent(clean)}/24` : STEVE;
    img.onerror = () => { img.onerror = null; img.src = STEVE; };
    const label = document.createElement("span");
    label.textContent = name;
    label.title = name;
    li.append(img, label);
    playerListEl.appendChild(li);
  }
}

async function fetchStatus() {
  try {
    const res = await fetch(
      `https://api.mcsrvstat.us/3/${encodeURIComponent(CONFIG.serverIp)}`,
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data.online) {
      const online = data.players?.online ?? 0;
      const max = data.players?.max ?? "?";
      setStatus("online", "Server is online");
      el.players.textContent = `${online} / ${max}`;
      el.version.textContent = data.version || "—";
      renderPlayers(data.players?.list);
      const motd = data.motd?.clean?.join(" ").trim();
      if (motd) {
        el.motd.textContent = `“${motd}”`;
        el.motd.hidden = false;
      } else {
        el.motd.hidden = true;
      }
    } else {
      setStatus("offline", "Server is offline");
      el.players.textContent = "0";
      el.version.textContent = "—";
      el.motd.hidden = true;
      renderPlayers([]);
    }
    el.updated.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  } catch (err) {
    setStatus("offline", "Status unavailable");
    renderPlayers([]);
    el.updated.textContent = "Couldn't reach the status service. Retrying shortly.";
    console.warn("Status check failed:", err);
  }
}

fetchStatus();
setInterval(fetchStatus, CONFIG.statusRefreshMs);

/* ---------- Session countdown (Confirmed Dates card) ---------- */
(function sessionCountdown() {
  const banner = document.getElementById("session-banner");
  const label = document.getElementById("session-label");
  const countdown = document.getElementById("session-countdown");
  if (!banner) return;

  // Sessions come from the badges' data-start / data-end (Central Time offsets)
  const badges = [...document.querySelectorAll(".date-badge[data-start]")];
  const sessions = badges
    .map((el) => ({ el, start: Date.parse(el.dataset.start), end: Date.parse(el.dataset.end) }))
    .filter((s) => !isNaN(s.start) && !isNaN(s.end))
    .sort((a, b) => a.start - b.start);

  const TZ = "America/Chicago";
  const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" });
  const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  // CST in winter, CDT in summer
  const tzName = (ms) => (new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "short" })
    .formatToParts(ms).find((p) => p.type === "timeZoneName") || {}).value || "CT";

  function duration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${d}d ${h}h ${m}m ${s}s`;
  }

  let lastState = "";
  function tick() {
    const now = Date.now();
    const live = sessions.find((s) => now >= s.start && now < s.end);
    const next = live ? null : sessions.find((s) => now < s.start);
    const state = live ? "live" : next ? "next" : "done";

    for (const s of sessions) {
      s.el.classList.toggle("is-live", s === live);
      s.el.classList.toggle("is-next", s === next);
    }
    if (state !== lastState) { banner.dataset.state = state; lastState = state; }

    if (live) {
      label.textContent = "Session is LIVE Now";
      countdown.textContent = `Until ${timeFmt.format(live.end)} ${tzName(live.end)} · ends in ${duration(live.end - now).replace(/^0d /, "")}`;
    } else if (next) {
      label.textContent = `Next Session: ${dayFmt.format(next.start)} at ${timeFmt.format(next.start)} ${tzName(next.start)}`;
      countdown.textContent = duration(next.start - now);
    } else {
      label.textContent = "More session dates coming soon — check Discord!";
      countdown.textContent = "";
    }
  }

  tick();
  // Line up with the start of each second so the counter ticks smoothly
  setTimeout(() => { tick(); setInterval(tick, 1000); }, 1000 - (Date.now() % 1000));
})();

/* ---------- Discord announcements ---------- */
(function announcements() {
  const list = document.getElementById("news-list");
  const empty = document.getElementById("news-empty");
  const status = document.getElementById("news-status");
  if (!list) return;

  if (!POLL_API_URL) {
    status.textContent = "";
    empty.hidden = false;
    return;
  }

  const esc = (s) => String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  // Small, safe subset of Discord markdown. Text is escaped first, so only
  // the tags added here can appear in the output.
  function inline(text) {
    const codes = [];
    let s = esc(text).replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
    s = s
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>')
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_\n]+)__/g, "<u>$1</u>")
      .replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
      .replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoiler" tabindex="0" title="Spoiler: click to reveal">$1</span>')
      .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>")
      .replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
  }

  function renderMarkdown(text) {
    const src = String(text).replace(/```(?:\w*\n)?([\s\S]*?)```/g, (_, c) => "`" + c.trim().replace(/\n/g, " ") + "`");
    const out = [];
    let para = [];
    let items = [];
    const flushPara = () => { if (para.length) out.push(`<p>${para.join("<br>")}</p>`); para = []; };
    const flushList = () => { if (items.length) out.push(`<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`); items = []; };
    for (const raw of src.split("\n")) {
      const line = raw.trimEnd();
      let m;
      if (!line.trim()) { flushPara(); flushList(); }
      else if ((m = line.match(/^#{1,3}\s+(.*)/))) { flushPara(); flushList(); out.push(`<h4>${inline(m[1])}</h4>`); }
      else if ((m = line.match(/^\s*[-*]\s+(.*)/))) { flushPara(); items.push(inline(m[1])); }
      else if ((m = line.match(/^>\s?(.*)/))) { flushPara(); flushList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
      else { flushList(); para.push(inline(line)); }
    }
    flushPara(); flushList();
    return out.join("");
  }

  function when(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - day) / 86_400_000);
    if (diff === 0) return `Today at ${time}`;
    if (diff === 1) return `Yesterday at ${time}`;
    return `${d.toLocaleDateString([], { month: "short", day: "numeric" })} at ${time}`;
  }

  function render(items) {
    list.replaceChildren();
    empty.hidden = items.length > 0;
    for (const a of items) {
      const li = document.createElement("li");
      li.className = "news-item";
      const imgs = (a.images || [])
        .filter((u) => /^https:\/\//.test(u))
        .map((u) => `<img src="${esc(u)}" alt="Announcement image" loading="lazy" onerror="this.remove()">`)
        .join("");
      li.innerHTML = `
        <div class="news-meta">
          <span class="news-author">${esc(a.author)}</span>
          <time class="news-time" datetime="${esc(a.time)}">${esc(when(a.time))}</time>
        </div>
        <div class="news-body">${renderMarkdown(a.content)}</div>
        ${imgs ? `<div class="news-images">${imgs}</div>` : ""}`;
      list.appendChild(li);
    }
  }

  list.addEventListener("click", (e) => {
    if (e.target.classList.contains("spoiler")) e.target.classList.add("shown");
  });
  list.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("spoiler")) {
      e.preventDefault();
      e.target.classList.add("shown");
    }
  });

  let loaded = false;
  async function load() {
    try {
      const res = await fetch(`${POLL_API_URL}?type=announcements`, { cache: "no-store" });
      const data = await res.json();
      if (!data || !Array.isArray(data.announcements)) throw new Error("No announcements in response");
      const items = data.announcements.slice().sort((a, b) => new Date(b.time) - new Date(a.time));
      render(items);
      loaded = true;
      status.textContent = "Synced from Discord";
    } catch (err) {
      console.warn("Announcements failed to load:", err);
      if (!loaded) {
        status.textContent = "";
        empty.hidden = false;
      }
    }
  }

  load();
  setInterval(load, 120_000);
})();

/* ---------- Session poll ---------- */
(function poll() {
  // Seed counts are ONLY an offline fallback. When the live fetch works,
  // the sheet's totals (Discord votes + website votes) are used as-is.
  const OPTIONS = [
    { id: "mon21", label: "Monday 21: (6–9PM)",            seed: 7, confirmed: true },
    { id: "tue22", label: "Tuesday 22: (6–9PM)",           seed: 6, confirmed: true },
    { id: "wed23", label: "Wednesday 23: (6–9PM)",         seed: 7, confirmed: true },
    { id: "sat26", label: "Saturday 26: (6–9PM)",          seed: 6 },
    { id: "sun27", label: "Sunday 27: (6–9PM)",            seed: 4 },
    { id: "mon28", label: "Monday 28: (6–9PM)",            seed: 6 },
    { id: "tue29", label: "Tuesday 29: (6–9PM)",           seed: 6 },
    { id: "wed30", label: "Wednesday 30: (6–9PM)",         seed: 4 },
    { id: "thu31", label: "Thursday 31: (6–9PM)",          seed: 6 },
    { id: "fri01", label: "Friday January 1st: (6–9PM)",   seed: 7 },
  ];
  const KEY = "commonsPoll.v2";
  const OLD_KEY = "commonsPoll.v1";

  // Normalize option text so "Monday 21: (6-9PM)", "monday 21 (6–9 PM)"
  // and the row id all match the same row.
  const norm = (s) => String(s)
    .toLowerCase()
    .replace(/[‐-―−]/g, "-") // en/em dashes, minus → hyphen
    .replace(/[^a-z0-9]/g, "");            // drop spaces, punctuation, hyphens
  const LOOKUP = new Map();
  for (const o of OPTIONS) { LOOKUP.set(norm(o.label), o.id); LOOKUP.set(norm(o.id), o.id); }
  const VALID = new Set(OPTIONS.map((o) => o.id));
  const byId = Object.fromEntries(OPTIONS.map((o) => [o.id, o]));

  const list = document.getElementById("poll-options");
  const totalEl = document.getElementById("poll-total");
  const liveEl = document.getElementById("poll-live");
  const syncEl = document.getElementById("poll-sync");
  const removeBtn = document.getElementById("poll-remove");
  if (!list) return;

  // --- persisted state ---
  // selected: this visitor's current choices
  // synced:   the choices whose +1 the sheet has already recorded
  function readJSON(key) {
    try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; }
  }
  const saved = readJSON(KEY);
  const old = saved ? null : readJSON(OLD_KEY); // carry over choices from the previous backend
  const clean = (arr) => new Set((arr || []).filter((id) => VALID.has(id)));
  const state = {
    selected: clean(saved ? saved.selected : old && old.selected),
    synced: clean(saved && saved.synced), // old backend's votes aren't in the new sheet
  };

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ selected: [...state.selected], synced: [...state.synced] }));
      localStorage.removeItem(OLD_KEY);
    } catch { /* storage unavailable: vote lasts for this visit only */ }
  }

  let live = null; // { id: count } from the sheet, or null when offline

  // Map the sheet's option keys onto our rows (summing any duplicates,
  // e.g. one key with "-" and one with "–").
  function mapCounts(raw) {
    const out = Object.fromEntries(OPTIONS.map((o) => [o.id, 0]));
    for (const [key, n] of Object.entries(raw || {})) {
      const id = LOOKUP.get(norm(key));
      if (id) out[id] += Number(n) || 0;
      else console.warn("Poll: unmatched option from sheet:", key);
    }
    return out;
  }

  function countFor(o) {
    const mine = state.selected.has(o.id) ? 1 : 0;
    if (!live) return o.seed + mine; // offline fallback
    const recorded = state.synced.has(o.id) ? 1 : 0;
    return Math.max(0, live[o.id] - recorded + mine);
  }

  // --- build rows ---
  const CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#04121f" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const rows = {};
  for (const o of OPTIONS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "poll-option";
    btn.setAttribute("role", "checkbox");
    btn.dataset.id = o.id;
    btn.innerHTML = `
      <span class="poll-fill"></span>
      <span class="poll-check">${CHECK}</span>
      <span class="poll-label"><span class="poll-text"></span>${o.confirmed ? '<span class="poll-badge">Confirmed</span>' : ""}</span>
      <span class="poll-stats"><span class="poll-count"></span><span class="poll-pct"></span></span>`;
    // keep the "(6–9PM)" part from breaking across lines
    const textEl = btn.querySelector(".poll-text");
    const cut = o.label.lastIndexOf(" (");
    textEl.append(o.label.slice(0, cut + 1));
    const time = document.createElement("span");
    time.className = "nowrap";
    time.textContent = o.label.slice(cut + 1);
    textEl.append(time);
    btn.addEventListener("click", () => toggle(o.id));
    list.appendChild(btn);
    rows[o.id] = btn;
  }

  function render() {
    const counts = OPTIONS.map(countFor);
    const total = counts.reduce((a, b) => a + b, 0);
    OPTIONS.forEach((o, i) => {
      const n = counts[i];
      const pct = total ? Math.round((n / total) * 100) : 0;
      const row = rows[o.id];
      row.setAttribute("aria-checked", String(state.selected.has(o.id)));
      row.setAttribute("aria-label", `${o.label}${o.confirmed ? ", confirmed" : ""}: ${n} vote${n === 1 ? "" : "s"}, ${pct}%`);
      row.querySelector(".poll-fill").style.width = `${pct}%`;
      row.querySelector(".poll-count").textContent = `${n} vote${n === 1 ? "" : "s"}`;
      row.querySelector(".poll-pct").textContent = `${pct}%`;
    });
    totalEl.textContent = `${total} vote${total === 1 ? "" : "s"}`;
    liveEl.hidden = !live;
    removeBtn.disabled = state.selected.size === 0;
  }

  function setSync(msg) { syncEl.textContent = msg; }

  // --- server sync ---
  // GET  POLL_API_URL                         -> { ok, counts: { "<option>": n } }
  // POST POLL_API_URL { changes: [{option, delta}] } -> { ok, counts }
  async function fetchCounts() {
    if (!POLL_API_URL) return false;
    try {
      const res = await fetch(POLL_API_URL, { cache: "no-store" });
      const data = await res.json();
      if (!data || typeof data.counts !== "object") throw new Error("No counts in response");
      live = mapCounts(data.counts);
      render();
      return true;
    } catch (err) {
      console.warn("Poll fetch failed:", err);
      if (!live) setSync("Offline — showing saved results");
      return false;
    }
  }

  // Changes the sheet hasn't recorded yet: +1 for new picks, -1 for removed ones.
  function pendingChanges() {
    const changes = [];
    for (const id of state.selected) if (!state.synced.has(id)) changes.push({ id, delta: 1 });
    for (const id of state.synced) if (!state.selected.has(id)) changes.push({ id, delta: -1 });
    return changes;
  }

  let postTimer = null;
  let posting = false;
  function queuePost() {
    if (!POLL_API_URL) return;
    clearTimeout(postTimer);
    if (pendingChanges().length) setSync("Saving…");
    postTimer = setTimeout(postChanges, 500);
  }

  async function postChanges() {
    if (posting) return; // the running post re-checks when it finishes
    const changes = pendingChanges();
    if (!changes.length) return;
    posting = true;
    try {
      // text/plain avoids a CORS preflight, which Apps Script can't answer
      const res = await fetch(POLL_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ changes: changes.map((c) => ({ option: byId[c.id].label, delta: c.delta })) }),
      });
      const data = await res.json().catch(() => null);
      if (data && data.ok === false) throw new Error(data.error || "Server rejected the vote");
      // The sheet now has these changes recorded
      for (const c of changes) c.delta > 0 ? state.synced.add(c.id) : state.synced.delete(c.id);
      save();
      if (data && typeof data.counts === "object") {
        live = mapCounts(data.counts);
        render();
      } else {
        await fetchCounts();
      }
      setSync(state.selected.size ? "Vote saved" : "Vote removed");
    } catch (err) {
      console.warn("Poll vote failed:", err);
      setSync("Couldn't sync — saved on this device, will retry");
    } finally {
      posting = false;
      if (pendingChanges().length) queuePost();
    }
  }

  function toggle(id) {
    state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
    save();
    render();
    if (POLL_API_URL) queuePost();
    else setSync(state.selected.size ? "Your vote is saved on this device" : "");
  }

  removeBtn.addEventListener("click", () => {
    state.selected.clear();
    save();
    render();
    if (POLL_API_URL) queuePost();
    else setSync("");
  });

  save();
  render();
  if (POLL_API_URL) {
    fetchCounts().then((ok) => { if (ok && pendingChanges().length) queuePost(); });
    setInterval(async () => {
      const ok = await fetchCounts();
      if (ok && pendingChanges().length) queuePost(); // retry an earlier failed post
    }, 60_000);
  } else if (state.selected.size) {
    setSync("Your vote is saved on this device");
  }
})();

/* ---------- Snowfall ---------- */
(function snow() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.getElementById("snow");
  if (reduce || !canvas) return;
  const ctx = canvas.getContext("2d");
  let w, h, flakes;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(140, Math.floor((w * h) / 12000));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 2.2 + 0.6,
      s: Math.random() * 0.6 + 0.3,
      d: Math.random() * Math.PI * 2,
      o: Math.random() * 0.5 + 0.3,
    }));
  }

  function tick() {
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.y += f.s;
      f.d += 0.01;
      f.x += Math.sin(f.d) * 0.35;
      if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
      if (f.x > w + 5) f.x = -5;
      if (f.x < -5) f.x = w + 5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(220, 240, 255, ${f.o})`;
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }

  window.addEventListener("resize", resize);
  resize();
  tick();
})();
