/* =========================================================
   BACKEND — Google Apps Script web app URL (see google-apps-script/Code.gs)
   GET  -> { ok, counts, config }      poll counts + published site config
   GET  ?type=announcements            Discord announcements
   POST { changes: [{ option, delta }] }  website poll votes
   POST { action: "checkPin" | "saveConfig", pin, config }  admin panel
   Leave empty ("") to run without a backend (local-only votes, no admin).
   ========================================================= */
const POLL_API_URL = "https://script.google.com/macros/s/AKfycbyU69HVX8UixsHsy5L2g94Pwb_00K7Xb4TArNnTE7vtgIhHllcUdXTVyJj5mbB00PPmgg/exec";
const STATUS_REFRESH_MS = 60_000;

/* =========================================================
   SITE CONFIG DEFAULTS
   Everything the admin panel can edit. These match the page's built-in
   HTML exactly, so a section is only re-drawn when published config
   differs from these defaults (no flicker on load).
   Text formatting: "- " bullet, "  - " sub-bullet, **bold**, `code`,
   [link text](https://…). Other lines are paragraphs.
   ========================================================= */
const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  // Bump when the default page text changes: published configs saved with an
  // older textVersion then show the new default text until re-published.
  textVersion: 2,
  updatedAt: 0,
  server: {
    javaIp: "157.85.92.249:25368",
    bedrockIp: "135.148.15.9",
    bedrockPort: "23565",
    discordInvite: "https://discord.gg/ReNbbhAAQ6",
    whitelistForm: "https://forms.gle/MU5oBbzp33oU38ku7",
    instagram: "https://www.instagram.com/the_commons_fhs/",
  },
  banner: { enabled: false, message: "" },
  // Times are Central Time wall-clock (America/Chicago)
  // Bump sessionsVersion when changing these here: configs published before it
  // get these dates once, and later admin edits then stick.
  sessionsVersion: 2,
  sessions: [
    { label: "Sunday 27", start: "2026-12-27T18:00", end: "2026-12-27T21:00" },
    { label: "Monday 28", start: "2026-12-28T18:00", end: "2026-12-28T21:00" },
  ],
  countdown: { mode: "auto", message: "" }, // mode: auto | live | custom
  text: {
    heroTitle: "The Commons - Winter Edition",
    heroSubtitle: "Winter break minecraft server for anyone in FHS and Friends",
    rulesIntro: "",
    rules: [
      { title: "No Hacks or Unfair Mods", body: "- Don't use hack clients, X-ray, duping exploits or macros.\n- **Banned Mods / Resource Packs (Will be updated):**\n  - Freecam\n  - X-ray\n- *If you have to ask whether it's allowed, it's probably not.*" },
      { title: "No Lag Machines", body: "- Do not build redstone/entity machines or use mods designed to lag the server." },
      { title: "Be Respectful", body: "- Do not harass other players.\n- No hate speech.\n- Refrain from using or quoting hateful/offensive historical events." },
      { title: "No Underground Bases", body: "- Your base must have a significant above-ground build. For example, a house with a large basement is allowed, but you can't just dig a hole and hide a giant base underground.\n- You can have things underground as long as a largely visible part of your base is above ground. This mainly encourages people to be social and talk with others." },
      { title: "No Griefing", body: "- No destroying bases, including griefing and large-scale stealing or destroying gear." },
      { title: "No Spawnkilling / Killing Ungeared Players", body: "- No killing someone right after they died (regardless of what they died to).\n- Don't kill people with nothing, which mostly falls under the no-spawnkilling rule. However, if a player chooses not to carry gear, this rule does not apply." },
      { title: "No Combat Logging", body: "- Don't leave the game while being chased or attacked.\n- Never leave the game while actively fighting, running, or hiding. You can leave after three minutes of peace.\n- Attacking or hitting another person gives a 30-second combat log timer. Logging off while you are on a combat timer costs a life." },
      { title: "No Alt Accounts", body: "- Don't join with more than one account. If you need to join on Java one day and switch to Bedrock another, let us know." },
    ],
    rulesClosing: "**Depending on how severe it is, you could be issued a warning and/or kicked from the session if you breach any of these rules.**\n*These rules are there to make the server more fun to play on and more sociable. Have fun!*",
    serverInfo: {
      lifeTitle: "Life System",
      lifeIntro: "Every player starts with 8 lives. Your name is color coded so everyone can see where you are. *Bedrock players can't see the life color; you have to run `/core lives <username>` to see that.*",
      lifeRows: "8-7 Lives | Dark Green | #00aa00 | #2fc22f\n6-5 Lives | Light Green | #55ff55\n4-3 Lives | Yellow | #ffff55\n2 Lives | Orange | #ffaa00\n1 Life | Red | #ff5555",
      lifeAfter: "- **Permanent Death:** Once you lose all 8 lives, you are placed into Spectator Mode. You are welcome to stick around and watch, but do not leak information (bases, locations, etc.) to players.",
      killTitle: "Kill Penalty",
      killBody: "PvP is allowed, but there is a cost to encourage teamwork and keep things friendly:\n- **Heart Loss:** Every player kill removes 1 heart from your max health for your current life (down to a minimum of 1 heart), unless the target is inside the Chateau, inside the Dungeon, or within the 20-second PvP exit-grace window after leaving either area.\n- **Reset on Death:** When you die and go to your next life, your max health resets back to full.",
      modsTitle: "Mods",
      modsBody: "- **Crossplay:** You Can Join on any game version (If on Bedrock, use the bedrock ip/port)\n- **Simple Voice Chat:** Adds in-game proximity voice chat (not required, but heavily recommended).",
    },
    removed: [
      { title: "Mount Buffs", body: "Happy Ghasts, horses, and similar mounts are buffed for both speed and health." },
      { title: "Maces", body: "Maces cannot be obtained" },
      { title: "Netherite", body: "Netherite Upgrade Smithing Templates can not be found (unobtainable)." },
      { title: "Enchanting Tables", body: "Enchanting Tables can not be crafted or placed; the only enchanting table is the one inside the dungeon" },
      { title: "Villager Trade Nerfs", body: "Villagers can no longer sell emeralds for items; emeralds can only be gathered from mining, looting the Chateau and Dungeon, fishing, and Santa. Librarians are heavily nerfed (first trade level does not sell enchanted books)." },
      { title: "Fishing Buff", body: "To make up for the villager nerf, fishing loot tables have been buffed (higher rates of enchanted books and emeralds)." },
    ],
    // Crafting Recipe Changes table (Item | Recipe Change)
    crafting: [
      { item: "Wooden & Stone Buttons", change: "1 plank or stone makes 4 buttons" },
      { item: "Rails", change: "6 iron nuggets + 1 stick make 8 rails" },
      { item: "Powered Rails", change: "6 gold nuggets + 1 stick + redstone makes 4 powered rails" },
      { item: "Detector & Activator Rails", change: "Both have revised recipes" },
      { item: "Minecart", change: "3 iron ingots + 2 iron nuggets" },
      { item: "TNT Minecart", change: "New recipe using TNT, iron ingots, and iron nuggets" },
      { item: "Dispenser", change: "Stone-tool materials, string, and redstone (or alternate: dropper + string)" },
      { item: "TNT", change: "4 sand or red sand + 4 paper + 1 gunpowder" },
      { item: "Redstone Dust", change: "4 sugar/glowstone dust + 1 red dye makes 8 redstone dust" },
      { item: "Slimeballs", change: "1 magma cream makes 4 slimeballs" },
      { item: "Pointed Dripstone", change: "2 stone crafting materials + 1 stick makes 8 pointed dripstone" },
    ],
    chateau: [
      { title: "PVP Timer", body: "When you leave the Chateau/Dungeon, you will be marked for 20 seconds; during this timeframe, people can kill you and NOT lose hearts (this prevents fighting inside the chateau then running away)" },
      { title: "Building Protection", body: "The Chateau cannot be mined, but blocks can still be placed; blocks placed by players can still be destroyed. In the dungeon, you cannot place or break any blocks. There is a yellow perimeter marking the Chateau zone and a red one marking the dungeon" },
      { title: "Restock & Loot", body: "The Chateau and Dungeon use a Tier-based loot system that scales as sessions progress; during the session, a restock notification will randomly appear, alerting you to a Chateau restock and a Dungeon opening/restock. The Dungeon will always have better and more loot than the chateau." },
      { title: "Random Dungeon Generation", body: "Underneath the chateau, around a set entrance, the dungeon generates randomly, scaling with the tier (lower tiers have smaller dungeons; higher ones have bigger). There can be multiple floors; the deeper you go, the better the loot, but the more difficult it gets" },
      { title: "Dungeon Closure/Rebuilds", body: "At the end of every session, the dungeon will be closed. If you are in the dungeon when it closes, you will be teleported to the entrance. The next session, the dungeon will be regenerated and remain closed until the restock; when the restock happens, the dungeon opens." },
      { title: "Dungeon Enemies & Bosses", body: "Dungeon mobs scale with the session; as days progress, more enemies spawn with better gear and **Custom Abilities** (fully server-side!!). There will also be bosses as the sessions progress; these bosses defend loot rooms and the enchanting table room" },
      { title: "Enchanting Table", body: "The only enchanting table in the game is at the end of the dungeon (location changes every day due to the randomly generated dungeon). It will be a hard battle to reach, but it will be rewarding; the enchanting table will scale with the dungeon's difficulty, granting max-level enchantments on the harder tiers. To use the enchanting table, you must meet the following requirements: all but 20% of the mobs in the dungeon must be killed, and all bosses must be killed!" },
    ],
    gifts: [
      { title: "Christmas Tree", body: "At spawn, a giant, unbreakable Christmas tree sits surrounded by retextured chests that act as presents; you can also build a Christmas tree at your base, and you may just get a present." },
      { title: "Linked Present Chests", body: "- The present chests are per-player and all linked together; any present chest around the tree opens your personal gift inventory, and taking an item out removes it from all of them (just like an Ender Chest).\n- None of the present chests can be broken, and none can be in your base." },
      { title: "Christmas Lists", body: "- You can leave a written Christmas list inside your chest, and Santa may leave you items from it depending on whether you've been good or bad (helping players and sharing gear vs. griefing, stealing, or killing people)." },
    ],
    joinText: "Join our Discord to join, or fill out this form if you don't have Discord.",
  },
  // Photos in the gallery/ folder. Set `since` to a new galleryVersion when
  // adding one: configs published before that version get the photo added once,
  // so removing it later in the admin panel sticks.
  galleryVersion: 2,
  gallery: [
    { url: "chateau-night.webp", caption: "The Chateau at night", since: 1 },
    { url: "chateau-overlook.png", caption: "Château overlook", since: 2 },
    { url: "autumn-fort.webp", caption: "Autumn Fort", since: 2 },
  ],
  // Public Instagram Reels or posts. `since` works like the gallery's: set it
  // to a new videosVersion when adding one.
  videosVersion: 1,
  videos: [
    { url: "https://www.instagram.com/reel/Dg_cspLpw3-/", caption: "The Commons - Winter Edition Guide" },
    { url: "https://www.instagram.com/reel/DhTrCgyBqff/", caption: "We're back, and bigger than ever" },
    { url: "https://www.instagram.com/p/DhU41dvMTuz/", caption: "Something is coming out next session…", since: 1 },
  ],
  staff: [
    { name: "Jack", role: "Co-owner, Lead Programmer", username: "Jackisacar" },
    { name: "Harris", role: "Co-owner, PR Manager", username: "FPSMXD" },
    { name: "Saiji", role: "Co-owner, Datapack and Build Team", username: "PotatoEatr" },
    { name: "Liam", role: "Admin", username: "Gobrrrrrt" },
    { name: "Sam", role: "Lead Builder", username: "SurvivalPlayzzz" },
    { name: "Jayden", role: "Programmer, Builder", username: "JustAMartian" },
    { name: "Cade", role: "Mod, Builder", username: "cometfox" },
    { name: "Nathan", role: "Builder", username: "EmptyRain108" },
  ],
  poll: {
    // seed = offline fallback count only; live counts come from the sheet
    options: [
      { id: "mon21", label: "Monday 21: (6–9PM)", seed: 7, confirmed: true },
      { id: "tue22", label: "Tuesday 22: (6–9PM)", seed: 6, confirmed: true },
      { id: "wed23", label: "Wednesday 23: (6–9PM)", seed: 7, confirmed: true },
      { id: "sat26", label: "Saturday 26: (6–9PM)", seed: 6, confirmed: false },
      { id: "sun27", label: "Sunday 27: (6–9PM)", seed: 4, confirmed: true },
      { id: "mon28", label: "Monday 28: (6–9PM)", seed: 6, confirmed: true },
      { id: "tue29", label: "Tuesday 29: (6–9PM)", seed: 6, confirmed: false },
      { id: "wed30", label: "Wednesday 30: (6–9PM)", seed: 4, confirmed: false },
      { id: "thu31", label: "Thursday 31: (6–9PM)", seed: 6, confirmed: false },
      { id: "fri01", label: "Friday January 1st: (6–9PM)", seed: 7, confirmed: false },
    ],
  },
});

