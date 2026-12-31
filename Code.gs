/**
 * Kharchay: connects the app on your phone to this Google Sheet.
 * Paste this whole file into Extensions > Apps Script. The steps are in the README.
 * @OnlyCurrentDoc  This script may open this one Sheet and nothing else in your Drive.
 */
var TABS = {
  Transactions: ['ID', 'Date', 'Type', 'Account', 'Amount', 'Category', 'Description', 'Pair', 'Counted', 'Note', 'Recorded on', 'Updated on', 'Deleted'],
  Accounts: ['ID', 'Name', 'Kind', 'Bank', 'Hidden', 'Order', 'Updated on', 'Deleted'],
  Categories: ['ID', 'Kind', 'Name', 'Icon', 'Color', 'Hidden', 'Order', 'Updated on', 'Deleted'],
  Goals: ['ID', 'Name', 'Target', 'Saved', 'Target date', 'Closed', 'Updated on', 'Deleted'],
  Settings: ['ID', 'Value', 'Updated on', 'Deleted']
};
var NUMBERS = { Amount: 1, Order: 1, Target: 1, Saved: 1 };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Kharchay')
    .addItem('Show phone key', 'showKey')
    .addItem('Make a new key', 'newKey')
    .addToUi();
}

function showKey() {
  addMissingTabs_();
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) p.setProperty('KEY', makeKey_());
  SpreadsheetApp.getUi().alert('Your phone key', p.getProperty('KEY') + '\n\nType it in the Kharchay app. Anyone with this key and the web app link can read and change this Sheet, so do not share it.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function newKey() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Make a new key?', 'Phones that use the old key stop syncing until you type the new one.', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().setProperty('KEY', makeKey_());
  showKey();
}

// 24 characters from a 32-character set, made from two random UUIDs
function makeKey_() {
  var set = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789', out = '';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
  for (var i = 0; i < 24; i++) out += (i && i % 4 === 0 ? '-' : '') + set.charAt(bytes[i] & 31);
  return out;
}

function doGet() {
  return ContentService.createTextOutput('Kharchay is connected. Copy this page\'s address into the app.');
}

function doPost(e) {
  var out;
  try {
    var ask = JSON.parse(e.postData.contents);
    out = keyOk_(ask.key) ? (ask.probe ? { ok: true } : sync_(ask)) : { error: 'The phone key is not right. In the Sheet, open Kharchay > Show phone key.', code: 'key' };
  } catch (err) {
    out = { error: String(err && err.message || err), code: 'script' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function keyOk_(given) {
  var want = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!want || typeof given !== 'string') return false;
  var clean = function (s) { return s.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  return hash_(clean(given)) === hash_(clean(want));
}

function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
}

/** Saves the phone's changes, then answers with the whole Sheet, unless the phone already has it. */
function sync_(ask) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { error: 'The Sheet is busy. It will try again.', code: 'busy' };
  try {
    var book = SpreadsheetApp.getActiveSpreadsheet(), zone = book.getSpreadsheetTimeZone();
    var before = readAll_(book, zone), had = hash_(JSON.stringify(before)), changes = ask.changes || {}, wrote = false;
    Object.keys(TABS).forEach(function (name) {
      if (changes[name] && changes[name].length) wrote = write_(book.getSheetByName(name), name, before[name], changes[name]) || wrote;
    });
    if (wrote) SpreadsheetApp.flush();
    var after = wrote ? readAll_(book, zone) : before, rev = wrote ? hash_(JSON.stringify(after)) : had;
    var out = { rev: rev, url: book.getUrl() };
    if (ask.rev && ask.rev === had) out.same = true; else out.tables = after;
    return out;
  } finally {
    lock.releaseLock();
  }
}

function readAll_(book, zone) {
  var all = {};
  Object.keys(TABS).forEach(function (name) {
    var sheet = book.getSheetByName(name);
    if (!sheet) throw new Error('The "' + name + '" tab is missing. In the Sheet, open Kharchay > Show phone key to add it.');
    var rows = sheet.getDataRange().getValues(), head = rows[0].map(String);
    TABS[name].forEach(function (h) {
      if (head.indexOf(h) < 0) throw new Error('The "' + name + '" tab has no "' + h + '" column. Restore it in the Sheet, then sync.');
    });
    all[name] = rows.map(function (row) {
      return row.map(function (v, i) {
        if (!(v instanceof Date)) return v;
        return /date$/i.test(head[i]) ? Utilities.formatDate(v, zone, 'yyyy-MM-dd') : v.toISOString();
      });
    });
  });
  return all;
}

/** Finds each record by its ID. The newest change wins. */
function write_(sheet, name, rows, records) {
  var head = rows[0].map(String), idAt = head.indexOf('ID'), upAt = head.indexOf('Updated on'), at = {}, add = [], wrote = false;
  for (var n = 1; n < rows.length; n++) if (rows[n][idAt] !== '') at[rows[n][idAt]] = n;
  var formats = head.map(function (h) { return NUMBERS[h] ? '#,##0.##' : '@'; });
  records.forEach(function (r) {
    if (typeof r.ID !== 'string' || !r.ID) return;
    var n = at[r.ID];
    if (n !== undefined && String(rows[n][upAt]) >= String(r['Updated on'])) return;
    var line = head.map(function (h, i) {
      if (TABS[name].indexOf(h) < 0) return n === undefined ? '' : rows[n][i];
      return NUMBERS[h] ? Number(r[h]) || 0 : text_(r[h]);
    });
    wrote = true;
    if (n === undefined) add.push(line);
    else sheet.getRange(n + 1, 1, 1, head.length).setNumberFormats([formats]).setValues([line]);
  });
  if (add.length) {
    var start = rows.length + 1, short = start + add.length - 1 - sheet.getMaxRows();
    if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
    sheet.getRange(start, 1, add.length, head.length).setNumberFormats(add.map(function () { return formats; })).setValues(add);
  }
  return wrote;
}

// A space in front stops Google Sheets from running a note as a formula
function text_(v) {
  var s = v === null || v === undefined ? '' : String(v);
  return /^[=+']/.test(s) ? ' ' + s : s;
}

function addMissingTabs_() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    if (book.getSheetByName(name)) return;
    var sheet = book.insertSheet(name);
    sheet.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  });
}
