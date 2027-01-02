// Screens and interaction. Data and sync live in core.js.
import * as D from './core.js';
import { BANKS, bankById } from './banks.js';
import { icon, PICK } from './icons.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const db = D.db;

/* ---------- words and looks ---------- */
const KINDS = {
  Expense: ['arrow-up-right', 'out'], Income: ['arrow-down-left', 'in'], Transfer: ['arrow-left-right', 'move'], ATM: ['banknote', 'move'],
  Lend: ['hand-coins', 'out'], Borrow: ['banknote-arrow-down', 'in'], Pay: ['banknote-arrow-up', 'out'], Receive: ['redo-2', 'in'], Balancing: ['scale', 'move'],
};
const ENTRY = Object.keys(KINDS).slice(0, 8);
const HINT = { Lend: 'You give money to someone', Borrow: 'Someone gives money to you', Pay: 'You pay back what you owe', Receive: 'Someone pays you back', ATM: 'Cash taken out of a bank', Transfer: 'Between your own accounts' };
const TO_PERSON = new Set(['Lend', 'Pay']), FROM_PERSON = new Set(['Borrow', 'Receive']);
const AKIND = { cash: ['Cash', 'banknote'], bank: ['Bank account', 'landmark'], wallet: ['Mobile wallet', 'smartphone'], card: ['Credit card', 'credit-card'], savings: ['Savings or investment', 'piggy-bank'], person: ['Person', 'user'], committee: ['Committee', 'handshake'], loan: ['Loan', 'circle-dollar-sign'], other: ['Other', 'tag'] };
const PEOPLE = new Set(['person', 'committee', 'loan']), BANKED = new Set(['bank', 'wallet', 'card']);
const COLORS = ['#d9483b', '#c96a12', '#9a7400', '#4d8a1f', '#148060', '#0f7f95', '#2f6fd6', '#6a55d8', '#a245b8', '#c8397c'];
const ACCENTS = { pine: ['Pine', '#0b5d4e'], cobalt: ['Cobalt', '#2447d6'], ocean: ['Ocean', '#00678c'], plum: ['Plum', '#74308a'], rose: ['Rose', '#b3265c'], brick: ['Brick', '#a9382b'], ochre: ['Ochre', '#835600'], slate: ['Slate', '#3a4a55'] };
const MODES = { auto: ['Phone', 'smartphone'], light: ['Light', 'sun'], dark: ['Dark', 'moon'], black: ['Black', 'moon'] };

const prefs = { mode: 'auto', accent: 'pine', hide: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('rz-prefs'))); } catch { /* first run */ }
const darkPhone = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const m = prefs.mode === 'auto' ? (darkPhone.matches ? 'dark' : 'light') : prefs.mode;
  const el = document.documentElement;
  el.dataset.mode = m; el.dataset.accent = prefs.accent;
  $('meta[name=theme-color]').content = m === 'light' ? (ACCENTS[prefs.accent] || ACCENTS.pine)[1] : '#000000';
}
function setPref(k, v) { prefs[k] = v; try { localStorage.setItem('rz-prefs', JSON.stringify(prefs)); } catch { /* storage off */ } applyTheme(); }
darkPhone.addEventListener('change', applyTheme);
applyTheme();

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const num = n => prefs.hide ? '••••' : nf.format(n).replace('-', '−');
const cash = n => (n < 0 && !prefs.hide ? '−' : '') + 'Rs ' + num(Math.abs(n));
const dayDate = s => new Date(s + 'T00:00');
const shiftDay = n => { const d = new Date(); d.setDate(d.getDate() + n); return D.isoDay(d); };
function dayName(s) {
  if (s === D.isoDay()) return 'Today'; if (s === shiftDay(-1)) return 'Yesterday';
  const d = dayDate(s); if (isNaN(d)) return s;
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
const monthName = (s, long = true) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, 1).toLocaleDateString('en-GB', long ? { month: 'long', year: 'numeric' } : { month: 'short' });

/* ---------- derived data, rebuilt only when records change ---------- */
let memoAt = -1, M;
function data() {
  if (memoAt === D.version) return M;
  memoAt = D.version;
  const by = (a, b) => a.order - b.order || a.name.localeCompare(b.name);
  const accounts = D.live('Accounts').sort(by), cats = D.live('Categories').sort(by);
  const entries = D.entries(), used = {}, acctUsed = {};
  for (const e of entries) { if (e.category) used[e.category] = (used[e.category] || 0) + 1; for (const l of e.legs) acctUsed[l.account] = (acctUsed[l.account] || 0) + 1; }
  // most used in the last 400 entries come first when adding
  const recent = {}; entries.slice(0, 400).forEach(e => { if (e.category) recent[e.category] = (recent[e.category] || 0) + 1; });
  // entries are newest first, so the first time an account appears is its latest use
  const lastUse = {}; entries.forEach((e, i) => { if (e.type !== 'Balancing' && !e.off) for (const l of e.legs) lastUse[l.account] ??= i; });
  return M = { accounts, cats, entries, used, acctUsed, recent, lastUse, bal: D.balances() };
}
const acct = id => db.Accounts.get(id) || { id, name: id || 'Unknown', kind: 'other', bank: '' };
const cat = id => db.Categories.get(id) || { id, name: id ? id.replace(/^(exp|inc)-/, '') : 'No category', icon: 'tag', color: '#6b7773' };
const initials = s => { const w = s.replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase(); };
const hue = s => COLORS[[...s].reduce((h, c) => h * 31 + c.charCodeAt(0) >>> 0, 7) % COLORS.length];
const picture = key => { const v = db.Settings.get('logo:' + key); return v && v.deleted !== 'Yes' && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v.value) ? v.value : ''; };
const badge = (inner, color, pic) => `<span class="badge" style="--c:${/^#[0-9a-f]{6}$/i.test(color) ? color : '#6b7773'}">${pic ? `<img src="${pic}" alt="">` : inner}</span>`;
const bankCode = b => /^[A-Z]{2,4}$/.test(b.aka || '') ? `<span style="font-size:13px">${b.aka}</span>` : esc(initials(b.name));
const bankBadge = b => badge(bankCode(b), hue(b.id), picture(b.id));
const picKey = a => a.bank && a.bank !== 'other-bank' ? a.bank : 'account:' + a.id;
function acctBadge(a) {
  const pic = picture(picKey(a));
  if (bankById[a.bank]) return a.bank === 'other-bank' ? badge(esc(initials(a.name)), hue(a.id), pic) : badge(bankCode(bankById[a.bank]), hue(a.bank), pic);
  return badge(a.kind === 'person' ? esc(initials(a.name)) : icon((AKIND[a.kind] || AKIND.other)[1]), hue(a.id), pic);
}
const catBadge = c => badge(icon(c.icon), c.color);

