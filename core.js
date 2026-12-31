// Data, storage on the phone, and two-way sync with the script inside your Google Sheet.
import { DEFAULT_CATEGORIES } from './defaults.js';

/* ---------- tables: each one is a tab of the Google Sheet ---------- */
export const TABLES = {
  Transactions: { id: 'ID', date: 'Date', type: 'Type', account: 'Account', amount: 'Amount', category: 'Category', desc: 'Description', pair: 'Pair', counted: 'Counted', note: 'Note', recorded: 'Recorded on', updated: 'Updated on', deleted: 'Deleted' },
  Accounts: { id: 'ID', name: 'Name', kind: 'Kind', bank: 'Bank', hidden: 'Hidden', order: 'Order', updated: 'Updated on', deleted: 'Deleted' },
  Categories: { id: 'ID', kind: 'Kind', name: 'Name', icon: 'Icon', color: 'Color', hidden: 'Hidden', order: 'Order', updated: 'Updated on', deleted: 'Deleted' },
  Goals: { id: 'ID', name: 'Name', target: 'Target', saved: 'Saved', date: 'Target date', closed: 'Closed', updated: 'Updated on', deleted: 'Deleted' },
  Settings: { id: 'ID', value: 'Value', updated: 'Updated on', deleted: 'Deleted' },
};
const NUM = new Set(['amount', 'order', 'target', 'saved']);
const NAMES = Object.keys(TABLES);

export const db = Object.fromEntries(NAMES.map(t => [t, new Map()]));
export const status = { state: 'local', message: '', last: '' };
export let version = 0;
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
const changed = () => { version++; listeners.forEach(f => f()); };
const setStatus = (state, message = '') => { status.state = state; status.message = message; listeners.forEach(f => f()); };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/* ---------- storage on the phone ---------- */
let idb;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function openDb() {
  const r = indexedDB.open('kharchay', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('recs', { keyPath: ['t', 'id'] }); r.result.createObjectStore('meta'); };
  idb = await req(r);
}
export const meta = {
  get: k => req(idb.transaction('meta').objectStore('meta').get(k)),
  set: (k, v) => req(idb.transaction('meta', 'readwrite').objectStore('meta').put(v, k)),
};
// puts: [table, record], dels: [table, id]
function store(puts, dels = []) {
  return new Promise((ok, no) => {
    const tx = idb.transaction('recs', 'readwrite'), s = tx.objectStore('recs');
    for (const [t, r] of puts) s.put({ ...r, t });
    for (const [t, id] of dels) s.delete([t, id]);
    tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error || new Error('Could not save on this phone'));
  });
}
export async function load() {
  await openDb();
  for (const { t, ...r } of await req(idb.transaction('recs').objectStore('recs').getAll())) db[t]?.set(r.id, r);
  link = await meta.get('link');
  status.last = await meta.get('last') || '';
  navigator.storage?.persist?.();
  status.state = link ? 'ready' : 'local';
  return await meta.get('started');
}
/** Save records: [[table, record], ...]. Changes wait on the phone until the next sync. */
export async function save(list) {
  const now = new Date().toISOString();
  const puts = list.map(([t, r]) => [t, { ...r, updated: now, dirty: 1 }]);
  await store(puts);
  for (const [t, r] of puts) db[t].set(r.id, r);
  changed();
  scheduleSync();
}
export const pending = () => NAMES.reduce((n, t) => { for (const r of db[t].values()) if (r.dirty) n++; return n; }, 0);
export const live = t => [...db[t].values()].filter(r => r.deleted !== 'Yes');

export async function startLocal() {
  const old = '2000-01-01T00:00:00.000Z';
  const puts = [
    ...DEFAULT_CATEGORIES.map(([id, kind, name, icon, color, order]) => ['Categories', { id, kind, name, icon, color, hidden: '', order, updated: old, deleted: '', dirty: 1 }]),
    ['Accounts', { id: 'cash', name: 'Cash', kind: 'cash', bank: '', hidden: '', order: 0, updated: old, deleted: '', dirty: 1 }],
    ['Accounts', { id: 'miscellaneous-people', name: 'Miscellaneous People', kind: 'person', bank: '', hidden: '', order: 8, updated: old, deleted: '', dirty: 1 }],
  ].filter(([t, r]) => !db[t].has(r.id));
  await store(puts);
  for (const [t, r] of puts) db[t].set(r.id, r);
  await meta.set('started', 1);
  changed();
}

