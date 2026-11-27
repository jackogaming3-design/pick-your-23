'use strict';
(() => {
const { clubs: CLUBS, players: PLAYERS, meta: META } = window.AFL;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BY_ID = Object.fromEntries(PLAYERS.map((p) => [p.id, p]));
const CLUB_KEYS = Object.keys(CLUBS).sort((a, b) => CLUBS[a].name.localeCompare(CLUBS[b].name));
const ROWS = {};
for (const p of PLAYERS) if (p.s != null) ROWS[p.c] = Math.max(ROWS[p.c] || 1, Math.floor(p.s / META.cols) + 1);

const POS_LABEL = { KEYDEF: 'Key back', DEF: 'Defender', MID: 'Midfield', MIDFWD: 'Mid/fwd', FWD: 'Forward', KEYFWD: 'Key fwd', RUC: 'Ruck', UTIL: 'Utility' };
const GROUPS = [
  { k: 'all', label: 'All', test: () => true },
  { k: 'def', label: 'Backs', test: (p) => p.p === 'DEF' || p.p === 'KEYDEF' },
  { k: 'mid', label: 'Mids', test: (p) => p.p === 'MID' || p.p === 'MIDFWD' },
  { k: 'ruc', label: 'Rucks', test: (p) => p.p === 'RUC' },
  { k: 'fwd', label: 'Forwards', test: (p) => p.p === 'FWD' || p.p === 'KEYFWD' || p.p === 'MIDFWD' },
  { k: 'util', label: 'Utility', test: (p) => p.p === 'UTIL' },
  { k: 'new', label: 'New', test: (p) => !!p.t },
];

// Field: 6 lines of 3, top to bottom. The followers sit just ahead of the centre line
// (ruck on the left), and the half-forward and full-forward lines sit inside 50.
const LINES = [
  { lab: 'Back', ids: [['b1', 'BP', ['KEYDEF', 'DEF']], ['b2', 'FB', ['KEYDEF', 'DEF']], ['b3', 'BP', ['KEYDEF', 'DEF']]] },
  { lab: 'Half-back', ids: [['hb1', 'HBF', ['DEF', 'KEYDEF']], ['hb2', 'CHB', ['KEYDEF', 'DEF']], ['hb3', 'HBF', ['DEF', 'KEYDEF']]] },
  { lab: 'Centre', ids: [['c1', 'W', ['MID', 'MIDFWD']], ['c2', 'C', ['MID']], ['c3', 'W', ['MID', 'MIDFWD']]] },
  { lab: 'Followers', ids: [['r1', 'R', ['RUC']], ['r2', 'RR', ['MID']], ['r3', 'ROV', ['MID', 'MIDFWD']]] },
  { lab: 'Half-fwd', ids: [['hf1', 'HFF', ['FWD', 'MIDFWD']], ['hf2', 'CHF', ['KEYFWD', 'FWD']], ['hf3', 'HFF', ['FWD', 'MIDFWD']]] },
  { lab: 'Forward', ids: [['f1', 'FP', ['FWD', 'MIDFWD', 'KEYFWD']], ['f2', 'FF', ['KEYFWD']], ['f3', 'FP', ['FWD', 'MIDFWD', 'KEYFWD']]] },
];
const BENCH = (mode) => (mode === 'aa'
  ? [['i1', 'INT', []], ['i2', 'INT', []], ['i3', 'INT', []], ['i4', 'INT', []]]
  : [['i1', 'INT', []], ['i2', 'INT', []], ['i3', 'INT', []], ['i4', 'INT', []], ['sub', 'SUB', []]]);
const EMG = (mode) => (mode === 'aa' ? [] : [['e1', 'EMG', []], ['e2', 'EMG', []], ['e3', 'EMG', []], ['e4', 'EMG', []]]);
const CORE_SLOTS = (mode) => [...LINES.flatMap((l) => l.ids), ...BENCH(mode)]; // the 22 or 23
const ALL_SLOTS = (mode) => [...CORE_SLOTS(mode), ...EMG(mode)];
const isEmg = (id) => id && id[0] === 'e';
// Share links keep this fixed order, whatever order the ground is drawn in.
const ENC_ORDER = ['b1', 'b2', 'b3', 'hb1', 'hb2', 'hb3', 'c1', 'c2', 'c3', 'hf1', 'hf2', 'hf3', 'f1', 'f2', 'f3', 'r1', 'r2', 'r3', 'i1', 'i2', 'i3', 'i4', 'sub', 'e1', 'e2', 'e3', 'e4'];
const ENC_SLOTS = (mode) => { const have = SLOT_POS(mode); return ENC_ORDER.filter((id) => have[id]); };
const SLOT_POS = (mode) => Object.fromEntries(ALL_SLOTS(mode).map(([id, lab, pref]) => [id, { lab, pref }]));

// ---------- state ----------
const LS = 'p23:v1';
let store = {};
try { store = JSON.parse(localStorage.getItem(LS) || '{}'); } catch {}
const ui = { mode: store.mode || 'club', club: store.club || 'PORT', group: 'all', q: '', clubFilter: '', active: null, swap: null };
function teamKey() { return ui.mode === 'aa' ? 'aa' : 'club:' + ui.club; }
function team() {
  store.teams = store.teams || {};
  return (store.teams[teamKey()] = store.teams[teamKey()] || { slots: {}, cap: null, vc: null, title: '' });
}
function save() {
  store.mode = ui.mode; store.club = ui.club;
  try { localStorage.setItem(LS, JSON.stringify(store)); } catch {}
}
function slotOf(pid) { const s = team().slots; return Object.keys(s).find((k) => s[k] === pid) || null; }

// ---------- rendering helpers ----------
function clubVars(c) { const k = CLUBS[c]; return `--a:${k.c1};--b:${k.c2}`; }
const logoSrc = (c) => `logos/${c}.svg`;
function logo(c, cls = '') { return `<img class="logo ${cls}" src="${logoSrc(c)}" alt="${esc(CLUBS[c] ? CLUBS[c].name : '')}" draggable="false">`; }
function avatar(p, hd) {
  if (!p) return '<span class="av"></span>';
  let inner, cls = 'av';
  if (p.s != null) {
    const cols = META.cols, rows = ROWS[p.c] || 1;
    const x = cols > 1 ? ((p.s % cols) / (cols - 1)) * 100 : 0;
    const y = rows > 1 ? (Math.floor(p.s / cols) / (rows - 1)) * 100 : 0;
    inner = `<i style="background-image:url(sprites/${hd ? 'hd/' : ''}${p.c}.webp);background-size:${cols * 100}% ${rows * 100}%;background-position:${x}% ${y}%"></i>`;
  } else {
    // no AFL photo yet (draftees): club logo instead
    cls += ' nophoto';
    inner = `<img class="lg" src="${logoSrc(p.c)}" alt="" draggable="false">`;
  }
  return `<span class="${cls}" style="${clubVars(p.c)}">${inner}</span>`;
}
const short = (p) => p.l.length > 11 ? p.l : p.l; // surname on the field
function meta(p) {
  const bits = [];
  if (ui.mode === 'aa') bits.push(CLUBS[p.c].name);
  bits.push(POS_LABEL[p.p] || 'Player');
  if (p.a) bits.push(p.a + ' yrs');
  if (p.h) bits.push(p.h + 'cm');
  return bits.join(' · ');
}
function tagHTML(p) {
  if (!p.t) return '';
  const tr = p.k === 'trade' || /from/i.test(p.t);
  return `<span class="tag${tr ? ' tr' : ''}">${esc(tr ? p.t.replace(/^(Traded|Free agent|Delisted free agent) from/, (m) => m) : p.t)}</span>`;
}

// ---------- theme ----------
function applyTheme() {
  const r = document.documentElement.style;
  if (ui.mode === 'aa') { r.setProperty('--c1', '#1e3a8a'); r.setProperty('--c2', '#f5c542'); r.setProperty('--c3', '#93c5fd'); }
  else { const k = CLUBS[ui.club]; r.setProperty('--c1', k.c1); r.setProperty('--c2', k.c2); r.setProperty('--c3', k.c3); }
}

// ---------- field ----------
function slotHTML(id, lab) {
  const t = team(); const p = BY_ID[t.slots[id]];
  const cls = ['slot', p ? 'filled' : 'empty', ui.active === id ? 'active' : '', ui.swap === id ? 'swap' : ''].join(' ');
  const cap = p && t.cap === p.id ? '<span class="cap">C</span>' : p && t.vc === p.id ? '<span class="cap vc">VC</span>' : '';
  const num = p && p.n != null && ui.mode === 'club' ? `<span class="num">${p.n}</span>` : '';
  const club = p && ui.mode === 'aa' ?`<span class="clb">${logo(p.c)}</span>` : '';
  return `<button class="${cls}" data-slot="${id}" draggable="${!!p}" aria-label="${lab}${p ? ': ' + esc(p.f + ' ' + p.l) : ', empty'}">
    ${p ? avatar(p, true) : '<span class="av">+</span>'}
    <span class="pos-tag">${lab}</span>${cap}${num}${club}
    <span class="nm">${p ? esc(short(p)) : lab}</span></button>`;
}
function renderField() {
  $('#field').innerHTML = '<span class="arc t"></span><span class="arc b"></span>' + LINES.map((l) =>
    `<div class="line"><span class="line-lab">${l.lab}</span>${l.ids.map(([id, lab]) => slotHTML(id, lab)).join('')}</div>`).join('');
  const b = BENCH(ui.mode), e = EMG(ui.mode), sl = team().slots;
  $('#bench').innerHTML = `<div class="bench-lab">${ui.mode === 'aa' ? 'Interchange' : 'Interchange &amp; sub'}</div>
    <div class="bench-row" style="grid-template-columns:repeat(${b.length},1fr)">${b.map(([id, lab]) => slotHTML(id, lab)).join('')}</div>
    ${e.length ? `<div class="bench-lab emg-lab">Emergencies <span>optional</span></div>
    <div class="bench-row emg-row" style="grid-template-columns:repeat(${e.length},1fr)">${e.map(([id, lab]) => slotHTML(id, lab)).join('')}</div>` : ''}`;
  fitArcs();
  const core = CORE_SLOTS(ui.mode), n = core.filter(([id]) => sl[id]).length, ne = e.filter(([id]) => sl[id]).length;
  $('#count').innerHTML = `<b>${n}</b> / ${core.length}${ne ? `<span class="ce"> +${ne} emg</span>` : ''}`;
}
// The 50m arcs wrap the two back lines and the two forward lines, at any screen size.
function fitArcs() {
  const f = $('#field'), L = f.querySelectorAll('.line'); if (L.length < 6) return;
  const fr = f.getBoundingClientRect(), r = (i) => L[i].getBoundingClientRect();
  f.style.setProperty('--arc-t', ((r(1).bottom + r(2).top) / 2 - fr.top) + 'px');
  f.style.setProperty('--arc-b', (fr.bottom - (r(3).bottom + r(4).top) / 2) + 'px');
}
if (window.ResizeObserver) new ResizeObserver(fitArcs).observe(document.getElementById('field'));

// ---------- "picking for" card ----------
// The phone sheet covers the ground, so spell out which spot is being filled.
const POS_NAME = { BP: 'Back pocket', FB: 'Full-back', HBF: 'Half-back flank', CHB: 'Centre half-back', W: 'Wing', C: 'Centre',
  R: 'Ruck', RR: 'Ruck-rover', ROV: 'Rover', HFF: 'Half-forward flank', CHF: 'Centre half-forward', FP: 'Forward pocket',
  FF: 'Full-forward', INT: 'Interchange', SUB: 'Substitute', EMG: 'Emergency' };
const FITS = { KEYDEF: 'key backs', DEF: 'defenders', MID: 'midfielders', MIDFWD: 'mid/forwards', FWD: 'forwards', KEYFWD: 'key forwards', RUC: 'rucks' };
function pickingCard(slot) {
  const sp = SLOT_POS(ui.mode)[slot]; const t = team(); const cur = BY_ID[t.slots[slot]];
  let side = '', map = '';
  const li = LINES.findIndex((l) => l.ids.some(([id]) => id === slot));
  if (li >= 0) {
    const col = LINES[li].ids.findIndex(([id]) => id === slot);
    if (LINES[li].ids[0][1] === LINES[li].ids[2][1]) side = col === 0 ? ' (left)' : col === 2 ? ' (right)' : '';
  }
  const dot = (id) => `<i class="${id === slot ? 'on' : t.slots[id] ? 'full' : ''}"></i>`;
  map = `<span class="mini" aria-hidden="true"><span class="mg">${LINES.map((l) => l.ids.map(([id]) => dot(id)).join('')).join('')}</span>
    <span class="mb">${[...BENCH(ui.mode), ...EMG(ui.mode)].map(([id]) => dot(id)).join('')}</span></span>`;
  const line = li >= 0 ? LINES[li].lab + ' line' : isEmg(slot) ? 'Emergencies' : 'Bench';
  const fits = sp.pref.length ? `Best fits (${sp.pref.map((x) => FITS[x]).join(', ')}) are at the top.` : 'Anyone can go here.';
  return `${map}<span class="pc"><small>Picking for</small><b>${sp.lab} · ${POS_NAME[sp.lab] || sp.lab}${side}</b>
    <span>${line}${cur ? ` · replacing ${esc(cur.f)} ${esc(cur.l)}` : ''}</span><span>${fits}</span></span>`;
}

// ---------- pool ----------
// Overall rank by 2026 AFL Fantasy average, for All-Australian mode
PLAYERS.filter((p) => p.v != null).sort((a, b) => b.v - a.v).forEach((p, i) => { p.rk = i + 1; });
function poolPlayers() {
  const grp = GROUPS.find((g) => g.k === ui.group);
  const q = ui.q.trim().toLowerCase();
  let ps = ui.mode === 'aa' ? PLAYERS.filter((p) => !ui.clubFilter || p.c === ui.clubFilter) : PLAYERS.filter((p) => p.c === ui.club);
  if (q) ps = ps.filter((p) => (p.f + ' ' + p.l).toLowerCase().includes(q) || (ui.mode === 'aa' && CLUBS[p.c].name.toLowerCase().includes(q)));
  const counts = Object.fromEntries(GROUPS.map((g) => [g.k, ps.filter(g.test).length]));
  ps = ps.filter(grp.test);
  // When a slot is active, suitable players float to the top
  const pref = ui.active ? SLOT_POS(ui.mode)[ui.active].pref : [];
  const rank = (p) => (pref.length ? (pref.indexOf(p.p) === -1 ? 9 : pref.indexOf(p.p)) : 0);
  ps.sort((a, b) => rank(a) - rank(b) || (ui.mode === 'club'
    ? (a.n ?? 999) - (b.n ?? 999) || a.l.localeCompare(b.l)
    : (b.v ?? -1) - (a.v ?? -1) || a.l.localeCompare(b.l) || a.f.localeCompare(b.f))); // All-Australian: best 2026 AFL Fantasy average first
  return { ps, counts };
}
function renderPool() {
  const { ps, counts } = poolPlayers();
  $('#chips').innerHTML = GROUPS.map((g) => `<button class="chip" data-group="${g.k}" aria-pressed="${ui.group === g.k}">${g.label}<span class="n">${counts[g.k]}</span></button>`).join('');
  $('#pool-title').textContent = ui.mode === 'aa' ? 'Every AFL player' : `${CLUBS[ui.club].name} list`;
  const sp = SLOT_POS(ui.mode);
  $('#hint').innerHTML = ui.swap ? `Tap another spot to swap with <b>${sp[ui.swap].lab}</b>`
    : ui.active ? pickingCard(ui.active)
    : ui.mode === 'aa' ? 'Ranked best-first by 2026 AFL Fantasy average. Tap a player to drop them in, or tap a spot first.'
    : 'Tap a player to drop them in, or tap a spot on the ground first.';
  $('#hint').classList.toggle('picking', !!ui.active && !ui.swap);
  const t = team();
  $('#list').innerHTML = ps.length ? ps.slice(0, 400).map((p) => {
    const s = slotOf(p.id);
    return `<li class="row${s ? ' in' : ''}" data-pid="${esc(p.id)}" draggable="true">
      ${ui.mode === 'club' ? `<span class="jn">${p.n ?? ''}</span>` : `<span class="jn rk${p.rk && p.rk <= 10 ? ' top' : ''}" title="Rank by 2026 AFL Fantasy average">${p.rk ?? '–'}</span>`}
      ${avatar(p)}
      <div class="who"><div class="n1">${ui.mode === 'aa' ? logo(p.c, 'xs') : ''}${esc(p.f)} ${esc(p.l)}${t.cap === p.id ? ' <small>(c)</small>' : t.vc === p.id ? ' <small>(vc)</small>' : ''}</div>
      <div class="n2">${tagHTML(p)}${esc(meta(p))}</div></div>
      ${ui.mode === 'aa' && !s ? `<span class="fa">${p.v != null ? `<b>${p.v.toFixed(1)}</b><small>avg</small>` : '<small>No 2026<br>games</small>'}</span>` : ''}
      ${s ? `<span class="picked">${sp[s].lab}</span>` : ''}
    </li>`;
  }).join('') + (ps.length > 400 ? `<li class="empty-list">Showing 400 of ${ps.length}. Search or filter to narrow it down.</li>` : '')
    : '<li class="empty-list">No players match that.</li>';
}

function renderHeader() {
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-selected', b.dataset.mode === ui.mode));
  const cb = $('#club-btn');
  cb.hidden = ui.mode === 'aa';
  cb.innerHTML = `${logo(ui.club, 'sm')}<span>${CLUBS[ui.club].name}</span><span aria-hidden="true">▾</span>`;
  const bl = $('#board-logo');
  bl.src = ui.mode === 'aa' ? 'logos/AFL.svg' : logoSrc(ui.club);
  bl.alt = ui.mode === 'aa' ? 'All-Australian' : CLUBS[ui.club].name;
  $('#board-sub').textContent = ui.mode === 'aa' ? 'All-Australian team · 2027 season' : `${CLUBS[ui.club].name} ${CLUBS[ui.club].nick} · 2027 season`;
  $('#changes-btn').hidden = ui.mode === 'aa';
  const cf = $('#club-filter');
  cf.hidden = ui.mode !== 'aa';
  if (ui.mode === 'aa' && !cf.options.length) {
    cf.innerHTML = '<option value="">All clubs</option>' + CLUB_KEYS.map((c) => `<option value="${c}">${CLUBS[c].name}</option>`).join('');
  }
  cf.value = ui.clubFilter;
  const t = team();
  $('#title').value = t.title || defaultTitle();
}
function defaultTitle() { return ui.mode === 'aa' ? 'All-Australian 2027' : `${CLUBS[ui.club].name} best 23`; }
function render() { applyTheme(); renderHeader(); renderField(); renderPool(); }

// ---------- actions ----------
function toast(msg, undo) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('act', !!undo);
  if (undo) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo';
    b.addEventListener('click', (e) => { e.stopPropagation(); t.classList.remove('on', 'act'); undo(); });
    t.append(' ', b);
  }
  t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on', 'act'), undo ? 6000 : 2200);
}
const isPhone = () => matchMedia('(max-width:860px)').matches;
function openPool() { if (isPhone()) { $('#pool').classList.add('open'); $('#sheet-bg').classList.add('on'); } }
function closePool() { $('#pool').classList.remove('open'); if (!$('#modal').classList.contains('open')) $('#sheet-bg').classList.remove('on'); }

