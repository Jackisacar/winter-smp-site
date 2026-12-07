// Reads the Discord poll's vote counts and sends them to the Apps Script,
// which stores them in the "Discord Counts" tab. Run by
// .github/workflows/discord-poll-sync.yml (Discord blocks Google's servers,
// so Apps Script can't fetch Discord directly).
//
// Env: DISCORD_BOT_TOKEN, SYNC_SECRET (secrets), CHANNEL_ID, MESSAGE_ID, APPS_SCRIPT_URL

const { DISCORD_BOT_TOKEN, SYNC_SECRET, CHANNEL_ID, MESSAGE_ID, APPS_SCRIPT_URL } = process.env;

for (const [name, value] of Object.entries({ DISCORD_BOT_TOKEN, SYNC_SECRET, CHANNEL_ID, MESSAGE_ID, APPS_SCRIPT_URL })) {
  if (!value) {
    console.error(`Missing ${name}`);
    process.exit(1);
  }
}

// 1. Read the poll from Discord
const res = await fetch(`https://discord.com/api/v10/channels/${CHANNEL_ID}/messages/${MESSAGE_ID}`, {
  headers: {
    Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
    "User-Agent": "DiscordBot (https://github.com/Jackisacar/winter-smp-site, 1.0)",
  },
});
if (!res.ok) {
  console.error(`Discord error ${res.status}: ${await res.text()}`);
  process.exit(1);
}
const msg = await res.json();
if (!msg.poll || !msg.poll.answers) {
  const hidden = !msg.content && !(msg.embeds || []).length && !(msg.attachments || []).length;
  console.error(hidden
    ? "Discord hid the message body: turn on Message Content Intent (Developer Portal → Bot → Privileged Gateway Intents)."
    : "That message has no poll — check MESSAGE_ID points at the poll message.");
  process.exit(1);
}

const counts = {};
const idToText = {};
for (const a of msg.poll.answers) {
  idToText[a.answer_id] = a.poll_media.text;
  counts[a.poll_media.text] = 0; // options with no votes still appear
}
for (const c of msg.poll.results?.answer_counts ?? []) {
  if (idToText[c.id] !== undefined) counts[idToText[c.id]] = Number(c.count) || 0;
}
console.log("Discord counts:", counts);

// 2. Send them to the Apps Script
const post = await fetch(APPS_SCRIPT_URL, {
  method: "POST",
  headers: { "Content-Type": "text/plain;charset=utf-8" },
  body: JSON.stringify({ action: "discord", secret: SYNC_SECRET, counts }),
});
const text = await post.text();
let data;
try { data = JSON.parse(text); } catch { data = null; }
if (!post.ok || !data || data.ok !== true) {
  console.error(`Apps Script rejected the update (HTTP ${post.status}): ${text.slice(0, 300)}`);
  process.exit(1);
}
console.log("Combined counts now:", data.counts);
