  /**
   * The Commons — session poll backend (Google Apps Script)
   *
   * Tabs (created automatically):
   *   "Discord Counts" — written by the GitHub Action every ~10 minutes
   *   "Website Votes"  — one +1/-1 row per website vote change
   *
   * Script property needed (Project Settings → Script Properties):
   *   SYNC_SECRET — the same value as the SYNC_SECRET GitHub secret
   *
   * GET  -> { ok, counts: { "<option>": discord + website } }
   * POST { changes: [{ option, delta }] }            (website votes)
   * POST { action: "discord", secret, counts: {...} } (GitHub Action)
   */
  
  const DISCORD_SHEET = "Discord Counts";
  const WEBSITE_SHEET = "Website Votes";
  
  function sheet_(name, header) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.appendRow(header);
    }
    return sh;
  }
  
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
  
  function json_(obj) {
    return ContentService.createTextOutput(JSON.stringify(obj))
      .setMimeType(ContentService.MimeType.JSON);
  }
  
  function doGet() {
    return json_({ ok: true, counts: getCombinedCounts() });
  }
  
  function doPost(e) {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const body = JSON.parse((e.postData && e.postData.contents) || "{}");
  
      // Discord counts from the GitHub Action
      if (body.action === "discord") {
        // Ignore stray spaces, line breaks or quotes picked up when pasting
        const clean = (s) => String(s || "").trim().replace(/^["']+|["']+$/g, "").trim();
        const props = PropertiesService.getScriptProperties();
        const secret = clean(props.getProperty("SYNC_SECRET"));
        const sent = clean(body.secret);
        if (!secret || sent !== secret) {
          // Lengths and property names only, never the secret itself
          return json_({
            ok: false,
            error: "unauthorized",
            storedLength: secret.length,
            sentLength: sent.length,
            propertyNames: props.getKeys(),
          });
        }
        const now = new Date();
        const rows = Object.entries(body.counts || {})
          .filter(([option]) => option)
          .map(([option, n]) => [String(option).slice(0, 100), Math.max(0, Number(n) || 0), now]);
        const sh = sheet_(DISCORD_SHEET, ["Option", "Count", "Updated"]);
        if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).clearContent();
        if (rows.length) sh.getRange(2, 1, rows.length, 3).setValues(rows);
        return json_({ ok: true, counts: getCombinedCounts() });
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
