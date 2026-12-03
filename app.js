/* Leitstern – Tagesplaner mit Fokus-Timer, Ziel-Stunden und Wochenrückblick.
   Alle Daten bleiben lokal im Browser (localStorage). */
'use strict';

// ---------------------------------------------------------------- Speicher
const STORE_KEY = 'leitstern.v1';
const COLORS = ['#e0604f', '#e8a33d', '#3fa66b', '#3d8fd6', '#7b5fd8', '#d65a9e', '#2aa7a0', '#8a8f9c'];

function freshState() {
  return {
    version: 1,
    settings: { weeklyGoal: 15, theme: 'auto', vision: '', yearGoal: '' },
    quests: [],
    tasks: [],
    sessions: [],
    running: null,
    reviews: {},
    ui: { todayMode: 'liste', addPos: 'top', addQuest: '' },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return seed(freshState());
    const s = Object.assign(freshState(), JSON.parse(raw));
    s.settings = Object.assign(freshState().settings, s.settings);
    s.ui = Object.assign(freshState().ui, s.ui);
    return s;
  } catch (e) {
    console.error(e);
    return freshState();
  }
}

function seed(s) {
  // Kleines Beispiel, damit die App beim ersten Öffnen nicht leer ist.
  const q1 = { id: uid(), name: 'Halbmarathon laufen', color: COLORS[2], why: 'Gesund und fit ins neue Jahr.', archived: false };
  const q2 = { id: uid(), name: 'Projekt fertigstellen', color: COLORS[3], why: 'Ein Ergebnis, auf das ich stolz bin.', archived: false };
  s.quests.push(q1, q2);
  const t = todayKey();
  s.tasks.push(
    { id: uid(), title: 'Erste Aufgabe für mein Projekt', questId: q2.id, date: t, order: 1, done: false, doneAt: null, notes: 'Tippe auf eine Aufgabe, um sie zu bearbeiten.', estimate: 60 },
    { id: uid(), title: '5 km locker laufen', questId: q1.id, date: t, order: 2, done: false, doneAt: null, notes: '', estimate: 35 },
    { id: uid(), title: 'Wäsche waschen', questId: null, date: t, order: 3, done: false, doneAt: null, notes: '', estimate: 0 },
  );
  return s;
}

let state = load();
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(STORE_KEY, JSON.stringify(state)), 120);
}
function saveNow() { clearTimeout(saveTimer); localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); else render(); });

