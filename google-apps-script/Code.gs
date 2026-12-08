/**
 * The Commons — website backend (Google Apps Script)
 *
 * Tabs (created automatically):
 *   "Discord Counts" — poll counts, written by the GitHub Action
 *   "Website Votes"  — one +1/-1 row per website vote change
 *   "Announcements"  — latest Discord announcements, written by the GitHub Action
 *
 * Script property needed (Project Settings → Script Properties):
 *   SYNC_SECRET — the same value as the SYNC_SECRET GitHub secret
 *
 * GET                       -> { ok, counts: { "<option>": discord + website } }
 * GET ?type=announcements   -> { ok, announcements: [{ id, time, author, content, images }] }
 * POST { changes: [{ option, delta }] }                  (website votes)
 * POST { action: "discord", secret, counts: {...} }      (GitHub Action)
 * POST { action: "announcements", secret, items: [...] } (GitHub Action)
 */

const DISCORD_SHEET = "Discord Counts";
const WEBSITE_SHEET = "Website Votes";
const ANNOUNCE_SHEET = "Announcements";

function sheet_(name, header) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(header);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Checks the GitHub Action's secret. Returns an error response, or null if OK.
function checkSecret_(body) {
  // Ignore stray spaces, line breaks or quotes picked up when pasting
  const clean = (s) => String(s || "").trim().replace(/^["']+|["']+$/g, "").trim();
  const props = PropertiesService.getScriptProperties();
  const secret = clean(props.getProperty("SYNC_SECRET"));
  const sent = clean(body.secret);
  if (secret && sent === secret) return null;
  // Lengths and property names only, never the secret itself
  return json_({
    ok: false,
    error: "unauthorized",
    storedLength: secret.length,
    sentLength: sent.length,
    propertyNames: props.getKeys(),
  });
}

// Replaces everything below the header row with `rows`.
function replaceRows_(sh, rows, width) {
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, width).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, width).setValues(rows);
}

/* ---------- Poll ---------- */

function addRows_(totals, sheet) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const option = data[i][0];
    if (option) totals[option] = (totals[option] || 0) + (Number(data[i][1]) || 0);
  }
}

function getCombinedCounts() {
  const totals = {};
  addRows_(totals, sheet_(DISCORD_SHEET, ["Option", "Count", "Updated"]));
  addRows_(totals, sheet_(WEBSITE_SHEET, ["Option", "Delta", "Timestamp"]));
  return totals;
}

/* ---------- Announcements ---------- */

const ANNOUNCE_HEADER = ["Message ID", "Posted", "Author", "Content", "Images", "Synced"];

function getAnnouncements() {
  const data = sheet_(ANNOUNCE_SHEET, ANNOUNCE_HEADER).getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const [id, time, author, content, images] = data[i];
    if (!id) continue;
    let imgs = [];
    try { imgs = JSON.parse(images || "[]"); } catch (err) { imgs = []; }
    out.push({
      id: String(id),
      time: time instanceof Date ? time.toISOString() : String(time),
      author: String(author),
      content: String(content),
      images: imgs,
    });
  }
  return out;
}

/* ---------- Web app ---------- */

function doGet(e) {
  if (e && e.parameter && e.parameter.type === "announcements") {
    return json_({ ok: true, announcements: getAnnouncements() });
  }
  return json_({ ok: true, counts: getCombinedCounts() });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse((e.postData && e.postData.contents) || "{}");

    // Discord poll counts from the GitHub Action
    if (body.action === "discord") {
      const denied = checkSecret_(body);
      if (denied) return denied;
      const now = new Date();
      const rows = Object.entries(body.counts || {})
        .filter(([option]) => option)
        .map(([option, n]) => [String(option).slice(0, 100), Math.max(0, Number(n) || 0), now]);
      replaceRows_(sheet_(DISCORD_SHEET, ["Option", "Count", "Updated"]), rows, 3);
      return json_({ ok: true, counts: getCombinedCounts() });
    }

    // Discord announcements from the GitHub Action
    if (body.action === "announcements") {
      const denied = checkSecret_(body);
      if (denied) return denied;
      const now = new Date();
      // A leading ' stops Sheets from treating message text as a formula
      const text = (s, max) => "'" + String(s || "").slice(0, max);
      const rows = (body.items || []).slice(0, 50).map((m) => [
        text(m.id, 30),
        text(m.time, 40),
        text(m.author, 80),
        text(m.content, 2000),
        text(JSON.stringify((m.images || []).slice(0, 4)), 4000),
        now,
      ]);
      replaceRows_(sheet_(ANNOUNCE_SHEET, ANNOUNCE_HEADER), rows, ANNOUNCE_HEADER.length);
      return json_({ ok: true, stored: rows.length });
    }

    // Website vote changes
    const sh = sheet_(WEBSITE_SHEET, ["Option", "Delta", "Timestamp"]);
    (body.changes || []).forEach((c) => {
      const d = Number(c.delta);
      if (c.option && (d === 1 || d === -1)) sh.appendRow([String(c.option).slice(0, 100), d, new Date()]);
    });
    return json_({ ok: true, counts: getCombinedCounts() });
  } finally {
    lock.releaseLock();
  }
}
