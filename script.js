/* =========================================================
   SITE CONFIG — edit these values for your server
   ========================================================= */
const CONFIG = {
  serverIp: "play.example.com",          // <YOUR_SERVER_IP>
  discordInvite: "https://discord.gg/YOUR_INVITE",
  modpackUrl: "https://modrinth.com/",   // link to your modpack page
  modpackMeta: "Modrinth / CurseForge",  // small text under the modpack link
  resourcePackUrl: "https://modrinth.com/",
  statusRefreshMs: 60_000,               // re-check status every 60 seconds
};

/* ---------- Apply config to the page ---------- */
document.getElementById("server-ip").textContent = CONFIG.serverIp;
document.getElementById("link-discord").href = CONFIG.discordInvite;
document.getElementById("link-modpack").href = CONFIG.modpackUrl;
document.getElementById("modpack-meta").textContent = CONFIG.modpackMeta;
document.getElementById("link-resourcepack").href = CONFIG.resourcePackUrl;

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