/* ---------- pieces ---------- */
const btn = (act, inner, cls = '', arg = '') => `<button type="button" class="${cls}" data-act="${act}" data-arg="${esc(arg)}">${inner}</button>`;
const round = (act, ic, label, arg = '') => `<button type="button" class="round" data-act="${act}" data-arg="${esc(arg)}" aria-label="${label}">${icon(ic)}</button>`;
function entryRow(e) {
  const isCat = e.type === 'Expense' || e.type === 'Income', c = cat(e.category), [ic, tone] = KINDS[e.type] || KINDS.Transfer;
  const route = e.from && e.to ? `${acct(e.from).name} → ${acct(e.to).name}` : acct(e.from || e.to).name;
  const title = isCat ? c.name : e.type === 'Balancing' ? 'Balance correction' : e.type;
  const sign = isCat ? (e.from ? '−' : '+') : e.legs.length === 1 ? (e.from ? '−' : '+') : '';
  return btn('entry', `${isCat ? catBadge(c) : badge(icon(ic), tone === 'out' ? '#bf3327' : tone === 'in' ? '#13744a' : '#2b5fc4')}
    <div><strong class="cut">${esc(title)}</strong><span class="soft sm cut" style="display:block">${esc(route)}${e.desc ? ' · ' + esc(e.desc) : ''}${e.off ? ' · Not counted' : ''}</span></div>
    <b class="${isCat ? tone : ''}">${sign}${num(e.amount)}</b>`, 'row' + (e.off ? ' off' : ''), e.key);
}
const acctRow = (a, act = 'account') => { const b = data().bal[a.id] || 0; return btn(act, `${acctBadge(a)}<div><strong class="cut">${esc(a.name)}</strong><span class="soft sm cut" style="display:block">${esc(BANKED.has(a.kind) && bankById[a.bank] && a.bank !== 'other-bank' ? bankById[a.bank].name : (AKIND[a.kind] || AKIND.other)[0])}${a.hidden === 'Yes' ? ' · Hidden' : ''}</span></div><b class="${b < 0 ? 'out' : ''}">${b < 0 ? '−' : ''}${num(Math.abs(b))}</b>`, 'row', a.id); };
// Each area of the home screen shows at most 8, the most recently used first; See all has the rest
const AREA = 8;
const seeAll = list => btn('accounts', list.length > AREA ? `See all ${list.length}` : 'See all', 'link');
const bankGrid = (list, bal) => `<div class="card banks"><div class="sec"><h2>Banks and cash</h2>${seeAll(list)}</div>${list.length ? `<div class="bgrid" style="--n:${Math.min(list.length, 4)}">${list.slice(0, AREA).map(a => { const b = bal[a.id] || 0; return btn('account', `${acctBadge(a)}<span>${esc(a.name)}</span><b class="${b < 0 ? 'out' : ''}">${b < 0 ? '−' : ''}${num(Math.abs(b))}</b>`, '', a.id); }).join('')}</div>` : `<p class="soft" style="padding:0 10px 14px">No bank or cash accounts yet.</p>`}</div>`;
const syncPill = () => {
  const s = D.status, n = D.pending();
  const [ic, text] = { syncing: ['refresh-cw', 'Syncing'], ready: n ? ['cloud', `${n} waiting`] : ['cloud', 'Synced'], offline: ['cloud-off', n ? `Offline · ${n} waiting` : 'Offline'], error: ['cloud-alert', 'Sync problem'], local: ['smartphone', 'On this phone'] }[s.state];
  return btn(s.state === 'ready' || s.state === 'offline' ? 'sync' : 'open-sync', icon(ic) + text, 'pill' + (s.state === 'syncing' ? ' spin' : ''));
};

/* ---------- tabs ---------- */
let tab = 'home';
const filter = { q: '', type: '', account: '', category: '', month: '' };
let shown = 60, repMonth = D.isoDay().slice(0, 7), repKind = 'Expense', repAll = false;
const share = (v, total) => { const p = total ? v / total * 100 : 0; return p && p < 1 ? 'under 1%' : Math.round(p) + '%'; };

const TABS = {
  home() {
    const { accounts, bal, entries, lastUse } = data();
    const vals = accounts.map(a => bal[a.id] || 0), have = vals.filter(v => v > 0).reduce((a, b) => a + b, 0), owe = vals.filter(v => v < 0).reduce((a, b) => a + b, 0);
    const at = a => lastUse[a.id] ?? Infinity;
    const vis = accounts.filter(a => a.hidden !== 'Yes').sort((a, b) => at(a) === at(b) ? 0 : at(a) - at(b)), group = (name, list) => list.length ? `<div class="sec"><h2>${name}</h2>${seeAll(list)}</div><div class="card">${list.slice(0, AREA).map(a => acctRow(a)).join('')}</div>` : '';
    return `<div class="hero"><div class="wrap"><div class="bar"><h1>Kharchay</h1>${syncPill()}</div>
      <div class="bar"><div><span class="sm">Everything together</span><div class="net">${cash(have + owe).replace('Rs ', '<small>Rs</small>')}</div></div>${round('hide', prefs.hide ? 'eye-off' : 'eye', prefs.hide ? 'Show amounts' : 'Hide amounts')}</div>
      <div class="split"><div><span>You have</span><b>${num(have)}</b></div><div><span>You owe</span><b>${num(-owe)}</b></div></div></div></div>
      <div class="wrap">${bankGrid(vis.filter(a => !PEOPLE.has(a.kind) && a.kind !== 'other'), bal)}
      <div class="sec"><h2>New entry</h2></div><div class="tiles">${ENTRY.map(k => btn('add', `<i class="${KINDS[k][1]}">${icon(KINDS[k][0])}</i>${k}`, '', k)).join('')}</div>
      ${group('People, committees and loans', vis.filter(a => PEOPLE.has(a.kind) || a.kind === 'other'))}
      <div class="sec"><h2>Latest entries</h2>${btn('tab', 'See all', 'link', 'activity')}</div>
      ${entries.length ? `<div class="card">${entries.filter(e => e.type !== 'Balancing').slice(0, AREA).map(entryRow).join('')}</div>` : `<div class="card empty">${icon('list')}<p>No entries yet. Tap a button above to add your first one.</p></div>`}</div>`;
  },
  activity() {
    return `<div class="top"><h1>Entries</h1></div><div class="wrap"><label class="lab" for="q" style="margin-top:4px">Search</label><input class="field" id="q" type="search" placeholder="Note, category, account or amount" value="${esc(filter.q)}" data-in="search" autocomplete="off">
      <div class="scroll" style="margin-top:8px">${chip('f-month', filter.month ? monthName(filter.month) : 'Any month', filter.month)}${chip('f-type', filter.type || 'Any type', filter.type)}${chip('f-account', filter.account ? acct(filter.account).name : 'Any account', filter.account)}${chip('f-category', filter.category ? cat(filter.category).name : 'Any category', filter.category)}${Object.values(filter).some(Boolean) ? btn('f-clear', icon('x') + 'Clear', 'chip') : ''}</div><div id="list">${listHtml()}</div></div>`;
  },
  reports() {
    const { entries } = data(), sum = {}, inc = {}, exp = {}, count = {}, list = entries.filter(e => !e.off && (e.type === 'Expense' || e.type === 'Income'));
    const key = e => e.date.slice(0, repAll ? 4 : 7), here = repAll ? null : repMonth;
    let first = '', last = '', i = 0, x = 0;
    for (const e of list) {
      const k = key(e), t = e.type === 'Expense' ? exp : inc; t[k] = (t[k] || 0) + e.amount;
      if (here && k !== here) continue;
      if (e.type === 'Expense') x += e.amount; else i += e.amount;
      if (!last) last = e.date; first = e.date;
      if (e.type === repKind) { sum[e.category] = (sum[e.category] || 0) + e.amount; count[e.category] = (count[e.category] || 0) + 1; }
    }
    const bars = repAll ? (first ? Array.from({ length: +last.slice(0, 4) - +first.slice(0, 4) + 1 }, (_, n) => String(+first.slice(0, 4) + n)) : [])
      : Array.from({ length: 12 }, (_, n) => D.isoDay(new Date(+repMonth.slice(0, 4), +repMonth.slice(5) - 12 + n, 1)).slice(0, 7));
    const top = Math.max(1, ...bars.flatMap(k => [inc[k] || 0, exp[k] || 0])), cats = Object.entries(sum).sort((a, b) => b[1] - a[1]), total = repKind === 'Expense' ? x : i, big = cats[0]?.[1] || 1;
    const bar = k => { const label = `${repAll ? k : monthName(k)}: in ${num(inc[k] || 0)}, out ${num(exp[k] || 0)}`, h = v => `height:${(v || 0) / top * 100}%${repAll ? ';max-width:16px' : ''}`; return `<button type="button" data-act="${repAll ? 'rep-year' : 'rep-month'}" data-arg="${k}" class="${k === here ? 'on' : ''}" aria-label="${label}"><span><i style="${h(inc[k])};background:var(--in)"></i><i style="${h(exp[k])};background:var(--out)"></i></span>${repAll ? k : monthName(k, false).slice(0, 1)}</button>`; };
    return `<div class="top"><h1>Reports</h1></div><div class="wrap"><div class="scroll">${btn('rep-all', 'Month', 'chip' + (repAll ? '' : ' on'), '')}${btn('rep-all', 'All time', 'chip' + (repAll ? ' on' : ''), '1')}</div>
      <div class="step" style="margin-top:8px">${repAll ? `<b style="width:100%;text-align:center;line-height:44px">${first ? `${monthName(first)} to ${monthName(last)}` : 'No entries yet'}</b>` : `${round('rep-step', 'chevron-left', 'Previous month', '-1')}<b>${monthName(repMonth)}</b>${round('rep-step', 'chevron-right', 'Next month', '1')}`}</div>
      <div class="figs"><div><span class="soft sm">${repAll ? 'Total in' : 'Money in'}</span><b class="in">${num(i)}</b></div><div><span class="soft sm">${repAll ? 'Total out' : 'Money out'}</span><b class="out">${num(x)}</b></div></div>
      <p class="soft sm" style="margin:10px 4px 14px">${i >= x ? `${cash(i - x)} more came in than went out.` : `${cash(x - i)} more went out than came in.`} Transfers and balance corrections are not included.</p>
      ${bars.length ? `<div class="card"><div class="months" style="grid-template-columns:repeat(${bars.length},minmax(0,1fr))">${bars.map(bar).join('')}</div><div class="key"><span><i style="background:var(--in)"></i>Money in</span><span><i style="background:var(--out)"></i>Money out</span></div></div>` : ''}
      <div class="sec"><h2>${repAll ? 'All time by category' : 'By category'}</h2></div><div class="scroll">${['Expense', 'Income'].map(k => btn('rep-kind', k === 'Expense' ? 'Money out' : 'Money in', 'chip' + (repKind === k ? ' on' : ''), k)).join('')}</div>
      <div class="card" style="margin-top:8px">${cats.length ? cats.map(([id, v]) => btn('rep-cat', `${catBadge(cat(id))}<div><strong class="cut">${esc(cat(id).name)}</strong><span class="soft sm">${nf.format(count[id])} ${count[id] === 1 ? 'entry' : 'entries'}</span><div class="meter"><i style="width:${v / big * 100}%"></i></div></div><b>${num(v)}<br><span class="soft sm">${share(v, total)}</span></b>`, 'row', id)).join('') : `<div class="empty">${repAll ? 'Nothing recorded yet.' : 'Nothing recorded for this month.'}</div>`}</div></div>`;
  },
  more() {
    const item = (act, ic, name, sub, arg) => btn(act, `${badge(icon(ic), '#6b7773')}<div><strong>${name}</strong><span class="soft sm">${sub}</span></div>${icon('chevron-right', 'soft')}`, 'row', arg);
    const { accounts, cats } = data();
    return `<div class="top"><h1>More</h1></div><div class="wrap"><div class="card">${item('accounts', 'wallet', 'Accounts', `${accounts.length} accounts, people and loans`)}${item('cats', 'tag', 'Categories', `${cats.length} categories`)}${item('goals', 'target', 'Goals', 'Saving targets')}</div>
      <div class="card" style="margin-top:14px">${item('themes', 'palette', 'Theme', `${MODES[prefs.mode][0]}, ${ACCENTS[prefs.accent][0]}`)}${item('open-sync', 'cloud', 'Google Sheet and sync', esc(D.status.message || { local: 'Saved on this phone only', ready: 'Connected', syncing: 'Syncing', offline: 'Offline', error: 'Needs attention' }[D.status.state]))}${item('csv', 'download', 'Download a copy', 'All entries as a CSV file')}</div></div>`;
  },
};
const chip = (act, text, on) => btn(act, `<span class="cut">${esc(text)}</span>${icon('chevron-down')}`, 'chip' + (on ? ' on' : ''));
function found(f = filter) {
  // every word must appear, in any order; "gearoil" also finds "gear oil"
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean), tight = words.join(''), qn = tight.replace(/,/g, '');
  const text = e => `${e.desc} ${e.note} ${e.category ? cat(e.category).name : e.type} ${e.from ? acct(e.from).name : ''} ${e.to ? acct(e.to).name : ''}`.toLowerCase();
  const hit = e => { const t = text(e); return words.every(w => t.includes(w)) || (tight.length > 3 && t.replace(/\s+/g, '').includes(tight)) || String(e.amount).startsWith(qn); };
  return data().entries.filter(e => (!f.type || e.type === f.type) && (!f.category || e.category === f.category) && (!f.month || e.date.startsWith(f.month)) && (!f.account || e.from === f.account || e.to === f.account) && (!tight || hit(e)));
}
function grouped(list, n) {
  let out = '', day = '';
  for (const e of list.slice(0, n)) { if (e.date !== day) { out += (day ? '</div>' : '') + `<div class="day"><span>${dayName(e.date)}</span></div><div class="card">`; day = e.date; } out += entryRow(e); }
  return out + (day ? '</div>' : '') + (list.length > n ? btn('more-rows', 'Show more', 'btn alt wide" style="margin-top:14px') : '');
}
function listHtml() {
  const l = found(), a = filter.account;
  let i = 0, o = 0; for (const e of l) if (!e.off) { if (a) { if (e.to === a) i += e.amount; else o += e.amount; } else if (e.type === 'Income') i += e.amount; else if (e.type === 'Expense') o += e.amount; }
  const on = filter.month || filter.type || filter.account || filter.category;
  const wide = on && filter.q.trim() ? found({ q: filter.q }).length - l.length : 0;
  const more = wide > 0 ? `<div class="notice"><p>${wide} more ${wide === 1 ? 'match is' : 'matches are'} hidden by your filters.</p>${btn('f-widen', 'Show all', 'link')}</div>` : '';
  return more + (l.length ? `<p class="soft sm" style="margin:12px 4px 0">${nf.format(l.length)} entries · in ${num(i)} · out ${num(o)}</p>` + grouped(l, shown) : `<div class="empty">${icon('search')}<p>${on ? 'No entries match these filters.' : 'No entries match. Try fewer or different words.'}</p></div>`);
}