// ---------------------------------------------------------------- Hilfen
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function pad(n) { return String(n).padStart(2, '0'); }
function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function todayKey() { return dateKey(new Date()); }
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }
function startOfWeek(k) { const d = parseKey(k); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return dateKey(d); }
function isoWeek(k) {
  const d = parseKey(k); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  const n = 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
  return { year: d.getFullYear(), week: n, key: d.getFullYear() + '-W' + pad(n) };
}
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function longDate(k) { const d = parseKey(k); return WD_LONG[d.getDay()] + ', ' + d.getDate() + '. ' + MON[d.getMonth()]; }
function shortDate(k) { const d = parseKey(k); return d.getDate() + '.' + (d.getMonth() + 1) + '.'; }
function relDay(k) {
  const t = todayKey();
  if (k === t) return 'Heute';
  if (k === addDays(t, 1)) return 'Morgen';
  if (k === addDays(t, -1)) return 'Gestern';
  return WD_LONG[parseKey(k).getDay()];
}
function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + pad(m) : m) + ':' + pad(sec);
}
function fmtDur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return m + ' Min.';
  const h = Math.floor(m / 60), r = m % 60;
  return h + ' Std.' + (r ? ' ' + r + ' Min.' : '');
}
function fmtH(ms) { return (ms / 3600000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
function fmtTime(ts) { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const $ = (sel, root = document) => root.querySelector(sel);

// ---------------------------------------------------------------- Daten-Logik
const questById = id => state.quests.find(q => q.id === id);
const taskById = id => state.tasks.find(t => t.id === id);
const activeQuests = () => state.quests.filter(q => !q.archived);
function questColor(t) { const q = t && t.questId && questById(t.questId); return q ? q.color : ''; }

function tasksOn(k) { return state.tasks.filter(t => t.date === k).sort((a, b) => a.order - b.order); }
function backlog() { return state.tasks.filter(t => !t.date && !t.done).sort((a, b) => a.order - b.order); }

function sessionEnd(s) { return s.end ?? Date.now(); }
function allSessions() {
  const list = state.sessions.slice();
  if (state.running) list.push({ id: 'live', taskId: state.running.taskId, start: state.running.start, end: null, live: true });
  return list;
}
function trackedMs(taskId) {
  return allSessions().filter(s => s.taskId === taskId).reduce((a, s) => a + (sessionEnd(s) - s.start), 0);
}
// Anteil einer Sitzung innerhalb eines Zeitfensters
function overlap(s, from, to) { return Math.max(0, Math.min(sessionEnd(s), to) - Math.max(s.start, from)); }
function rangeMs(fromKey, toKeyExcl, filter = () => true) {
  const from = parseKey(fromKey).getTime(), to = parseKey(toKeyExcl).getTime();
  return allSessions().reduce((a, s) => {
    const t = taskById(s.taskId);
    return filter(t, s) ? a + overlap(s, from, to) : a;
  }, 0);
}
const isQuestTask = t => !!(t && t.questId && questById(t.questId));

// Unerledigte Aufgaben vergangener Tage wandern automatisch auf heute.
function rollOver() {
  const t = todayKey();
  let moved = 0;
  for (const task of state.tasks) {
    if (!task.done && task.date && task.date < t) { task.date = t; moved++; }
  }
  if (moved) save();
  return moved;
}

function nextOrder(k, pos) {
  const list = k === null ? backlog() : tasksOn(k);
  if (!list.length) return 1;
  return pos === 'top' ? list[0].order - 1 : list[list.length - 1].order + 1;
}

function addTask(title, opts = {}) {
  title = title.trim();
  if (!title) return null;
  const date = opts.date === undefined ? todayKey() : opts.date;
  const task = {
    id: uid(), title, questId: opts.questId || null, date,
    order: nextOrder(date, opts.pos || 'bottom'), done: false, doneAt: null, notes: '', estimate: opts.estimate || 0,
  };
  state.tasks.push(task);
  save();
  return task;
}

function startTimer(taskId) {
  if (state.running && state.running.taskId === taskId) return;
  stopTimer();
  state.running = { taskId, start: Date.now() };
  save();
}
function stopTimer() {
  const r = state.running;
  if (!r) return;
  const end = Date.now();
  if (end - r.start >= 5000) state.sessions.push({ id: uid(), taskId: r.taskId, start: r.start, end });
  state.running = null;
  save();
}
function toggleTimer(taskId) {
  if (state.running && state.running.taskId === taskId) stopTimer();
  else startTimer(taskId);
}

function setDone(task, done) {
  if (done) {
    if (state.running && state.running.taskId === task.id) stopTimer();
    task.done = true; task.doneAt = Date.now();
    if (!task.date) task.date = todayKey();
  } else {
    task.done = false; task.doneAt = null;
  }
  save();
}

function deleteTask(task) {
  if (state.running && state.running.taskId === task.id) state.running = null;
  const removedSessions = state.sessions.filter(s => s.taskId === task.id);
  state.tasks = state.tasks.filter(t => t !== task);
  state.sessions = state.sessions.filter(s => s.taskId !== task.id);
  save();
  toast('Aufgabe gelöscht', 'Rückgängig', () => {
    state.tasks.push(task);
    state.sessions.push(...removedSessions);
    save(); render();
  });
}

function moveInList(task, dir) {
  const list = task.date ? tasksOn(task.date).filter(t => t.done === task.done) : backlog();
  const i = list.indexOf(task), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const other = list[j];
  [task.order, other.order] = [other.order, task.order];
  if (task.order === other.order) task.order += dir * 0.5;
  save();
}

// Fokus-Warteschlange: erst Ziel-Aufgaben, dann „Sonstiges“ – jeweils in Plan-Reihenfolge.
function focusQueue() {
  const open = tasksOn(todayKey()).filter(t => !t.done);
  return [...open.filter(isQuestTask), ...open.filter(t => !isQuestTask(t))];
}
function focusTask() {
  if (state.running) { const t = taskById(state.running.taskId); if (t && !t.done) return t; }
  return focusQueue()[0] || null;
}

// ---------------------------------------------------------------- Icons
const ICON = {
  heute: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.8v3.4M16 2.8v3.4"/><circle cx="12" cy="15" r="1.6" fill="currentColor"/></svg>',
  plan: '<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>',
  fokus: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg>',
  ziele: '<svg viewBox="0 0 24 24"><path d="M12 2.5 14 9.5l7 2.5-7 2.5-2 7-2-7-7-2.5 7-2.5Z"/></svg>',
  rueckblick: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  note: '<svg viewBox="0 0 24 24" class="note-ico"><path d="M5 4h14v16H5zM8.5 9h7M8.5 13h7M8.5 17h4"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 1.5 14.2 9.8 22.5 12 14.2 14.2 12 22.5 9.8 14.2 1.5 12 9.8 9.8Z"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

const ROUTES = [
  { id: 'heute', label: 'Heute' },
  { id: 'plan', label: 'Plan' },
  { id: 'fokus', label: 'Fokus' },
  { id: 'ziele', label: 'Ziele' },
  { id: 'rueckblick', label: 'Rückblick' },
];

function route() {
  const h = location.hash.replace('#', '').split('/')[0];
  return ROUTES.some(r => r.id === h) ? h : 'heute';
}

// ---------------------------------------------------------------- Theme
function applyTheme() {
  const pref = state.settings.theme;
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ---------------------------------------------------------------- Rendern
let rendered = '';
function render() {
  rollOver();
  applyTheme();
  const r = route();
  const nav = ROUTES.map(x => `<a href="#${x.id}" class="${x.id === r ? 'active' : ''}">${ICON[x.id]}<span>${x.label}</span></a>`).join('');
  $('.tabbar').innerHTML = nav;
  $('.tabs-desktop').innerHTML = ROUTES.map(x => `<a href="#${x.id}" class="${x.id === r ? 'active' : ''}">${x.label}</a>`).join('');
  const view = $('#view');
  const keepScroll = rendered === r ? window.scrollY : 0;
  const logScroll = $('.log-scroll')?.scrollTop;
  // Fokus auf Eingabefeldern merken (z. B. Notizen im Fokus-Modus)
  const active = document.activeElement;
  const activeId = active && active.id && view.contains(active) ? active.id : null;
  const sel = activeId && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;

  view.innerHTML = VIEWS[r]();
  if (VIEWS[r + 'Bind']) VIEWS[r + 'Bind']();

  if (rendered === r) {
    window.scrollTo(0, keepScroll);
    if (logScroll != null && $('.log-scroll')) $('.log-scroll').scrollTop = logScroll;
  } else {
    window.scrollTo(0, 0);
    scrollLogToNow();
  }
  if (activeId) { const el = document.getElementById(activeId); if (el) { el.focus(); if (sel && el.setSelectionRange) el.setSelectionRange(...sel); } }
  rendered = r;
  tick();
}

function scrollLogToNow() {
  const box = $('.log-scroll');
  if (!box) return;
  const h = new Date().getHours();
  const hourPx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hour')) || 52;
  box.scrollTop = Math.max(0, (h - 2) * hourPx);
}

// Läuft jede Sekunde: aktualisiert nur Timer-Anzeigen, nicht die ganze Seite.
function tick() {
  document.querySelectorAll('[data-tracked]').forEach(el => {
    const ms = trackedMs(el.dataset.tracked);
    el.textContent = ms || el.dataset.always ? fmtClock(ms) : '';
  });
  document.querySelectorAll('[data-sum]').forEach(el => {
    const [kind] = el.dataset.sum.split(':');
    const t = todayKey();
    if (kind === 'today') el.textContent = fmtH(rangeMs(t, addDays(t, 1), isQuestTask));
    if (kind === 'week') { const w = startOfWeek(t); el.textContent = fmtH(rangeMs(w, addDays(w, 7), isQuestTask)); }
  });
  const wb = $('[data-weekbar]');
  if (wb) {
    const w = startOfWeek(todayKey());
    const ms = rangeMs(w, addDays(w, 7), isQuestTask);
    wb.style.width = Math.min(100, ms / 36e5 / (state.settings.weeklyGoal || 1) * 100) + '%';
  }
  const live = $('.sess.live');
  if (live && state.running) {
    const mins = (Date.now() - state.running.start) / 60000;
    live.style.height = Math.max(14, mins * hourPx() / 60) + 'px';
  }
  const now = $('.timeline .now');
  if (now) { const d = new Date(); now.style.top = ((d.getHours() * 60 + d.getMinutes()) * hourPx() / 60) + 'px'; }
  if (state.running) {
    const t = taskById(state.running.taskId);
    document.title = fmtClock(Date.now() - state.running.start) + ' · ' + (t ? t.title : 'Leitstern');
  } else document.title = 'Leitstern';
}
function hourPx() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hour')) || 52; }
setInterval(tick, 1000);

// ---------------------------------------------------------------- Bausteine
function chip(q) { return q ? `<span class="chip"><i class="c" style="background:${q.color}"></i>${esc(q.name)}</span>` : ''; }

function taskItem(t, { reorder = false, showDate = false } = {}) {
  const q = t.questId && questById(t.questId);
  const running = state.running && state.running.taskId === t.id;
  const est = t.estimate ? `<span>≈ ${fmtDur(t.estimate * 60000)}</span>` : '';
  return `<li class="task card ${t.done ? 'done' : ''} ${running ? 'running' : ''}" style="--qc:${q ? q.color : 'var(--line)'}" data-id="${t.id}">
    <button class="check" data-act="done" aria-label="${t.done ? 'Als offen markieren' : 'Erledigt'}">${ICON.check}</button>
    <div class="t-body">
      <div class="t-title" data-act="edit">${esc(t.title)}</div>
      <div class="t-meta">${chip(q)}${showDate && t.date ? `<span>${relDay(t.date)}</span>` : ''}<span data-tracked="${t.id}"></span>${est}${t.notes ? ICON.note : ''}</div>
    </div>
    ${t.done ? '' : `<button class="play" data-act="timer" aria-label="${running ? 'Timer pausieren' : 'Timer starten'}">${running ? ICON.pause : ICON.play}</button>`}
    ${reorder && !t.done ? `<div class="reorder"><button data-act="up" aria-label="Nach oben">▲</button><button data-act="down" aria-label="Nach unten">▼</button></div>` : ''}
  </li>`;
}

function bindTaskActions(root) {
  root.addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    const li = e.target.closest('.task');
    if (!btn || !li) return;
    const t = taskById(li.dataset.id);
    if (!t) return;
    const act = btn.dataset.act;
    if (act === 'done') {
      const willBeDone = !t.done;
      setDone(t, willBeDone);
      if (willBeDone) { btn.classList.add('pop'); setTimeout(render, 260); toast('Erledigt ✓', 'Rückgängig', () => { setDone(t, false); render(); }); }
      else render();
    } else if (act === 'timer') { toggleTimer(t.id); render(); }
    else if (act === 'edit') openTaskSheet(t);
    else if (act === 'up') { moveInList(t, -1); render(); }
    else if (act === 'down') { moveInList(t, 1); render(); }
  });
}

function questOptions(selected, emptyLabel = 'Ohne Ziel') {
  return `<option value="">${emptyLabel}</option>` + activeQuests().map(q => `<option value="${q.id}" ${q.id === selected ? 'selected' : ''}>${esc(q.name)}</option>`).join('');
}

// Tages-Logbuch: links die Uhrzeit, rechts die tatsächlich gearbeitete Zeit.
function logbook(k) {
  const from = parseKey(k).getTime(), to = parseKey(addDays(k, 1)).getTime();
  const hp = hourPx();
  let hours = '';
  for (let h = 0; h < 24; h++) hours += `<div class="hr" style="top:${h * hp}px"><span>${pad(h)}:00</span></div>`;
  const blocks = allSessions().filter(s => overlap(s, from, to) > 0).map(s => {
    const t = taskById(s.taskId);
    const st = Math.max(s.start, from), en = Math.min(sessionEnd(s), to);
    const top = (st - from) / 36e5 * hp, height = Math.max(14, (en - st) / 36e5 * hp);
    const c = questColor(t);
    return `<div class="sess ${s.live ? 'live' : ''}" data-sess="${s.id}" style="top:${top}px;height:${height}px;${c ? '--qc:' + c : ''}">
      <b>${esc(t ? t.title : 'Gelöschte Aufgabe')}</b>${fmtTime(st)}–${s.live ? 'jetzt' : fmtTime(en)}</div>`;
  }).join('');
  const isToday = k === todayKey();
  return `<div class="timeline">${hours}${isToday ? '<div class="now"></div>' : ''}${blocks}</div>`;
}

function bindLogbook(root) {
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-sess]');
    if (!b) return;
    if (b.dataset.sess === 'live') { const t = taskById(state.running.taskId); if (t) openTaskSheet(t); return; }
    const s = state.sessions.find(x => x.id === b.dataset.sess);
    if (s) openSessionSheet(s);
  });
}

