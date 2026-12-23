// Reads the latest posts from the Discord announcement channels and sends
// them to the Apps Script, which stores them in the "Announcements" tab.
// Run by .github/workflows/discord-poll-sync.yml.
//
// Env: DISCORD_BOT_TOKEN, SYNC_SECRET (secrets), ANNOUNCEMENTS_CHANNEL_IDS
//      (comma-separated), APPS_SCRIPT_URL, ANNOUNCEMENTS_LIMIT (per channel,
//      optional, default 10), HIDDEN_MESSAGE_IDS (comma-separated, optional:
//      posts to keep off the website)

const {
  DISCORD_BOT_TOKEN, SYNC_SECRET, APPS_SCRIPT_URL,
} = process.env;
const CHANNEL_IDS = (process.env.ANNOUNCEMENTS_CHANNEL_IDS || "").split(",").map((id) => id.trim()).filter(Boolean);
const HIDDEN_IDS = new Set((process.env.HIDDEN_MESSAGE_IDS || "").split(",").map((id) => id.trim()).filter(Boolean));
const LIMIT = Math.min(50, Number(process.env.ANNOUNCEMENTS_LIMIT) || 10);

if (!CHANNEL_IDS.length) {
  console.log("ANNOUNCEMENTS_CHANNEL_IDS not set yet; skipping announcements.");
  process.exit(0);
}
for (const [name, value] of Object.entries({ DISCORD_BOT_TOKEN, SYNC_SECRET, APPS_SCRIPT_URL })) {
  if (!value) {
    console.error(`Missing ${name}`);
    process.exit(1);
  }
}

// Each sync replaces everything stored, so if any channel can't be read, stop
// here and leave the posts already on the site alone.
const messages = [];
for (const id of CHANNEL_IDS) {
  const res = await fetch(
    `https://discord.com/api/v10/channels/${id}/messages?limit=${LIMIT}`,
    {
      headers: {
        Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
        "User-Agent": "DiscordBot (https://github.com/Jackisacar/winter-smp-site, 1.0)",
      },
    },
  );
  if (!res.ok) {
    console.error(`Discord error ${res.status} for channel ${id}: ${await res.text()}`);
    if (res.status === 403) console.error("Give the bot View Channel + Read Message History in that channel.");
    process.exit(1);
  }
  const found = await res.json();
  console.log(`Channel ${id}: ${found.length} message(s).`);
  messages.push(...found);
}
messages.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)); // newest first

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

// A forwarded post keeps its text and images in a snapshot of the original.
const forwardOf = (m) => m.message_snapshots?.[0]?.message || null;

function toItem(m) {
  const fwd = forwardOf(m);
  const text = [cleanContent(m), fwd ? cleanContent(fwd) : ""].filter(Boolean).join("\n\n");
  return {
    id: m.id,
    time: m.timestamp,
    author: m.member?.nick || m.author?.global_name || m.author?.username || "Staff",
    content: text.slice(0, 2000),
    // Discord image links expire after about a day; the regular sync refreshes them.
    images: [...(m.attachments || []), ...(fwd?.attachments || [])]
      .filter((a) => (a.content_type || "").startsWith("image/"))
      .slice(0, 4)
      .map((a) => a.url),
  };
}

// Why a post can't be shown. These logs are public, so never print post text.
function skipReason(m, item) {
  if (HIDDEN_IDS.has(m.id)) return "hidden on purpose (HIDDEN_MESSAGE_IDS)";
  // regular posts and replies only (skip joins, pins, thread notices…)
  if (m.type !== 0 && m.type !== 19) return `system message (type ${m.type})`;
  if (item.content || item.images.length) return "";
  if (m.poll) return "poll with no text";
  if ((m.embeds || []).length || forwardOf(m)?.embeds?.length) return "embed only";
  if ((m.attachments || []).length || forwardOf(m)?.attachments?.length) return "non-image attachment only";
  if ((m.sticker_items || []).length) return "sticker only";
  return "no text (empty, or Message Content Intent is off)";
}

const items = [];
let forwarded = 0;
for (const m of messages) {
  const item = toItem(m);
  const reason = skipReason(m, item);
  if (reason) {
    console.log(`Skipped ${m.id} (${m.timestamp}): ${reason}`);
    continue;
  }
  if (forwardOf(m)) forwarded++;
  items.push(item);
}

if (messages.length && !items.some((m) => m.content)) {
  console.warn("Posts came back with no text: check Message Content Intent is on.");
}
console.log(`Read ${messages.length} message(s): ${items.length} usable (${forwarded} forwarded), ${messages.length - items.length} skipped.`);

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