let started = false, busy = '';
function render() {
  const main = $('#main'), nav = $('#nav');
  if (!started) { nav.hidden = true; main.innerHTML = welcome(); return; }
  const keep = main.dataset.tab === tab ? main.scrollTop : 0, typing = document.activeElement?.id === 'q';
  if (typing) { $('#list').innerHTML = listHtml(); } else { main.innerHTML = TABS[tab](); main.dataset.tab = tab; main.scrollTop = keep; }
  nav.hidden = false;
  const n = (t, ic, label) => `<button type="button" data-act="tab" data-arg="${t}" class="${tab === t ? 'on' : ''}" ${tab === t ? 'aria-current="page"' : ''}>${icon(ic)}${label}</button>`;
  nav.innerHTML = `<div>${n('home', 'house', 'Home')}${n('activity', 'list', 'Entries')}<button type="button" class="add" data-act="add" data-arg="Expense" aria-label="Add an entry">${icon('plus')}</button>${n('reports', 'chart-pie', 'Reports')}${n('more', 'menu', 'More')}</div>`;
  const p = stack.at(-1); if (p && p.live) draw(p);
}

/* ---------- screens on top of the tabs; the phone's Back button closes them ---------- */
const stack = [];
let closing = null;
function open(page) {
  page.el = document.createElement('section'); page.el.className = page.dialog ? 'scrim' : 'page';
  if (page.dialog) { page.el.setAttribute('role', 'dialog'); page.el.setAttribute('aria-modal', 'true'); }
  $('#pages').append(page.el); stack.push(page);
  history.pushState({ n: stack.length }, '');
  draw(page); page.ready?.();
}
function draw(p) {
  const y = $('.body', p.el)?.scrollTop || 0, id = p.el.contains(document.activeElement) && document.activeElement.id;
  p.el.innerHTML = p.dialog ? `<div class="dialog">${p.html()}</div>` : `<header>${round('close', 'chevron-left', 'Back')}<h1 class="cut">${esc(p.title())}</h1>${p.tools?.() || ''}</header><div class="body"><div class="wrap">${p.html()}</div></div>${p.foot ? `<footer>${p.foot()}</footer>` : ''}`;
  const b = $('.body', p.el); if (b) b.scrollTop = y;
  for (const on of p.el.querySelectorAll('.scroll > .on')) on.parentElement.scrollLeft = on.offsetLeft - on.parentElement.offsetLeft - 60;
  if (id) $('#' + CSS.escape(id), p.el)?.focus();
}
const redraw = () => stack.length && draw(stack.at(-1));
function close(n = 1) { n = Math.min(n, stack.length); return n ? new Promise(ok => { closing = ok; history.go(-n); }) : Promise.resolve(); }
addEventListener('popstate', e => {
  const n = e.state?.n || 0;
  while (stack.length > n) { const p = stack.pop(); p.el.remove(); p.gone?.(); }
  const done = closing; closing = null; done?.();
  render(); if (stack.length) redraw();
});
function ask(title, text, yes, tone = '') {
  return new Promise(ok => { let r = false; open({ dialog: 1, html: () => `<h2>${esc(title)}</h2><p class="soft">${esc(text)}</p><div class="stack">${btn('yes', esc(yes), 'btn ' + tone)}${btn('close', 'Cancel', 'btn alt')}</div>`, acts: { async yes() { r = true; await close(); } }, gone: () => setTimeout(() => ok(r)) }); });
}
let toastTimer;
function toast(text, label, fn) {
  $('#toast').innerHTML = `<div><span>${esc(text)}</span>${label ? `<button type="button">${esc(label)}</button>` : ''}</div>`;
  if (label) $('#toast button').onclick = () => { $('#toast').innerHTML = ''; fn(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, label ? 6000 : 3500);
}

/** A list to pick from. items: () => [{id, name, sub, badge, find}] */
function pick(title, items, opt = {}) {
  return new Promise(ok => {
    let val, q = '';
    const rows = () => { const k = q.toLowerCase(), l = items().filter(i => !k || (i.name + ' ' + (i.find || '')).toLowerCase().includes(k)); let g; return l.length ? l.map(i => (i.group && i.group !== g ? `<div class="day">${esc(g = i.group)}</div>` : '') + btn('pick', `${i.badge || ''}<div><strong>${esc(i.name)}</strong>${i.sub ? `<span class="soft sm">${esc(i.sub)}</span>` : ''}</div>${i.on ? icon('check', 'move') : ''}`, 'row card" style="border:0;margin-bottom:6px', i.id)).join('') : '<div class="empty">Nothing matches.</div>'; };
    open({
      title: () => title, html: () => `${opt.search ? `<label class="lab" for="pq" style="margin-top:0">Search</label><input id="pq" class="field" type="search" autocomplete="off" value="${esc(q)}" data-in="pq">` : ''}${opt.add ? btn('new', icon('plus') + opt.add[0], 'link') : ''}<div id="prow" style="margin-top:8px">${rows()}</div>`,
      inputs: { pq(v) { q = v; $('#prow').innerHTML = rows(); } },
      acts: { async pick(id) { val = id; await close(); }, async new() { const id = await opt.add[1](); if (id) { val = id; await close(); } else redraw(); } },
      gone: () => setTimeout(() => ok(val)),
    });
  });
}
const acctItems = (on, want = () => true) => () => {
  const all = data().accounts.filter(a => a.hidden !== 'Yes' && want(a));
  return [['Cash and banks', a => !PEOPLE.has(a.kind) && a.kind !== 'other'], ['People, committees and loans', a => PEOPLE.has(a.kind)], ['Other', a => a.kind === 'other']].flatMap(([group, f]) => all.filter(f).map(a => ({ id: a.id, name: a.name, group, badge: acctBadge(a), sub: 'Rs ' + (data().bal[a.id] < 0 ? '−' : '') + num(Math.abs(data().bal[a.id] || 0)), on: a.id === on })));
};
const pickAcct = (title, on, want) => pick(title, acctItems(on, want), { search: true, add: ['Add an account or person', () => editAccount()] });
const pickCat = (kind, on) => pick('Category', () => data().cats.filter(c => c.kind === kind && c.hidden !== 'Yes').map(c => ({ id: c.id, name: c.name, badge: catBadge(c), on: c.id === on })), { search: true, add: ['Add a category', () => editCategory(null, kind)] });

/* ---------- add or edit an entry ---------- */
const amountText = n => n ? nf.format(n) : '';
const readAmount = s => { const v = Math.round(Number(String(s).replace(/[,\s]/g, '')) * 100) / 100; return v > 0 && v < 1e12 ? v : 0; };
function sidesOf(type) { return { needFrom: type !== 'Income', needTo: type !== 'Expense' }; }
function defaults(d) {
  const { entries } = data(), ok = id => id && db.Accounts.get(id) && db.Accounts.get(id).hidden !== 'Yes' && db.Accounts.get(id).deleted !== 'Yes' ? id : '';
  const last = entries.find(e => e.type === d.type && (d.type === 'Expense' ? ok(e.from) : d.type === 'Income' ? ok(e.to) : ok(e.from) && ok(e.to)));
  const { needFrom, needTo } = sidesOf(d.type), misc = ok('miscellaneous-people'), money = ok('cash') || data().accounts.find(a => a.hidden !== 'Yes' && !PEOPLE.has(a.kind))?.id || '';
  d.from = needFrom ? (FROM_PERSON.has(d.type) ? misc || ok(last?.from) : ok(last?.from) || (d.type === 'ATM' ? '' : money)) : '';
  d.to = needTo ? (TO_PERSON.has(d.type) ? misc || ok(last?.to) : d.type === 'ATM' ? ok('cash') : ok(last?.to) || (d.type === 'Transfer' ? '' : money)) : '';
  d.category = '';
  return d;
}
function entryForm(type, e, preset) {
  const d = e ? { type: e.type, amount: amountText(e.amount), from: e.from || '', to: e.to || '', category: e.category, date: e.date, desc: e.desc } : defaults({ type, amount: '', date: D.isoDay(), desc: '' });
  if (preset) d[TO_PERSON.has(type) || type === 'Income' ? (PEOPLE.has(acct(preset).kind) || type === 'Income' ? 'to' : 'from') : FROM_PERSON.has(type) && !PEOPLE.has(acct(preset).kind) ? 'to' : 'from'] = preset;
  let err = '', saving = false;
  const isCat = () => d.type === 'Expense' || d.type === 'Income';
  const isMisc = () => [d.from, d.to].includes('miscellaneous-people');
  const side = (which, label) => { const a = d[which] && acct(d[which]); return btn('side', `<small>${label}</small>${a ? `${acctBadge(a)}<strong>${esc(a.name)}</strong>` : `${badge(icon('plus'), '#6b7773')}<strong>Choose</strong>`}`, 'side', which); };
  const catGrid = () => {
    const { cats, recent, used } = data(), l = cats.filter(c => c.kind === d.type && c.hidden !== 'Yes').sort((a, b) => (recent[b.id] || 0) - (recent[a.id] || 0) || (used[b.id] || 0) - (used[a.id] || 0));
    const top = l.slice(0, 7); if (d.category && !top.some(c => c.id === d.category)) top[6] = cat(d.category);
    return `<div class="cats">${top.map(c => btn('cat', catBadge(c) + `<span>${esc(c.name).replace('/', '/<wbr>')}</span>`, c.id === d.category ? 'on' : '', c.id)).join('')}${btn('cat-all', badge(icon('ellipsis'), '#6b7773') + '<span>All</span>')}</div>`;
  };
  const ideas = () => { const s = new Set(); for (const x of data().entries) { if (x.type === d.type && x.desc && (!d.category || x.category === d.category) && x.desc.length < 40) s.add(x.desc); if (s.size > 5) break; } return [...s].map(t => btn('idea', esc(t), 'chip', t)).join(''); };
  async function commit(more) {
    const amount = readAmount(d.amount), { needFrom, needTo } = sidesOf(d.type);
    err = !amount ? 'Enter an amount.' : isCat() && !d.category ? 'Choose a category.' : needFrom && !d.from ? 'Choose where the money comes from.' : needTo && !d.to ? 'Choose where the money goes.' : d.from && d.from === d.to ? 'Choose two different accounts.' : !/^\d{4}-\d\d-\d\d$/.test(d.date) ? 'Choose a date.' : '';
    if (err || saving) { redraw(); $('.err')?.scrollIntoView({ block: 'center' }); return; }
    saving = true;
    try { await D.saveEntry({ ...d, amount, category: isCat() ? d.category : '' }, e?.legs); } catch (x) { err = x.message; saving = false; return redraw(); }
    saving = false;
    if (more) { d.amount = ''; d.desc = ''; redraw(); toast(`${d.type} saved`); $('#amt').focus(); } else { await close(e ? 2 : 1); toast(e ? 'Changes saved' : `${d.type} of Rs ${nf.format(amount)} saved`); }
  }
  open({
    title: () => e ? 'Edit entry' : 'New entry',
    html: () => `<div class="scroll">${ENTRY.map(k => btn('kind', icon(KINDS[k][0]) + k, 'chip' + (k === d.type ? ' on' : ''), k)).join('')}</div>
      <div class="amount ${KINDS[d.type][1]}"><span>Rs</span><input id="amt" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Amount in rupees" value="${esc(d.amount)}" data-in="amount"></div>
      ${HINT[d.type] ? `<p class="soft sm" style="text-align:center;margin-bottom:12px">${HINT[d.type]}</p>` : ''}
      ${isCat() ? `<span class="lab" style="margin-top:4px">Category</span>${catGrid()}<span class="lab">${d.type === 'Expense' ? 'Paid from' : 'Received in'}</span><div class="card">${(id => id ? btn('side', `${acctBadge(acct(id))}<div><strong>${esc(acct(id).name)}</strong></div>${icon('chevron-down', 'soft')}`, 'row', d.type === 'Expense' ? 'from' : 'to') : btn('side', `${badge(icon('plus'), '#6b7773')}<div><strong>Choose an account</strong></div>`, 'row', d.type === 'Expense' ? 'from' : 'to'))(d.type === 'Expense' ? d.from : d.to)}</div>`
        : `<div class="sides">${side('from', 'From')}<button type="button" class="round soft" data-act="swap" aria-label="Swap the two accounts" ${d.type === 'Transfer' ? '' : 'style="visibility:hidden"'}>${icon('arrow-left-right')}</button>${side('to', 'To')}</div>`}
      <label class="lab" for="desc">${isMisc() ? 'Who and what for' : 'Note'}</label><input id="desc" class="field" maxlength="300" autocomplete="off" value="${esc(d.desc)}" placeholder="${isMisc() ? 'For example: Kamran, dinner' : 'Optional'}" data-in="desc"><div class="scroll" style="margin-top:6px">${ideas()}</div>
      <label class="lab" for="date">Date</label><div class="scroll">${[['Today', 0], ['Yesterday', -1]].map(([t, n]) => btn('day', t, 'chip' + (d.date === shiftDay(n) ? ' on' : ''), shiftDay(n))).join('')}<input id="date" type="date" class="field" style="min-height:44px;width:auto;flex:1" value="${esc(d.date)}" data-in="date"></div>
      ${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}`,
    foot: () => e ? btn('save', 'Save changes', 'btn') : btn('save-more', 'Save, add another', 'btn alt') + btn('save', 'Save', 'btn'),
    inputs: {
      amount(v, el) { err = ''; $('.err')?.remove(); const end = el.selectionStart === v.length; let s = v.replace(/[^\d.]/g, ''); const [a, ...b] = s.split('.'); s = (a ? nf.format(+a.slice(0, 12)) : b.length ? '0' : '') + (b.length ? '.' + b.join('').slice(0, 2) : ''); d.amount = s; if (s !== v && end) el.value = s; },
      desc(v) { d.desc = v; }, date(v) { d.date = v; },
    },
    acts: {
      kind(k) { const was = d.type; d.type = k; err = ''; if (was !== k) { const c = d.category, keep = e && sidesOf(was).needFrom === sidesOf(k).needFrom && sidesOf(was).needTo === sidesOf(k).needTo; if (!keep) defaults(d); if (db.Categories.get(c)?.kind === k) d.category = c; } redraw(); },
      cat(id) { d.category = id; redraw(); }, async 'cat-all'() { const id = await pickCat(d.type, d.category); if (id) { d.category = id; redraw(); } },
      async side(w) {
        const person = (w === 'to' && TO_PERSON.has(d.type)) || (w === 'from' && FROM_PERSON.has(d.type)), lending = TO_PERSON.has(d.type) || FROM_PERSON.has(d.type);
        const id = await pickAcct(person ? 'Who' : w === 'from' ? 'From' : 'To', d[w], a => person ? PEOPLE.has(a.kind) || a.kind === 'other' : lending || d.type === 'ATM' ? !PEOPLE.has(a.kind) : true);
        if (id) { d[w] = id; redraw(); }
      },
      swap() { [d.from, d.to] = [d.to, d.from]; redraw(); }, day(v) { d.date = v; redraw(); }, idea(t) { d.desc = t; redraw(); },
      save: () => commit(false), 'save-more': () => commit(true),
    },
    ready: () => { if (!e) $('#amt').focus(); },
  });
}
function showEntry(key) {
  const get = () => data().entries.find(e => e.key === key || e.legs.some(l => l.id === key));
  const simple = e => e.type === 'Balancing' || (e.legs.length === 1 && e.type !== 'Expense' && e.type !== 'Income');
  open({
    live: 1, title: () => 'Entry',
    html() {
      const e = get(); if (!e) return '<div class="empty">This entry was removed.</div>';
      const line = (k, v) => v ? `<div class="row" style="min-height:52px"><span class="soft">${k}</span><div style="text-align:right;font-weight:600;overflow-wrap:anywhere">${esc(v)}</div></div>` : '';
      return `<div class="amount ${KINDS[e.type]?.[1] || ''}" style="padding-bottom:4px"><span>Rs</span><b style="font-size:42px;font-weight:750;letter-spacing:-.02em">${num(e.amount)}</b></div><p class="soft" style="text-align:center;margin-bottom:18px">${e.type === 'Balancing' ? 'Balance correction, not a real transaction' : e.type}</p>
        <div class="card">${line('Category', e.category && cat(e.category).name)}${line('From', e.from && acct(e.from).name)}${line('To', e.to && acct(e.to).name)}${line('Date', dayName(e.date))}${line('Note', e.desc)}${line('Remark', e.note)}</div>
        ${simple(e) && e.type !== 'Balancing' ? '<p class="soft sm" style="margin:12px 4px">Only one side of this entry was in your old records.</p>' : ''}
        <div class="card" style="margin-top:14px">${btn('count', `<div><strong>Count in balances</strong><span class="soft sm">${e.off ? 'Kept in your records but ignored in totals' : 'Included in totals'}</span></div><span class="toggle"><i></i></span>`, 'row' + (e.off ? '' : ' on'))}</div>`;
    },
    foot() { const e = get(); return e ? btn('del', icon('trash-2') + 'Delete', 'btn alt') + (simple(e) ? '' : btn('edit', icon('pencil') + 'Edit', 'btn')) : ''; },
    acts: {
      edit() { entryForm(null, get()); },
      count() { const e = get(); D.save(e.legs.map(l => ['Transactions', { ...l, counted: e.off ? 'Yes' : 'No' }])); },
      async del() { const legs = get().legs; await D.save(legs.map(l => ['Transactions', { ...l, deleted: 'Yes' }])); await close(); toast('Entry deleted', 'Undo', () => D.save(legs.map(l => ['Transactions', l]))); },
    },
  });
}

/* ---------- accounts ---------- */
const orderNext = t => Math.max(-1, ...[...db[t].values()].map(r => r.order)) + 1;
const toggleRow = (act, name, sub, on) => btn(act, `<div><strong>${name}</strong><span class="soft sm">${sub}</span></div><span class="toggle"><i></i></span>`, 'row card' + (on ? ' on' : ''));
function editAccount(a) {
  return new Promise(ok => {
    const r = a ? { ...a } : { id: '', name: '', kind: 'bank', bank: '', hidden: '', order: orderNext('Accounts'), deleted: '' }; let open0 = '', owe = false, err = '', out;
    open({
      live: 0, title: () => a ? 'Edit account' : 'New account',
      html: () => `<div style="display:flex;gap:14px;align-items:center">${acctBadge(r.name ? r : { ...r, name: '?' })}<div class="scroll" style="margin:0;padding:4px 0">${btn('pic', icon('image') + 'Choose picture', 'chip')}${picture(picKey(r)) ? btn('nopic', icon('x') + 'Remove', 'chip') : ''}</div></div>
        <span class="lab">Kind</span><div class="scroll">${Object.entries(AKIND).map(([k, [n, i]]) => btn('kind', icon(i) + n, 'chip' + (k === r.kind ? ' on' : ''), k)).join('')}</div>
        ${BANKED.has(r.kind) ? `<span class="lab">Bank or wallet</span><div class="card">${btn('bank', `${bankById[r.bank] ? bankBadge(bankById[r.bank]) : badge(icon('landmark'), '#6b7773')}<div><strong>${esc(bankById[r.bank]?.name || 'Choose from the list')}</strong></div>${icon('chevron-down', 'soft')}`, 'row')}</div>` : ''}
        <label class="lab" for="aname">Name</label><input id="aname" class="field" maxlength="60" autocomplete="off" value="${esc(r.name)}" data-in="name">
        ${a ? '' : `<label class="lab" for="aopen">Balance today, in rupees</label><input id="aopen" class="field" inputmode="decimal" placeholder="0" value="${esc(open0)}" data-in="open"><div style="margin-top:8px">${toggleRow('owe', 'I owe this amount', 'Turn on for money you owe', owe)}</div>`}
        ${a ? `<div style="margin-top:16px">${toggleRow('hide', 'Hide this account', 'Keeps its history, removes it from lists', r.hidden === 'Yes')}</div>` : ''}${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}`,
      foot: () => btn('save', a ? 'Save changes' : 'Add account', 'btn'),
      inputs: { name(v) { r.name = v; }, open(v) { open0 = v; } },
      acts: {
        kind(k) { r.kind = k; if (!BANKED.has(k)) r.bank = ''; redraw(); }, hide() { r.hidden = r.hidden === 'Yes' ? '' : 'Yes'; redraw(); }, owe() { owe = !owe; redraw(); },
        async bank() { const id = await pickBank(r.bank, r.kind); if (id) { const was = bankById[r.bank]?.name; r.bank = id; if ((!r.name || r.name === was) && id !== 'other-bank') r.name = bankById[id].name; redraw(); } },
        async pic() { if (!r.id) r.id = D.uid(); const v = await cropPicture(); if (v) { await D.save([['Settings', { id: 'logo:' + picKey(r), value: v, deleted: '' }]]); redraw(); } },
        async nopic() { await D.save([['Settings', { ...db.Settings.get('logo:' + picKey(r)), value: '', deleted: 'Yes' }]]); redraw(); },
        async save() {
          r.name = r.name.trim(); const o = open0.trim() ? readAmount(open0) : 0;
          err = !r.name ? 'Enter a name.' : D.live('Accounts').some(x => x.id !== r.id && x.name.toLowerCase() === r.name.toLowerCase()) ? 'You already have an account with this name.' : open0.trim() && !o && !/^0*$/.test(open0.trim()) ? 'Enter the balance as a number.' : '';
          if (err) return redraw();
          if (!r.id) r.id = D.uid();
          const list = [['Accounts', r]]; if (o) list.push(correction(r.id, owe ? -o : o, 'Opening balance'));
          await D.save(list); out = r.id; await close(); toast(a ? 'Account saved' : `${r.name} added`);
        },
      },
      gone: () => setTimeout(() => ok(out)),
    });
  });
}
const correction = (account, amount, desc) => ['Transactions', { id: D.uid(), date: D.isoDay(), type: 'Balancing', account, amount, category: '', desc, pair: '', counted: 'Yes', note: '', recorded: new Date().toISOString().slice(0, 19), deleted: '' }];
const GROUPS = { bank: 'Banks', wallet: 'Mobile wallets', micro: 'Microfinance banks' };
const pickBank = (on, kind) => pick('Bank or wallet', () => (kind === 'wallet' ? ['wallet', 'micro', 'bank'] : ['bank', 'micro', 'wallet']).flatMap(g => BANKS.filter(b => b.group === g).map(b => ({ id: b.id, name: b.name, sub: b.aka?.startsWith('formerly') ? b.aka : '', find: b.aka, group: GROUPS[g], badge: bankBadge(b), on: b.id === on }))), { search: true });
function showAccount(id) {
  let n = 40;
  open({
    live: 1, title: () => acct(id).name, tools: () => round('edit', 'pencil', 'Edit account'),
    html() {
      const a = acct(id), b = data().bal[id] || 0, l = data().entries.filter(e => e.from === id || e.to === id);
      const say = PEOPLE.has(a.kind) && b ? (b > 0 ? (a.kind === 'person' ? 'They owe you' : 'In your favour') : 'You owe') : 'Balance';
      return `<div class="card" style="padding:18px;display:flex;gap:14px;align-items:center">${acctBadge(a)}<div><span class="soft sm">${say}</span><b style="display:block;font-size:28px;font-weight:750" class="${b < 0 ? 'out' : ''}">Rs ${say === 'Balance' && b < 0 ? '−' : ''}${num(Math.abs(b))}</b></div></div>
        <div class="scroll" style="margin-top:10px">${btn('fix', icon('scale') + 'Correct balance', 'chip')}${(PEOPLE.has(a.kind) ? ['Lend', 'Borrow', 'Pay', 'Receive'] : ['Expense', 'Income', 'Transfer']).map(k => btn('add', icon(KINDS[k][0]) + k, 'chip', k)).join('')}</div>
        ${l.length ? grouped(l, n) : '<div class="empty">No entries for this account yet.</div>'}`;
    },
    acts: {
      edit() { editAccount(acct(id)); }, 'more-rows'() { n += 100; redraw(); },
      add(k) { entryForm(k, null, id); },
      fix() { fixBalance(id); },
    },
  });
}
function fixBalance(id) {
  let v = '', owe = (data().bal[id] || 0) < 0, err = '';
  open({
    title: () => 'Correct balance',
    html: () => `<p>Enter what ${esc(acct(id).name)} really holds now. The app adds one entry, marked as a correction, to cover the difference.</p><p class="soft" style="margin-top:10px">In the app now: ${cash(data().bal[id] || 0)}</p><label class="lab" for="fixv">Real balance, in rupees</label><input id="fixv" class="field" inputmode="decimal" autocomplete="off" value="${esc(v)}" data-in="v"><div style="margin-top:8px">${toggleRow('owe', 'I owe this amount', 'Turn on for money you owe', owe)}</div>${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}`,
    foot: () => btn('save', 'Correct balance', 'btn'), inputs: { v(x) { v = x; } }, ready: () => $('#fixv').focus(),
    acts: {
      owe() { owe = !owe; redraw(); },
      async save() { const zero = /^0+(\.0*)?$/.test(v.trim()), x = readAmount(v); if (!x && !zero) { err = 'Enter the balance as a number.'; return redraw(); } const gap = Math.round(((owe ? -x : x) - (data().bal[id] || 0)) * 100) / 100; if (gap) await D.save([correction(id, gap, 'Balance corrected')]); await close(); toast(gap ? 'Balance corrected' : 'The balance already matches'); },
    },
  });
}
function showAccounts() {
  open({
    live: 1, title: () => 'Accounts', tools: () => round('new', 'plus', 'Add account'),
    html() { const { accounts } = data(), g = (name, f) => { const l = accounts.filter(f); return l.length ? `<div class="day">${name}</div><div class="card">${l.map(a => acctRow(a)).join('')}</div>` : ''; }, v = a => a.hidden !== 'Yes'; return g('Cash, banks and savings', a => v(a) && !PEOPLE.has(a.kind) && a.kind !== 'other') + g('People, committees and loans', a => v(a) && PEOPLE.has(a.kind)) + g('Other', a => v(a) && a.kind === 'other') + g('Hidden', a => !v(a)); },
    foot: () => btn('new', icon('plus') + 'Add account', 'btn'), acts: { new() { editAccount(); } },
  });
}

/* ---------- pictures ---------- */
function cropPicture() {
  return new Promise(ok => {
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.oncancel = () => ok();
    f.onchange = () => {
      const url = URL.createObjectURL(f.files[0]), img = new Image();
      img.onerror = () => { URL.revokeObjectURL(url); toast('That picture could not be opened'); ok(); };
      img.onload = () => {
        // opens with the whole picture in view; it can shrink to a fifth of that, on white
        const S = 320, fit = S / Math.max(img.width, img.height), min = fit / 5, max = S / Math.min(img.width, img.height) * 60; let z, x, y, out;
        const centre = () => { z = fit; x = (S - img.width * z) / 2; y = (S - img.height * z) / 2; }; centre(); const pts = new Map();
        const paint = (c = $('.crop'), k = 1) => { const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, S * k, S * k); g.imageSmoothingQuality = 'high'; g.drawImage(img, x * k, y * k, img.width * z * k, img.height * z * k); };
        const zoom = (n, cx = S / 2, cy = S / 2) => { n = Math.min(Math.max(n, min), max); x = cx - (cx - x) * n / z; y = cy - (cy - y) * n / z; z = n; paint(); };
        open({
          title: () => 'Position the picture', html: () => `<p class="soft">Drag to move. Pinch or use the buttons to zoom. Empty space stays white.</p><canvas class="crop" width="${S}" height="${S}"></canvas><div class="scroll" style="justify-content:center">${btn('z', icon('plus') + 'Zoom in', 'chip', '1.25')}${btn('z', icon('minus') + 'Zoom out', 'chip', '.8')}${btn('fit', 'Reset', 'chip')}</div>`,
          foot: () => btn('use', 'Use picture', 'btn'),
          ready() {
            const c = $('.crop'), at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * S / r.width, (e.clientY - r.top) * S / r.height]; }; paint();
            c.onpointerdown = e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); };
            c.onpointermove = e => { const p = pts.get(e.pointerId); if (!p) return; const q = at(e), o = [...pts].find(([k]) => k !== e.pointerId)?.[1]; if (o) zoom(z * Math.hypot(q[0] - o[0], q[1] - o[1]) / (Math.hypot(p[0] - o[0], p[1] - o[1]) || 1), o[0], o[1]); else { x += q[0] - p[0]; y += q[1] - p[1]; paint(); } pts.set(e.pointerId, q); };
            c.onpointerup = c.onpointercancel = e => pts.delete(e.pointerId);
          },
          acts: { z(k) { zoom(z * k); }, fit() { centre(); paint(); }, async use() { const c = document.createElement('canvas'); c.width = c.height = 96; paint(c, 96 / S); out = c.toDataURL('image/webp', .85); if (out.length > 45000) out = c.toDataURL('image/jpeg', .7); await close(); } },
          gone: () => { URL.revokeObjectURL(url); setTimeout(() => ok(out)); },
        });
      };
      img.src = url;
    };
    f.click();
  });
}