/* ---------- the script inside the Google Sheet ---------- */
// link: { url, key, sheet }. It stays on this phone and is sent only to script.google.com.
export let link;
const setLink = v => { link = v; return meta.set('link', v); };
export const goodUrl = u => /^https:\/\/script\.google\.com\/[\w\-./]*\/exec$/.test(u);

class SyncError extends Error { constructor(m, state = 'error') { super(m); this.state = state; } }
async function call(body) {
  let r;
  // text/plain keeps this a simple request, which Apps Script can answer
  try { r = await fetch(link.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: link.key, ...body }), credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch { throw navigator.onLine ? new SyncError('Could not reach your Sheet. If this continues, check that the web app link is right and that "Who has access" is set to "Anyone".', 'offline') : new SyncError('No connection. Your entries are safe on this phone.', 'offline'); }
  const j = await r.json().catch(() => null);
  if (!j) throw new SyncError(`The link did not answer as expected (${r.status}). Check the web app link and its deployment.`);
  if (j.error) throw new SyncError(j.error, j.code === 'busy' ? 'offline' : 'error');
  return j;
}
/** Connects this phone, sends what is on it, and loads the Sheet. */
export async function connect(url, key) {
  const old = link;
  await meta.set('rev', undefined);
  await setLink({ url, key });
  try { await call({ probe: 1 }); } catch (e) { await setLink(old); setStatus(old ? 'ready' : 'local'); throw e; }
  // offer every record once; the Sheet keeps whichever copy is newer
  const puts = [];
  for (const t of NAMES) for (const r of db[t].values()) if (!r.dirty) { const x = { ...r, dirty: 1 }; db[t].set(r.id, x); puts.push([t, x]); }
  await store(puts);
  const err = await sync();
  if (err) { await setLink(old); setStatus(old ? 'ready' : 'local'); throw err; }
  await meta.set('started', 1);
  if (!live('Categories').length) { await startLocal(); await sync(); }
}
export async function disconnect() { await setLink(undefined); await meta.set('rev', undefined); setStatus('local'); }
/** Removes everything from this phone. The Google Sheet is not touched. */
export async function wipePhone() {
  link = undefined;
  const tx = idb.transaction(['recs', 'meta'], 'readwrite');
  tx.objectStore('recs').clear(); tx.objectStore('meta').clear();
  await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
}

const fromSerial = n => new Date(Date.UTC(1899, 11, 30) + Math.round(n * 864e5)).toISOString();
function readCell(f, v) {
  if (NUM.has(f)) return typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, '')) || 0;
  if (v == null) return '';
  if (typeof v === 'number' && f === 'date') return fromSerial(v).slice(0, 10);
  if (typeof v === 'boolean') return v ? 'Yes' : '';
  return String(v);
}
const same = (t, a, b) => Object.keys(TABLES[t]).every(f => (a[f] ?? '') === (b[f] ?? ''));