function nextEmpty(after) {
  const ids = (isEmg(after) ? EMG(ui.mode) : CORE_SLOTS(ui.mode)).map((s) => s[0]); const s = team().slots;
  const start = after ? ids.indexOf(after) + 1 : 0;
  for (let i = 0; i < ids.length; i++) { const id = ids[(start + i) % ids.length]; if (!s[id]) return id; }
  return null;
}
function bestSlot(p) {
  const s = team().slots; const all = CORE_SLOTS(ui.mode);
  for (let rank = 0; rank < 3; rank++) {
    const hit = all.find(([id, , pref]) => !s[id] && pref[rank] === p.p);
    if (hit) return hit[0];
  }
  // then the bench, then any empty spot, then the emergencies once the 23 is full
  return (all.find(([id]) => id[0] === 'i' && !s[id]) || all.find(([id]) => !s[id]) || EMG(ui.mode).find(([id]) => !s[id]) || [null])[0];
}
function place(pid, slot) {
  const t = team(); const p = BY_ID[pid];
  const from = slotOf(pid);
  const wasFull = !nextEmpty();
  if (!slot) slot = bestSlot(p);
  if (!slot) { toast(ui.mode === 'aa' ? 'Your team is full. Tap a player on the ground to swap them out.' : 'Your 23 and emergencies are full. Tap a player to swap them out.'); return; }
  const prev = t.slots[slot];
  if (from) { t.slots[from] = prev || null; if (!prev) delete t.slots[from]; }
  t.slots[slot] = pid;
  const lab = SLOT_POS(ui.mode)[slot].lab;
  if (prev && !from) toast(`${p.l} in at ${lab}, ${BY_ID[prev].l} out`);
  else toast(`${p.f} ${p.l} → ${lab}`);
  const full = !nextEmpty();
  ui.active = ui.active ? nextEmpty(slot) : null;
  if (ui.active && !isEmg(slot) && full) ui.active = null;
  save(); renderField(); renderPool();
  bump(slot);
  if (full && !wasFull) { closePool(); toast(ui.mode === 'aa' ? `That's your 22. Pick a captain, then share it.` : `That's your 23. Add emergencies if you like, pick a captain, then share it.`); }
  else if (isPhone() && !ui.active) closePool();
}
function bump(slot) {
  const el = document.querySelector(`[data-slot="${slot}"] .av`);
  if (el && el.animate) el.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
}
function removeSlot(slot) {
  const t = team(); const pid = t.slots[slot]; delete t.slots[slot];
  if (t.cap === pid) t.cap = null; if (t.vc === pid) t.vc = null;
  save(); renderField(); renderPool();
}
function swapSlots(a, b) {
  const s = team().slots; const x = s[a], y = s[b];
  if (y) s[a] = y; else delete s[a];
  if (x) s[b] = x; else delete s[b];
  save(); renderField(); renderPool(); bump(a); bump(b);
}

