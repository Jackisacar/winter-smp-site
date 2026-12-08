// Reads the latest posts from the Discord announcements channel and sends
// them to the Apps Script, which stores them in the "Announcements" tab.
// Run by .github/workflows/discord-poll-sync.yml.
//
// Env: DISCORD_BOT_TOKEN, SYNC_SECRET (secrets), ANNOUNCEMENTS_CHANNEL_ID,
//      APPS_SCRIPT_URL, ANNOUNCEMENTS_LIMIT (optional, default 10)

const {
  DISCORD_BOT_TOKEN, SYNC_SECRET, ANNOUNCEMENTS_CHANNEL_ID, APPS_SCRIPT_URL,
} = process.env;
const LIMIT = Math.min(50, Number(process.env.ANNOUNCEMENTS_LIMIT) || 10);

if (!ANNOUNCEMENTS_CHANNEL_ID) {
  console.log("ANNOUNCEMENTS_CHANNEL_ID not set yet; skipping announcements.");
  process.exit(0);
}
for (const [name, value] of Object.entries({ DISCORD_BOT_TOKEN, SYNC_SECRET, APPS_SCRIPT_URL })) {
  if (!value) {
    console.error(`Missing ${name}`);
    process.exit(1);
  }
}

const res = await fetch(
  `https://discord.com/api/v10/channels/${ANNOUNCEMENTS_CHANNEL_ID}/messages?limit=${LIMIT}`,
  {
    headers: {
      Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
      "User-Agent": "DiscordBot (https://github.com/Jackisacar/winter-smp-site, 1.0)",
    },
  },
);
if (!res.ok) {
  const body = await res.text();
  console.error(`Discord error ${res.status}: ${body}`);
  if (res.status === 403) console.error("Give the bot View Channel + Read Message History in the announcements channel.");
  process.exit(1);
}
const messages = await res.json();

// Turn Discord's raw mention codes into readable text.
function cleanContent(m) {
  const users = Object.fromEntries((m.mentions || []).map((u) => [u.id, u.global_name || u.username]));
  return String(m.content || "")
    .replace(/<@!?(\d+)>/g, (_, id) => `@${users[id] || "member"}`)
    .replace(/<@&\d+>/g, "@role")
    .replace(/<#\d+>/g, "#channel")
    .replace(/<a?:(\w+):\d+>/g, ":$1:")
    .replace(/<t:(\d+)(?::\w)?>/g, (_, s) => new Date(Number(s) * 1000).toUTCString());
}

const items = messages
  // regular posts and replies only (skip joins, pins, thread notices…)
  .filter((m) => m.type === 0 || m.type === 19)
  .map((m) => ({
    id: m.id,
    time: m.timestamp,
    author: m.member?.nick || m.author?.global_name || m.author?.username || "Staff",
    content: cleanContent(m).slice(0, 2000),
    // Discord image links expire after about a day; the regular sync refreshes them.
    images: (m.attachments || [])
      .filter((a) => (a.content_type || "").startsWith("image/"))
      .slice(0, 4)
      .map((a) => a.url),
  }))
  .filter((m) => m.content || m.images.length);

if (messages.length && !items.some((m) => m.content)) {
  console.warn("Posts came back with no text: check Message Content Intent is on.");
}
console.log(`Fetched ${items.length} announcement(s).`);

const post = await fetch(APPS_SCRIPT_URL, {
  method: "POST",
  headers: { "Content-Type": "text/plain;charset=utf-8" },
  body: JSON.stringify({ action: "announcements", secret: SYNC_SECRET, items }),
});
const text = await post.text();
let data;
try { data = JSON.parse(text); } catch { data = null; }
if (!post.ok || !data || data.ok !== true) {
  console.error(`Apps Script rejected the announcements (HTTP ${post.status}): ${text.slice(0, 300)}`);
  process.exit(1);
}
console.log(`Apps Script stored ${data.stored} announcement(s).`);