// ---------------------------------------------------------------- Ansichten
const VIEWS = {};

VIEWS.heute = () => {
  const k = todayKey();
  const list = tasksOn(k);
  const open = list.filter(t => !t.done);
  const qOpen = open.filter(isQuestTask), oOpen = open.filter(t => !isQuestTask(t));
  const done = list.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const goal = state.settings.weeklyGoal;
  const mode = state.ui.todayMode;
  return `
  <div class="day-head">
    <div><h1>${longDate(k)}</h1><p class="sub">${open.length ? open.length + (open.length === 1 ? ' offene Aufgabe' : ' offene Aufgaben') : 'Alles erledigt für heute.'}</p></div>
    <div class="hours">
      <div class="big"><span data-sum="today"></span><small>Std. heute</small></div>
      <div class="bar"><i data-weekbar></i></div>
      <div class="goal"><span data-sum="week"></span> von ${goal} Ziel-Stunden diese Woche</div>
    </div>
  </div>
  <div class="only-mobile" style="margin-top:16px"><div class="seg" id="mode-seg">
    <button data-mode="liste" class="${mode === 'liste' ? 'on' : ''}">Liste</button>
    <button data-mode="logbuch" class="${mode === 'logbuch' ? 'on' : ''}">Logbuch</button>
  </div></div>
  <div class="today-grid" data-mode="${mode}">
    <div class="list-col">
      <h2>Ziel-Arbeit</h2>
      ${addForm()}
      <ul class="tasks" id="list-q">${qOpen.map(t => taskItem(t, { reorder: true })).join('') || (activeQuests().length ? '<li class="empty">Was bringt dich heute deinen Zielen näher?</li>' : '<li class="empty">Lege unter <a href="#ziele">Ziele</a> fest, worauf du hinarbeitest.</li>')}</ul>
      <details class="fold" ${state.ui.otherOpen ? 'open' : ''} id="fold-other">
        <summary><h2>Sonstiges · ${oOpen.length}</h2></summary>
        <ul class="tasks">${oOpen.map(t => taskItem(t, { reorder: true })).join('') || '<li class="empty">Nichts weiter.</li>'}</ul>
      </details>
      <h2>Erledigt · ${done.length}</h2>
      <ul class="tasks">${done.map(t => taskItem(t)).join('') || '<li class="empty">Hier sammelt sich, was du heute geschafft hast.</li>'}</ul>
    </div>
    <div class="log-col">
      <div class="card log-wrap">
        <div class="log-head"><strong>Logbuch</strong><button class="btn small ghost" id="add-time">${ICON.plus} Zeit nachtragen</button></div>
        <div class="log-scroll">${logbook(k)}</div>
      </div>
    </div>
  </div>`;
};