// ---------- slot menu ----------
function openMenu(slot, el) {
  const t = team(); const p = BY_ID[t.slots[slot]]; const m = $('#menu');
  m.innerHTML = `<div class="mh">${avatar(p)}<div><b>${esc(p.f)} ${esc(p.l)}</b><small>${esc(meta(p))}${p.t ? '<br>' + esc(p.t) : ''}</small></div></div>
    <button data-m="swap">Move or swap</button>
    <button data-m="replace">Replace with someone else</button>
    <button data-m="cap">${t.cap === p.id ? 'Remove captaincy' : 'Make captain'}</button>
    <button data-m="vc">${t.vc === p.id ? 'Remove vice-captaincy' : 'Make vice-captain'}</button>
    <button data-m="info">Player details</button>
    <button data-m="remove" class="danger">Take off the ground</button>`;
  m.dataset.slot = slot;
  m.classList.add('open');
  const r = el.getBoundingClientRect(); const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  m.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
}
function closeMenu() { $('#menu').classList.remove('open'); }

// ---------- modals ----------
function openModal(html) { const m = $('#modal'); m.innerHTML = `<button class="x" data-act="close-modal" aria-label="Close">✕</button>` + html; m.classList.add('open'); $('#sheet-bg').classList.add('on'); }
function closeModal() { $('#modal').classList.remove('open'); if (!$('#pool').classList.contains('open')) $('#sheet-bg').classList.remove('on'); }
function clubPicker() {
  openModal(`<h2>Pick a club</h2><p class="sub">Lists are updated for 2027: trades, free agency, delistings and the drafts.</p>
    <div class="clubs">${CLUB_KEYS.map((c) => {
      const n = PLAYERS.filter((p) => p.c === c).length, nw = PLAYERS.filter((p) => p.c === c && p.t).length;
      return `<button class="club-opt${c === ui.club ? ' on' : ''}" data-club="${c}">${logo(c, 'md')}<span>${CLUBS[c].name}<small>${n} players · ${nw} new</small></span></button>`;
    }).join('')}</div>`);
}
function changes() {
  const k = CLUBS[ui.club];
  const li = (x) => `<li>${esc(x.name)}<small>${esc(x.why)}</small></li>`;
  openModal(`<h2 class="with-logo">${logo(ui.club, 'md')}${esc(k.name)}: list changes</h2><p class="sub">Since the end of the 2026 season.</p>
    <div class="chg"><div><h3 class="in">In (${k.ins.length})</h3><ul>${k.ins.map(li).join('') || '<li>None</li>'}</ul></div>
    <div><h3 class="out">Out (${k.outs.length})</h3><ul>${k.outs.map(li).join('') || '<li>None</li>'}</ul></div></div>`);
}
function info(p) {
  const rows = [['Club', CLUBS[p.c].name], ['Position', POS_LABEL[p.p]], ['Jumper', p.n], ['Age', p.a && p.a + ' (at March 2027)'], ['Height', p.h && p.h + 'cm'],
    ['Debut', p.d], ['Drafted', p.r], ['Recruited from', p.o], ['2027 move', p.t]].filter((r) => r[1]);
  openModal(`<div style="display:flex;gap:16px;align-items:center;margin-bottom:12px"><span class="av-big">${avatar(p, true)}</span>
    <div><h2>${esc(p.f)} ${esc(p.l)}</h2><p class="sub with-logo" style="margin:0">${logo(p.c, 'sm')}${esc(CLUBS[p.c].name)}</p></div></div>
    <div class="chg" style="grid-template-columns:1fr"><ul>${rows.map(([a, b]) => `<li><small>${a}</small>${esc(b)}</li>`).join('')}</ul></div>`);
}