/* =========================================================
   Helpers
   ========================================================= */
const clone = (o) => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const esc = (s) => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const safeUrl = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || "").trim()) ? String(u).trim() : "");
const safeHex = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || "").trim()) ? String(c).trim() : "");
const $ = (id) => document.getElementById(id);

// Fill any missing fields from the defaults (handles old or partial configs)
function mergeDefaults(def, cfg) {
  if (Array.isArray(def)) return Array.isArray(cfg) ? cfg : clone(def);
  if (def && typeof def === "object") {
    const out = {};
    const src = cfg && typeof cfg === "object" && !Array.isArray(cfg) ? cfg : {};
    for (const k of Object.keys(def)) out[k] = mergeDefaults(def[k], src[k]);
    return out;
  }
  return cfg === undefined || cfg === null || typeof cfg !== typeof def ? def : cfg;
}

// A stored/published config, filled from the defaults. Configs saved before
// the current textVersion get the current default page text.
function fromStored(raw) {
  const out = mergeDefaults(DEFAULT_CONFIG, raw);
  // Older browser copies may still contain full staff names.
  out.staff = out.staff.map(member => {
    const first = member.name.trim().split(/\s+/)[0];
    const name = member.username === "PotatoEatr" && first === "Saji" ? "Saiji" : first;
    return { ...member, name };
  });
  if ((Number(raw && raw.textVersion) || 1) < DEFAULT_CONFIG.textVersion) {
    out.text = clone(DEFAULT_CONFIG.text);
    out.textVersion = DEFAULT_CONFIG.textVersion;
  }
  if ((Number(raw && raw.sessionsVersion) || 0) < DEFAULT_CONFIG.sessionsVersion) {
    out.sessions = clone(DEFAULT_CONFIG.sessions);
    out.sessionsVersion = DEFAULT_CONFIG.sessionsVersion;
    out.poll.options = out.poll.options.map((o) => (["sun27", "mon28"].includes(o.id) ? { ...o, confirmed: true } : o));
  }
  const seen = Number(raw && raw.galleryVersion) || 0;
  if (seen < DEFAULT_CONFIG.galleryVersion) {
    const have = new Set(out.gallery.map((p) => p && p.url));
    out.gallery = [...out.gallery, ...clone(DEFAULT_CONFIG.gallery).filter((p) => p.since > seen && !have.has(p.url))];
    out.galleryVersion = DEFAULT_CONFIG.galleryVersion;
  }
  const seenVideos = Number(raw && raw.videosVersion) || 0;
  if (seenVideos < DEFAULT_CONFIG.videosVersion) {
    const key = (v) => instagramEmbed(v?.url).split("/")[4]; // same video as /p/ or /reel/
    const have = new Set(out.videos.map(key));
    out.videos = [...out.videos, ...clone(DEFAULT_CONFIG.videos).filter((v) => v.since > seenVideos && !have.has(key(v)))];
    out.videosVersion = DEFAULT_CONFIG.videosVersion;
  }
  return out;
}