let running, again, timer;
export function scheduleSync(ms = 1200) { clearTimeout(timer); if (link) timer = setTimeout(sync, ms); }
/** Sends what is waiting and brings in changes. Returns an error or undefined. */
export function sync() {
  if (!link) return Promise.resolve();
  if (running) { again = true; return running; }
  running = doSync().then(() => undefined, e => e).then(e => {
    running = null;
    if (link) setStatus(e ? e.state || 'error' : 'ready', e ? e.message : '');
    if (again) { again = false; if (!e) scheduleSync(); }
    return e;
  });
  return running;
}
async function doSync() {
  setStatus('syncing');
  const to = link.url + link.key, still = () => link && link.url + link.key === to;
  for (;;) {
    // up to 1,500 changes a time
    const changes = {}, mine = [];
    for (const t of NAMES) for (const r of db[t].values()) {
      if (!r.dirty || mine.length >= 1500) continue;
      mine.push([t, r]); (changes[t] ||= []).push(Object.fromEntries(Object.entries(TABLES[t]).map(([f, h]) => [h, r[f] ?? (NUM.has(f) ? 0 : '')])));
    }
    const got = await call({ rev: await meta.get('rev'), changes });
    if (!still()) return;
    const plan = got.same ? null : readTables(got.tables);
    // a record edited again while it was being sent stays waiting
    const ok = mine.filter(([t, r]) => db[t].get(r.id) === r).map(([t, r]) => { const { dirty, ...c } = r; return [t, c]; });
    await store(ok);
    for (const [t, r] of ok) db[t].set(r.id, r);
    if (plan) await merge(plan);
    await meta.set('rev', got.rev);
    if (got.url && got.url !== link.sheet) await setLink({ ...link, sheet: got.url });
    if (!mine.length || !pending()) break;
  }
  status.last = new Date().toISOString(); await meta.set('last', status.last);
}
function readTables(tables) {
  const plan = {};
  for (const t of NAMES) {
    const rows = tables?.[t] || [], head = (rows[0] || []).map(String), at = {}, remote = new Map();
    for (const [f, h] of Object.entries(TABLES[t])) if ((at[f] = head.indexOf(h)) < 0) throw new SyncError(`The "${t}" tab has no "${h}" column. Restore it in the Sheet, then sync.`);
    for (const row of rows.slice(1)) {
      if (row[at.id] == null || row[at.id] === '') continue;
      const r = {}; for (const f in at) r[f] = readCell(f, row[at[f]]);
      remote.set(r.id, r);
    }
    const clean = [...db[t].values()].filter(r => !r.dirty).length;
    if (clean > 20 && !remote.size) throw new SyncError(`The "${t}" tab in the Sheet is empty, so nothing was changed on this phone. Use the Sheet's version history to restore it.`);
    plan[t] = remote;
  }
  return plan;
}
async function merge(plan) {
  const puts = [], dels = [];
  for (const t of NAMES) {
    for (const r of plan[t].values()) { const l = db[t].get(r.id); if (!l || (l.dirty ? r.updated > l.updated : !same(t, l, r))) puts.push([t, r]); }
    for (const l of db[t].values()) if (!l.dirty && !plan[t].has(l.id)) dels.push([t, l.id]);
  }
  await store(puts, dels);
  for (const [t, r] of puts) db[t].set(r.id, r);
  for (const [t, k] of dels) db[t].delete(k);
  if (puts.length || dels.length) changed();
}

/* ---------- money ---------- */
export const counts = r => r.deleted !== 'Yes' && r.counted !== 'No';
export function balances() {
  const b = {};
  for (const r of db.Transactions.values()) if (counts(r)) b[r.account] = Math.round(((b[r.account] || 0) + r.amount) * 100) / 100;
  return b;
}
// One item per entry: the two sides of a transfer are shown as one
export function entries() {
  const pairs = new Map(), out = [];
  for (const r of db.Transactions.values()) {
    if (r.deleted === 'Yes') continue;
    if (r.pair) {
      const p = pairs.get(r.pair);
      if (p) { p.legs.push(r); continue; }
      const e = { key: r.id, legs: [r] }; pairs.set(r.pair, e); out.push(e);
    } else out.push({ key: r.id, legs: [r] });
  }
  for (const e of out) {
    e.legs.sort((a, b) => a.amount - b.amount);
    const r = e.legs[0];
    e.date = r.date; e.type = r.type; e.desc = r.desc; e.category = r.category; e.note = r.note; e.off = r.counted === 'No'; e.recorded = r.recorded;
    if (e.legs.length === 2) { e.from = r.account; e.to = e.legs[1].account; e.amount = Math.abs(r.amount); }
    else { e.amount = Math.abs(r.amount); if (r.amount < 0) e.from = r.account; else e.to = r.account; }
  }
  return out.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.recorded < b.recorded ? 1 : a.recorded > b.recorded ? -1 : a.key < b.key ? 1 : -1);
}
/** Saves an entry {type, amount, from, to, category, date, desc} over `old` legs, if it is an edit. */
export function saveEntry(d, old = []) {
  const now = new Date().toISOString().slice(0, 19), list = [];
  const base = { type: d.type, date: d.date, desc: d.desc.trim(), category: d.category || '', counted: old[0]?.counted || 'Yes', note: old[0]?.note || '', recorded: old[0]?.recorded || now, deleted: '' };
  const sides = [];
  if (d.from) sides.push([d.from, -d.amount]);
  if (d.to) sides.push([d.to, d.amount]);
  const pair = sides.length === 2 ? old[0]?.pair || uid() : '';
  sides.forEach(([account, amount], i) => list.push(['Transactions', { ...base, id: old[i]?.id || uid() + i, account, amount, pair }]));
  for (const r of old.slice(sides.length)) list.push(['Transactions', { ...r, deleted: 'Yes' }]);
  return save(list);
}