function addForm() {
  const pos = state.ui.addPos;
  return `<form class="card add-task" id="add-form" autocomplete="off">
    <input id="add-input" placeholder="Neue Aufgabe…" enterkeyhint="done" aria-label="Neue Aufgabe">
    <select id="add-quest" aria-label="Ziel">${questOptions(state.ui.addQuest)}</select>
    <div class="pos" role="group" aria-label="Position"><button type="button" data-pos="top" class="${pos === 'top' ? 'on' : ''}">Oben</button><button type="button" data-pos="bottom" class="${pos === 'bottom' ? 'on' : ''}">Unten</button></div>
  </form>`;
}

function bindAddForm(date) {
  const form = $('#add-form');
  if (!form) return;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#add-input');
    const t = addTask(input.value, { date, questId: $('#add-quest').value || null, pos: state.ui.addPos });
    if (t) { input.value = ''; render(); $('#add-input')?.focus(); }
  });
  $('#add-quest').addEventListener('change', e => { state.ui.addQuest = e.target.value; save(); });
  form.querySelectorAll('[data-pos]').forEach(b => b.addEventListener('click', () => { state.ui.addPos = b.dataset.pos; save(); render(); }));
}

VIEWS.heuteBind = () => {
  bindAddForm(todayKey());
  bindTaskActions($('#view'));
  bindLogbook($('.log-col'));
  $('#mode-seg')?.addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    state.ui.todayMode = b.dataset.mode; save(); rendered = ''; render();
  });
  $('#fold-other').addEventListener('toggle', e => { state.ui.otherOpen = e.target.open; save(); });
  $('#add-time').addEventListener('click', () => openAddTimeSheet());
};

VIEWS.plan = () => {
  const t = todayKey();
  const days = [];
  for (let i = 0; i < 7; i++) days.push(addDays(t, i));
  const dayCard = k => {
    const list = tasksOn(k).filter(x => !x.done);
    const doneN = tasksOn(k).filter(x => x.done).length;
    const est = list.reduce((a, x) => a + (x.estimate || 0), 0);
    return `<section class="card plan-day ${k === t ? 'is-today' : ''}" data-day="${k}">
      <h3>${relDay(k)} <small>${shortDate(k)}${est ? ' · ≈ ' + fmtDur(est * 60000) : ''}${doneN ? ' · ' + doneN + ' erledigt' : ''}</small></h3>
      <ul class="tasks">${list.map(x => taskItem(x, { reorder: true })).join('')}</ul>
      <form class="mini-add" data-day="${k}" autocomplete="off"><input placeholder="Aufgabe hinzufügen…" enterkeyhint="done" aria-label="Aufgabe für ${relDay(k)}"></form>
    </section>`;
  };
  const bl = backlog();
  return `
  <h1>Plan</h1>
  <p class="sub">Verteile Aufgaben auf Tage, nicht auf Uhrzeiten. Die Reihenfolge bestimmt, was im Fokus als Nächstes kommt.</p>
  <h2>Nächste 7 Tage</h2>
  <div class="plan-days">${days.map(dayCard).join('')}</div>
  <h2>Später · ${bl.length}</h2>
  <section class="card plan-day" data-day="">
    <ul class="tasks">${bl.map(x => taskItem(x, { reorder: true })).join('') || '<li class="muted" style="font-size:14px">Ideen und Aufgaben ohne festen Tag.</li>'}</ul>
    <form class="mini-add" data-day="" autocomplete="off"><input placeholder="Für später notieren…" enterkeyhint="done" aria-label="Aufgabe für später"></form>
  </section>`;
};
VIEWS.planBind = () => {
  bindTaskActions($('#view'));
  document.querySelectorAll('.mini-add').forEach(f => f.addEventListener('submit', e => {
    e.preventDefault();
    const input = f.querySelector('input');
    const day = f.dataset.day || null;
    if (addTask(input.value, { date: day, pos: 'bottom' })) {
      render();
      document.querySelector(`.mini-add[data-day="${day || ''}"] input`)?.focus();
    }
  }));
};

VIEWS.fokus = () => {
  const t = focusTask();
  const queue = focusQueue();
  const doneToday = tasksOn(todayKey()).filter(x => x.done).length;
  if (!t) {
    return `<div class="focus"><div class="done-state">${ICON.star}</div>
      <div class="f-title">${doneToday ? 'Alles geschafft.' : 'Nichts geplant.'}</div>
      <p class="sub">${doneToday ? doneToday + ' Aufgaben heute erledigt. Gönn dir eine Pause.' : 'Plane unter „Heute“ oder „Plan“, was du heute angehen willst.'}</p>
      <div class="controls"><a class="btn" href="#heute">Zu Heute</a><a class="btn" href="#rueckblick">Rückblick</a></div></div>`;
  }
  const q = t.questId && questById(t.questId);
  const running = state.running && state.running.taskId === t.id;
  const idx = queue.indexOf(t);
  const next = queue.filter(x => x !== t)[0];
  return `<div class="focus" data-id="${t.id}">
    <div class="count">Aufgabe ${idx + 1} von ${queue.length}${doneToday ? ' · ' + doneToday + ' erledigt' : ''}</div>
    <div class="f-title">${esc(t.title)}</div>
    ${chip(q)}
    <div class="timer ${running ? 'on' : ''}" data-tracked="${t.id}" data-always="1">0:00</div>
    <div class="est">${t.estimate ? 'Geschätzt: ' + fmtDur(t.estimate * 60000) : ''}</div>
    <div class="controls">
      <button class="btn ${running ? '' : 'primary'}" id="f-timer">${running ? ICON.pause + ' Pause' : ICON.play + ' Start'}</button>
      <button class="btn primary" id="f-done" style="background:var(--ok);border-color:var(--ok)">${ICON.check} Erledigt</button>
      <button class="btn ghost" id="f-skip">Später</button>
    </div>
    <textarea id="f-notes" placeholder="Notizen zu dieser Aufgabe…">${esc(t.notes)}</textarea>
    <div class="next">${next ? 'Danach: ' + esc(next.title) : 'Das ist die letzte Aufgabe für heute.'}</div>
  </div>`;
};
VIEWS.fokusBind = () => {
  const box = $('.focus[data-id]');
  if (!box) return;
  const t = taskById(box.dataset.id);
  const tracked = box.querySelector('[data-tracked]');
  // Im Fokus immer eine Uhr anzeigen, auch bei 0
  const origTick = () => { tracked.textContent = fmtClock(trackedMs(t.id)); };
  origTick();
  $('#f-timer').onclick = () => { toggleTimer(t.id); render(); };
  $('#f-done').onclick = () => completeInFocus(t);
  $('#f-skip').onclick = () => {
    if (state.running && state.running.taskId === t.id) stopTimer();
    t.order = nextOrder(t.date, 'bottom'); save(); render();
  };
  $('#f-notes').addEventListener('input', e => { t.notes = e.target.value; save(); });
};
function completeInFocus(t) {
  const wasRunning = state.running && state.running.taskId === t.id;
  setDone(t, true);
  const next = focusQueue()[0];
  if (wasRunning && next) startTimer(next.id); // nahtlos weiterarbeiten
  toast('Erledigt ✓ ' + (next ? 'Weiter geht’s.' : ''), 'Rückgängig', () => { setDone(t, false); render(); });
  render();
}