/* ---------- categories and goals ---------- */
function showCats() {
  let kind = 'Expense';
  open({
    live: 1, title: () => 'Categories',
    html() { const l = data().cats.filter(c => c.kind === kind), row = c => btn('cat', `${catBadge(c)}<div><strong>${esc(c.name)}</strong><span class="soft sm">${data().used[c.id] || 0} entries</span></div>${icon('chevron-right', 'soft')}`, 'row' + (c.hidden === 'Yes' ? ' off' : ''), c.id); const h = l.filter(c => c.hidden === 'Yes'); return `<div class="scroll">${['Expense', 'Income'].map(k => btn('kind', k, 'chip' + (k === kind ? ' on' : ''), k)).join('')}</div><div class="card" style="margin-top:8px">${l.filter(c => c.hidden !== 'Yes').map(row).join('')}</div>${h.length ? `<div class="day">Hidden</div><div class="card">${h.map(row).join('')}</div>` : ''}`; },
    foot: () => btn('new', icon('plus') + 'Add category', 'btn'), acts: { kind(k) { kind = k; redraw(); }, cat(id) { editCategory(cat(id)); }, new() { editCategory(null, kind); } },
  });
}
function editCategory(c, kind = 'Expense') {
  return new Promise(ok => {
    const r = c ? { ...c } : { id: '', kind, name: '', icon: 'tag', color: COLORS[data().cats.length % 10], hidden: '', order: orderNext('Categories'), deleted: '' }; let err = '', out;
    open({
      title: () => c ? 'Edit category' : `New ${r.kind.toLowerCase()} category`,
      html: () => `<label class="lab" for="cname" style="margin-top:0">Name</label><div style="display:flex;gap:12px;align-items:center">${catBadge(r)}<input id="cname" class="field" maxlength="40" autocomplete="off" value="${esc(r.name)}" data-in="name"></div>
        <span class="lab">Colour</span><div class="scroll">${COLORS.map((k, i) => `<button type="button" class="round" data-act="color" data-arg="${k}" aria-label="Colour ${i + 1}" style="flex:none;border:3px solid ${k === r.color ? 'var(--ink)' : 'transparent'}"><span class="sw" style="background:${k}"></span></button>`).join('')}</div>
        <span class="lab">Icon</span><div class="icons">${PICK.map(i => `<button type="button" data-act="icon" data-arg="${i}" class="${i === r.icon ? 'on' : ''}" aria-label="${i.replace(/-/g, ' ')}">${icon(i)}</button>`).join('')}</div>
        ${c ? `<div style="margin-top:16px">${toggleRow('hide', 'Hide this category', 'Keeps its entries, removes it from lists', r.hidden === 'Yes')}</div>` : ''}${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}`,
      foot: () => (c && !data().used[c.id] ? btn('del', 'Delete', 'btn alt') : '') + btn('save', c ? 'Save changes' : 'Add category', 'btn'),
      inputs: { name(v) { r.name = v; } },
      acts: {
        color(k) { r.color = k; redraw(); }, icon(i) { r.icon = i; redraw(); }, hide() { r.hidden = r.hidden === 'Yes' ? '' : 'Yes'; redraw(); },
        async del() { await D.save([['Categories', { ...c, deleted: 'Yes' }]]); await close(); toast('Category deleted', 'Undo', () => D.save([['Categories', c]])); },
        async save() { r.name = r.name.trim(); err = !r.name ? 'Enter a name.' : D.live('Categories').some(x => x.id !== r.id && x.kind === r.kind && x.name.toLowerCase() === r.name.toLowerCase()) ? 'You already have a category with this name.' : ''; if (err) return redraw(); if (!r.id) r.id = D.uid(); await D.save([['Categories', r]]); out = r.id; await close(); toast(c ? 'Category saved' : `${r.name} added`); },
      },
      gone: () => setTimeout(() => ok(out)),
    });
  });
}
function showGoals() {
  open({
    live: 1, title: () => 'Goals',
    html() { const l = D.live('Goals').sort((a, b) => (a.closed === 'Yes') - (b.closed === 'Yes')); return l.length ? `<div class="card">${l.map(g => btn('goal', `${badge(icon('target'), hue(g.id))}<div><strong>${esc(g.name)}${g.closed === 'Yes' ? ' <span class="soft sm">Closed</span>' : ''}</strong><span class="soft sm">${num(g.saved)} of ${num(g.target)}${g.date ? ' by ' + dayName(g.date) : ''}</span><div class="meter"><i style="width:${Math.min(100, g.target ? g.saved / g.target * 100 : 0)}%"></i></div></div>`, 'row' + (g.closed === 'Yes' ? ' off' : ''), g.id)).join('')}</div>` : `<div class="empty">${icon('target')}<p>No goals yet. Add one to track what you are saving for.</p></div>`; },
    foot: () => btn('new', icon('plus') + 'Add goal', 'btn'), acts: { new() { editGoal(); }, goal(id) { editGoal(db.Goals.get(id)); } },
  });
}
function editGoal(g) {
  const r = g ? { ...g, target: amountText(g.target), saved: amountText(g.saved) } : { id: '', name: '', target: '', saved: '', date: '', closed: '', deleted: '' }; let err = '';
  const f = (k, label, type) => `<label class="lab" for="g${k}">${label}</label><input id="g${k}" class="field" ${type} autocomplete="off" value="${esc(r[k])}" data-in="${k}">`;
  open({
    title: () => g ? 'Edit goal' : 'New goal', html: () => f('name', 'Name', 'maxlength="60"') + f('target', 'Target, in rupees', 'inputmode="decimal"') + f('saved', 'Saved so far, in rupees', 'inputmode="decimal"') + f('date', 'Target date', 'type="date"') + `<div style="margin-top:16px">${toggleRow('closed', 'Closed', 'Finished or no longer needed', r.closed === 'Yes')}</div>` + (err ? `<p class="err" role="alert">${esc(err)}</p>` : ''),
    foot: () => (g ? btn('del', 'Delete', 'btn alt') : '') + btn('save', g ? 'Save changes' : 'Add goal', 'btn'), inputs: { name(v) { r.name = v; }, target(v) { r.target = v; }, saved(v) { r.saved = v; }, date(v) { r.date = v; } },
    acts: {
      closed() { r.closed = r.closed === 'Yes' ? '' : 'Yes'; redraw(); }, async del() { await D.save([['Goals', { ...g, deleted: 'Yes' }]]); await close(); toast('Goal deleted', 'Undo', () => D.save([['Goals', g]])); },
      async save() { err = !r.name.trim() ? 'Enter a name.' : !readAmount(r.target) ? 'Enter a target amount.' : ''; if (err) return redraw(); await D.save([['Goals', { ...r, id: r.id || D.uid(), name: r.name.trim(), target: readAmount(r.target), saved: readAmount(r.saved) }]]); await close(); toast('Goal saved'); },
    },
  });
}

