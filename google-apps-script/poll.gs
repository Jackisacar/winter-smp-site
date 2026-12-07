/**
 * The Commons — session poll backend (Google Apps Script)
 *
 * Setup:
 *  1. Create a new Google Sheet. Extensions → Apps Script.
 *  2. Replace the code with this file and save.
 *  3. Deploy → New deployment → type "Web app".
 *     Execute as: Me. Who has access: Anyone.
 *  4. Copy the web app URL (ends in /exec) into POLL_API_URL at the
 *     top of script.js, then commit and push.
 *
 * Each visitor's vote is one row: voterId | choices | updated.
 * Counts returned here are website votes only; the site adds the
 * Discord starting counts on top.
 */

const SHEET_NAME = "Votes";
const OPTION_IDS = [
  "mon21", "tue22", "wed23", "sat26", "sun27",
  "mon28", "tue29", "wed30", "thu31", "fri01",
];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
}

function tally_() {
  const counts = {};
  OPTION_IDS.forEach((id) => (counts[id] = 0));
  sheet_().getDataRange().getValues().forEach((row) => {
    if (!row[0]) return;
    String(row[1] || "").split(",").forEach((id) => {
      if (id in counts) counts[id]++;
    });
  });
  return counts;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return json_({ counts: tally_() });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse(e.postData.contents);
    const voterId = String(body.voterId || "").slice(0, 64);
    if (!voterId) return json_({ error: "missing voterId" });

    const valid = new Set(OPTION_IDS);
    const choices = [...new Set(body.choices || [])].filter((c) => valid.has(c));

    const sh = sheet_();
    const ids = sh.getDataRange().getValues().map((r) => String(r[0]));
    const idx = ids.indexOf(voterId);
    if (idx === -1) {
      sh.appendRow([voterId, choices.join(","), new Date()]);
    } else {
      sh.getRange(idx + 1, 2, 1, 2).setValues([[choices.join(","), new Date()]]);
    }
    return json_({ counts: tally_() });
  } finally {
    lock.releaseLock();
  }
}