VIEWS.ziele = () => {
  const quests = activeQuests();
  const archived = state.quests.filter(q => q.archived);
  const w = startOfWeek(todayKey());
  const y = parseKey(todayKey()).getFullYear();
  const qCard = q => {
    const week = rangeMs(w, addDays(w, 7), t => t && t.questId === q.id);
    const total = state.sessions.filter(s => taskById(s.taskId)?.questId === q.id).reduce((a, s) => a + s.end - s.start, 0)
      + (state.running && taskById(state.running.taskId)?.questId === q.id ? Date.now() - state.running.start : 0);
    const open = state.tasks.filter(t => t.questId === q.id && !t.done).length;
    const done = state.tasks.filter(t => t.questId === q.id && t.done).length;
    return `<article class="card quest" style="--qc:${q.color}" data-q="${q.id}">
      <div class="row"><span class="chip"><i class="c" style="background:${q.color}"></i>Ziel</span><span class="spacer"></span><button class="btn small ghost" data-edit="${q.id}">Bearbeiten</button></div>
      <h3>${esc(q.name)}</h3>
      ${q.why ? `<p class="why">${esc(q.why)}</p>` : '<p class="why muted">Warum ist dir das wichtig?</p>'}
      <div class="stat"><div><b>${fmtH(week)}</b>Std. diese Woche</div><div><b>${fmtH(total)}</b>Std. gesamt</div><div><b>${done}/${done + open}</b>Aufgaben</div></div>
    </article>`;
  };
  return `
  <h1>Ziele</h1>
  <p class="sub">Von der Vision bis zur einzelnen Stunde: Jede Aufgabe kann zu einem Ziel gehören. Zeit auf Ziel-Aufgaben zählt als Ziel-Stunde.</p>
  <h2>Vision</h2>
  <div class="card vision">
    <div class="field"><label for="v-vision">Wer möchte ich sein, was will ich im Leben erreichen?</label><textarea id="v-vision" placeholder="Meine langfristige Vision…">${esc(state.settings.vision)}</textarea></div>
    <div class="field"><label for="v-year">Was ist mein Ziel für ${y}?</label><textarea id="v-year" placeholder="Dieses Jahr will ich…">${esc(state.settings.yearGoal)}</textarea></div>
  </div>
  <h2>Aktuelle Ziele · ${quests.length}</h2>
  <p class="sub" style="margin-top:-4px;font-size:14px">Tipp: Wenige Ziele gleichzeitig (etwa drei) halten den Fokus klar.</p>
  <div class="quests">${quests.map(qCard).join('')}
    <button class="card quest empty" id="new-quest" style="--qc:var(--line);cursor:pointer;font-weight:600;color:var(--text-2)">${ICON.plus} Neues Ziel</button>
  </div>
  ${archived.length ? `<details class="fold"><summary><h2>Archiv · ${archived.length}</h2></summary><div class="quests">${archived.map(qCard).join('')}</div></details>` : ''}`;
};
VIEWS.zieleBind = () => {
  $('#v-vision').addEventListener('input', e => { state.settings.vision = e.target.value; save(); });
  $('#v-year').addEventListener('input', e => { state.settings.yearGoal = e.target.value; save(); });
  $('#new-quest').onclick = () => openQuestSheet(null);
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openQuestSheet(questById(b.dataset.edit)));
};