// ---------- share ----------
// Links use a plain "#name" so they survive inside claude.ai: club, then each spot as a
// 2-character base-36 player number (00 = empty), then captain and vice-captain.
const SITE = 'https://jackogaming3-design.github.io/pick-your-23/'; // the public site
const IN_ARTIFACT = !!(window.claude && window.claude.use) || /claudeusercontent|claude\.ai/.test(location.host);
// On the public site links point at the page itself; inside claude.ai they point at the public site (or the artifact).
const SHARE_BASE = IN_ARTIFACT ? (SITE || 'https://claude.ai/artifact/3XSj4dRRgyGnPHHzqjse51') : '';
const IDX = Object.fromEntries(PLAYERS.map((p) => [p.id, p.x])); // permanent link numbers from the build
const BY_X = Object.fromEntries(PLAYERS.map((p) => [p.x, p.id]));
const b36 = (pid) => (pid && IDX[pid] ? IDX[pid].toString(36) : '0').padStart(2, '0');
const unb36 = (x) => { const n = parseInt(x, 36); return n ? BY_X[n] || null : null; };
function encode() {
  const t = team(); const ids = ENC_SLOTS(ui.mode).map((id) => b36(t.slots[id]));
  const title = (t.title || '').trim() ? '-' + [...new TextEncoder().encode(t.title.trim())].map((x) => x.toString(16).padStart(2, '0')).join('') : '';
  return '#' + (ui.mode === 'aa' ? 'AA' : ui.club) + '-' + ids.join('') + '-' + b36(t.cap) + b36(t.vc) + title;
}
function decode(h) {
  const m = h.match(/^#([A-Z]+)-([0-9a-z]+)-([0-9a-z]{4})(?:-([0-9a-f]{2,240}))?$/); if (!m) return decodeOld(h);
  const [, who, ids, cv, hex] = m; if (who !== 'AA' && !CLUBS[who]) return false;
  ui.mode = who === 'AA' ? 'aa' : 'club'; if (who !== 'AA') ui.club = who;
  const t = team(); t.slots = {};
  ENC_SLOTS(ui.mode).forEach((id, i) => { const p = unb36(ids.slice(i * 2, i * 2 + 2)); if (p && !Object.values(t.slots).includes(p)) t.slots[id] = p; });
  const inTeam = (x) => (x && Object.values(t.slots).includes(x) ? x : null);
  t.cap = inTeam(unb36(cv.slice(0, 2))); t.vc = inTeam(unb36(cv.slice(2)));
  t.title = '';
  if (hex) { try { t.title = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(hex.match(/../g).map((x) => parseInt(x, 16)))).slice(0, 40); } catch {} }
  save(); return true;
}
function decodeOld(h) { // links made before the change
  const m = h.match(/^#t=(.*)$/); if (!m) return false;
  const [who, ids, cap, vc, title] = m[1].split('~');
  const fix = (x) => (x ? (BY_ID['CD_I' + x] ? 'CD_I' + x : BY_ID[x] ? x : null) : null);
  ui.mode = who === 'aa' ? 'aa' : 'club'; if (who !== 'aa' && CLUBS[who]) ui.club = who;
  const t = team(); t.slots = {};
  ENC_SLOTS(ui.mode).forEach((id, i) => { const p = fix((ids || '').split('.')[i]); if (p) t.slots[id] = p; });
  t.cap = fix(cap); t.vc = fix(vc); t.title = decodeURIComponent(title || '');
  save(); return true;
}
const shareURL = () => (SHARE_BASE || location.origin + location.pathname) + encode();
// Copy straight from the click; if the clipboard says no, show the link to copy by hand.
function copyText(url, okMsg) {
  const p = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(url) : Promise.reject();
  return p.then(() => { toast(okMsg); return true; }, () => { linkBox(url); return false; });
}
function linkBox(url) {
  openModal(`<h2>Your team link</h2><p class="sub">Copy this and send it to anyone. It opens your team.</p>
    <input id="link-out" class="link-out" readonly value="${esc(url)}">`);
  const i = $('#link-out'); i.focus(); i.select();
}
function copyLink() { return copyText(shareURL(), 'Link copied. Anyone who opens it sees your team.'); }
let DL = null; // claude.ai save capability, when running as an artifact
if (window.claude && window.claude.use) window.claude.use('downloads').then((d) => { DL = d; }, () => {});
function loadImg(src) { return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
const shade = (hex, amt) => { // amt -1..1, darken or lighten
  const n = parseInt(hex.slice(1), 16); const f = (v) => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
// 4K (2160 x 2700) team image. Drawn on a 1080 x 1350 grid at 2x.
async function makeImage() {
  const t = team(); const emg = EMG(ui.mode).filter(([id]) => t.slots[id]);
  const S = 2, W = 1080, H = emg.length ? 1500 : 1350; // 2160 x 2700, or 2160 x 3000 with emergencies
  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.scale(S, S); g.imageSmoothingQuality = 'high';
  await document.fonts.ready;
  const aa = ui.mode === 'aa';
  const k = aa ? { c1: '#1e3a8a', c2: '#f5c542' } : CLUBS[ui.club];
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, shade(k.c1, .12)); bg.addColorStop(1, shade(k.c1, -.45));
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.06)'; for (let i = -H; i < W; i += 60) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 30, 0); g.lineTo(i + 30 + H, H); g.lineTo(i + H, H); g.fill(); }

  // header: logo, title, subtitle
  const head = await loadImg(aa ? 'logos/AFL.svg' : logoSrc(ui.club));
  g.fillStyle = '#fff'; g.beginPath(); g.arc(98, 92, 62, 0, Math.PI * 2); g.fill();
  if (head) g.drawImage(head, 50, 44, 96, 96);
  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 62px "Barlow Condensed"';
  let title = (t.title || defaultTitle()).toUpperCase();
  while (g.measureText(title).width > 860 && title.length > 4) title = title.slice(0, -2) + '…';
  g.fillText(title, 178, 98);
  g.font = '600 24px "Barlow Condensed"'; g.fillStyle = 'rgba(255,255,255,.8)';
  g.fillText((aa ? 'ALL-AUSTRALIAN TEAM' : `${CLUBS[ui.club].name} ${CLUBS[ui.club].nick}`.toUpperCase() + ' · BEST 23') + ' · 2027 SEASON', 180, 134);

  // the oval
  const cx = W / 2, cy = 655, rx = 520, ry = 478;
  g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 40; g.shadowOffsetY = 16;
  g.beginPath(); g.ellipse(cx, cy, rx + 14, ry + 14, 0, 0, Math.PI * 2); g.fillStyle = '#2f8a3a'; g.fill(); g.restore();
  g.save(); g.beginPath(); g.ellipse(cx, cy, rx + 14, ry + 14, 0, 0, Math.PI * 2); g.clip();
  const stripes = 14, sh = (ry * 2 + 28) / stripes;
  for (let i = 0; i < stripes; i++) { g.fillStyle = i % 2 ? '#43a64c' : '#4cb455'; g.fillRect(0, cy - ry - 14 + i * sh, W, sh + 1); }
  const lite = g.createRadialGradient(cx, cy - 120, 40, cx, cy, rx * 1.1); lite.addColorStop(0, 'rgba(255,255,255,.16)'); lite.addColorStop(1, 'rgba(0,0,0,.18)');
  g.fillStyle = lite; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 4;
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.stroke();             // boundary
  g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.7)';
  g.strokeRect(cx - 100, cy - 100, 200, 200);                                         // centre square
  g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke();                         // centre circle
  g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.ellipse(cx, cy - ry, 330, 352, 0, 0, Math.PI); g.stroke();            // 50m arcs: two lines inside each
  g.beginPath(); g.ellipse(cx, cy + ry, 330, 312, 0, Math.PI, Math.PI * 2); g.stroke();
  g.strokeRect(cx - 32, cy - ry, 64, 40); g.strokeRect(cx - 32, cy + ry - 40, 64, 40); // goal squares
  g.restore();

  // players
  const sprites = {};
  const need = [...new Set(Object.values(t.slots).map((id) => BY_ID[id] && BY_ID[id].c).filter(Boolean))];
  const logos = {};
  await Promise.all(need.map(async (c) => {
    sprites[c] = (await loadImg(`sprites/hd/${c}.webp`)) || (await loadImg(`sprites/${c}.webp`));
    logos[c] = await loadImg(logoSrc(c));
  }));
  function drawP(id, x, y, r, lab) {
    const p = BY_ID[t.slots[id]];
    g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = p ? (p.s != null ? CLUBS[p.c].c1 : '#fff') : 'rgba(0,0,0,.18)'; g.fill(); g.restore();
    g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.clip();
    if (p && p.s != null && sprites[p.c]) {
      const ts = sprites[p.c].naturalWidth / META.cols;
      g.drawImage(sprites[p.c], (p.s % META.cols) * ts, Math.floor(p.s / META.cols) * ts, ts, ts, x - r, y - r, r * 2, r * 2);
    } else if (p && logos[p.c]) { g.drawImage(logos[p.c], x - r * .7, y - r * .7, r * 1.4, r * 1.4); }
    g.restore();
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.lineWidth = 4;
    g.strokeStyle = p ? CLUBS[p.c].c2 === '#FFFFFF' || CLUBS[p.c].c2 === '#111111' ? '#fff' : CLUBS[p.c].c2 : 'rgba(255,255,255,.7)';
    if (!p) g.setLineDash([7, 6]); g.stroke(); g.setLineDash([]);
    if (!p) { g.fillStyle = 'rgba(255,255,255,.8)'; g.font = `400 ${r * .8}px Inter`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+', x, y + 2); }
    g.textBaseline = 'alphabetic'; g.textAlign = 'center';
    const name = p ? p.l.toUpperCase() : lab;
    g.font = `700 ${Math.max(22, Math.round(r * .5))}px "Barlow Condensed"`; const w = g.measureText(name).width + 18, ch = Math.max(30, Math.round(r * .64));
    g.fillStyle = p ? 'rgba(10,15,25,.78)' : 'rgba(0,0,0,.25)'; roundRect(g, x - w / 2, y + r + 6, w, ch, 7); g.fill();
    g.fillStyle = '#fff'; g.fillText(name, x, y + r + 6 + ch * .74);
    if (p && aa && logos[p.c]) { // club badge in All-Australian
      g.beginPath(); g.arc(x + r * .78, y + r * .62, r * .34, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
      g.drawImage(logos[p.c], x + r * .78 - r * .27, y + r * .62 - r * .27, r * .54, r * .54);
    }
    if (p && (t.cap === p.id || t.vc === p.id)) {
      g.beginPath(); g.arc(x + r * .76, y - r * .74, 18, 0, Math.PI * 2); g.fillStyle = t.cap === p.id ? '#f5c542' : '#e5e7eb'; g.fill();
      g.fillStyle = '#111'; g.font = '800 19px "Barlow Condensed"'; g.fillText(t.cap === p.id ? 'C' : 'VC', x + r * .76, y - r * .74 + 7);
    }
  }
  LINES.forEach((l, i) => {
    const y = 290 + i * 146;
    l.ids.forEach(([id, lab], j) => drawP(id, cx + (j - 1) * 230, y, 50, lab));
  });
  // bench
  const b = BENCH(ui.mode); const bw = 880 / b.length, bx = (W - 880) / 2;
  g.fillStyle = 'rgba(255,255,255,.12)'; roundRect(g, 60, 1160, W - 120, 150, 22); g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 21px "Barlow Condensed"'; g.textAlign = 'left';
  g.fillText(aa ? 'INTERCHANGE' : 'INTERCHANGE & SUB', 84, 1190);
  b.forEach(([id, lab], j) => drawP(id, bx + bw * (j + .5), 1232, 36, lab));
  if (emg.length) { // emergencies, only when picked
    g.fillStyle = 'rgba(255,255,255,.08)'; roundRect(g, 60, 1322, W - 120, 140, 22); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 21px "Barlow Condensed"'; g.textAlign = 'left';
    g.fillText('EMERGENCIES', 84, 1352);
    const ew = 880 / 4; EMG(ui.mode).forEach(([id, lab], j) => drawP(id, bx + ew * (j + .5), 1390, 30, lab));
  }
  g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '500 16px Inter';
  g.fillText('Pick Your 23 · Unofficial fan-made · 2027 lists', W - 64, H - 12);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  return new File([blob], fileName(), { type: 'image/png' });
}
function fileName() { return ((team().title || defaultTitle()).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-team') + '-4k.png'; }
async function saveFile(file) {
  if (DL) {
    try { await DL.save({ filename: file.name, data: file }); toast('4K image saved'); }
    catch (e) { if (e && e.code !== 'declined') toast(e && e.code === 'host_unavailable' ? 'Saving isn\'t available in this app. Open it in a browser to save.' : 'Couldn\'t save the image here.'); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('4K image downloaded');
}
async function downloadImage() {
  toast('Making your 4K image…');
  await saveFile(await makeImage());
}
async function shareTeam() {
  const url = shareURL();
  const title = team().title || defaultTitle();
  if (!DL && navigator.share) { // normal browser: the phone's share sheet with the image and link
    try {
      const file = await makeImage();
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title, text: `${title}: here's my team. Pick yours: ${url}` });
      else await navigator.share({ title, text: `${title}: here's my team. Pick yours:`, url });
      return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  // inside claude.ai: copy the link, then offer the image (the Claude phone app opens the share sheet)
  const copied = await copyText(url, 'Link copied. Now save the image to send with it.');
  if (DL && copied) await saveFile(await makeImage());
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-slot],[data-pid],[data-act],[data-mode],[data-group],[data-club],[data-m],#club-btn');
  if (!e.target.closest('#menu')) closeMenu();
  if (!el) { if (e.target.id === 'sheet-bg') { closeModal(); closePool(); ui.active = null; renderField(); renderPool(); } return; }
  if (el.id === 'club-btn') return clubPicker();
  if (el.dataset.mode) { ui.mode = el.dataset.mode; ui.active = ui.swap = null; ui.group = 'all'; save(); return render(); }
  if (el.dataset.club) { ui.club = el.dataset.club; ui.active = ui.swap = null; ui.group = 'all'; ui.q = ''; $('#q').value = ''; save(); closeModal(); return render(); }
  if (el.dataset.group) { ui.group = el.dataset.group; return renderPool(); }
  if (el.dataset.m) {
    const slot = $('#menu').dataset.slot; const t = team(); const pid = t.slots[slot]; closeMenu();
    if (el.dataset.m === 'remove') return removeSlot(slot);
    if (el.dataset.m === 'swap') { ui.swap = slot; ui.active = null; renderField(); renderPool(); return toast('Now tap where they should go'); }
    if (el.dataset.m === 'replace') { ui.active = slot; ui.swap = null; renderField(); renderPool(); return openPool(); }
    if (el.dataset.m === 'cap') { t.cap = t.cap === pid ? null : pid; if (t.vc === pid) t.vc = null; }
    if (el.dataset.m === 'vc') { t.vc = t.vc === pid ? null : pid; if (t.cap === pid) t.cap = null; }
    if (el.dataset.m === 'info') return info(BY_ID[pid]);
    save(); renderField(); return renderPool();
  }
  if (el.dataset.slot) {
    const slot = el.dataset.slot;
    if (ui.swap) { const a = ui.swap; ui.swap = null; if (a !== slot) swapSlots(a, slot); else { renderField(); renderPool(); } return; }
    if (team().slots[slot]) return openMenu(slot, el);
    ui.active = ui.active === slot ? null : slot; renderField(); renderPool();
    if (ui.active) openPool();
    return;
  }
  if (el.dataset.pid) {
    const pid = el.dataset.pid; const s = slotOf(pid);
    if (s && !ui.active) { removeSlot(s); return toast(`${BY_ID[pid].l} taken off`); }
    return place(pid, ui.active);
  }
  const act = el.dataset.act;
  if (act === 'close-modal') return closeModal();
  if (act === 'close-pool') { ui.active = null; closePool(); renderField(); return renderPool(); }
  if (act === 'changes') return changes();
  if (act === 'link') return copyLink();
  if (act === 'download') return downloadImage();
  if (act === 'share') return shareTeam();
  if (act === 'clear') {
    const t = team(); if (!Object.keys(t.slots).length) return;
    const old = JSON.stringify(t); t.slots = {}; t.cap = t.vc = null; save(); render();
    toast('Team cleared', () => { Object.assign(team(), JSON.parse(old)); save(); render(); toast('Team is back'); });
  }
});
$('#q').addEventListener('input', (e) => { ui.q = e.target.value; renderPool(); });
$('#club-filter').addEventListener('change', (e) => { ui.clubFilter = e.target.value; renderPool(); });
$('#title').addEventListener('input', (e) => { team().title = e.target.value; save(); });
$('#title').addEventListener('blur', (e) => { if (!e.target.value.trim()) { team().title = ''; e.target.value = defaultTitle(); save(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); closeModal(); closePool(); ui.active = ui.swap = null; renderField(); renderPool(); } });

// drag and drop (desktop)
let drag = null;
document.addEventListener('dragstart', (e) => {
  const s = e.target.closest('[data-slot]'), r = e.target.closest('[data-pid]');
  if (s && team().slots[s.dataset.slot]) drag = { slot: s.dataset.slot };
  else if (r) drag = { pid: r.dataset.pid };
  else return;
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'x');
});
document.addEventListener('dragover', (e) => { const s = e.target.closest('[data-slot]'); if (drag && s) { e.preventDefault(); document.querySelectorAll('.slot.drop').forEach((x) => x !== s && x.classList.remove('drop')); s.classList.add('drop'); } });
document.addEventListener('dragleave', (e) => { const s = e.target.closest('[data-slot]'); if (s && !s.contains(e.relatedTarget)) s.classList.remove('drop'); });
document.addEventListener('drop', (e) => {
  const s = e.target.closest('[data-slot]'); if (!drag || !s) return; e.preventDefault();
  if (drag.slot) { if (drag.slot !== s.dataset.slot) swapSlots(drag.slot, s.dataset.slot); }
  else place(drag.pid, s.dataset.slot);
  drag = null;
});
document.addEventListener('dragend', () => { drag = null; document.querySelectorAll('.slot.drop').forEach((x) => x.classList.remove('drop')); });

// ---------- boot ----------
if (!CLUBS[ui.club]) ui.club = 'PORT';
const firstVisit = !store.teams;
const before = JSON.parse(JSON.stringify(store.teams || {}));
if (decode(location.hash)) {
  try { history.replaceState(null, '', location.pathname + location.search); } catch {}
  // opening a mate's link replaces your own team for that club, so offer it back
  const k = teamKey(), prev = before[k];
  const replaced = prev && Object.keys(prev.slots || {}).length && JSON.stringify(prev.slots) !== JSON.stringify(team().slots);
  setTimeout(() => (replaced
    ? toast('Loaded a shared team in place of yours', () => { store.teams[k] = prev; save(); render(); toast('Your team is back'); })
    : toast('Loaded a shared team')), 300);
} else if (firstVisit) setTimeout(clubPicker, 250);
$('#built').textContent = `Updated ${new Date(META.built).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
render();
})();