/* ---------- theme, sync, export ---------- */
function showThemes() {
  open({
    title: () => 'Theme', html: () => `<span class="lab" style="margin-top:0">Brightness</span><div class="opts">${Object.entries(MODES).map(([k, [n, i]]) => btn('mode', icon(i) + n, prefs.mode === k ? 'on' : '', k)).join('')}</div><span class="lab">Colour</span><div class="opts">${Object.entries(ACCENTS).map(([k, [n, c]]) => btn('accent', `<span class="sw" style="background:${c}"></span>${n}`, prefs.accent === k ? 'on' : '', k)).join('')}</div>`,
    acts: { mode(k) { setPref('mode', k); redraw(); }, accent(k) { setPref('accent', k); redraw(); } },
  });
}
function showSync() {
  open({
    live: 1, title: () => 'Google Sheet and sync',
    html() {
      const s = D.status, n = D.pending();
      if (s.state === 'local') return connectHtml();
      return `<div class="card"><div class="row">${badge(icon(s.state === 'error' ? 'cloud-alert' : 'cloud'), s.state === 'error' ? '#bf3327' : '#13744a')}<div><strong>${{ syncing: 'Syncing', ready: 'Connected', offline: 'Offline', error: 'Sync problem' }[s.state]}</strong><span class="soft sm">${esc(s.message || (s.last ? 'Last synced ' + new Date(s.last).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Not synced yet'))}</span></div></div><div class="row"><div>Waiting to be sent</div><b>${n}</b></div></div>
        <div class="stack" style="margin-top:16px">${btn('sync', icon('refresh-cw') + 'Sync now', 'btn wide')}${/^https:\/\/docs\.google\.com\//.test(D.link?.sheet || '') ? `<a class="btn alt wide" style="text-decoration:none" target="_blank" rel="noopener" href="${esc(D.link.sheet)}">${icon('file-spreadsheet')}Open the Google Sheet</a>` : ''}${btn('unlink', 'Disconnect this phone', 'btn alt wide')}${btn('wipe', icon('trash-2') + 'Remove all data from this phone', 'btn alt wide')}</div>`;
    },
    acts: {
      ...connectActs(),
      async unlink() { if (await ask('Disconnect this phone?', 'Your entries stay on this phone and in the Google Sheet, but they stop syncing. To connect again you need the link and the phone key.', 'Disconnect')) { await D.disconnect(); redraw(); } },
      async wipe() { const n = D.pending(); if (await ask('Remove all data from this phone?', (n ? `${n} changes have not been sent to Google and will be lost. ` : '') + 'The Google Sheet is not changed. You can connect again to bring everything back.', 'Remove from phone', 'bad')) { await D.wipePhone(); location.reload(); } },
    },
  });
}
let connErr = '', lUrl = '', lKey = '';
function connectHtml() {
  if (busy) return `<div class="empty spin">${icon('refresh-cw')}<p>${esc(busy)}</p></div>`;
  return `<h2>Connect your Google Sheet</h2><p class="soft" style="margin-top:4px">You do this once on each phone. The README on GitHub shows where to find both.</p>
    <label class="lab" for="lurl">Web app link</label><input id="lurl" class="field" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/…/exec" value="${esc(lUrl)}" data-in="lurl">
    <label class="lab" for="lkey">Phone key</label><input id="lkey" class="field" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH-…" value="${esc(lKey)}" data-in="lkey">
    ${connErr ? `<p class="err" role="alert">${esc(connErr)}</p>` : ''}<div class="stack" style="margin-top:16px">${btn('link', 'Connect', 'btn wide')}</div>`;
}
const refresh = () => { if (stack.length) redraw(); render(); };
async function work(text, fn) { busy = text; connErr = ''; refresh(); try { await fn(); } catch (e) { connErr = e.message; } busy = ''; refresh(); }
async function begin() { started = true; await D.meta.set('started', 1); }
function connectActs() {
  return {
    link() {
      const u = lUrl.trim(), k = lKey.trim();
      connErr = !D.goodUrl(u) ? 'Paste the whole web app link. It starts with https://script.google.com and ends with /exec.' : k.replace(/[^a-z0-9]/gi, '').length !== 24 ? 'The phone key has 24 letters and numbers. In the Sheet, open Kharchay > Show phone key.' : '';
      if (connErr) return refresh();
      return work('Loading your records', async () => { await D.connect(u, k); lUrl = lKey = ''; await begin(); });
    },
    async sync() { const e = await D.sync(); toast(e ? e.message : 'Everything is synced'); },
  };
}
const welcome = () => `<div class="welcome"><div class="wrap"><img src="icon-192.png" width="64" height="64" alt="" style="border-radius:16px;border:1px solid #ffffff55"><h1>Kharchay</h1><p class="lead">Your daily money book, saved in your own Google Sheet.</p><div class="panel">${connectHtml()}</div>${busy ? '' : `<div style="text-align:center;margin-top:16px">${btn('local', 'Use on this phone only', 'link" style="color:#fff')}</div>`}</div></div>`;
function csv() {
  const q = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const rows = [['Date', 'Type', 'Account', 'Amount', 'Category', 'Note', 'Counted', 'Remark']];
  for (const r of D.live('Transactions').sort((a, b) => a.date < b.date ? -1 : 1)) rows.push([r.date, r.type, acct(r.account).name, r.amount, r.category ? cat(r.category).name : '', r.desc, r.counted || 'Yes', r.note]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `Kharchay ${D.isoDay()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  toast('Copy saved to Downloads');
}

/* ---------- taps and typing ---------- */
const setTab = t => { tab = t; shown = 60; render(); $('#main').scrollTop = 0; };
const pickFilter = async (k, title, items) => { const v = await pick(title, () => [{ id: '', name: 'Any', on: !filter[k] }, ...items()], { search: k !== 'type' }); if (v !== undefined) { filter[k] = v; shown = 60; render(); } };
const ACTS = {
  ...connectActs(),
  async local() { await D.startLocal(); await begin(); render(); },
  tab: setTab, add: k => entryForm(k), entry: showEntry, account: showAccount, accounts: showAccounts, cats: showCats, goals: showGoals, themes: showThemes, 'open-sync': showSync, csv,
  close: () => close(), hide() { setPref('hide', !prefs.hide); render(); }, 'more-rows'() { shown += 100; $('#list').innerHTML = listHtml(); },
  'f-month': () => pickFilter('month', 'Month', () => [...new Set(data().entries.map(e => e.date.slice(0, 7)))].map(m => ({ id: m, name: monthName(m), on: m === filter.month }))),
  'f-type': () => pickFilter('type', 'Type', () => Object.keys(KINDS).map(k => ({ id: k, name: k === 'Balancing' ? 'Balance correction' : k, badge: badge(icon(KINDS[k][0]), '#6b7773'), on: k === filter.type }))),
  'f-account': () => pickFilter('account', 'Account', () => data().accounts.map(a => ({ id: a.id, name: a.name, badge: acctBadge(a), on: a.id === filter.account }))),
  'f-category': () => pickFilter('category', 'Category', () => data().cats.map(c => ({ id: c.id, name: c.name, group: c.kind, badge: catBadge(c), on: c.id === filter.category }))),
  'f-widen'() { Object.assign(filter, { type: '', account: '', category: '', month: '' }); document.activeElement?.blur(); render(); },
  'f-clear'() { for (const k in filter) filter[k] = ''; shown = 60; render(); },
  'rep-step'(n) { const d = new Date(+repMonth.slice(0, 4), +repMonth.slice(5) - 1 + +n, 1); repMonth = D.isoDay(d).slice(0, 7); render(); },
  'rep-all'(v) { repAll = !!v; render(); $('#main').scrollTop = 0; },
  // a year's bar opens its latest month that has entries
  'rep-year'(y) { const e = data().entries.find(e => e.date.startsWith(y) && !e.off && (e.type === 'Expense' || e.type === 'Income')); if (e) { repAll = false; repMonth = e.date.slice(0, 7); render(); $('#main').scrollTop = 0; } },
  'rep-month'(m) { repMonth = m; render(); }, 'rep-kind'(k) { repKind = k; render(); },
  'rep-cat'(id) { Object.assign(filter, { q: '', type: repKind, account: '', category: id, month: repAll ? '' : repMonth }); setTab('activity'); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) { if (e.target.classList.contains('scrim')) close(); return; }
  const p = stack.at(-1), fn = p?.acts?.[b.dataset.act] || ACTS[b.dataset.act];
  Promise.resolve(fn?.(b.dataset.arg)).catch(x => toast(x.message || 'Something went wrong'));
});
document.addEventListener('input', e => {
  const k = e.target.dataset.in; if (!k) return;
  if (k === 'lurl') { lUrl = e.target.value; return; }
  if (k === 'lkey') { lKey = e.target.value; return; }
  if (k === 'search') { filter.q = e.target.value; shown = 60; $('#list').innerHTML = listHtml(); return; }
  stack.at(-1)?.inputs?.[k]?.(e.target.value, e.target);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) close(); });

/* ---------- start ---------- */
(async () => {
  const add = new URLSearchParams(location.search).get('add');
  history.replaceState({ n: 0 }, '', location.pathname);
  try { started = !!await D.load(); } catch { $('#main').innerHTML = '<div class="empty">This browser is blocking storage, so the app cannot save your entries. Open it in Chrome outside private browsing.</div>'; return; }
  D.onChange(render);
  render();
  D.sync();
  if (started && ENTRY.includes(add)) entryForm(add);
  addEventListener('online', () => D.sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) D.sync(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