let reviewWeek = null; // Montag der angezeigten Woche
VIEWS.rueckblick = () => {
  const w = reviewWeek || startOfWeek(todayKey());
  const wEnd = addDays(w, 7);
  const iw = isoWeek(w);
  const goal = state.settings.weeklyGoal;
  const questMs = rangeMs(w, wEnd, isQuestTask);
  const allMs = rangeMs(w, wEnd);
  const doneTasks = state.tasks.filter(t => t.done && t.doneAt && t.doneAt >= parseKey(w).getTime() && t.doneAt < parseKey(wEnd).getTime())
    .sort((a, b) => a.doneAt - b.doneAt);
  const days = [...Array(7)].map((_, i) => addDays(w, i));
  // Balken pro Tag, gestapelt nach Ziel
  const perDay = days.map(k => {
    const parts = activeQuests().concat(state.quests.filter(q => q.archived)).map(q => ({ q, ms: rangeMs(k, addDays(k, 1), t => t && t.questId === q.id) })).filter(p => p.ms > 0);
    const other = rangeMs(k, addDays(k, 1), t => !isQuestTask(t));
    return { k, parts, other, total: parts.reduce((a, p) => a + p.ms, 0) + other };
  });
  const maxDay = Math.max(36e5 * 2, ...perDay.map(d => d.total));
  const chart = perDay.map(d => `<div class="col" title="${relDay(d.k)}: ${fmtDur(d.total)}"><div class="stack" style="height:${d.total / maxDay * 100}%">
      ${d.parts.map(p => `<i style="height:${p.ms / d.total * 100}%;background:${p.q.color}"></i>`).join('')}
      ${d.other ? `<i style="height:${d.other / d.total * 100}%;background:var(--text-3);opacity:.35"></i>` : ''}
    </div></div>`).join('');
  const labels = perDay.map(d => `<div>${WD[parseKey(d.k).getDay()]}<br>${fmtH(d.total)}</div>`).join('');
  const qRows = state.quests.map(q => ({ q, ms: rangeMs(w, wEnd, t => t && t.questId === q.id) })).filter(x => x.ms > 0 || !x.q.archived);
  const maxQ = Math.max(1, ...qRows.map(x => x.ms));
  const rev = state.reviews[iw.key] || {};
  const thisWeek = w === startOfWeek(todayKey());

  // Wochen-Kalender (Logbuch der ganzen Woche), 6–24 Uhr
  const H0 = 6, H1 = 24, px = 26;
  let hoursCol = '<div class="wc-hours">';
  let lines = '';
  for (let h = H0; h <= H1; h++) { hoursCol += `<span style="top:${(h - H0) * px}px">${h}</span>`; lines += `<div class="wc-line" style="top:${(h - H0) * px}px"></div>`; }
  hoursCol += '</div>';
  const cols = days.map(k => {
    const from = parseKey(k).getTime() + H0 * 36e5, to = parseKey(k).getTime() + H1 * 36e5;
    const blocks = allSessions().filter(s => overlap(s, from, to) > 0).map(s => {
      const t = taskById(s.taskId);
      const st = Math.max(s.start, from), en = Math.min(sessionEnd(s), to);
      const c = questColor(t);
      return `<div class="sess ${s.live ? 'live' : ''}" data-sess="${s.id}" title="${esc(t ? t.title : '')}" style="top:${(st - from) / 36e5 * px}px;height:${Math.max(6, (en - st) / 36e5 * px)}px;${c ? '--qc:' + c : ''}">${(en - st) > 30 * 60000 ? esc(t ? t.title : '') : ''}</div>`;
    }).join('');
    return `<div class="wc-col">${lines}${blocks}</div>`;
  }).join('');
  const heads = days.map(k => `<div class="wc-head ${k === todayKey() ? 'today' : ''}">${WD[parseKey(k).getDay()]} ${shortDate(k)}</div>`).join('');

  return `
  <div class="row" style="flex-wrap:wrap">
    <div><h1>Rückblick</h1><p class="sub">KW ${iw.week} · ${shortDate(w)} – ${shortDate(addDays(w, 6))}${thisWeek ? ' · diese Woche' : ''}</p></div>
    <span class="spacer"></span>
    <div class="week-nav">
      <button class="btn small" id="wk-prev" aria-label="Vorige Woche">${ICON.left}</button>
      ${thisWeek ? '' : '<button class="btn small" id="wk-now">Heute</button>'}
      <button class="btn small" id="wk-next" aria-label="Nächste Woche">${ICON.right}</button>
    </div>
  </div>
  <div class="kpis">
    <div class="card kpi"><div class="v">${fmtH(questMs)}<small class="muted" style="font-size:14px"> / ${goal}</small></div><div class="l">Ziel-Stunden</div><div class="bar"><i style="width:${Math.min(100, questMs / 36e5 / (goal || 1) * 100)}%"></i></div></div>
    <div class="card kpi"><div class="v">${fmtH(allMs)}</div><div class="l">Stunden gesamt</div></div>
    <div class="card kpi"><div class="v">${allMs ? Math.round(questMs / allMs * 100) : 0} %</div><div class="l">Anteil Ziel-Arbeit</div></div>
    <div class="card kpi"><div class="v">${doneTasks.length}</div><div class="l">Erledigte Aufgaben</div></div>
  </div>
  <h2>Stunden pro Tag</h2>
  <div class="card"><div class="days-chart">${chart}</div><div class="days-labels">${labels}</div></div>
  <h2>Stunden pro Ziel</h2>
  <div class="card qbars">${qRows.map(x => `<div class="qbar"><div class="row"><span class="chip"><i class="c" style="background:${x.q.color}"></i>${esc(x.q.name)}</span><span class="spacer"></span><strong>${fmtH(x.ms)} Std.</strong></div><div class="bar"><i style="width:${x.ms / maxQ * 100}%;background:${x.q.color}"></i></div></div>`).join('') || '<div class="muted">Noch keine Ziele angelegt.</div>'}</div>
  <h2>Wochen-Logbuch</h2>
  <div class="card week-cal" id="week-cal"><div class="week-cal-inner"><div class="wc-head"></div>${heads}${hoursCol}${cols}</div></div>
  <h2>Reflexion</h2>
  <div class="card reflect">
    <div class="field"><label for="r-good">Was lief gut?</label><textarea id="r-good" data-r="good" placeholder="…">${esc(rev.good)}</textarea></div>
    <div class="field"><label for="r-bad">Was lief nicht so gut, und warum?</label><textarea id="r-bad" data-r="bad" placeholder="…">${esc(rev.bad)}</textarea></div>
    <div class="field"><label for="r-change">Was ändere ich nächste Woche?</label><textarea id="r-change" data-r="change" placeholder="…">${esc(rev.change)}</textarea></div>
    <div class="field"><label for="r-goal">Ziel-Stunden für die nächste Woche</label><textarea id="r-goal" data-r="next" placeholder="z. B. 15 Stunden: 8 Projekt, 4 Laufen, 3 Lernen" style="min-height:40px">${esc(rev.next)}</textarea></div>
  </div>
  <h2>Done-Liste · ${doneTasks.length}</h2>
  <div class="card"><ul class="done-list">${doneTasks.map(t => { const q = questById(t.questId); return `<li><span class="ok">✓</span><span style="flex:1">${esc(t.title)}</span>${q ? `<i class="c" style="width:8px;height:8px;border-radius:50%;background:${q.color}"></i>` : ''}<span class="muted">${WD[new Date(t.doneAt).getDay()]}</span></li>`; }).join('') || '<li class="muted">Noch nichts erledigt in dieser Woche.</li>'}</ul></div>`;
};
VIEWS.rueckblickBind = () => {
  const w = reviewWeek || startOfWeek(todayKey());
  $('#wk-prev').onclick = () => { reviewWeek = addDays(w, -7); render(); };
  $('#wk-next').onclick = () => { reviewWeek = addDays(w, 7); render(); };
  const now = $('#wk-now'); if (now) now.onclick = () => { reviewWeek = null; render(); };
  const key = isoWeek(w).key;
  document.querySelectorAll('[data-r]').forEach(el => el.addEventListener('input', () => {
    state.reviews[key] = Object.assign(state.reviews[key] || {}, { [el.dataset.r]: el.value });
    save();
  }));
  bindLogbook($('#week-cal'));
};

// ---------------------------------------------------------------- Sheets (Dialoge)
function openSheet(html, bind) {
  const sheet = $('#sheet'), bd = $('#sheet-backdrop');
  sheet.innerHTML = '<div class="grab"></div>' + html;
  sheet.hidden = false; bd.hidden = false;
  bd.onclick = closeSheet;
  bind(sheet);
  const first = sheet.querySelector('[autofocus]');
  if (first && matchMedia('(min-width: 700px)').matches) first.focus();
}
function closeSheet() {
  $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = '';
  render();
}

