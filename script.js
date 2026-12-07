/* =========================================================
   POLL SYNC — paste your Google Apps Script web app URL here
   (see google-apps-script/poll.gs). Leave empty ("") to keep
   votes local to each visitor's browser.
   ========================================================= */
const POLL_API_URL = "https://script.google.com/macros/s/AKfycbw_HaE0IVM86PW3pRS8M2gmjl9z6vcOcexiU5MJrO5Np3EqzLrIfST_EGkDC6JDv1Yc/exec";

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
  // Starting counts from the Discord poll. Website votes are added on top.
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
  const VALID = new Set(OPTIONS.map((o) => o.id));
  const KEY = "commonsPoll.v1";

  const list = document.getElementById("poll-options");
  const totalEl = document.getElementById("poll-total");
  const syncEl = document.getElementById("poll-sync");
  const removeBtn = document.getElementById("poll-remove");
  if (!list) return;

  // --- persisted state ---
  // selected: this visitor's current choices
  // synced:   the choices the server last recorded for this visitor
  // voterId:  random id so the server can replace (not duplicate) a vote
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY)) || {};
      return {
        voterId: s.voterId || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()),
        selected: new Set((s.selected || []).filter((id) => VALID.has(id))),
        synced: new Set((s.synced || []).filter((id) => VALID.has(id))),
      };
    } catch {
      return { voterId: String(Math.random()).slice(2) + Date.now(), selected: new Set(), synced: new Set() };
    }
  }
  const state = load();
  let remote = {}; // website vote counts from the server (includes this visitor's synced vote)

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        voterId: state.voterId,
        selected: [...state.selected],
        synced: [...state.synced],
      }));
    } catch { /* storage unavailable: vote lasts for this visit only */ }
  }

  function countFor(o) {
    const fromServer = remote[o.id] || 0;
    const mineOnServer = state.synced.has(o.id) ? 1 : 0;
    const mineNow = state.selected.has(o.id) ? 1 : 0;
    return o.seed + Math.max(0, fromServer - mineOnServer) + mineNow;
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
      const checked = state.selected.has(o.id);
      row.setAttribute("aria-checked", String(checked));
      row.setAttribute("aria-label", `${o.label}${o.confirmed ? ", confirmed" : ""}: ${n} vote${n === 1 ? "" : "s"}, ${pct}%`);
      row.querySelector(".poll-fill").style.width = `${pct}%`;
      row.querySelector(".poll-count").textContent = `${n} vote${n === 1 ? "" : "s"}`;
      row.querySelector(".poll-pct").textContent = `${pct}%`;
    });
    totalEl.textContent = `${total} vote${total === 1 ? "" : "s"}`;
    removeBtn.disabled = state.selected.size === 0;
  }

  function setSync(msg) { syncEl.textContent = msg; }

  // --- server sync (only when POLL_API_URL is set) ---
  // GET  POLL_API_URL               -> { counts: { mon21: 3, ... } }
  // POST POLL_API_URL {voterId, choices: [...]} -> { counts: { ... } }
  async function fetchCounts() {
    if (!POLL_API_URL) return;
    try {
      const res = await fetch(POLL_API_URL, { cache: "no-store" });
      const data = await res.json();
      if (data && data.counts) {
        remote = data.counts;
        setSync("Live results");
        render();
      }
    } catch (err) {
      console.warn("Poll fetch failed:", err);
      setSync("Couldn't load live results — showing saved results");
    }
  }

  let postTimer;
  function queuePost() {
    if (!POLL_API_URL) {
      setSync(state.selected.size ? "Your vote is saved on this device" : "");
      return;
    }
    setSync("Saving…");
    clearTimeout(postTimer);
    postTimer = setTimeout(postVote, 600);
  }

  async function postVote() {
    const choices = [...state.selected];
    try {
      // text/plain avoids a CORS preflight, which Apps Script can't answer
      const res = await fetch(POLL_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ voterId: state.voterId, choices }),
      });
      const data = await res.json();
      if (!data || !data.counts) throw new Error(data && data.error ? data.error : "Bad response");
      remote = data.counts;
      state.synced = new Set(choices);
      save();
      setSync(choices.length ? "Vote saved" : "Vote removed");
      render();
    } catch (err) {
      console.warn("Poll vote failed:", err);
      setSync("Couldn't sync — saved on this device, will retry");
    }
  }

  function toggle(id) {
    state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
    save();
    render();
    queuePost();
  }

  removeBtn.addEventListener("click", () => {
    state.selected.clear();
    save();
    render();
    queuePost();
  });

  save(); // persist voterId on first visit
  render();
  if (POLL_API_URL) {
    fetchCounts().then(() => {
      // retry a vote that didn't reach the server last time
      const pending = [...state.selected].sort().join() !== [...state.synced].sort().join();
      if (pending) queuePost();
    });
    setInterval(fetchCounts, 60_000);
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