/* ---------- Text formatting for editable sections ---------- */
function inlineFmt(text) {
  const codes = [];
  let s = esc(text).replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

// Lines → <p>, "- " → <li>, "  - " → nested <li>
function blockFmt(text, ulClass = "") {
  const out = [];
  let list = null; // [{ html, sub: [] }]
  const cls = ulClass ? ` class="${ulClass}"` : "";
  const flush = () => {
    if (!list) return;
    out.push(`<ul${cls}>${list.map((li) => `<li>${li.html}${li.sub.length ? `<ul>${li.sub.map((s) => `<li>${s}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul>`);
    list = null;
  };
  for (const raw of String(text || "").split("\n")) {
    if (!raw.trim()) { flush(); continue; }
    let m;
    if ((m = raw.match(/^(\s{2,}|\t+)[-*]\s+(.*)/)) && list && list.length) {
      list[list.length - 1].sub.push(inlineFmt(m[2]));
    } else if ((m = raw.match(/^\s*[-*]\s+(.*)/))) {
      (list = list || []).push({ html: inlineFmt(m[1]), sub: [] });
    } else {
      flush();
      out.push(`<p>${inlineFmt(raw.trim())}</p>`);
    }
  }
  flush();
  return out.join("");
}

/* ---------- Central Time conversion ---------- */
const TZ = "America/Chicago";
const tzPartsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
function tzOffsetMs(ms) {
  const p = Object.fromEntries(tzPartsFmt.formatToParts(ms).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
// "2026-12-21T18:00" (Chicago wall clock) → epoch ms
function chicagoToMs(local) {
  const m = String(local || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return NaN;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let guess = wall - tzOffsetMs(wall);
  guess = wall - tzOffsetMs(guess);
  return guess;
}
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" });
const tzName = (ms) => (new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "short" })
  .formatToParts(ms).find((p) => p.type === "timeZoneName") || {}).value || "CT";
// "6:00–9:00 PM" or "11:00 AM–2:00 PM"
function timeRange(startMs, endMs) {
  const a = timeFmt.format(startMs), b = timeFmt.format(endMs);
  const [at, ap] = a.split(" "), [, bp] = b.split(" ");
  return ap === bp ? `${at}–${b}` : `${a}–${b}`;
}

/* =========================================================
   Site state: defaults → saved browser copy → published config
   ========================================================= */
const LOCAL_CONFIG_KEY = "commonsSiteConfig.v1";
const Site = {
  defaults: DEFAULT_CONFIG,
  config: clone(DEFAULT_CONFIG),   // what's live for visitors
  shown: clone(DEFAULT_CONFIG),    // what's currently drawn (may be an admin preview)
  previewing: false,
  hooks: [],
  onApply(fn) { this.hooks.push(fn); },
  // Draw a config on the page. Each hook re-draws only what changed.
  apply(cfg) {
    const next = mergeDefaults(DEFAULT_CONFIG, clone(cfg || {})); // own copy, so later edits to cfg are seen as changes
    const prev = this.shown;
    this.shown = next;
    for (const fn of this.hooks) {
      try { fn(next, prev); } catch (err) { console.warn("Config apply failed:", err); }
    }
  },
  // Make a config the live one (and keep a copy in this browser)
  commit(cfg) {
    this.config = fromStored(cfg);
    try { localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(this.config)); } catch { /* ignore */ }
    if (!this.previewing) this.apply(this.config);
  },
  // Published config from the server: use it if it's newer than ours
  receive(cfg) {
    if (!cfg || typeof cfg !== "object") return;
    if ((Number(cfg.updatedAt) || 0) <= (Number(this.config.updatedAt) || 0)) return;
    this.commit(cfg);
  },
  preview(cfg) { this.previewing = true; this.apply(cfg); },
  endPreview() { this.previewing = false; this.apply(this.config); },
};
window.Commons = { Site, DEFAULT_CONFIG, POLL_API_URL, clone, same, esc, chicagoToMs, timeRange, blockFmt };

/* =========================================================
   Server, links & banner
   ========================================================= */
Site.onApply((cfg, prev) => {
  const s = cfg.server;
  $("server-ip").textContent = s.javaIp;
  $("bedrock-ip").textContent = s.bedrockIp;
  $("bedrock-port").textContent = s.bedrockPort;
  const discord = safeUrl(s.discordInvite);
  if (discord) $("link-discord").href = discord;
  const form = safeUrl(s.whitelistForm);
  if (form) $("link-form").href = form;
  const insta = safeUrl(s.instagram);
  $("link-instagram").hidden = !insta;
  if (insta) $("link-instagram").href = insta;

  const banner = $("site-banner");
  const msg = String(cfg.banner.message || "").trim();
  banner.hidden = !(cfg.banner.enabled && msg);
  $("site-banner-text").innerHTML = inlineFmt(msg);

  if (prev && prev.server.javaIp !== s.javaIp) fetchStatus();
});

/* Staff is separate from versioned page copy so text resets keep the roster. */
Site.onApply((cfg, prev) => {
  const list = $("staff-list");
  if (list.childElementCount && same(cfg.staff, prev?.staff)) return;
  $("staff").hidden = document.querySelector('a[href="#staff"]').parentElement.hidden = !cfg.staff.length;
  list.replaceChildren(...cfg.staff.map(member => {
    const name = member.name.trim(), user = member.username.trim();
    const [lead, ...rest] = member.role.split(",").map(s => s.trim());
    const item = document.createElement("li");
    item.className = "staff-member";
    const initials = (name || user).split(/\s+/).slice(0, 2).map(s => s[0]).join("");
    item.innerHTML = `
      <div class="staff-skin" aria-hidden="true"><span>${esc(initials)}</span></div>
      <h3>${esc(name || user)}</h3>
      <p class="staff-role"><span>${esc(lead)}</span>${rest.length ? " " + esc(rest.join(", ")) : ""}</p>
      ${name && user ? `<p class="staff-user">${esc(user)}</p>` : ""}`;
    item.querySelector(".staff-role").dataset.role = lead.toLowerCase();
    if (/^[a-zA-Z0-9_]{3,16}$/.test(user)) {
      const frame = item.querySelector(".staff-skin");
      const skin = new Image();
      skin.alt = "";
      skin.loading = "lazy";
      skin.onload = () => frame.querySelector("span").hidden = true;
      skin.onerror = () => skin.remove();
      skin.src = "https://mc-heads.net/body/" + user + "/192";
      frame.append(skin);
    }
    return item;
  }));
});

/* Photos live on GitHub Pages or an HTTPS image host. Only links and captions are saved. */
function photoUrl(value) {
  const src = String(value || "").trim();
  if (!src) return "";
  if (!/[\\/]/.test(src) && /\.(png|jpe?g|webp|gif|avif)$/i.test(src)) {
    return new URL("gallery/" + encodeURIComponent(src), document.baseURI).href;
  }
  try {
    const url = new URL(src);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    if (url.hostname === "github.com" && url.pathname.startsWith("/Jackisacar/winter-smp-site/blob/main/gallery/")) {
      return new URL("gallery/" + url.pathname.split("/").pop(), document.baseURI).href;
    }
    return url.href;
  } catch { return ""; }
}
window.Commons.photoUrl = photoUrl;

(function gallery() {
  const grid = $("gallery-grid"), viewer = $("gallery-viewer");
  $("gallery-close").onclick = () => viewer.close();
  viewer.onclick = e => { if (e.target === viewer) viewer.close(); };
  Site.onApply((cfg, prev) => {
    if (same(cfg.gallery, prev.gallery)) return;
    if (viewer.open) viewer.close();
    const photos = cfg.gallery.filter(p => photoUrl(p?.url));
    $("gallery-empty").hidden = photos.length > 0;
    grid.replaceChildren(...photos.map((p, i) => {
      const button = document.createElement("button");
      button.type = "button";
      const caption = String(p.caption || "").trim();
      const label = caption || "server photo " + (i + 1);
      button.setAttribute("aria-label", "Enlarge " + label);
      const image = new Image();
      image.alt = "";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      image.onerror = () => {
        button.disabled = true;
        button.textContent = "Photo unavailable";
      };
      image.src = photoUrl(p.url);
      button.append(image);
      if (caption) {
        const text = document.createElement("span");
        text.textContent = caption;
        button.append(text);
      }
      button.onclick = () => {
        $("gallery-image").referrerPolicy = "no-referrer";
        $("gallery-image").src = image.src;
        $("gallery-image").alt = label;
        $("gallery-caption").textContent = caption;
        viewer.showModal();
      };
      return button;
    }));
  });
})();

/* ---------- Instagram videos ----------
   Nothing loads from Instagram until a visitor presses a video's button. */
function instagramEmbed(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "https:" || !/^(www\.|m\.)?instagram\.com$/.test(url.hostname)) return "";
    const m = url.pathname.match(/^\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)\/?$/);
    return m ? `https://www.instagram.com/${m[1] === "p" ? "p" : "reel"}/${m[2]}/embed/` : "";
  } catch { return ""; }
}
window.Commons.instagramEmbed = instagramEmbed;

(function videos() {
  const list = $("video-list");
  const PLAY = '<svg class="px-icon" width="30" height="30" viewBox="0 0 10 10" aria-hidden="true"><path fill="currentColor" d="M2 0h2v1h1v1h1v1h1v1h1v2H7v1H6v1H5v1H4v1H2z"/></svg>';

  Site.onApply((cfg, prev) => {
    if (list.childElementCount && same(cfg.videos, prev?.videos)) return; // keep a playing video running
    const items = cfg.videos.filter((v) => instagramEmbed(v?.url));
    $("videos").hidden = document.querySelector('a[href="#videos"]').parentElement.hidden = !items.length;
    list.replaceChildren(...items.map((v, i) => {
      const caption = String(v.caption || "").trim();
      const title = caption || `Instagram video ${i + 1}`;
      const item = document.createElement("li");
      item.className = "video-card";
      item.innerHTML = `
        <button class="video-load" type="button" aria-label="Load video: ${esc(title)}">${PLAY}<span>Load video</span></button>
        <div class="video-foot">
          <h3>${esc(title)}</h3>
          <a href="${esc(instagramEmbed(v.url).replace(/embed\/$/, ""))}" target="_blank" rel="noopener">Watch on Instagram</a>
        </div>`;
      item.querySelector(".video-load").onclick = (e) => {
        const frame = document.createElement("iframe");
        frame.className = "video-frame";
        frame.title = title;
        frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
        frame.allowFullscreen = true;
        frame.setAttribute("scrolling", "no"); // its height is set from the embed's own message
        frame.src = instagramEmbed(v.url);
        e.currentTarget.replaceWith(frame);
        frame.focus();
      };
      return item;
    }));
  });

  // Instagram's embed reports its own height
  window.addEventListener("message", (e) => {
    if (e.origin !== "https://www.instagram.com") return;
    const frame = [...list.querySelectorAll("iframe")].find((f) => f.contentWindow === e.source);
    if (!frame) return;
    let msg = e.data;
    try { if (typeof msg === "string") msg = JSON.parse(msg); } catch { return; }
    const height = Number(msg?.type === "MEASURE" && msg.details?.height);
    if (height > 100 && height < 2000) frame.style.height = `${Math.ceil(height)}px`;
  });
})();

/* ---------- Copy IP ---------- */
const copyBtn = $("copy-ip");
const copyText = copyBtn.querySelector(".btn-text");
const copyFeedback = $("copy-feedback");

async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}
window.Commons.copyToClipboard = copyToClipboard;

copyBtn.addEventListener("click", async () => {
  try {
    await copyToClipboard(Site.shown.server.javaIp);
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
});

/* ---------- Live server status (mcsrvstat.us v3) ---------- */
const el = {
  dot: document.querySelector(".status-dot"),
  text: $("status-text"),
  players: $("status-players"),
  version: $("status-version"),
  motd: $("status-motd"),
  updated: $("status-updated"),
};
const playerListEl = $("status-player-list");
const STEVE = "https://mc-heads.net/avatar/MHF_Steve/24";

function setStatus(state, message) {
  el.dot.dataset.state = state;
  el.text.textContent = message;
}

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
    const cleanName = name.replace(/^\.+/, "");
    const li = document.createElement("li");
    li.className = "player-pill";
    const img = document.createElement("img");
    img.width = 24;
    img.height = 24;
    img.alt = "";
    img.loading = "lazy";
    img.src = cleanName ? `https://mc-heads.net/avatar/${encodeURIComponent(cleanName)}/24` : STEVE;
    img.onerror = () => { img.onerror = null; img.src = STEVE; };
    const label = document.createElement("span");
    label.textContent = name;
    label.title = name;
    li.append(img, label);
    playerListEl.appendChild(li);
  }
}

let statusSeq = 0;
async function fetchStatus() {
  const seq = ++statusSeq;
  const ip = Site.shown.server.javaIp;
  try {
    const res = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(ip)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (seq !== statusSeq) return; // a newer check (e.g. IP changed) is running

    if (data.online) {
      const online = data.players?.online ?? 0;
      const max = data.players?.max ?? "?";
      setStatus("online", "Server is online");
      el.players.textContent = `${online} / ${max}`;
      el.version.textContent = data.version || "—";
      renderPlayers(data.players?.list);
      const motd = data.motd?.clean?.join(" ").trim();
      el.motd.textContent = motd ? `“${motd}”` : "";
      el.motd.hidden = !motd;
    } else {
      setStatus("offline", "Server is offline");
      el.players.textContent = "0";
      el.version.textContent = "—";
      el.motd.hidden = true;
      renderPlayers([]);
    }
    el.updated.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  } catch (err) {
    if (seq !== statusSeq) return;
    setStatus("offline", "Status unavailable");
    renderPlayers([]);
    el.updated.textContent = "Couldn't reach the status service. Retrying shortly.";
    console.warn("Status check failed:", err);
  }
}

/* Pixel icons for the Server Information cards (same markup as index.html) */
const PX = (d) => `<svg width="20" height="20" viewBox="0 0 10 10"><path fill="currentColor" d="${d}"/></svg>`;
const CARD_ICONS = {
  heart: PX("M1 1h3v1H1zM6 1h3v1H6zM0 2h10v3H0zM1 5h8v1H1zM2 6h6v1H2zM3 7h4v1H3zM4 8h2v1H4z"),
  sword: PX("M8 0h2v2H8zM7 1h2v2H7zM6 2h2v2H6zM5 3h2v2H5zM2 3h1v1H2zM3 4h3v2H3zM6 6h1v1H6zM2 6h2v1H2zM1 7h2v1H1zM0 8h2v2H0z"),
  mic: PX("M4 0h2v1H4zM3 1h4v4H3zM4 5h2v1H4zM2 3h1v3H2zM7 3h1v3H7zM3 6h1v1H3zM6 6h1v1H6zM4 7h2v2H4zM3 9h4v1H3z"),
};
const cardHead = (icon, title) => `<div class="card-head"><span class="card-icon icon-${icon}" aria-hidden="true">${CARD_ICONS[icon]}</span><h4>${esc(title)}</h4></div>`;

/* =========================================================
   Page text (only re-drawn when it differs from what's shown)
   ========================================================= */
function renderFeatures(container, items) {
  container.innerHTML = items.map((f) => {
    let body = blockFmt(f.body, "card-list");
    const single = body.match(/^<p>([\s\S]*)<\/p>$/);
    if (single && !single[1].includes("<p>")) body = ` ${single[1]}`;
    return `<div class="feature"><strong>${esc(f.title)}:</strong>${body}</div>`;
  }).join("");
}

Site.onApply((cfg, prev) => {
  const t = cfg.text, p = prev && prev.text;
  const changed = (k) => !p || !same(t[k], p[k]);

  if (changed("heroTitle")) document.querySelector(".hero h1").textContent = t.heroTitle;
  if (changed("heroSubtitle")) document.querySelector(".hero .lede").textContent = t.heroSubtitle;
  if (changed("rulesIntro")) {
    const intro = $("rules-intro");
    intro.innerHTML = inlineFmt(t.rulesIntro);
    intro.hidden = !String(t.rulesIntro || "").trim();
  }
  if (changed("rules")) {
    document.querySelector(".rules-list").innerHTML = t.rules
      .map((r) => `<li class="rule-card"><h3>${esc(r.title)}</h3>${blockFmt(r.body)}</li>`).join("");
  }
  if (changed("rulesClosing")) {
    document.querySelector(".rules-closing").innerHTML = String(t.rulesClosing || "")
      .split("\n").filter((l) => l.trim()).map((l) => `<p>${inlineFmt(l.trim())}</p>`).join("");
  }
  if (changed("serverInfo")) {
    const si = t.serverInfo;
    const rows = String(si.lifeRows || "").split("\n").filter((l) => l.trim()).map((line) => {
      const [lives = "", name = "", hex = "", textHex = ""] = line.split("|").map((x) => x.trim());
      const sw = safeHex(hex), tx = safeHex(textHex) || sw;
      return `<tr><td>${esc(lives)}</td><td>${sw ? `<span class="swatch" style="--c:${sw}"></span>` : ""}<span${tx ? ` style="color:${tx}"` : ""}>${esc(name)}</span></td></tr>`;
    }).join("");
    const cards = document.querySelectorAll("#gameplay .card-grid > .card");
    cards[0].innerHTML = `${cardHead("heart", si.lifeTitle)}${blockFmt(si.lifeIntro, "card-list")}<table class="lives-table"><thead><tr><th scope="col">Lives Remaining</th><th scope="col">Name Color</th></tr></thead><tbody>${rows}</tbody></table>${blockFmt(si.lifeAfter, "card-list")}`;
    cards[1].innerHTML = `${cardHead("sword", si.killTitle)}${blockFmt(si.killBody, "card-list")}`;
    cards[2].innerHTML = `${cardHead("mic", si.modsTitle)}${blockFmt(si.modsBody, "card-list")}`;
  }
  const grids = document.querySelectorAll("#gameplay .feature-grid");
  if (changed("removed")) renderFeatures(grids[0], t.removed);
  if (changed("chateau")) renderFeatures(grids[1], t.chateau);
  if (changed("crafting")) {
    $("crafting-rows").innerHTML = (t.crafting || [])
      .map((r) => `<tr><th scope="row">${inlineFmt(r.item)}</th><td>${inlineFmt(r.change)}</td></tr>`).join("");
  }
  if (changed("gifts")) renderFeatures(grids[2], t.gifts);
  if (changed("joinText")) document.querySelector(".join-text").textContent = t.joinText;
});

/* =========================================================
   Session countdown (Confirmed Dates card)
   ========================================================= */
(function sessionCountdown() {
  const banner = $("session-banner");
  const label = $("session-label");
  const countdown = $("session-countdown");
  const badgeList = document.querySelector(".date-badges");
  const hero = $("hero-session");
  const heroLabel = $("hero-session-label");
  const heroTime = $("hero-session-countdown");
  if (!banner) return;
  const setHero = (state, text, time) => {
    if (!hero) return;
    if (hero.dataset.state !== state) hero.dataset.state = state;
    if (heroLabel.textContent !== text) heroLabel.textContent = text;
    if (heroTime.textContent !== time) heroTime.textContent = time;
  };

  let sessions = [];

  // Re-draw badges only when the session list changed
  Site.onApply((cfg, prev) => {
    const list = cfg.sessions
      .map((s) => ({ ...s, startMs: chicagoToMs(s.start), endMs: chicagoToMs(s.end) }))
      .filter((s) => !isNaN(s.startMs) && !isNaN(s.endMs) && s.endMs > s.startMs)
      .sort((a, b) => a.startMs - b.startMs);
    if (!prev || !same(cfg.sessions, prev.sessions) || !sessions.length) {
      if (prev && !same(cfg.sessions, prev.sessions)) {
        badgeList.innerHTML = list.map((s) => `<li class="date-badge"><span class="date-day">${esc(s.label)}</span><span class="date-time">${esc(timeRange(s.startMs, s.endMs))}</span></li>`).join("");
      }
      const els = [...badgeList.querySelectorAll(".date-badge")];
      sessions = list.map((s, i) => ({ ...s, el: els[i] || null }));
    }
    tick();
  });

  function duration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${d}d ${h}h ${m}m ${s}s`;
  }

  function tick() {
    const { mode, message } = Site.shown.countdown;
    const now = Date.now();
    let live = null, next = null, state;

    if (mode === "live") state = "live";
    else if (mode === "custom") state = "custom";
    else {
      live = sessions.find((s) => now >= s.startMs && now < s.endMs) || null;
      next = live ? null : sessions.find((s) => now < s.startMs) || null;
      state = live ? "live" : next ? "next" : "done";
    }

    for (const s of sessions) {
      if (!s.el) continue;
      s.el.classList.toggle("is-live", s === live);
      s.el.classList.toggle("is-next", s === next);
    }
    if (banner.dataset.state !== state) banner.dataset.state = state;

    if (state === "live") {
      label.textContent = "Session is LIVE Now";
      countdown.textContent = live
        ? `Ends at ${timeFmt.format(live.endMs)} ${tzName(live.endMs)} (${duration(live.endMs - now).replace(/^0d /, "")} left)`
        : "";
      setHero("live", "Session is LIVE Now", live ? `Ends at ${timeFmt.format(live.endMs)} ${tzName(live.endMs)}` : "");
    } else if (state === "custom") {
      label.textContent = String(message || "").trim() || "Stay tuned and check Discord!";
      countdown.textContent = "";
      setHero("custom", label.textContent, "");
    } else if (next) {
      label.textContent = `Next Session: ${dayFmt.format(next.startMs)} at ${timeFmt.format(next.startMs)} ${tzName(next.startMs)}`;
      countdown.textContent = duration(next.startMs - now);
      setHero("next", `Next session: ${dayFmt.format(next.startMs)}, ${timeFmt.format(next.startMs)} ${tzName(next.startMs)}`, countdown.textContent);
    } else {
      label.textContent = "More session dates coming soon. Check Discord!";
      countdown.textContent = "";
      setHero("done", label.textContent, "");
    }
  }

  // Line up with the start of each second so the counter ticks smoothly
  setTimeout(() => { tick(); setInterval(tick, 1000); }, 1000 - (Date.now() % 1000));
})();

/* =========================================================
   Discord announcements
   ========================================================= */
(function announcements() {
  const list = $("news-list");
  const empty = $("news-empty");
  const status = $("news-status");
  if (!list) return;

  if (!POLL_API_URL) {
    status.textContent = "";
    empty.hidden = false;
    return;
  }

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

/* =========================================================
   Session poll
   ========================================================= */
(function poll() {
  const KEY = "commonsPoll.v2";
  const OLD_KEY = "commonsPoll.v1";

  // Normalize option text so "Monday 21: (6-9PM)", "monday 21 (6–9 PM)"
  // and the row id all match the same row.
  const norm = (s) => String(s)
    .toLowerCase()
    .replace(/[‐-―−]/g, "-")
    .replace(/[^a-z0-9]/g, "");

  const list = $("poll-options");
  const totalEl = $("poll-total");
  const liveEl = $("poll-live");
  const syncEl = $("poll-sync");
  const removeBtn = $("poll-remove");
  if (!list) return;

  let OPTIONS = [];
  let LOOKUP = new Map();
  let byId = {};
  let rows = {};
  let rawCounts = null; // last counts from the sheet, keyed by option text
  let live = null;      // rawCounts mapped onto the current rows

  // --- persisted state ---
  // selected: this visitor's current choices
  // synced:   the choices whose +1 the sheet has already recorded
  function readJSON(key) {
    try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; }
  }
  const saved = readJSON(KEY);
  const old = saved ? null : readJSON(OLD_KEY);
  const state = {
    selected: new Set((saved ? saved.selected : old && old.selected) || []),
    synced: new Set((saved && saved.synced) || []),
  };

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ selected: [...state.selected], synced: [...state.synced] }));
      localStorage.removeItem(OLD_KEY);
    } catch { /* storage unavailable: vote lasts for this visit only */ }
  }

  // Map the sheet's option keys onto our rows (summing any duplicates,
  // e.g. one key with "-" and one with "–").
  function mapCounts(raw) {
    const out = Object.fromEntries(OPTIONS.map((o) => [o.id, 0]));
    for (const [key, n] of Object.entries(raw || {})) {
      const id = LOOKUP.get(norm(key));
      if (id) out[id] += Number(n) || 0;
    }
    return out;
  }

  function countFor(o) {
    const mine = state.selected.has(o.id) ? 1 : 0;
    if (!live) return (Number(o.seed) || 0) + mine; // offline fallback
    const recorded = state.synced.has(o.id) ? 1 : 0;
    return Math.max(0, (live[o.id] || 0) - recorded + mine);
  }

  const CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#0C1522" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

  function build(options) {
    OPTIONS = options.filter((o) => o && o.id && o.label);
    LOOKUP = new Map();
    for (const o of OPTIONS) { LOOKUP.set(norm(o.label), o.id); LOOKUP.set(norm(o.id), o.id); }
    byId = Object.fromEntries(OPTIONS.map((o) => [o.id, o]));
    list.replaceChildren();
    rows = {};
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
      if (cut > 0) {
        textEl.append(o.label.slice(0, cut + 1));
        const time = document.createElement("span");
        time.className = "nowrap";
        time.textContent = o.label.slice(cut + 1);
        textEl.append(time);
      } else {
        textEl.textContent = o.label;
      }
      btn.addEventListener("click", () => toggle(o.id));
      list.appendChild(btn);
      rows[o.id] = btn;
    }
    if (rawCounts) live = mapCounts(rawCounts);
    render();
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
    removeBtn.disabled = ![...state.selected].some((id) => byId[id]);
  }

  function setSync(msg) { syncEl.textContent = msg; }

  async function fetchCounts() {
    if (!POLL_API_URL) return false;
    try {
      const res = await fetch(POLL_API_URL, { cache: "no-store" });
      const data = await res.json();
      if (!data || typeof data.counts !== "object") throw new Error("No counts in response");
      rawCounts = data.counts;
      live = mapCounts(rawCounts);
      render();
      if (data.config) Site.receive(data.config);
      return true;
    } catch (err) {
      console.warn("Poll fetch failed:", err);
      if (!live) setSync("Offline, showing saved results");
      return false;
    }
  }

  // Changes the sheet hasn't recorded yet: +1 for new picks, -1 for removed ones.
  // Each change carries its option text, so removed options can still be undone.
  function pendingChanges() {
    const changes = [];
    for (const id of state.selected) if (!state.synced.has(id) && byId[id]) changes.push({ id, delta: 1 });
    for (const id of state.synced) if (!state.selected.has(id) && byId[id]) changes.push({ id, delta: -1 });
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
      for (const c of changes) c.delta > 0 ? state.synced.add(c.id) : state.synced.delete(c.id);
      save();
      if (data && typeof data.counts === "object") {
        rawCounts = data.counts;
        live = mapCounts(rawCounts);
        render();
      } else {
        await fetchCounts();
      }
      setSync(state.selected.size ? "Vote saved" : "Vote removed");
      if (pendingChanges().length) queuePost(); // clicks made while this was sending
    } catch (err) {
      console.warn("Poll vote failed:", err);
      setSync("Couldn't sync. Saved on this device, will retry");
    } finally {
      posting = false; // after a failure, the once-a-minute refresh retries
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
    for (const id of [...state.selected]) if (byId[id]) state.selected.delete(id);
    save();
    render();
    if (POLL_API_URL) queuePost();
    else setSync("");
  });

  // Rebuild rows when the poll options change
  Site.onApply((cfg, prev) => {
    if (!prev || !same(cfg.poll.options, prev.poll.options) || !OPTIONS.length) build(cfg.poll.options);
  });

  // For the admin panel
  window.Commons.poll = {
    counts: () => OPTIONS.map((o) => ({ id: o.id, label: o.label, count: countFor(o), live: !!live })),
    clearLocal() {
      state.selected.clear();
      state.synced.clear();
      try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch { /* ignore */ }
      render();
      setSync("Local vote lock cleared");
    },
    refresh: fetchCounts,
  };

  window.Commons.startPoll = () => {
    save();
    if (POLL_API_URL) {
      fetchCounts().then((ok) => { if (ok && pendingChanges().length) queuePost(); });
      setInterval(async () => {
        const ok = await fetchCounts();
        if (ok && pendingChanges().length) queuePost(); // retry an earlier failed post
      }, 60_000);
    } else if (state.selected.size) {
      setSync("Your vote is saved on this device");
    }
  };
})();

/* =========================================================
   Start up
   ========================================================= */
(function start() {
  // A newer copy saved in this browser (e.g. the admin's own last save)
  try {
    const local = JSON.parse(localStorage.getItem(LOCAL_CONFIG_KEY));
    if (local && typeof local === "object") Site.config = fromStored(local);
  } catch { /* ignore */ }

  // First draw: the page's HTML already shows the defaults, so pass them as
  // "previous" and only sections that differ get re-drawn.
  const first = Site.config;
  Site.shown = clone(DEFAULT_CONFIG);
  Site.shown.gallery = []; // the HTML starts with an empty gallery
  Site.apply(first);

  fetchStatus();
  setInterval(fetchStatus, STATUS_REFRESH_MS);
  window.Commons.startPoll(); // its first GET also brings the published config
})();

/* =========================================================
   Gameplay tabs (all panels stay visible if JS is off)
   ========================================================= */
(function gameplayTabs() {
  const root = $("gameplay-tabs");
  if (!root) return;
  const list = root.querySelector('[role="tablist"]');
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const panels = tabs.map((t) => $(t.getAttribute("aria-controls")));

  function select(i, focus) {
    tabs.forEach((t, j) => {
      const on = i === j;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      panels[j].hidden = !on;
    });
    if (focus) tabs[i].focus();
  }

  tabs.forEach((t, i) => t.addEventListener("click", () => select(i, false)));
  list.addEventListener("keydown", (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let j = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = tabs.length - 1;
    if (j !== null) { e.preventDefault(); select(j, true); }
  });

  panels.forEach((p) => p.setAttribute("tabindex", "0"));
  list.hidden = false;
  root.classList.add("tabs-ready");
  select(0, false);
})();