function openTaskSheet(t) {
  const sess = state.sessions.filter(s => s.taskId === t.id).sort((a, b) => b.start - a.start);
  const total = trackedMs(t.id);
  openSheet(`
    <h3>Aufgabe</h3>
    <form class="form" id="task-form" autocomplete="off">
      <label>Titel<input type="text" name="title" value="${esc(t.title)}" required autofocus></label>
      <label>Ziel<select name="questId">${questOptions(t.questId)}</select></label>
      <div class="two">
        <label>Tag<input type="date" name="date" value="${t.date || ''}"></label>
        <label>Geschätzt (Min.)<input type="number" name="estimate" min="0" step="5" inputmode="numeric" value="${t.estimate || ''}"></label>
      </div>
      <label class="check-row"><input type="checkbox" name="later" ${t.date ? '' : 'checked'}> Kein fester Tag („Später“)</label>
      <label>Notizen<textarea name="notes" placeholder="Details, Links, nächste Schritte…">${esc(t.notes)}</textarea></label>
      <div>
        <div class="row" style="font-size:13px;font-weight:650;color:var(--text-2);margin-bottom:6px">Erfasste Zeit: ${total ? fmtDur(total) : '–'}</div>
        <ul class="sess-list">${sess.slice(0, 8).map(s => `<li>${shortDate(dateKey(new Date(s.start)))} ${fmtTime(s.start)}–${fmtTime(s.end)}<span class="spacer"></span>${fmtDur(s.end - s.start)}<button type="button" class="btn small ghost danger" data-del-sess="${s.id}" aria-label="Zeiteintrag löschen">✕</button></li>`).join('')}</ul>
        <div class="row" style="margin-top:8px"><input type="number" id="add-min" min="1" step="5" placeholder="Minuten" inputmode="numeric" style="max-width:120px"><button type="button" class="btn small" id="add-min-btn">Zeit nachtragen</button></div>
      </div>
      <div class="actions">
        <button type="button" class="btn danger ghost" id="t-del">Löschen</button>
        <span class="spacer"></span>
        <button type="button" class="btn" id="t-cancel">Abbrechen</button>
        <button type="submit" class="btn primary">Speichern</button>
      </div>
    </form>`, sheet => {
    const f = sheet.querySelector('#task-form');
    const later = f.elements.later, date = f.elements.date;
    later.onchange = () => { if (later.checked) date.value = ''; else if (!date.value) date.value = todayKey(); };
    date.onchange = () => { later.checked = !date.value; };
    f.onsubmit = e => {
      e.preventDefault();
      const newDate = later.checked ? null : (date.value || todayKey());
      if (newDate !== t.date) { t.date = newDate; t.order = nextOrder(newDate, 'bottom'); }
      t.title = f.elements.title.value.trim() || t.title;
      t.questId = f.elements.questId.value || null;
      t.estimate = parseInt(f.elements.estimate.value, 10) || 0;
      t.notes = f.elements.notes.value;
      save(); closeSheet();
    };
    sheet.querySelector('#t-cancel').onclick = closeSheet;
    sheet.querySelector('#t-del').onclick = () => { deleteTask(t); closeSheet(); };
    sheet.querySelector('#add-min-btn').onclick = () => {
      const m = parseInt(sheet.querySelector('#add-min').value, 10);
      if (!m) return;
      const end = Date.now();
      state.sessions.push({ id: uid(), taskId: t.id, start: end - m * 60000, end });
      save(); toast(m + ' Min. nachgetragen'); openTaskSheet(t);
    };
    sheet.querySelectorAll('[data-del-sess]').forEach(b => b.onclick = () => {
      state.sessions = state.sessions.filter(s => s.id !== b.dataset.delSess);
      save(); openTaskSheet(t);
    });
  });
}

function openSessionSheet(s) {
  const t = taskById(s.taskId);
  const d = new Date(s.start);
  openSheet(`
    <h3>Zeiteintrag</h3>
    <form class="form" id="sess-form">
      <label>Aufgabe<input type="text" value="${esc(t ? t.title : 'Gelöschte Aufgabe')}" disabled></label>
      <div class="two">
        <label>Beginn<input type="time" name="start" value="${fmtTime(s.start)}"></label>
        <label>Ende<input type="time" name="end" value="${fmtTime(s.end)}"></label>
      </div>
      <div class="actions">
        <button type="button" class="btn danger ghost" id="s-del">Löschen</button>
        <span class="spacer"></span>
        ${t ? '<button type="button" class="btn" id="s-task">Aufgabe öffnen</button>' : ''}
        <button type="submit" class="btn primary">Speichern</button>
      </div>
    </form>`, sheet => {
    const f = sheet.querySelector('#sess-form');
    f.onsubmit = e => {
      e.preventDefault();
      const [sh, sm] = f.elements.start.value.split(':').map(Number);
      const [eh, em] = f.elements.end.value.split(':').map(Number);
      const st = new Date(d); st.setHours(sh, sm, 0, 0);
      const en = new Date(d); en.setHours(eh, em, 0, 0);
      if (en <= st) en.setDate(en.getDate() + 1);
      s.start = st.getTime(); s.end = en.getTime();
      save(); closeSheet();
    };
    sheet.querySelector('#s-del').onclick = () => { state.sessions = state.sessions.filter(x => x !== s); save(); closeSheet(); };
    const open = sheet.querySelector('#s-task'); if (open) open.onclick = () => openTaskSheet(t);
  });
}

function openAddTimeSheet() {
  const today = tasksOn(todayKey());
  const others = state.tasks.filter(t => t.date !== todayKey()).slice(-30);
  const now = new Date();
  const startDefault = pad(Math.max(0, now.getHours() - 1)) + ':' + pad(now.getMinutes());
  openSheet(`
    <h3>Zeit nachtragen</h3>
    <form class="form" id="addtime-form">
      <label>Aufgabe<select name="task">${today.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}${others.length ? '<optgroup label="Andere Tage">' + others.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('') + '</optgroup>' : ''}</select></label>
      <div class="two">
        <label>Beginn<input type="time" name="start" value="${startDefault}"></label>
        <label>Ende<input type="time" name="end" value="${fmtTime(now)}"></label>
      </div>
      <div class="actions"><span class="spacer"></span><button type="button" class="btn" id="at-cancel">Abbrechen</button><button type="submit" class="btn primary">Eintragen</button></div>
    </form>`, sheet => {
    const f = sheet.querySelector('#addtime-form');
    if (!f.elements.task.options.length) { f.innerHTML = '<p class="muted">Lege zuerst eine Aufgabe an.</p>'; return; }
    sheet.querySelector('#at-cancel').onclick = closeSheet;
    f.onsubmit = e => {
      e.preventDefault();
      const [sh, sm] = f.elements.start.value.split(':').map(Number);
      const [eh, em] = f.elements.end.value.split(':').map(Number);
      const st = new Date(); st.setHours(sh, sm, 0, 0);
      const en = new Date(); en.setHours(eh, em, 0, 0);
      if (en <= st) { toast('Ende muss nach dem Beginn liegen'); return; }
      state.sessions.push({ id: uid(), taskId: f.elements.task.value, start: st.getTime(), end: en.getTime() });
      save(); closeSheet();
    };
  });
}

