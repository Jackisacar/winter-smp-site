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
    }
    el.updated.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  } catch (err) {
    setStatus("offline", "Status unavailable");
    el.updated.textContent = "Couldn't reach the status service. Retrying shortly.";
    console.warn("Status check failed:", err);
  }
}

fetchStatus();
setInterval(fetchStatus, CONFIG.statusRefreshMs);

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