function openQuestSheet(q) {
  const isNew = !q;
  const color = q ? q.color : COLORS[state.quests.length % COLORS.length];
  openSheet(`
    <h3>${isNew ? 'Neues Ziel' : 'Ziel bearbeiten'}</h3>
    <form class="form" id="q-form" autocomplete="off">
      <label>Name<input type="text" name="name" value="${esc(q?.name)}" placeholder="z. B. Halbmarathon laufen" required autofocus></label>
      <label>Warum ist dir das wichtig?<textarea name="why" placeholder="Wohin bringt dich dieses Ziel?">${esc(q?.why)}</textarea></label>
      <label>Farbe<div class="swatches">${COLORS.map(c => `<button type="button" data-c="${c}" class="${c === color ? 'on' : ''}" style="background:${c}" aria-label="Farbe ${c}"></button>`).join('')}</div></label>
      <div class="actions">
        ${isNew ? '' : `<button type="button" class="btn ghost" id="q-arch">${q.archived ? 'Wiederherstellen' : 'Archivieren'}</button><button type="button" class="btn ghost danger" id="q-del">Löschen</button>`}
        <span class="spacer"></span>
        <button type="button" class="btn" id="q-cancel">Abbrechen</button>
        <button type="submit" class="btn primary">Speichern</button>
      </div>
    </form>`, sheet => {
    let c = color;
    sheet.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      c = b.dataset.c; sheet.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b));
    });
    const f = sheet.querySelector('#q-form');
    f.onsubmit = e => {
      e.preventDefault();
      const name = f.elements.name.value.trim();
      if (!name) return;
      if (isNew) state.quests.push({ id: uid(), name, why: f.elements.why.value, color: c, archived: false });
      else Object.assign(q, { name, why: f.elements.why.value, color: c });
      save(); closeSheet();
    };
    sheet.querySelector('#q-cancel').onclick = closeSheet;
    if (!isNew) {
      sheet.querySelector('#q-arch').onclick = () => { q.archived = !q.archived; save(); closeSheet(); };
      sheet.querySelector('#q-del').onclick = () => {
        if (!confirm('Ziel „' + q.name + '“ löschen? Die Aufgaben bleiben erhalten, verlieren aber die Zuordnung.')) return;
        state.tasks.forEach(t => { if (t.questId === q.id) t.questId = null; });
        state.quests = state.quests.filter(x => x !== q);
        save(); closeSheet();
      };
    }
  });
}

function openSettings() {
  const s = state.settings;
  openSheet(`
    <h3>Einstellungen</h3>
    <form class="form" id="set-form">
      <label>Wochenziel (Ziel-Stunden)<input type="number" name="goal" min="1" max="100" inputmode="numeric" value="${s.weeklyGoal}"></label>
      <label>Erscheinungsbild<select name="theme">
        <option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>Wie System</option>
        <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Hell</option>
        <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dunkel</option>
      </select></label>
      <div>
        <div style="font-size:13px;font-weight:650;color:var(--text-2);margin-bottom:6px">Datensicherung</div>
        <p class="muted" style="font-size:13px;margin:0 0 8px">Deine Daten liegen nur auf diesem Gerät. Exportiere sie ab und zu als Datei, z. B. in iCloud Drive.</p>
        <div class="row" style="flex-wrap:wrap">
          <button type="button" class="btn small" id="exp">Exportieren</button>
          <label class="btn small" style="display:inline-flex;font-weight:600;color:var(--text)">Importieren<input type="file" id="imp" accept="application/json,.json" hidden></label>
          <button type="button" class="btn small ghost danger" id="wipe">Alles löschen</button>
        </div>
      </div>
      <p class="muted" style="font-size:12px;margin:0">Tastatur (Computer): N neue Aufgabe · F Fokus · Strg/⌘ + Enter im Fokus erledigen</p>
      <div class="actions"><span class="spacer"></span><button type="submit" class="btn primary">Fertig</button></div>
    </form>`, sheet => {
    const f = sheet.querySelector('#set-form');
    f.elements.theme.onchange = () => { s.theme = f.elements.theme.value; save(); applyTheme(); };
    f.onsubmit = e => {
      e.preventDefault();
      s.weeklyGoal = Math.max(1, parseInt(f.elements.goal.value, 10) || 15);
      s.theme = f.elements.theme.value;
      save(); closeSheet();
    };
    sheet.querySelector('#exp').onclick = () => {
      saveNow();
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'leitstern-backup-' + todayKey() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    sheet.querySelector('#imp').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || !Array.isArray(data.tasks) || !Array.isArray(data.quests)) throw new Error('Format');
        if (!confirm('Backup importieren? Die aktuellen Daten auf diesem Gerät werden ersetzt.')) return;
        state = Object.assign(freshState(), data);
        state.settings = Object.assign(freshState().settings, data.settings);
        state.ui = Object.assign(freshState().ui, data.ui);
        saveNow(); toast('Backup importiert'); closeSheet();
      } catch (err) { toast('Diese Datei ist kein gültiges Backup'); }
    };
    sheet.querySelector('#wipe').onclick = () => {
      if (!confirm('Wirklich alle Aufgaben, Ziele und Zeiten löschen? Das kann nicht rückgängig gemacht werden.')) return;
      state = freshState(); saveNow(); closeSheet();
    };
  });
}

// ---------------------------------------------------------------- Toast
let toastTimer;
function toast(msg, actionLabel, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  if (actionLabel) el.querySelector('button').onclick = () => { el.classList.remove('show'); action(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}

// ---------------------------------------------------------------- Tastatur
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if (e.key === 'Escape' && !$('#sheet').hidden) { closeSheet(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && route() === 'fokus') {
    const t = focusTask(); if (t) { e.preventDefault(); completeInFocus(t); } return;
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || !$('#sheet').hidden) return;
  if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    if (route() !== 'heute') location.hash = '#heute';
    setTimeout(() => $('#add-input')?.focus(), 30);
  } else if (e.key === 'f' || e.key === 'F') { location.hash = '#fokus'; }
});

// ---------------------------------------------------------------- Start
$('#btn-settings').onclick = openSettings;
window.addEventListener('hashchange', render);
// Tageswechsel um Mitternacht mitbekommen
let lastDay = todayKey();
setInterval(() => { if (todayKey() !== lastDay) { lastDay = todayKey(); render(); } }, 30000);
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service Worker:', err));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
