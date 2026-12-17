/* Leitstern – Tagesplaner mit Fokus-Timer, Kategorien und Wochenrückblick.
   Alle Daten bleiben lokal im Browser (localStorage). */
'use strict';

// ---------------------------------------------------------------- Speicher
const STORE_KEY = 'leitstern.v1';
const COLORS = ['#e0604f', '#e8a33d', '#3fa66b', '#3d8fd6', '#7b5fd8', '#d65a9e', '#2aa7a0', '#8a8f9c'];

function freshState() {
  return {
    version: 1,
    settings: { theme: 'dark', themeV2: true, pomo: { focus: 25, brk: 5 } },
    quests: [],
    tasks: [],
    sessions: [],
    running: null,
    reviews: {},
    attend: {},
    events: [],
    recurring: [],
    titles: {},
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
    if (!Array.isArray(s.events)) s.events = [];
    if (!Array.isArray(s.recurring)) s.recurring = [];
    if (!s.attend || typeof s.attend !== 'object') s.attend = {};
    s.settings.pomo = Object.assign({ focus: 25, brk: 5 }, s.settings.pomo);
    if (!s.settings.themeV2) { s.settings.theme = 'dark'; s.settings.themeV2 = true; }
    return s;
  } catch (e) {
    console.error(e);
    return freshState();
  }
}

function seed(s) {
  // Kleines Beispiel, damit die App beim ersten Öffnen nicht leer ist.
  // Hinweis: Kategorien heißen intern aus historischen Gründen „quests“ / „questId“.
  const q1 = { id: uid(), name: 'Studium', color: COLORS[3], archived: false };
  const q2 = { id: uid(), name: 'Sport', color: COLORS[2], archived: false };
  const q3 = { id: uid(), name: 'Haushalt', color: COLORS[1], archived: false };
  s.quests.push(q1, q2, q3);
  const t = todayKey();
  s.tasks.push(
    { id: uid(), title: 'Vorlesung nacharbeiten', questId: q1.id, date: t, order: 1, done: false, doneAt: null, notes: 'Tippe auf eine Aufgabe, um sie zu bearbeiten.', estimate: 60 },
    { id: uid(), title: '5 km locker laufen', questId: q2.id, date: t, order: 2, done: false, doneAt: null, notes: '', estimate: 35 },
    { id: uid(), title: 'Wäsche waschen', questId: q3.id, date: t, order: 3, done: false, doneAt: null, notes: '', estimate: 0 },
  );
  return s;
}

let state = load();
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(STORE_KEY, JSON.stringify(state)), 120);
  if (typeof syncSoon === 'function') syncSoon();
  if (typeof lockNotice === 'function') lockNotice();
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
function fmtHM(ms) {
  const m = Math.round(ms / 60000);
  const h = Math.floor(m / 60), r = m % 60;
  return h ? h + 'h ' + pad(r) + 'm' : r + 'm';
}
function fmtTime(ts) { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// Links in Notizen: erkennt http://, https:// und www.-Adressen. Satzzeichen am Ende (. , ; : ! ?) und
// schließende Klammern ohne passende öffnende gehören nicht zum Link. Liefert [{ index, text, href }].
function findLinks(text) {
  const s = String(text ?? ''), out = [], re = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const count = (str, ch) => str.split(ch).length - 1;
  let m;
  while ((m = re.exec(s))) {
    let url = m[0];
    for (;;) {
      const c = url.slice(-1);
      if (/[.,;:!?…]/.test(c) || (pairs[c] && count(url, c) > count(url, pairs[c]))) url = url.slice(0, -1);
      else break;
    }
    if (!/^(?:https?:\/\/|www\.)[^\s/.?#]/i.test(url)) continue; // nur „http://“ o. Ä. ohne Adresse
    out.push({ index: m.index, text: url, href: /^www\./i.test(url) ? 'https://' + url : url });
  }
  return out;
}
// Text → sicheres HTML: alles escaped, Zeilenumbrüche als <br>, erkannte Adressen als Links (öffnen in neuem Tab)
function linkifyHtml(text) {
  const s = String(text ?? ''), br = x => esc(x).replace(/\n/g, '<br>');
  let html = '', pos = 0;
  for (const l of findLinks(s)) {
    html += br(s.slice(pos, l.index)) + `<a class="note-link-inline" href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">${esc(l.text)}</a>`;
    pos = l.index + l.text.length;
  }
  return html + br(s.slice(pos));
}
// Link an einer Textstelle (oder überlappend mit einer Auswahl) finden
function linkAt(text, start, end = start) {
  return findLinks(text).find(l => start <= l.index + l.text.length && end >= l.index) || null;
}
function openLink(href) {
  if (!href) return;
  // Über einen echten Link öffnen: neuer Tab (iPhone-App: Safari) statt Popup-Fenster
  const a = Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener noreferrer' });
  document.body.appendChild(a); a.click(); a.remove();
}
// Notizfeld (textarea): Links direkt im Text unterstreichen und per Doppelklick öffnen; das Feld bleibt normal
// bearbeitbar. Ein Textfeld kann einzelne Wörter nicht formatieren, daher liegt darüber eine durchsichtige
// Ebene mit demselben Text, in der nur die Unterstreichung der Links sichtbar ist (klickt nicht mit).
function attachNoteLinks(ta) {
  if (!ta || ta._noteLinks) return;
  const wrap = document.createElement('div');
  wrap.className = 'note-wrap';
  ta.before(wrap);
  const mir = document.createElement('div');
  mir.className = 'note-mirror'; mir.setAttribute('aria-hidden', 'true');
  wrap.append(ta, mir);
  ta._noteLinks = mir;
  const COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'tabSize',
    'textTransform', 'textIndent', 'textAlign', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'wordBreak', 'overflowWrap'];
  let last = null;
  const layout = () => {
    const cs = getComputedStyle(ta);
    for (const k of COPY) mir.style[k] = cs[k];
    mir.style.top = ta.offsetTop + ta.clientTop + 'px'; mir.style.left = ta.offsetLeft + ta.clientLeft + 'px';
    mir.style.width = ta.clientWidth + 'px'; mir.style.height = ta.clientHeight + 'px';
    mir.scrollTop = ta.scrollTop;
  };
  const update = () => {
    if (ta.value !== last) {
      last = ta.value;
      const v = ta.value;
      let html = '', pos = 0;
      for (const l of findLinks(v)) { html += esc(v.slice(pos, l.index)) + `<span class="nl">${esc(l.text)}</span>`; pos = l.index + l.text.length; }
      mir.innerHTML = html + esc(v.slice(pos)) + '\u200b';
    }
    layout();
  };
  ta.addEventListener('input', update);
  ta.addEventListener('scroll', () => { mir.scrollTop = ta.scrollTop; });
  if (window.ResizeObserver) new ResizeObserver(layout).observe(ta);
  // Doppelklick auf einen Link öffnet ihn (Klick bleibt Bearbeiten)
  ta.addEventListener('dblclick', e => {
    const l = linkAt(ta.value, ta.selectionStart, ta.selectionEnd);
    if (!l) return;
    e.stopPropagation();
    ta.setSelectionRange(ta.selectionEnd, ta.selectionEnd);
    openLink(l.href);
  });
  update();
}
// Vollbild-Notizen (Handy): Links im bearbeitbaren Text als unterstrichene Spans; nur neu aufbauen, wenn sich die
// Aufteilung in Text/Link geändert hat, und die Schreibmarke dabei erhalten.
function relinkBlock(b) {
  const box = b.querySelector(':scope > .box');
  const nodes = [...b.childNodes].filter(n => n !== box);
  const text = nodes.map(n => n.nodeName === 'BR' ? '' : n.textContent).join('');
  const want = []; let pos = 0;
  for (const l of findLinks(text)) { if (l.index > pos) want.push([0, text.slice(pos, l.index)]); want.push([1, l.text]); pos = l.index + l.text.length; }
  if (pos < text.length) want.push([0, text.slice(pos)]);
  const have = [];
  for (const n of nodes) {
    if (n.nodeName === 'BR') continue;
    const isL = n.nodeType === 1 && n.classList.contains('nf-link') ? 1 : 0;
    if (n.nodeType === 1 && !isL && n.nodeName !== 'SPAN') return; // unbekanntes Element: in Ruhe lassen
    if (!isL && have.length && !have[have.length - 1][0]) have[have.length - 1][1] += n.textContent; else have.push([isL, n.textContent]);
  }
  if (have.filter(h => h[1]).map(h => h.join('|')).join('\n') === want.map(w => w.join('|')).join('\n')) return;
  // Schreibmarke als Zeichenposition merken
  const sel = getSelection();
  let caret = -1;
  if (sel.rangeCount && b.contains(sel.anchorNode)) {
    const r = document.createRange(); r.setStart(b, box ? 1 : 0); r.setEnd(sel.anchorNode, sel.anchorOffset);
    caret = r.toString().length;
  }
  nodes.forEach(n => n.remove());
  for (const [isL, t] of want) {
    if (isL) { const sp = document.createElement('span'); sp.className = 'nf-link'; sp.textContent = t; b.appendChild(sp); }
    else b.appendChild(document.createTextNode(t));
  }
  if (!text) b.appendChild(document.createElement('br'));
  if (caret >= 0) {
    let left = caret;
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (left <= n.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); return; }
      left -= n.length;
    }
  }
}
function bindEditorLinks(ed) {
  const relinkAll = () => { for (const b of ed.children) relinkBlock(b); };
  relinkAll();
  ed.addEventListener('input', e => { if (!e.isComposing) relinkAll(); });
  ed.addEventListener('compositionend', relinkAll);
  const hrefOf = sp => findLinks(sp.textContent)[0]?.href;
  ed.addEventListener('dblclick', e => { const sp = e.target.closest?.('.nf-link'); if (sp) { e.preventDefault(); openLink(hrefOf(sp)); } });
  // iPhone: Doppeltippen auf den Link (dblclick kommt in bearbeitbarem Text nicht zuverlässig an)
  let lastTap = null;
  ed.addEventListener('touchend', e => {
    const sp = e.target.closest?.('.nf-link'); const now = Date.now();
    if (sp && lastTap && lastTap.sp === sp && now - lastTap.t < 400) { e.preventDefault(); lastTap = null; openLink(hrefOf(sp)); return; }
    lastTap = sp ? { sp, t: now } : null;
  });
}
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
  if (state.running) list.push({ id: 'live', taskId: state.running.taskId, start: state.running.start, end: null, live: true, pauses: state.running.pauses });
  return list;
}
function trackedMs(taskId) {
  return allSessions().filter(s => s.taskId === taskId).reduce((a, s) => a + overlap(s, -Infinity, Infinity), 0);
}
// Anteil einer Sitzung innerhalb eines Zeitfensters
// Arbeitszeit einer Sitzung innerhalb eines Zeitfensters (kurze Pausen in s.pauses werden abgezogen)
function rawOverlap(a, b, from, to) { return Math.max(0, Math.min(b, to) - Math.max(a, from)); }
function overlap(s, from, to) {
  let ms = rawOverlap(s.start, sessionEnd(s), from, to);
  if (s.pauses) for (const [a, b] of s.pauses) ms -= rawOverlap(a, b, from, to);
  return Math.max(0, ms);
}
function pauseMs(s) { return (s.pauses || []).reduce((a, [x, y]) => a + (y - x), 0); }
function rangeMs(fromKey, toKeyExcl, filter = () => true) {
  const from = parseKey(fromKey).getTime(), to = parseKey(toKeyExcl).getTime();
  return allSessions().reduce((a, s) => {
    const t = sessTask(s);
    return filter(t, s) ? a + overlap(s, from, to) : a;
  }, 0);
}
const isCatTask = t => !!(t && t.questId && questById(t.questId));
// Zu einer Sitzung gehörende Aufgabe – bei besuchten Terminen ein Ersatzobjekt mit deren Kategorie
function sessTask(s) { return s.ev ? { questId: s.questId, title: s.title, ev: true } : taskById(s.taskId); }

// Unerledigte Aufgaben vergangener Tage wandern automatisch auf heute.
function rollOver() {
  const t = todayKey();
  let moved = genRecurring();
  for (const task of state.tasks.slice()) {
    if (task.done || !task.date || task.date >= t) continue;
    // Offene Wiederholung von früher: Gibt es schon einen neueren Termin derselben Serie und wurde nichts erfasst, fällt die alte weg
    if (task.recurId && !trackedMs(task.id) && state.tasks.some(x => x !== task && x.recurId === task.recurId && x.date && x.date > task.date && x.date <= t)) {
      state.tasks = state.tasks.filter(x => x !== task); moved++; continue;
    }
    task.date = t; moved++;
  }
  if (moved) save();
  return moved;
}

// ---------------------------------------------------------------- Wiederkehrende Aufgaben
// Eine Serie (state.recurring) beschreibt Titel, Kategorie, Wochentage. Für die nächsten Wochen werden daraus
// echte Aufgaben angelegt (mit recurId), die man ganz normal abhaken, verschieben oder löschen kann.
const RECUR_DAYS = 28;
const recurById = id => id && state.recurring.find(r => r.id === id);
function genRecurring() {
  if (!state.recurring.length) return 0;
  const t = todayKey();
  let n = 0;
  for (const r of state.recurring) {
    if (!r.weekdays || !r.weekdays.length) continue;
    for (let i = 0; i < RECUR_DAYS; i++) {
      const d = addDays(t, i);
      if (d < r.start || (r.until && d > r.until) || (r.skip || []).includes(d) || !recurOn(r, d)) continue;
      const id = 'r_' + r.id + '_' + d;
      if ((state.deleted && state.deleted[id]) || state.tasks.some(x => x.id === id || (x.recurId === r.id && x.recurDate === d))) continue;
      state.tasks.push({ id, title: r.title, questId: r.questId || null, date: d, order: nextOrder(d, 'bottom'), done: false, doneAt: null,
        notes: r.notes || '', estimate: r.estimate || 0, recurId: r.id, recurDate: d });
      n++;
    }
  }
  return n;
}
// Passt Tag d zur Serie? Wochentag stimmt und (bei „alle 2 Wochen“) richtige Woche ab Serienbeginn
function recurOn(r, d) {
  if (!r.weekdays.includes(parseKey(d).getDay())) return false;
  const every = r.every || 1;
  if (every === 1) return true;
  const weeks = Math.round((dayNum(startOfWeek(d)) - dayNum(startOfWeek(r.start))) / 7);
  return ((weeks % every) + every) % every === 0;
}
const recurLabel = r => (r.every || 1) === 2 ? 'Wiederholt sich alle 2 Wochen' : 'Wiederholt sich jede Woche';
// Nächster passender Tag ab k (inklusive)
function nextWeekday(k, weekdays) {
  for (let i = 0; i < 7; i++) { const d = addDays(k, i); if (weekdays.includes(parseKey(d).getDay())) return d; }
  return k;
}
// Zukünftige, noch unberührte Termine einer Serie entfernen (z. B. Wochentag abgewählt oder Serie beendet)
function dropFutureRecurring(rid, keep, filter = () => true) {
  const t = todayKey();
  state.tasks = state.tasks.filter(x => x === keep || x.recurId !== rid || x.done || !x.date || x.date < t || trackedMs(x.id) || (state.running && state.running.taskId === x.id) || !filter(x));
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
  rememberTitle(title, task.questId);
  save();
  return task;
}

// Kurze Pausen (bis 5 Min. 1 s) bei derselben Aufgabe: die Sitzung läuft als ein Block weiter,
// die Pause wird in s.pauses gemerkt und nicht als Arbeitszeit gezählt.
const SHORT_PAUSE_MS = 5 * 60 * 1000 + 1000;
function startTimer(taskId) {
  if (state.running && state.running.taskId === taskId) return;
  stopTimer();
  const now = Date.now();
  state.ui.focusId = taskId; // merken, damit der Fokus-Modus nach einer Pause bei dieser Aufgabe bleibt
  const last = state.sessions.filter(x => !x.ev).reduce((a, x) => (!a || x.end >= a.end ? x : a), null);
  if (last && last.taskId === taskId && now - last.end <= SHORT_PAUSE_MS && now >= last.end) {
    state.sessions = state.sessions.filter(x => x !== last);
    state.running = { taskId, start: last.start, pauses: [...(last.pauses || []), [last.end, now]], id: last.id };
  } else {
    state.running = { taskId, start: now };
  }
  save();
}
function stopTimer() {
  const r = state.running;
  if (!r) return;
  const end = Date.now();
  const sess = { id: r.id || uid(), taskId: r.taskId, start: r.start, end };
  if (r.pauses && r.pauses.length) sess.pauses = r.pauses;
  if (overlap(sess, -Infinity, Infinity) >= 500) state.sessions.push(sess);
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
  const r = recurById(task.recurId), skipDay = task.recurDate || task.date;
  if (r && skipDay && !(r.skip || []).includes(skipDay)) { r.skip = [...(r.skip || []), skipDay].slice(-200); }
  save();
  toast(r ? 'Termin gelöscht (Serie läuft weiter)' : 'Aufgabe gelöscht', 'Rückgängig', () => {
    if (r) r.skip = (r.skip || []).filter(d => d !== skipDay);
    state.tasks.push(task);
    state.sessions.push(...removedSessions);
    save(); render();
  });
}

// Wiederkehrende Aufgabe löschen: wie im Kalender fragen – nur diese, diese und folgende oder alle offenen
function askDeleteRecurring(t, rule) {
  openSheet(`
    <h3>Wiederkehrende Aufgabe löschen</h3>
    <p class="muted" style="margin:0 0 14px;font-size:14px">„${esc(t.title)}“ ${recurLabel(rule).replace('Wiederholt sich', 'wiederholt sich')}. Was möchtest du löschen?</p>
    <div class="form"><div class="choice-btns">
      <button type="button" class="btn danger" data-c="one">Nur diese Aufgabe</button>
      <button type="button" class="btn danger" data-c="next">Diese und alle folgenden</button>
      <button type="button" class="btn danger" data-c="all">Alle (Erledigtes bleibt)</button>
      <button type="button" class="btn ghost" data-c="x">Abbrechen</button>
    </div></div>`, sheet => {
    sheet.querySelector('.choice-btns').onclick = e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      const c = b.dataset.c;
      if (c === 'x') return closeSheet();
      if (c === 'one') { deleteTask(t); closeSheet(); return; }
      const snap = JSON.stringify({ tasks: state.tasks, recurring: state.recurring, sessions: state.sessions, running: state.running });
      const from = c === 'all' ? '' : (t.date || todayKey());
      // Offene Aufgaben der Serie ab dem Tag entfernen (erledigte bleiben als Verlauf)
      const gone = state.tasks.filter(x => x === t || (x.recurId === rule.id && !x.done && (x.date || '') >= from));
      for (const x of gone) if (state.running && state.running.taskId === x.id) state.running = null;
      state.tasks = state.tasks.filter(x => !gone.includes(x));
      if (c === 'all' || !from || from <= rule.start) state.recurring = state.recurring.filter(r => r !== rule);
      else rule.until = addDays(from, -1);
      for (const x of state.tasks) if (x.recurId === rule.id && !recurById(x.recurId)) { delete x.recurId; delete x.recurDate; }
      save(); closeSheet();
      toast(c === 'all' ? 'Serie gelöscht' : 'Diese und folgende gelöscht', 'Rückgängig', () => {
        Object.assign(state, JSON.parse(snap)); save(); render();
      });
    };
  });
}

// Fokus-Warteschlange: offene Aufgaben von heute in Plan-Reihenfolge.
function focusQueue() {
  return tasksOn(todayKey()).filter(t => !t.done);
}
// Aufgabe im Fokus: die laufende, sonst die zuletzt aktivierte (auch nach Pause), sonst die erste offene von heute
function focusTask() {
  if (state.running) { const t = taskById(state.running.taskId); if (t && !t.done) return t; }
  const last = state.ui.focusId && taskById(state.ui.focusId);
  if (last && !last.done && last.date === todayKey()) return last;
  return focusQueue()[0] || null;
}

// ---------------------------------------------------------------- Icons
const ICON = {
  heute: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.8v3.4M16 2.8v3.4"/><circle cx="12" cy="15" r="1.6" fill="currentColor"/></svg>',
  plan: '<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>',
  fokus: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg>',
  kategorien: '<svg viewBox="0 0 24 24"><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.4 1.4 0 0 1-2 0Z"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/></svg>',
  rueckblick: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  kalender: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M8 2.8v3.4M16 2.8v3.4M7.5 13h3M13.5 13h3M7.5 16.5h3"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  toTop: '<svg viewBox="0 0 24 24"><path d="M6 4.5h12M12 20V8.5M7.5 13 12 8.5l4.5 4.5"/></svg>',
  toBottom: '<svg viewBox="0 0 24 24"><path d="M6 19.5h12M12 4v11.5M7.5 11l4.5 4.5 4.5-4.5"/></svg>',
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
  { id: 'kalender', label: 'Kalender' },
  { id: 'kategorien', label: 'Kategorien' },
  { id: 'rueckblick', label: 'Rückblick' },
  { id: 'fokus', label: 'Fokus' },
];

// Ansicht wechseln OHNE neuen Eintrag in der Browser-Historie. So gibt es für die Vor/Zurück-Wischgeste
// von iOS (am Bildschirmrand) nichts zum Zurückspringen – sonst erscheint ein weißes Bild und die App springt auf „Heute“.
function go(hash) {
  if (location.hash === hash) return;
  history.replaceState(null, '', location.pathname + location.search + hash);
  render();
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
  const h = a.getAttribute('href');
  if (h.length < 2) return;
  e.preventDefault();
  go(h);
});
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
  if (typeof lockNotice === 'function') lockNotice();
  rollOver();
  applyTheme();
  const r = route();
  document.body.dataset.route = r;
  document.documentElement.style.setProperty('--hour', hourPx() + 'px');
  const nav = ROUTES.map(x => `<a href="#${x.id}" class="${x.id === r ? 'active' : ''}">${ICON[x.id]}<span>${x.label}</span></a>`).join('');
  $('.tabbar').innerHTML = nav;
  $('.tabs-desktop').innerHTML = ROUTES.map(x => `<a href="#${x.id}" class="${x.id === r ? 'active' : ''}">${x.label}</a>`).join('');
  const view = $('#view');
  const keepScroll = rendered === r ? window.scrollY : 0;
  const logScroll = $('.log-scroll')?.scrollTop;
  const calScroll = $('#cal') ? [$('#cal').scrollTop, $('#cal').scrollLeft] : null;
  // Fokus auf Eingabefeldern merken (z. B. Notizen im Fokus-Modus)
  const active = document.activeElement;
  const activeId = active && active.id && view.contains(active) ? active.id : null;
  const sel = activeId && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;

  closeCatMenu();
  view.innerHTML = VIEWS[r]();
  if (VIEWS[r + 'Bind']) VIEWS[r + 'Bind']();

  if (rendered === r) {
    window.scrollTo(0, keepScroll);
    if (logScroll != null && $('.log-scroll')) $('.log-scroll').scrollTop = logScroll;
    if (calScroll && $('#cal')) { $('#cal').scrollTop = calScroll[0]; $('#cal').scrollLeft = calScroll[1]; }
  } else {
    window.scrollTo(0, 0);
    scrollLogToNow();
    if (VIEWS[r + 'Enter']) VIEWS[r + 'Enter']();
  }
  if (activeId) { const el = document.getElementById(activeId); if (el) { el.focus(); if (sel && el.setSelectionRange) el.setSelectionRange(...sel); } }
  rendered = r;
  tick();
}

function scrollLogToNow() {
  const box = $('.log-scroll');
  if (!box) return;
  const h = new Date().getHours();
  const hourPxNow = hourPx();
  box.scrollTop = Math.max(0, (h - 2) * hourPxNow);
}

// Läuft jede Sekunde: aktualisiert nur Timer-Anzeigen, nicht die ganze Seite.
function tick() {
  document.querySelectorAll('[data-tracked]').forEach(el => {
    const ms = trackedMs(el.dataset.tracked);
    el.textContent = ms || el.dataset.always ? fmtClock(ms) : '';
  });
  const t = todayKey();
  document.querySelectorAll('[data-sum]').forEach(el => {
    if (el.dataset.sum === 'today') el.textContent = fmtHM(rangeMs(t, addDays(t, 1)));
    if (el.dataset.sum === 'week') { const w = startOfWeek(t); el.textContent = fmtHM(rangeMs(w, addDays(w, 7))); }
  });
  const d = new Date();
  const mins = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  document.querySelectorAll('.now').forEach(el => {
    const px = +el.dataset.px || hourPx(), h0 = +el.dataset.h0 || 0;
    el.style.top = ((mins - h0 * 60) * px / 60) + 'px';
  });
  document.querySelectorAll('.sess.live').forEach(el => {
    if (!state.running) return;
    const px = +el.dataset.px || hourPx();
    { const hh = Math.max(0.5, (Date.now() - Math.max(state.running.start, +el.dataset.from || 0)) / 36e5 * px); el.style.height = hh + 'px'; el.classList.toggle('tiny', hh < 12); }
  });
  pomoTick();
  if (state.pomo) {
    document.title = (state.pomo.phase === 'focus' ? 'Fokus ' : 'Pause ') + fmtClock(pomoLeft()) + ' · Leitstern';
  } else if (state.running) {
    const rt = taskById(state.running.taskId);
    document.title = fmtClock(trackedMs(state.running.taskId)) + ' · ' + (rt ? rt.title : 'Leitstern');
  } else document.title = 'Leitstern';
}
// ---------------------------------------------------------------- Zoom (Kalender und Logbuch)
// Stufenloser Zoom: Faktor zwischen ZOOM_MIN und ZOOM_MAX
const ZOOM_MIN = 0.35, ZOOM_MAX = 6;
function zoomOf(which) { const z = +state.ui['zoom_' + which]; return z > 0 ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) : 1; }
function hourPx() { return 48 * zoomOf('log'); }
function calPx() { return (isNarrowNow() ? 54 : 40) * zoomOf('cal'); }
function zoomControls(which) {
  const z = zoomOf(which);
  return `<div class="zoom" data-zoom="${which}" role="group" aria-label="Zoom">
    <button type="button" class="btn small ghost icon" data-zstep="-1" ${z <= ZOOM_MIN ? 'disabled' : ''} aria-label="Herauszoomen" title="Herauszoomen (Strg + Mausrad)">−</button>
    <button type="button" class="zoom-val" data-zstep="0" title="Zoom zurücksetzen">${Math.round(z * 100)} %</button>
    <button type="button" class="btn small ghost icon" data-zstep="1" ${z >= ZOOM_MAX ? 'disabled' : ''} aria-label="Hineinzoomen" title="Hineinzoomen (Strg + Mausrad)">+</button>
  </div>`;
}
// Setzt den Zoom und hält die Uhrzeit unter dem Mauszeiger (oder in der Mitte) an derselben Stelle
function setZoomTo(which, z, clientY) {
  z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
  const old = zoomOf(which);
  if (Math.abs(z - old) < 0.001) return;
  const box = which === 'cal' ? $('#cal') : $('.log-scroll');
  const oldPx = which === 'cal' ? calPx() : hourPx();
  let anchorHours = null, offset = 0;
  const headH = () => (which === 'cal' ? ($('.cal-head')?.offsetHeight || 0) : 0);
  if (box) {
    const r = box.getBoundingClientRect();
    offset = clientY != null ? clientY - r.top : r.height / 2;
    anchorHours = (box.scrollTop + offset - headH()) / oldPx;
  }
  state.ui['zoom_' + which] = Math.round(z * 1000) / 1000;
  render();
  const nb = which === 'cal' ? $('#cal') : $('.log-scroll');
  if (nb && anchorHours != null) nb.scrollTop = Math.max(0, anchorHours * (which === 'cal' ? calPx() : hourPx()) + headH() - offset);
  clearTimeout(setZoomTo.t); setZoomTo.t = setTimeout(save, 300);
}
function setZoom(which, dir, clientY) {
  if (dir === 0) return setZoomTo(which, 1, clientY);
  setZoomTo(which, zoomOf(which) * (dir > 0 ? 1.35 : 1 / 1.35), clientY);
}
// Handy-Kalender: Tag folgt dem Finger, Nachbartag gleitet herein, Einrasten mit Federbewegung
// Kopfzeile (Wochenleiste, Tagesüberschrift, Monat) des Handy-Kalenders direkt auf Tag k umstellen
function previewDayHead(k) {
  const d = parseKey(k), t = todayKey();
  document.querySelectorAll('#mcal-week [data-pick]').forEach(b => b.classList.toggle('sel', b.dataset.pick === k));
  const day = $('.mcal-day');
  if (day) { const ms = rangeMs(k, addDays(k, 1)); day.innerHTML = `${WD_LONG[d.getDay()]} – ${d.getDate()}. ${MON[d.getMonth()].slice(0, 3)}. ${d.getFullYear()}<span class="muted">${ms ? ' · ' + fmtHM(ms) + ' erfasst' : ''}</span>`; }
  const mon = $('.mcal-month');
  if (mon) mon.textContent = MON[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
  $('.mcal-today')?.classList.toggle('is-today', k === t);
}
// Einmal am Dokument gebunden (überlebt das Neuzeichnen). Kein Cooldown: Beginnt ein neuer Wisch, während der
// vorige noch einrastet, wird der vorige sofort abgeschlossen und der neue startet direkt vom neuen Tag aus.
let pagerPending = null;
function bindDayPager() {
  if (bindDayPager.on) return;
  bindDayPager.on = true;
  const base = -100 / 3; // mittlerer Tag sichtbar (Track ist 3 Tage breit)
  let x0 = 0, y0 = 0, dx = 0, mode = 'none', lastX = 0, lastT = 0, vx = 0;
  const setX = (px, anim) => {
    const track = $('#mcal-track'); if (!track) return;
    track.style.transition = anim ? 'transform .28s cubic-bezier(.22,.8,.3,1)' : 'none';
    track.style.transform = `translateX(calc(${base}% + ${px}px))`;
  };
  const nowWrap = v => { const n = $('#cal-now-wrap'); if (n) n.style.opacity = v; };
  document.addEventListener('touchstart', e => {
    mode = 'none';
    if (route() !== 'kalender' || e.touches.length > 1 || !e.target.closest || !e.target.closest('#cal') || !$('#mcal-track')) return;
    if (pagerPending) pagerPending(); // vorigen Wisch sofort abschließen
    const p = e.touches[0]; x0 = lastX = p.clientX; y0 = p.clientY; lastT = Date.now(); dx = 0; vx = 0; mode = null;
    // Listener direkt am berührten Element: Touch-Ereignisse gehen weiter dorthin, auch wenn das Neuzeichnen
    // es aus der Seite genommen hat (dann würden sie das Dokument nicht mehr erreichen).
    const tgt = e.target;
    const off = () => { tgt.removeEventListener('touchmove', onMove); tgt.removeEventListener('touchend', onEnd); tgt.removeEventListener('touchcancel', onEnd); };
    const onEnd = () => { off(); finish(); };
    tgt.addEventListener('touchmove', onMove, { passive: false });
    tgt.addEventListener('touchend', onEnd, { passive: true });
    tgt.addEventListener('touchcancel', onEnd, { passive: true });
  }, { passive: true });
  function onMove(e) {
    if (mode === 'none' || e.touches.length > 1) return;
    const p = e.touches[0], ddx = p.clientX - x0, ddy = p.clientY - y0;
    if (!mode) { if (Math.abs(ddx) < 8 && Math.abs(ddy) < 8) return; mode = Math.abs(ddx) > Math.abs(ddy) ? 'x' : 'y'; }
    if (mode !== 'x') return;
    e.preventDefault();
    const now = Date.now(); vx = (p.clientX - lastX) / Math.max(1, now - lastT); lastX = p.clientX; lastT = now;
    dx = ddx;
    nowWrap('0');
    setX(dx, false);
  }
  function finish() {
    if (mode !== 'x') { mode = 'none'; return; }
    mode = 'none';
    const pager = $('#mcal-pager'), track = $('#mcal-track');
    if (!pager || !track) return;
    const wPx = pager.clientWidth;
    const go = (Math.abs(dx) > wPx * 0.22 || Math.abs(vx) > 0.45) ? (dx < 0 ? 1 : -1) : 0;
    if (!go) { setX(0, true); nowWrap(''); return; }
    const target = addDays(calRange().start, go);
    setX(go > 0 ? -wPx : wPx, true);
    previewDayHead(target); // Kopfzeile sofort umstellen, nicht erst nach der Animation
    const done = () => {
      if (pagerPending !== done) return;
      pagerPending = null;
      track.removeEventListener('transitionend', done);
      calStart = target;
      const keep = $('#cal') ? $('#cal').scrollTop : 0;
      render();
      if ($('#cal')) $('#cal').scrollTop = keep;
    };
    pagerPending = done;
    track.addEventListener('transitionend', done);
    setTimeout(done, 420);
  }
}

// Handy-Kalender: Monatsübersicht (Tippen auf den Monat oben links), Tag antippen springt dorthin
function openMonthSheet(sel) {
  let m = sel.slice(0, 7) + '-01';
  const t = todayKey();
  const draw = sheet => {
    const first = parseKey(m), y = first.getFullYear(), mo = first.getMonth();
    const start = startOfWeek(m);
    const days = [...Array(42)].map((_, i) => addDays(start, i));
    const rows = days[35].slice(0, 7) === m.slice(0, 7) ? 6 : 5;
    sheet.querySelector('#mo-body').innerHTML = `
      <div class="mo-nav"><button type="button" class="btn small ghost" data-mo="-1" aria-label="Voriger Monat">‹</button>
        <b>${MON[mo]} ${y}</b><button type="button" class="btn small ghost" data-mo="1" aria-label="Nächster Monat">›</button></div>
      <div class="mo-grid">${['M', 'D', 'M', 'D', 'F', 'S', 'S'].map(x => `<span class="mo-wd">${x}</span>`).join('')}
        ${days.slice(0, rows * 7).map(k => { const d = parseKey(k); return `<button type="button" data-day="${k}" class="${d.getMonth() !== mo ? 'out' : ''} ${k === t ? 'today' : ''} ${k === sel ? 'sel' : ''}"><span>${d.getDate()}</span>${agendaOn(k).length ? '<i></i>' : ''}</button>`; }).join('')}
      </div>
      <button type="button" class="btn small" data-day="${t}" style="margin-top:12px;width:100%">Heute</button>`;
  };
  openSheet(`<h3>Monat</h3><div id="mo-body"></div>`, sheet => {
    draw(sheet);
    const shift = dir => { const d = parseKey(m); d.setMonth(d.getMonth() + dir, 1); m = dateKey(d); draw(sheet); };
    sheet.querySelector('#mo-body').addEventListener('click', e => {
      const nav = e.target.closest('[data-mo]'); if (nav) return shift(+nav.dataset.mo);
      const b = e.target.closest('[data-day]'); if (!b) return;
      calSlide = b.dataset.day > sel ? 1 : -1; calStart = b.dataset.day === t ? null : b.dataset.day; closeSheet();
    });
    bindSwipe(sheet.querySelector('#mo-body'), shift);
  });
}
// Seitlich wischen auf dem Handy: nächster/vorheriger Zeitraum
function bindSwipe(el, onSwipe) {
  if (!el) return;
  let x0 = 0, y0 = 0, t0 = 0, multi = false;
  el.addEventListener('touchstart', e => { multi = e.touches.length > 1; const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); }, { passive: true });
  el.addEventListener('touchend', e => {
    if (multi || document.body.classList.contains('dragging')) return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (Date.now() - t0 < 600 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) onSwipe(dx < 0 ? 1 : -1);
  }, { passive: true });
}
// Mit zwei Fingern zoomen (Safari auf iPhone/iPad liefert dafür gesture-Ereignisse)
// Während der Geste wird nur gestreckt (flüssig), am Ende einmal sauber neu gezeichnet.
function bindPinch(which, el) {
  if (!el || !('ongesturestart' in window)) return;
  const inner = () => el.querySelector(which === 'cal' ? '.cal-grid' : '.timeline');
  let base = 1, scale = 1, y = null;
  el.addEventListener('gesturestart', e => {
    e.preventDefault(); base = zoomOf(which); scale = 1; y = e.clientY;
    const g = inner(); if (g) { const r = el.getBoundingClientRect(); g.style.transformOrigin = `0 ${el.scrollTop + (y - r.top)}px`; }
  }, { passive: false });
  el.addEventListener('gesturechange', e => {
    e.preventDefault();
    scale = Math.min(ZOOM_MAX / base, Math.max(ZOOM_MIN / base, e.scale));
    const g = inner(); if (g) g.style.transform = `scaleY(${scale})`;
  }, { passive: false });
  el.addEventListener('gestureend', e => {
    e.preventDefault();
    const g = inner(); if (g) g.style.transform = '';
    setZoomTo(which, base * scale, y);
  }, { passive: false });
}
function bindZoom(which, scrollBox) {
  bindPinch(which, scrollBox);
  document.querySelectorAll(`.zoom[data-zoom="${which}"] [data-zstep]`).forEach(b => b.onclick = () => setZoom(which, +b.dataset.zstep));
  if (!scrollBox) return;
  scrollBox.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;        // Strg + Mausrad bzw. Zwei-Finger-Zoom auf dem Touchpad
    e.preventDefault();
    // Mausrad (große Sprünge) und Touchpad (viele kleine) gleich weich behandeln; pro Bild nur einmal neu zeichnen
    const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomQueue.factor *= Math.exp(-d * 0.0075); // Empfindlichkeit (höher = schneller)
    zoomQueue.which = which; zoomQueue.y = e.clientY;
    if (!zoomQueue.raf) zoomQueue.raf = requestAnimationFrame(() => {
      const q = zoomQueue; q.raf = 0;
      const f = q.factor; q.factor = 1;
      setZoomTo(q.which, zoomOf(q.which) * f, q.y);
    });
  }, { passive: false });
}
const zoomQueue = { factor: 1, raf: 0, which: 'cal', y: 0 };
function scheduleTick() {
  tick();
  let delay = 1000;
  if (state.running) { const ms = trackedMs(state.running.taskId); delay = 1000 - (ms % 1000) + 10; }
  setTimeout(scheduleTick, delay);
}
setTimeout(scheduleTick, 1000);

// ---------------------------------------------------------------- Bausteine
function chip(q) { return q ? `<span class="chip"><i class="c" style="background:${q.color}"></i>${esc(q.name)}</span>` : ''; }

// ---------------------------------------------------------------- To-Do-Liste
// To-Dos sind Aufgaben ohne Tag. Play macht daraus eine Aufgabe für heute (ganz oben, Kategorie „To-Do's“).
const TODO_CAT_NAME = "To-Do's";
function ensureTodoCat() {
  let q = state.quests.find(x => x.system === 'todo') || state.quests.find(x => x.name.toLowerCase().replace(/[’'`´]/g, '') === 'to-dos');
  if (!q) { q = { id: uid(), name: TODO_CAT_NAME, color: '#8a8f9c', archived: false, system: 'todo' }; state.quests.push(q); }
  if (q.archived) q.archived = false;
  q.system = 'todo';
  return q;
}
function activateTodo(t) {
  const k = todayKey();
  if (!t.questId || !questById(t.questId)) t.questId = ensureTodoCat().id;
  t.date = k; t.fromTodo = true;
  t.order = nextOrder(k, 'top');
  startTimer(t.id);
  save();
  toast('„' + t.title + '“ ist jetzt deine erste Aufgabe für heute');
}
// Offene To-Dos plus bereits aktivierte (bis sie erledigt sind)
function todoList() {
  const active = state.tasks.filter(t => t.fromTodo && !t.done && t.date).sort((a, b) => a.order - b.order);
  return [...active, ...backlog()];
}

function taskItem(t, { badge = '' } = {}) {
  const q = t.questId && questById(t.questId);
  const running = state.running && state.running.taskId === t.id;
  const est = t.estimate && !trackedMs(t.id) ? `<span class="est">≈ ${fmtHM(t.estimate * 60000)}</span>` : '';
  return `<li class="task ${t.done ? 'done' : ''} ${running ? 'running' : ''}" style="--qc:${q ? q.color : 'var(--line-2)'}" data-id="${t.id}">
    <div class="t-title" data-act="edit">${esc(t.title)}</div>
    <div class="t-row">
      <button class="check" data-act="done" aria-label="${t.done ? 'Als offen markieren' : 'Erledigt'}">${ICON.check}</button>
      ${chip(q)}
      ${badge ? `<span class="t-badge">${badge}</span>` : ''}${recurById(t.recurId) ? `<span class="t-recur" title="${recurLabel(recurById(t.recurId))}">↻</span>` : ''}<span class="tracked" data-tracked="${t.id}"></span>${est}
      ${t.done ? '' : `<button class="play" data-act="timer" aria-label="${!t.date ? 'Als Aufgabe für heute starten' : running ? 'Timer pausieren' : 'Timer starten'}">${running ? ICON.pause : ICON.play}</button>`}
      ${t.notes ? ICON.note : ''}
    </div>
  </li>`;
}

function bindTaskActions(root) {
  // #view bleibt beim Neuzeichnen bestehen: Klick-Handler nur einmal anhängen (sonst würde jeder Klick mehrfach ausgeführt)
  if (root.__taskActions) return;
  root.__taskActions = true;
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
    } else if (act === 'timer') { if (!t.date) activateTodo(t); else toggleTimer(t.id); render(); }
    else if (act === 'edit') openTaskSheet(t);
  });
}

// Eigene Kategorie-Auswahl mit Farbpunkt (ein natives <select> kann keine farbigen Punkte zeigen)
function catPicker(selected, { id = '', cls = '' } = {}) {
  const q = selected && questById(selected);
  return `<div class="catpick ${cls}" ${id ? `id="${id}"` : ''} data-value="${q ? q.id : ''}">
    <button type="button" class="catpick-btn" aria-haspopup="listbox" aria-label="Kategorie wählen">${catPickLabel(q)}</button>
  </div>`;
}
function setCatPick(picker, id) {
  const q = id && questById(id);
  picker.dataset.value = q ? q.id : '';
  const b = picker.querySelector('.catpick-btn'); if (b) b.innerHTML = catPickLabel(q);
}
function catPickLabel(q) {
  return `<i class="c" style="background:${q ? q.color : 'transparent'};${q ? '' : 'box-shadow:inset 0 0 0 1px var(--text-3)'}"></i><span>${q ? esc(q.name) : 'Ohne Kategorie'}</span><svg class="caret" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg>`;
}
let catMenu = null;
function closeCatMenu() { if (catMenu) { catMenu.el.remove(); catMenu.btn.setAttribute('aria-expanded', 'false'); catMenu = null; } }
function openCatMenu(picker) {
  closeCatMenu();
  const btn = picker.querySelector('.catpick-btn');
  const cur = picker.dataset.value;
  const opts = [{ id: '', name: 'Ohne Kategorie', color: '' }, ...activeQuests()];
  const el = document.createElement('div');
  el.className = 'catmenu'; el.setAttribute('role', 'listbox');
  el.innerHTML = opts.map(q => `<button type="button" role="option" data-v="${q.id}" class="${q.id === cur ? 'on' : ''}" aria-selected="${q.id === cur}">
      <i class="c" style="background:${q.color || 'transparent'};${q.color ? '' : 'box-shadow:inset 0 0 0 1px var(--text-3)'}"></i><span>${esc(q.name)}</span>${q.id === cur ? ICON.check : ''}</button>`).join('')
    + `<a href="#kategorien" class="catmenu-manage">${ICON.plus} Kategorien verwalten</a>`;
  document.body.appendChild(el);
  const r = btn.getBoundingClientRect();
  const w = Math.max(200, r.width);
  let left = Math.min(r.left, innerWidth - w - 8);
  let top = r.bottom + 6;
  if (top + el.offsetHeight > innerHeight - 10) top = Math.max(10, r.top - el.offsetHeight - 6);
  Object.assign(el.style, { left: Math.max(8, left) + 'px', top: top + 'px', minWidth: w + 'px' });
  btn.setAttribute('aria-expanded', 'true');
  catMenu = { el, btn, picker };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (b) {
      picker.dataset.value = b.dataset.v;
      btn.innerHTML = catPickLabel(questById(b.dataset.v));
      closeCatMenu();
      picker.dispatchEvent(new CustomEvent('catchange', { bubbles: true, detail: b.dataset.v }));
    } else if (e.target.closest('.catmenu-manage')) { closeCatMenu(); closeSheetSilently(); }
  });
  el.querySelector('.on, [data-v]')?.focus();
}
document.addEventListener('click', e => {
  const btn = e.target.closest('.catpick-btn');
  if (btn) { const p = btn.closest('.catpick'); if (catMenu && catMenu.picker === p) closeCatMenu(); else openCatMenu(p); return; }
  if (catMenu && !e.target.closest('.catmenu')) closeCatMenu();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && catMenu) { e.stopPropagation(); closeCatMenu(); } }, true);
window.addEventListener('resize', closeCatMenu);
document.addEventListener('scroll', e => { if (catMenu && !(e.target.closest && e.target.closest('.catmenu'))) closeCatMenu(); }, true);
function closeSheetSilently() { if (!$('#sheet').hidden) { $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = ''; } }


// ---------------------------------------------------------------- Termine (feste Zeitblöcke)
const EV_DEFAULT = '#7c8496';
// Wiederholung: e.repeat = { freq: 'none'|'daily'|'weekly'|'biweekly'|'monthly'|'yearly'|'custom',
//   interval, unit: 'day'|'week'|'month'|'year', weekdays: [0..6], until: 'YYYY-MM-DD'|null }, e.exceptions = [dateKeys]
const REPEAT_LABELS = { none: 'Nie', daily: 'Täglich', weekly: 'Wöchentlich', biweekly: 'Alle 2 Wochen', monthly: 'Monatlich', yearly: 'Jährlich', custom: 'Eigen …' };
function dayNum(k) { const [y, m, d] = k.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); }
function occursOn(e, k) {
  const r = e.repeat;
  if (!r || r.freq === 'none') return e.date === k;
  if (k < e.date) return false;
  if (r.until && k > r.until) return false;
  if (e.exceptions && e.exceptions.includes(k)) return false;
  const a = parseKey(e.date), b = parseKey(k);
  const diff = dayNum(k) - dayNum(e.date);
  const sameDom = a.getDate() === b.getDate();
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  switch (r.freq) {
    case 'daily': return true;
    case 'weekly': return diff % 7 === 0;
    case 'biweekly': return diff % 14 === 0;
    case 'monthly': return sameDom;
    case 'yearly': return sameDom && a.getMonth() === b.getMonth();
    case 'custom': {
      const n = Math.max(1, r.interval || 1);
      if (r.unit === 'day') return diff % n === 0;
      if (r.unit === 'week') {
        const days = r.weekdays && r.weekdays.length ? r.weekdays : [a.getDay()];
        const weeks = Math.round((dayNum(startOfWeek(k)) - dayNum(startOfWeek(e.date))) / 7);
        return weeks % n === 0 && days.includes(b.getDay());
      }
      if (r.unit === 'month') return sameDom && months % n === 0;
      if (r.unit === 'year') return sameDom && a.getMonth() === b.getMonth() && (b.getFullYear() - a.getFullYear()) % n === 0;
      return false;
    }
  }
  return false;
}
function isRecurring(e) { return !!(e.repeat && e.repeat.freq && e.repeat.freq !== 'none'); }
// Liefert die Termine eines Tages, wiederkehrende als Kopie mit dem Datum dieses Tages.
function eventsOn(k) {
  const out = [];
  const dayStart = dtMs(k, '00:00'), dayEnd = dtMs(addDays(k, 1), '00:00');
  for (const e of state.events || []) {
    const span = evSpan(e);
    for (let d = 0; d <= span; d++) {
      const startDay = addDays(k, -d);
      if (!occursOn(e, startDay)) continue;
      const occ = startDay === e.date ? Object.assign({}, e) : Object.assign({}, e, { date: startDay, endDate: addDays(startDay, span), occurrenceOf: e.id });
      occ.endDate = addDays(startDay, span);
      const [a, b] = evMs(occ);
      if (b > dayStart && a < dayEnd) { occ.day = k; out.push(occ); }
    }
  }
  return out.sort((x, y) => evMs(x)[0] - evMs(y)[0]);
}
// ---------------------------------------------------------------- iCloud-Kalender (nur lesen)
const ICAL_CACHE_KEY = 'leitstern.ical.v1';
let extInstances = [];      // aufgeklappte Termine im Zeitfenster
let icalStatus = { ok: null, msg: '', at: 0 };
function icalCfg() { return state.settings.ical || null; }
function icalConfigured() { const c = icalCfg(); return !!(c && c.url && c.key); }
let icalCalendars = [];     // aus dem letzten Abruf: [{ name }]
const ICAL_PALETTE = ['#a78bfa', '#5ab0f0', '#f08a5a', '#6fd08c', '#e86fa8', '#e8c35a'];
// Einstellungen je Kalender (Name, Farbe); Kalender 1 übernimmt die alten Einzel-Einstellungen
function icalCal(i) {
  const c = icalCfg() || {};
  const saved = (c.cals || [])[i] || {};
  return {
    name: saved.name || (i === 0 && c.name && c.name !== 'iCloud' ? c.name : '') || icalCalendars[i]?.name || (i === 0 ? 'iCloud' : 'Kalender ' + (i + 1)),
    color: saved.color || (i === 0 ? c.color : '') || ICAL_PALETTE[i % ICAL_PALETTE.length],
  };
}
function rebuildExt(text) {
  try {
    const now = Date.now();
    const parsed = ICS.parse(text);
    icalCalendars = (parsed.calendars || []).map((c, i) => ({ name: c.name || ('Kalender ' + (i + 1)) }));
    extInstances = ICS.expand(parsed, now - 120 * 864e5, now + 400 * 864e5);
  } catch (err) { console.warn('ICS', err); extInstances = []; }
}
(function loadIcalCache() {
  try { const c = JSON.parse(localStorage.getItem(ICAL_CACHE_KEY) || 'null'); if (c && c.text) { rebuildExt(c.text); icalStatus = { ok: true, msg: '', at: c.at || 0 }; } } catch (e) {}
})();
let icalBusy = false, icalPending = null;
function syncIcal(opts = {}) {
  // Läuft schon ein Abruf, auf dessen Ende warten und danach (mit evtl. neuen Daten) erneut abrufen
  if (icalBusy) return (icalPending = (icalPending || Promise.resolve()).then(() => new Promise(r => setTimeout(r, 50))).then(() => syncIcalNow(opts)));
  return syncIcalNow(opts);
}
async function syncIcalNow({ quiet = true } = {}) {
  if (!icalConfigured()) return false;
  while (icalBusy) await new Promise(r => setTimeout(r, 50));
  icalBusy = true;
  const c = icalCfg();
  try {
    const res = await fetch(c.url.trim(), { headers: { 'X-Leitstern-Key': c.key.trim() }, cache: 'no-store' });
    const text = await res.text();
    if (res.status === 401) throw new Error('Schlüssel passt nicht zum Worker.');
    if (!res.ok) throw new Error(text.slice(0, 140) || ('Fehler ' + res.status));
    if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('Die Antwort ist kein Kalender. Stimmt die Worker-Adresse?');
    localStorage.setItem(ICAL_CACHE_KEY, JSON.stringify({ at: Date.now(), text }));
    rebuildExt(text);
    icalStatus = { ok: true, msg: '', at: Date.now() };
    if ($('#sheet').hidden) render();
    return true;
  } catch (err) {
    icalStatus = { ok: false, msg: err.message === 'Failed to fetch' ? 'Worker nicht erreichbar. Stimmt die Adresse, und bist du online?' : err.message, at: icalStatus.at };
    if (!quiet) toast('iCloud-Kalender: ' + icalStatus.msg);
    return false;
  } finally { icalBusy = false; icalPending = null; }
}
function clearIcal() { localStorage.removeItem(ICAL_CACHE_KEY); extInstances = []; icalStatus = { ok: null, msg: '', at: 0 }; }
// Externe Termine eines Tages in derselben Form wie eigene Termine
function extOn(k) {
  if (!icalConfigured()) return [];
  const a = dtMs(k, '00:00'), b = dtMs(addDays(k, 1), '00:00');
  return extInstances.filter(x => x.endMs > a && x.startMs < b).map(x => {
    const sd = new Date(x.startMs), ed = new Date(x.allDay ? x.endMs - 1 : x.endMs);
    return {
      id: x.id, ext: true, cal: x.cal || 0, allDay: x.allDay, title: x.title, notes: [x.location, x.notes].filter(Boolean).join('\n'),
      date: dateKey(sd), start: fmtTime(x.startMs), endDate: dateKey(ed), end: x.allDay ? '23:59' : fmtTime(x.endMs),
      startMs: x.startMs, endMs: x.endMs, recurring: x.recurring, day: k, location: x.location, rawNotes: x.notes,
    };
  });
}
// Alle Termine eines Tages (eigene + iCloud), sortiert
function agendaOn(k) {
  const own = eventsOn(k).map(e => ({ ...e, day: k }));
  return [...own, ...extOn(k)].sort((x, y) => (y.allDay ? 1 : 0) - (x.allDay ? 1 : 0) || evMs(x)[0] - evMs(y)[0]);
}
function findExt(id) { const x = extInstances.find(e => e.id === id); return x ? extOn(dateKey(new Date(x.startMs))).find(e => e.id === id) : null; }
function openExtSheet(e) {
  const when = e.allDay
    ? (e.date === e.endDate ? `${longDate(e.date)}, ganztägig` : `${longDate(e.date)} – ${longDate(e.endDate)}, ganztägig`)
    : (e.date === e.endDate ? `${longDate(e.date)}, ${e.start} – ${e.end}` : `${longDate(e.date)} ${e.start} – ${longDate(e.endDate)} ${e.end}`);
  openSheet(`
    <h3><span class="ext-badge" style="--qc:${evColor(e)}"></span>${esc(e.title)}</h3>
    <div class="ext-info">
      <div>${esc(when)}${e.recurring ? ' · wiederkehrend' : ''}</div>
      ${e.location ? `<div class="muted">${linkifyHtml(e.location)}</div>` : ''}
      ${e.rawNotes ? `<p>${linkifyHtml(e.rawNotes)}</p>` : ''}
      <p class="muted" style="font-size:12.5px">Aus deinem Kalender „${esc(icalCal(e.cal || 0).name)}“. Ändern kannst du ihn in der Kalender-App auf dem iPhone.</p>
    </div>
    <div class="form"><div class="actions"><span class="spacer"></span><button type="button" class="btn primary" id="ext-ok">OK</button></div></div>`,
  sheet => { sheet.querySelector('#ext-ok').onclick = closeSheet; });
}

// ---------------------------------------------------------------- Termine im Rückblick zählen („Stattgefunden?“)
// e.track = true, e.trackFrom = 'YYYY-MM-DD' (erst ab diesem Tag fragen). state.attend['id|datum'] = { yes, sessionId }
const attKey = (e, date) => (e.occurrenceOf || e.id) + '|' + date;
function pendingAttendance() {
  const now = Date.now(), t = todayKey();
  const out = [];
  for (let i = 30; i >= 0; i--) {
    const k = addDays(t, -i);
    for (const e of eventsOn(k)) {
      if (!e.track || e.date !== k) continue;
      if (e.trackFrom && k < e.trackFrom) continue;
      const [, en] = evMs(e);
      if (en > now) continue;
      if (state.attend[attKey(e, e.date)]) continue;
      out.push(e);
    }
  }
  return out;
}
function recordAttendance(e, yes, minutes) {
  const series = findEvent(e.occurrenceOf || e.id);
  const key = attKey(e, e.date);
  const rec = { yes, at: Date.now() };
  if (yes) {
    const [st] = evMs(e);
    const sess = { id: uid(), ev: true, eventId: series ? series.id : e.id, questId: e.questId || null, title: e.title, start: st, end: st + Math.max(1, minutes) * 60000 };
    state.sessions.push(sess);
    rec.sessionId = sess.id; rec.minutes = minutes;
  }
  state.attend[key] = rec;
  save();
}
function resetAttendance(e) {
  const key = attKey(e, e.date), rec = state.attend[key];
  if (!rec) return;
  if (rec.sessionId) state.sessions = state.sessions.filter(x => x.id !== rec.sessionId);
  delete state.attend[key];
  save();
}
function attendanceCard() {
  const list = pendingAttendance();
  if (!list.length) return '';
  return `<h2>Stattgefunden? · ${list.length}</h2>
    <ul class="att-list" id="att-list">${list.map(e => {
      const [st, en] = evMs(e);
      const mins = Math.round((en - st) / 60000);
      const q = e.questId && questById(e.questId);
      return `<li class="att" data-ev="${e.id}" data-date="${e.date}" style="--qc:${evColor(e)}">
        <div class="att-main"><b>${esc(e.title)}</b><span>${relDay(e.date)}, ${e.start} – ${e.end}${q ? ' · ' + esc(q.name) : ''}</span></div>
        <div class="att-act">
          <label class="att-min" title="Gezählte Minuten"><input type="number" min="1" max="1440" inputmode="numeric" value="${mins}" aria-label="Minuten"> Min.</label>
          <button type="button" class="btn small" data-att="no">Nein</button>
          <button type="button" class="btn small primary" data-att="yes">Ja</button>
        </div></li>`;
    }).join('')}</ul>`;
}
function bindAttendance() {
  const box = $('#att-list'); if (!box) return;
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-att]'); if (!b) return;
    const li = b.closest('.att');
    const series = findEvent(li.dataset.ev); if (!series) return;
    const occ = eventsOn(li.dataset.date).find(x => (x.occurrenceOf || x.id) === series.id && x.date === li.dataset.date) || series;
    const yes = b.dataset.att === 'yes';
    const minutes = parseInt(li.querySelector('input').value, 10) || 0;
    recordAttendance(occ, yes, minutes);
    render();
    toast(yes ? `${fmtHM(minutes * 60000)} im Rückblick gezählt` : 'Nicht gezählt', 'Rückgängig', () => { resetAttendance(occ); render(); });
  });
}

function findEvent(id) { return (state.events || []).find(e => e.id === id); }
function openEventFromEl(el) {
  if (el && el.dataset.ev && el.dataset.ev.startsWith('ext:')) { const x = findExt(el.dataset.ev); if (x) openExtSheet(x); return; }
  const ev = el && findEvent(el.dataset.ev);
  if (ev) openEventSheet(ev, { occDate: el.dataset.date || ev.date });
}
function repeatSummary(r) {
  if (!r || r.freq === 'none') return '';
  if (r.freq !== 'custom') return REPEAT_LABELS[r.freq];
  const n = Math.max(1, r.interval || 1);
  const unit = { day: ['Tag', 'Tage'], week: ['Woche', 'Wochen'], month: ['Monat', 'Monate'], year: ['Jahr', 'Jahre'] }[r.unit] || ['', ''];
  let t = n === 1 ? { day: 'Jeden Tag', week: 'Jede Woche', month: 'Jeden Monat', year: 'Jedes Jahr' }[r.unit] : `Alle ${n} ${unit[1]}`;
  if (r.unit === 'week' && r.weekdays && r.weekdays.length) t += ' am ' + [1, 2, 3, 4, 5, 6, 0].filter(d => r.weekdays.includes(d)).map(d => WD[d]).join(', ');
  return t;
}
function dtMs(k, hhmm) { const d = parseKey(k); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0); return d.getTime(); }
function evSpan(e) { return Math.max(0, dayNum(e.endDate || e.date) - dayNum(e.date)); } // Anzahl Folgetage
function evMs(e) {
  const st = dtMs(e.date, e.start);
  let en = dtMs(addDays(e.date, evSpan(e)), e.end);
  if (en <= st) en = st + 30 * 60000;
  return [st, en];
}
function evColor(e) { if (e.ext) return icalCal(e.cal || 0).color; const q = e.questId && questById(e.questId); return q ? q.color : EV_DEFAULT; }

// Zeichnet Termine (voll) und erfasste Zeit (schraffiert) in eine Tagesspalte.
// Überschneiden sich beide, liegen Termine links und erfasste Zeit rechts daneben.
function dayBlocks(k, fromMs, toMs, px, { compact = false } = {}) {
  const evs = agendaOn(k).filter(e => !e.allDay).map(e => ({ e, r: e.ext ? [e.startMs, e.endMs] : evMs(e) })).filter(x => x.r[1] > fromMs && x.r[0] < toMs);
  const sess = allSessions().filter(s => !s.ev && overlap(s, fromMs, toMs) > 0); // besuchte Termine sind schon als Termin sichtbar
  const hit = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
  // Spuren für sich überschneidende Termine
  const lanesEnd = [];
  for (const x of evs) {
    let lane = lanesEnd.findIndex(end => end <= x.r[0]);
    if (lane < 0) { lane = lanesEnd.length; lanesEnd.push(0); }
    lanesEnd[lane] = x.r[1]; x.lane = lane;
  }
  const nL = Math.max(1, lanesEnd.length);
  const SPLIT = 58;
  let html = '';
  for (const x of evs) {
    const st = Math.max(x.r[0], fromMs), en = Math.min(x.r[1], toMs);
    const withSess = sess.some(s => hit(st, en, s.start, sessionEnd(s)));
    const region = withSess ? SPLIT : 100;
    const w = region / nL;
    const h = Math.max(16, (en - st) / 36e5 * px);
    html += `<div class="ev ${x.e.ext ? 'ext' : ''}" data-ev="${x.e.id}" data-date="${x.e.date}" title="${esc(x.e.title)}" style="--qc:${evColor(x.e)};top:${(st - fromMs) / 36e5 * px}px;height:${h}px;left:calc(${x.lane * w}% + 3px);width:calc(${w}% - 6px)">
      ${evInner(x.e, h)}</div>`;
  }
  for (const s of sess) {
    const task = taskById(s.taskId);
    const st = Math.max(s.start, fromMs), en = Math.min(sessionEnd(s), toMs);
    const withEv = evs.some(x => hit(st, en, x.r[0], x.r[1]));
    const h = Math.max(0.5, (en - st) / 36e5 * px); // 1:1 zur echten Dauer, keine Mindesthöhe
    const c = questColor(task);
    const title = esc(task ? task.title : 'Gelöschte Aufgabe');
    const pos = withEv ? `left:calc(${SPLIT}% + 1px);right:3px` : '';
    html += `<div class="sess ${s.live ? 'live' : ''} ${h < 12 ? 'tiny' : ''}" data-sess="${s.id}" data-px="${px}" data-from="${fromMs}" title="${title}" style="top:${(st - fromMs) / 36e5 * px}px;height:${h}px;${pos};${c ? '--qc:' + c : ''}">
      ${h >= 16 ? `<b>${title}</b>` : ''}${h >= 32 ? `<small>${fmtTime(st)} – ${s.live ? 'jetzt' : fmtTime(en)}${s.pauses ? ' · ' + fmtHM(pauseMs(s)) + ' Pause' : ''}</small>` : ''}</div>`;
  }
  return html;
}
// Inhalt eines Termin-Blocks je nach Höhe: nur Titel / Titel + Notiz / Titel + Zeit + Notiz
const CLOCK_SVG = '<svg class="clk" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
function evInner(e, h) {
  if (h < 14) return '';
  const title = `<b>${esc(e.title)}</b>`;
  const time = `<small>${CLOCK_SVG}${evSpan(e) ? `${shortDate(e.date)} ${e.start} – ${shortDate(e.endDate)} ${e.end}` : `${e.start} – ${e.end}`}</small>`;
  const notes = (e.notes || '').trim();
  const LINE = 13; // Zeilenhöhe der Notiz in px
  if (!notes) return title + (h >= 30 ? time : '');
  if (h < 28) return title;                       // zu eng: nur der Titel
  if (h < 44) return title + `<span class="ev-notes" style="-webkit-line-clamp:1">${esc(notes)}</span>`;
  const lines = Math.max(1, Math.floor((h - 36) / LINE));
  return title + time + `<span class="ev-notes" style="-webkit-line-clamp:${lines}">${esc(notes)}</span>`;
}
// Uhrzeit aus Klickposition (auf 15 Minuten gerundet)
function timeFromY(el, clientY, px, h0 = 0) {
  const y = clientY - el.getBoundingClientRect().top;
  let mins = Math.floor((y / px * 60) / 15) * 15 + h0 * 60;
  mins = Math.max(0, Math.min(23 * 60 + 45, mins));
  return pad(Math.floor(mins / 60)) + ':' + pad(mins % 60);
}
function eventRow(e) {
  const c = evColor(e);
  const k = e.day || e.date;
  if (e.allDay) return `<li class="ev-row ${e.ext ? 'ext' : ''}" data-ev="${e.id}" data-date="${e.date}" style="--qc:${c}"><span class="ev-time">ganz-<br><small>tägig</small></span><span class="ev-title">${esc(e.title)}</span>${e.ext ? '<span class="ev-rep" title="iCloud">☁︎</span>' : ''}</li>`;
  const top = e.date === k ? e.start : '…';
  const bottom = (e.endDate || e.date) === k ? e.end : (e.date === k ? 'bis ' + shortDate(e.endDate) : '…');
  return `<li class="ev-row ${e.ext ? 'ext' : ''}" data-ev="${e.id}" data-date="${e.date}" style="--qc:${c}"><span class="ev-time">${top}<br><small>${bottom}</small></span><span class="ev-title">${esc(e.title)}</span>${e.ext ? '<span class="ev-rep" title="iCloud">☁︎</span>' : (isRecurring(e) ? '<span class="ev-rep" title="Wiederholt sich">↻</span>' : '')}</li>`;
}

// Tages-Logbuch: links die Uhrzeit, rechts die tatsächlich gearbeitete Zeit.
function logbook(k) {
  const from = parseKey(k).getTime(), to = parseKey(addDays(k, 1)).getTime();
  const hp = hourPx();
  let hours = '';
  for (let h = 0; h < 24; h++) hours += `<div class="hr" style="top:${h * hp}px"><span>${pad(h)}:00</span></div>`;
  const blocks = dayBlocks(k, from, to, hp);
  const isToday = k === todayKey();
  return `<div class="timeline" data-day="${k}">${hours}${isToday ? `<div class="now" data-px="${hp}"></div>` : ''}${blocks}</div>`;
}

// ---------------------------------------------------------------- Termine mit der Maus verschieben / Länge ändern
let evDragJustEnded = false;
function enableEventDrag(root) {
  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const el = e.target.closest('.ev[data-ev]');
    if (!el || el.classList.contains('ext')) return; // iCloud-Termine sind nur zum Lesen
    const ev = findEvent(el.dataset.ev);
    if (!ev) return;
    const occ = eventsOn(el.dataset.date).find(x => x.id === ev.id && x.date === el.dataset.date) || ev;
    const [st0, en0] = evMs(occ);
    const area0 = el.parentElement;
    const isCal = area0.classList.contains('cal-col');
    const px = isCal ? calPx() : hourPx(), h0 = isCal ? CAL_H0 : 0;
    const r = el.getBoundingClientRect();
    const resize = e.clientY > r.bottom - 7;           // unterer Rand: Länge ändern
    const grabMin = (e.clientY - r.top) / px * 60;      // wo im Block gegriffen wurde
    const scroller = root.querySelector('#cal') || (root.id === 'cal' ? root : root.querySelector('.log-scroll'));
    let started = false, last = null, area = area0;
    const x0 = e.clientX, y0 = e.clientY;
    const snap = m => Math.round(m / 15) * 15;
    const minsAt = (a, y) => (y - a.getBoundingClientRect().top) / px * 60 + h0 * 60;

    const move = ev2 => {
      if (!started) {
        if (Math.hypot(ev2.clientX - x0, ev2.clientY - y0) < 5) return;
        started = true;
        el.classList.add('dragging-ev');
        document.body.classList.add('ev-dragging');
        if (!resize) Object.assign(el.style, { left: '3px', width: 'calc(100% - 6px)' });
      }
      ev2.preventDefault();
      // Autoscroll am Rand
      if (scroller) {
        const sr = scroller.getBoundingClientRect();
        if (ev2.clientY < sr.top + 40) scroller.scrollTop -= 12; else if (ev2.clientY > sr.bottom - 40) scroller.scrollTop += 12;
        if (ev2.clientX < sr.left + 60) scroller.scrollLeft -= 12; else if (ev2.clientX > sr.right - 40) scroller.scrollLeft += 12;
      }
      if (resize) {
        const dayStart = dtMs(area0.dataset.day, '00:00');
        const endMin = Math.max(snap(minsAt(area0, ev2.clientY)), (st0 - dayStart) / 60000 + 15);
        const newEnd = dayStart + endMin * 60000;
        last = { start: st0, end: newEnd };
        el.style.height = Math.max(16, (newEnd - Math.max(st0, dayStart + h0 * 36e5)) / 36e5 * px) + 'px';
      } else {
        el.style.pointerEvents = 'none';
        const under = document.elementFromPoint(ev2.clientX, ev2.clientY);
        el.style.pointerEvents = '';
        const target = under && under.closest(isCal ? '.cal-col[data-day]' : '.timeline[data-day]');
        if (target && target !== area) { target.appendChild(el); area = target; }
        const startMin = Math.max(0, Math.min(24 * 60 - 15, snap(minsAt(area, ev2.clientY) - grabMin)));
        const newStart = dtMs(area.dataset.day, '00:00') + startMin * 60000;
        last = { start: newStart, end: newStart + (en0 - st0) };
        el.style.top = ((startMin - h0 * 60) * px / 60) + 'px';
      }
      const sm = el.querySelector('small');
      const label = `${fmtTime(last.start)} – ${fmtTime(last.end)}`;
      if (sm) sm.textContent = label; else el.title = label;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('ev-dragging');
      if (!started || !last) return;
      evDragJustEnded = true; setTimeout(() => { evDragJustEnded = false; }, 0);
      if (last.start === st0 && last.end === en0) { render(); return; }
      const data = { date: dateKey(new Date(last.start)), start: fmtTime(last.start), endDate: dateKey(new Date(last.end)), end: fmtTime(last.end) };
      if (isRecurring(ev)) {
        // Bei einer Serie nur dieses eine Vorkommen verschieben
        ev.exceptions = [...(ev.exceptions || []), occ.date];
        state.events.push({ ...JSON.parse(JSON.stringify(ev)), id: uid(), ...data, repeat: { freq: 'none' }, exceptions: [] });
        toast('Nur dieser Termin der Serie wurde verschoben');
      } else {
        Object.assign(ev, data);
        toast(resize ? `Termin endet jetzt um ${data.end}` : `Verschoben auf ${relDay(data.date)}, ${data.start}`);
      }
      save(); render();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

function bindLogbook(root) {
  enableEventDrag(root);
  root.addEventListener('click', e => {
    if (evDragJustEnded) { evDragJustEnded = false; e.stopPropagation(); return; }
    const ev = e.target.closest('[data-ev]');
    if (ev) { openEventFromEl(ev); return; }
    const b = e.target.closest('[data-sess]');
    if (!b) {
      const area = e.target.closest('.cal-col[data-day], .timeline[data-day]');
      if (area) {
        const isCal = area.classList.contains('cal-col');
        const start = timeFromY(area, e.clientY, isCal ? calPx() : hourPx(), isCal ? CAL_H0 : 0);
        openEventSheet(null, { date: area.dataset.day, start });
      }
      return;
    }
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
  const filter = state.ui.filter && questById(state.ui.filter) ? state.ui.filter : '';
  const match = t => !filter || t.questId === filter;
  const open = list.filter(t => !t.done);
  const shown = open.filter(match);
  const done = list.filter(t => t.done && match(t)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const mode = state.ui.todayMode;
  const cats = activeQuests();
  return `
  <div class="day-head">
    <div><h1>${longDate(k)}</h1><p class="sub">${open.length ? open.length + (open.length === 1 ? ' offene Aufgabe' : ' offene Aufgaben') : 'Alles erledigt für heute.'}</p></div>
    <div class="hours">
      <div class="big"><span data-sum="today"></span><small>heute</small></div>
      <div class="goal"><span data-sum="week"></span> diese Woche</div>
    </div>
  </div>
  <div class="only-mobile" style="margin-top:16px"><div class="seg" id="mode-seg">
    <button data-mode="liste" class="${mode === 'liste' ? 'on' : ''}">Liste</button>
    <button data-mode="logbuch" class="${mode === 'logbuch' ? 'on' : ''}">Logbuch</button>
  </div></div>
  <div class="today-grid" data-mode="${mode}">
    <div class="list-col">
      ${attendanceCard()}
      ${agendaOn(k).length ? `<h2>Termine heute</h2><ul class="ev-list" id="today-events">${agendaOn(k).map(eventRow).join('')}</ul>` : ''}
      <h2>Aufgaben</h2>
      ${cats.length ? `<div class="filters" id="filters" role="group" aria-label="Nach Kategorie filtern">
        <button data-f="" class="${filter ? '' : 'on'}">Alle</button>
        ${cats.map(q => `<button data-f="${q.id}" class="${filter === q.id ? 'on' : ''}"><i class="c" style="background:${q.color}"></i>${esc(q.name)}</button>`).join('')}
      </div>` : ''}
      ${addForm(filter)}
      <ul class="tasks" data-drop data-day="${k}">${shown.map(t => taskItem(t)).join('') || `<li class="empty">${filter ? 'Keine offenen Aufgaben in dieser Kategorie.' : 'Was steht heute an?'}</li>`}</ul>
      <details class="fold todo-fold" id="fold-todo" ${state.ui.todoOpen === false ? '' : 'open'}>
        <summary><h2>To-Do-Liste · ${backlog().length}</h2></summary>
        <form class="add-task" id="todo-add" autocomplete="off"><input placeholder="Zur To-Do-Liste hinzufügen…" enterkeyhint="done" aria-label="Neues To-Do"></form>
        <ul class="tasks" data-drop data-day="">${todoList().map(x => taskItem(x, { badge: x.date ? 'aktiv' : '' })).join('') || '<li class="empty">Nichts auf der Liste. Hier landet alles, was nicht dringend ist.</li>'}</ul>
      </details>
      <h2>Erledigt · ${done.length}</h2>
      <ul class="tasks">${done.map(t => taskItem(t)).join('') || '<li class="empty">Hier sammelt sich, was du heute geschafft hast.</li>'}</ul>
    </div>
    <div class="log-col">
      <div class="card log-wrap">
        <div class="log-head"><span class="label">Logbuch</span><span class="spacer"></span>${zoomControls('log')}<button class="btn small ghost" id="add-event">${ICON.plus} Termin</button><button class="btn small ghost" id="add-time">${ICON.plus} Zeit</button></div>
        <div class="log-scroll">${logbook(k)}</div>
      </div>
    </div>
  </div>`;
};

function addForm(filter) {
  const pos = state.ui.addPos;
  return `<form class="add-task" id="add-form" autocomplete="off">
    <input id="add-input" placeholder="Aufgabe hinzufügen…" enterkeyhint="done" aria-label="Neue Aufgabe">
    ${catPicker(filter || state.ui.addQuest, { id: 'add-quest' })}
    ${posButtons()}
  </form>`;
}
function posButtons() {
  const pos = state.ui.addPos;
  return `<div class="pos" role="group" aria-label="Position"><button type="button" data-pos="top" class="${pos === 'top' ? 'on' : ''}" title="Oben einfügen" aria-label="Oben einfügen">${ICON.toTop}</button><button type="button" data-pos="bottom" class="${pos === 'bottom' ? 'on' : ''}" title="Unten einfügen" aria-label="Unten einfügen">${ICON.toBottom}</button></div>`;
}

function bindAddForm(date) {
  const form = $('#add-form');
  if (!form) return;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#add-input');
    const t = addTask(input.value, { date, questId: $('#add-quest').dataset.value || null, pos: state.ui.addPos });
    if (t) { input.value = ''; render(); $('#add-input')?.focus(); }
  });
  $('#add-quest').addEventListener('catchange', e => { state.ui.addQuest = e.detail; save(); $('#add-input')?.focus(); });
  form.querySelectorAll('[data-pos]').forEach(b => b.addEventListener('click', () => { state.ui.addPos = b.dataset.pos; save(); render(); }));
}

VIEWS.heuteBind = () => {
  bindAddForm(todayKey());
  bindTaskActions($('#view'));
  bindLogbook($('.log-col'));
  if ($('.list-col')) enableBoardDrag($('.list-col'));
  bindZoom('log', $('.log-scroll'));
  $('#mode-seg')?.addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    state.ui.todayMode = b.dataset.mode; save(); rendered = ''; render();
  });
  $('#filters')?.addEventListener('click', e => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    state.ui.filter = b.dataset.f; save(); render();
  });
  $('#add-time').addEventListener('click', () => openAddTimeSheet());
  bindAttendance();
  $('#fold-todo').addEventListener('toggle', e => { state.ui.todoOpen = e.target.open; save(); });
  $('#todo-add').addEventListener('submit', e => {
    e.preventDefault();
    const input = e.target.querySelector('input');
    if (addTask(input.value, { date: null, pos: 'bottom' })) { render(); $('#todo-add input')?.focus(); }
  });
  $('#add-event').addEventListener('click', () => openEventSheet(null, { date: todayKey() }));
  $('#today-events')?.addEventListener('click', e => openEventFromEl(e.target.closest('[data-ev]')));
};

VIEWS.plan = () => {
  const t = todayKey();
  const days = [];
  for (let i = -2; i < 8; i++) days.push(addDays(t, i));
  const col = k => {
    const all = tasksOn(k);
    const open = all.filter(x => !x.done), done = all.filter(x => x.done);
    const ms = rangeMs(k, addDays(k, 1));
    const d = parseKey(k);
    return `<section class="board-col ${k === t ? 'today' : ''}" data-day="${k}">
      <div class="col-head"><b>${WD[d.getDay()]}</b><span>${d.getDate()}</span><small>${ms ? fmtHM(ms) : ''}</small></div>
      <form class="add-task mini-add" data-day="${k}" autocomplete="off"><input placeholder="Aufgabe hinzufügen…" enterkeyhint="done" aria-label="Aufgabe für ${relDay(k)}">${catPicker(state.ui.addQuest)}${posButtons()}</form>
      <ul class="tasks">${open.map(x => taskItem(x)).join('')}${done.map(x => taskItem(x)).join('')}</ul>
    </section>`;
  };
  const bl = backlog();
  const m = parseKey(t);
  return `
  <div class="page-head">
    <h1>Woche planen</h1>
    <span class="spacer"></span>
    <span class="muted" style="font-size:15px;color:var(--text-2)">${MON[m.getMonth()]} ${m.getFullYear()}</span>
    <button class="btn small" id="plan-today">Heute</button>
  </div>
  <div class="board" id="board">${days.map(col).join('')}
    <section class="board-col" data-day="">
      <div class="col-head"><b>To-Do-Liste</b><small>${bl.length || ''}</small></div>
      <form class="add-task mini-add" data-day="" autocomplete="off"><input placeholder="Zur To-Do-Liste hinzufügen…" enterkeyhint="done" aria-label="Neues To-Do">${catPicker(state.ui.addQuest)}${posButtons()}</form>
      <ul class="tasks">${bl.map(x => taskItem(x)).join('')}</ul>
    </section>
  </div>`;
};
function scrollBoardToToday(smooth, board = $('#board')) {
  const col = board && board.querySelector('.board-col.today');
  if (!board || !col) return;
  const prev = col.previousElementSibling;
  const target = (prev && matchMedia('(min-width: 900px)').matches ? prev : col).offsetLeft - board.offsetLeft - 16;
  board.scrollTo({ left: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
}
VIEWS.planEnter = () => scrollBoardToToday(false);
VIEWS.planBind = () => {
  bindTaskActions($('#view'));
  const board = $('#board');
  if (rendered === 'plan' && boardScroll != null) board.scrollLeft = boardScroll;
  board.addEventListener('scroll', () => { boardScroll = board.scrollLeft; }, { passive: true });
  $('#plan-today').onclick = () => scrollBoardToToday(true);
  enableBoardDrag(board);
  enableBoardPan(board);
  document.querySelectorAll('.mini-add').forEach(f => {
    f.querySelectorAll('[data-pos]').forEach(b => b.addEventListener('click', () => { state.ui.addPos = b.dataset.pos; save(); render(); }));
    f.addEventListener('catchange', e => { state.ui.addQuest = e.detail; save(); f.querySelector('input').focus(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const input = f.querySelector('input');
      const day = f.dataset.day || null;
      const questId = f.querySelector('.catpick').dataset.value || null;
      if (addTask(input.value, { date: day, pos: state.ui.addPos, questId })) {
        render();
        document.querySelector(`.mini-add[data-day="${day || ''}"] input`)?.focus();
      }
    });
  });
};
let boardScroll = null;

// Plan mit der Maus verschieben: auf freier Fläche (keine Aufgabe, kein Eingabefeld) gedrückt halten und seitlich ziehen
function enableBoardPan(board) {
  board.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (e.target.closest('.task, button, input, select, textarea, a, form, .catpick, .catmenu')) return;
    const x0 = e.clientX, y0 = e.clientY, left0 = board.scrollLeft, top0 = window.scrollY;
    let on = false;
    const move = ev => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!on) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
        on = true; board.classList.add('panning'); document.getSelection()?.removeAllRanges();
      }
      ev.preventDefault();
      board.scrollLeft = left0 - dx;
      window.scrollTo(window.scrollX, top0 - dy);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (!on) return;
      board.classList.remove('panning');
      // Danach keinen Klick auslösen
      const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}

// ---------------------------------------------------------------- Ziehen & Ablegen im Wochen-Board
// Maus: gedrückt halten und ziehen. Touch (iPhone): kurz lange drücken, dann ziehen.
// Auch in „Heute“: Listen mit data-drop/data-day sind Ablageflächen (heutige Aufgaben, To-Do-Liste).
function enableBoardDrag(board) {
  let drag = null;        // laufender Ziehvorgang
  let pending = null;     // gedrückt, aber noch nicht gestartet
  let suppressClick = false;

  const draggable = el => {
    const li = el.closest('.task');
    if (!li || !board.contains(li) || li.classList.contains('done')) return null;
    if (el.closest('button, input, select, textarea, a')) return null;
    // In „Heute“: aktivierte To-Dos (haben schon einen Tag) bleiben in der To-Do-Liste stehen
    const zone = li.closest('[data-drop]'), t = taskById(li.dataset.id);
    if (zone && zone.dataset.day === '' && t && t.date) return null;
    return li;
  };

  function start(li, x, y) {
    const r = li.getBoundingClientRect();
    const ghost = li.cloneNode(true);
    ghost.classList.add('drag-ghost');
    Object.assign(ghost.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' });
    document.body.appendChild(ghost);
    li.classList.add('drag-source');
    const line = document.createElement('li');
    line.className = 'drop-line';
    drag = { li, task: taskById(li.dataset.id), ghost, line, offX: x - r.left, offY: y - r.top, x, y, col: null, before: null };
    document.body.classList.add('dragging');
    move(x, y);
    autoScroll();
  }

  function move(x, y) {
    if (!drag) return;
    drag.x = x; drag.y = y;
    drag.ghost.style.transform = `translate(${x - drag.offX - parseFloat(drag.ghost.style.left)}px, ${y - drag.offY - parseFloat(drag.ghost.style.top)}px) rotate(1.5deg)`;
    const under = document.elementFromPoint(x, y);
    const col = under && under.closest('.board-col, [data-drop]');
    if (col !== drag.col) {
      drag.col?.classList.remove('drop-target');
      col?.classList.add('drop-target');
      drag.col = col;
    }
    if (!col) { drag.line.remove(); drag.before = null; return; }
    const ul = col.matches('ul') ? col : col.querySelector('.tasks');
    const items = [...ul.querySelectorAll('.task:not(.done)')].filter(li => li !== drag.li && !(col.dataset.day === '' && taskById(li.dataset.id)?.date));
    const before = items.find(li => { const r = li.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
    drag.before = before;
    const firstDone = ul.querySelector('.task.done');
    ul.insertBefore(drag.line, before || firstDone || null);
  }

  // Am Rand automatisch scrollen (seitlich im Board, senkrecht auf der Seite)
  function autoScroll() {
    if (!drag) return;
    const r = board.getBoundingClientRect();
    const edge = 48;
    if (drag.x < r.left + edge) board.scrollLeft -= 14;
    else if (drag.x > r.right - edge) board.scrollLeft += 14;
    if (drag.y < 90) window.scrollBy(0, -12);
    else if (drag.y > innerHeight - 110) window.scrollBy(0, 12);
    move(drag.x, drag.y);
    requestAnimationFrame(autoScroll);
  }

  function end(cancel) {
    if (!drag) return;
    const { task, col, before, ghost, li, line } = drag;
    drag = null;
    ghost.remove(); line.remove(); li.classList.remove('drag-source');
    document.body.classList.remove('dragging');
    col?.classList.remove('drop-target');
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    if (cancel || !col || !task) return;
    const day = col.dataset.day || null;
    const list = (day ? tasksOn(day).filter(t => !t.done) : backlog()).filter(t => t !== task);
    const beforeTask = before ? taskById(before.dataset.id) : null;
    const i = beforeTask ? list.indexOf(beforeTask) : list.length;
    const prev = list[i - 1], next = list[i];
    let order;
    if (prev && next) order = (prev.order + next.order) / 2;
    else if (prev) order = prev.order + 1;
    else if (next) order = next.order - 1;
    else order = 1;
    const moved = task.date !== day;
    task.date = day; task.order = order;
    save(); render();
    if (moved) toast(day ? 'Verschoben auf ' + relDay(day) + ', ' + shortDate(day) : 'Auf die To-Do-Liste verschoben');
  }

  // --- Maus / Stift
  board.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const li = draggable(e.target);
    if (!li) return;
    pending = { li, x: e.clientX, y: e.clientY };
    const onMove = ev => {
      if (pending && Math.hypot(ev.clientX - pending.x, ev.clientY - pending.y) > 6) {
        start(pending.li, ev.clientX, ev.clientY); pending = null;
      } else if (drag) { ev.preventDefault(); move(ev.clientX, ev.clientY); }
    };
    const onUp = () => {
      pending = null; end(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  // --- Touch (langes Drücken)
  let timer = null;
  board.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const li = draggable(e.target);
    if (!li) return;
    const t = e.touches[0];
    pending = { li, x: t.clientX, y: t.clientY };
    timer = setTimeout(() => {
      if (!pending) return;
      start(pending.li, pending.x, pending.y);
      pending = null;
      navigator.vibrate?.(12);
    }, 380);
  }, { passive: true });
  board.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (drag) { e.preventDefault(); move(t.clientX, t.clientY); return; }
    if (pending && Math.hypot(t.clientX - pending.x, t.clientY - pending.y) > 8) { clearTimeout(timer); pending = null; }
  }, { passive: false });
  board.addEventListener('touchend', () => { clearTimeout(timer); pending = null; if (drag) end(false); });
  board.addEventListener('touchcancel', () => { clearTimeout(timer); pending = null; end(true); });
  board.addEventListener('contextmenu', e => { if (drag || e.target.closest('.task')) e.preventDefault(); });

  // Nach dem Ablegen keinen Klick auslösen (sonst öffnet sich der Bearbeiten-Dialog)
  board.addEventListener('click', e => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  window.__boardEsc && document.removeEventListener('keydown', window.__boardEsc);
  window.__boardEsc = e => { if (e.key === 'Escape' && drag) end(true); };
  document.addEventListener('keydown', window.__boardEsc);
}

// ---------------------------------------------------------------- Pomodoro (Fokus/Pause im Wechsel)
// state.pomo = { phase: 'focus'|'break', endsAt, paused, left, round }
const pomoCfg = () => state.settings.pomo || { focus: 25, brk: 5 };
function pomoLeft() { const p = state.pomo; if (!p) return 0; return Math.max(0, p.paused ? p.left : p.endsAt - Date.now()); }
function pomoStart() {
  audioUnlock();
  askNotifyPermission();
  state.pomo = { phase: 'focus', endsAt: Date.now() + pomoCfg().focus * 60000, paused: false, left: 0, round: 1 };
  const t = focusTask(); if (t) startTimer(t.id);
  alignPomo();
  save(); tickerOn(); render();
}
// Pomodoro-Countdown und Aufgaben-Timer im selben Sekundentakt umspringen lassen:
// Das Ende der Phase wird um weniger als 1 s so verschoben, dass beide Uhren gleichzeitig die Sekunde wechseln.
function alignPomo() {
  const p = state.pomo;
  if (!p || p.paused || !state.running) return;
  const anchor = Date.now() - trackedMs(state.running.taskId);
  p.endsAt += (((anchor - p.endsAt) % 1000) + 1000) % 1000;
}
function pomoStop() { state.pomo = null; save(); tickerOff(); render(); }
function pomoTogglePause() {
  const p = state.pomo; if (!p) return;
  audioUnlock();
  if (p.paused) {
    p.endsAt = Date.now() + p.left; p.paused = false;
    if (p.phase === 'focus') { const t = focusTask(); if (t) startTimer(t.id); }
    alignPomo();
  } else {
    p.left = pomoLeft(); p.paused = true;
    stopTimer();
  }
  save(); render();
}
// Nächste Phase. alarm = true: Zeit ist abgelaufen (Gong + Hinweis), sonst übersprungen.
function pomoAdvance(alarm) {
  const p = state.pomo; if (!p) return;
  const c = pomoCfg();
  if (p.phase === 'focus') {
    p.phase = 'break'; p.endsAt = Date.now() + c.brk * 60000;
    stopTimer();
    if (alarm) announce('Fokuszeit vorbei', `Zeit für ${c.brk} ${c.brk === 1 ? 'Minute' : 'Minuten'} Pause.`, 'break');
  } else {
    p.phase = 'focus'; p.round = (p.round || 1) + 1; p.endsAt = Date.now() + c.focus * 60000;
    const t = focusTask(); if (t) startTimer(t.id);
    p.paused = false; alignPomo();
    if (alarm) announce('Pause vorbei', t ? `Weiter mit: ${t.title}` : `Nächste Fokusrunde (${c.focus} Min.) läuft.`, 'focus');
  }
  p.paused = false; p.left = 0;
  save(); render();
}
function pomoTick() {
  const p = state.pomo;
  if (p && !p.paused && Date.now() >= p.endsAt) pomoAdvance(true);
  document.querySelectorAll('[data-pomo]').forEach(el => { el.textContent = fmtClock(pomoLeft()); });
  const pill = $('#pomo-pill');
  if (pill) {
    const show = !!p && route() !== 'fokus';
    pill.hidden = !show;
    if (show) { pill.className = 'pomo-pill ph-' + p.phase + (p.paused ? ' paused' : ''); pill.textContent = (p.phase === 'focus' ? 'Fokus ' : 'Pause ') + fmtClock(pomoLeft()); }
  }
}
// Zeitgeber in einem Web Worker: läuft im Hintergrund zuverlässiger als setInterval im Tab
let ticker = null;
function tickerOn() {
  if (ticker) return;
  try {
    const src = 'let t;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),1000)}';
    ticker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    ticker.onmessage = () => pomoTick();
    ticker.postMessage(1);
  } catch (e) { ticker = null; }
}
function tickerOff() { if (ticker) { ticker.postMessage(0); ticker.terminate(); ticker = null; } }

// Gong (selbst erzeugt, keine Audiodatei nötig)
let audioCtx = null;
function audioUnlock() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) {}
}
function playGong() {
  try {
    audioUnlock();
    const ctx = audioCtx, now = ctx.currentTime + 0.02;
    const out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
    // Glocken-Teiltöne mit langsamem Ausklingen
    [[196, 1, 4.5], [392.5, .5, 3.2], [541, .35, 2.6], [1060, .18, 1.6], [1750, .08, 1]].forEach(([f, a, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(a, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + d);
      o.connect(g); g.connect(out); o.start(now); o.stop(now + d + .1);
    });
  } catch (e) {}
}
// Hinweis: Gong + kleines Fenster in der App + Systembenachrichtigung (sichtbar auch in anderen Programmen)
function askNotifyPermission() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}
async function announce(title, body, phase) {
  playGong();
  showPomoPop(title, body, phase);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, tag: 'leitstern-pomo', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', silent: true };
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) { await reg.showNotification(title, opts); return; }
  } catch (e) {}
  try { const n = new Notification(title, opts); n.onclick = () => { window.focus(); go('#fokus'); n.close(); }; setTimeout(() => n.close(), 15000); } catch (e) {}
}
// Sperrbildschirm: laufende Aufgabe als Mitteilung (nur dieses Gerät, Einstellung in state.ui.lockNotify).
// Eine Web-App kann den Timer dort nicht live weiterzählen; die Mitteilung zeigt Aufgabe und Startzeit
// und verschwindet, sobald der Timer stoppt.
let lockKey = null;
function lockNoticeOk() { return 'Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator; }
async function lockNotice(force) {
  const want = !!(state.ui && state.ui.lockNotify && lockNoticeOk() && state.running);
  const t = want && taskById(state.running.taskId);
  const key = t ? t.id + ':' + state.running.start + ':' + t.title : '';
  if (!force && key === lockKey) return;
  lockKey = key;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    const old = reg.getNotifications ? await reg.getNotifications({ tag: 'leitstern-aktiv' }) : [];
    if (!t) { old.forEach(n => n.close()); return; }
    const q = t.questId && questById(t.questId);
    await reg.showNotification('▶ ' + t.title, {
      body: 'Läuft seit ' + fmtTime(state.running.start) + (q ? ' · ' + q.name : '') + ' – Leitstern',
      tag: 'leitstern-aktiv', renotify: false, silent: true, requireInteraction: true,
      icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: '#fokus' },
    });
  } catch (e) {}
}

let popTimer;
function showPomoPop(title, body, phase) {
  let el = $('#pomo-pop');
  if (!el) { el = document.createElement('div'); el.id = 'pomo-pop'; el.setAttribute('role', 'alertdialog'); document.body.appendChild(el); }
  el.className = 'pomo-pop ph-' + phase;
  el.innerHTML = `<div class="pp-dot"></div><div class="pp-text"><b>${esc(title)}</b><span>${esc(body)}</span></div><button type="button">OK</button>`;
  el.querySelector('button').onclick = () => el.classList.remove('show');
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(popTimer); popTimer = setTimeout(() => el.classList.remove('show'), 12000);
}
function openPomoSheet() {
  const c = pomoCfg(), active = !!state.pomo;
  openSheet(`
    <h3>Pomodoro${active ? ` · ${state.pomo.phase === 'focus' ? 'Fokus, Runde ' + (state.pomo.round || 1) : 'Pause'} · <span data-pomo="1">${fmtClock(pomoLeft())}</span>` : ''}</h3>
    ${active ? `<div class="pomo-ctl">
      <button type="button" class="btn" id="pomo-pause">${state.pomo.paused ? ICON.play + ' Weiter' : ICON.pause + ' Anhalten'}</button>
      <button type="button" class="btn" id="pomo-skip">${state.pomo.phase === 'focus' ? 'Pause jetzt starten' : 'Pause überspringen'}</button>
    </div>` : '<p class="muted" style="margin:-6px 0 14px;font-size:13.5px">Läuft klein oben rechts mit. Fokus und Pause wechseln sich ab, am Ende jeder Phase gibt es einen Gong und einen kurzen Hinweis.</p>'}
    <form class="form" id="pomo-form">
      <div class="two">
        <label>Fokus (Minuten)<input type="number" name="focus" min="1" max="180" inputmode="numeric" value="${c.focus}"></label>
        <label>Pause (Minuten)<input type="number" name="brk" min="1" max="60" inputmode="numeric" value="${c.brk}"></label>
      </div>
      <p class="muted" style="font-size:12.5px;margin:0" id="pomo-perm"></p>
      <div class="actions">
        ${active ? '<button type="button" class="btn ghost danger" id="pomo-stop">Beenden</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn" id="pomo-cancel">Abbrechen</button>
        <button type="submit" class="btn primary">${active ? 'Übernehmen' : 'Starten'}</button>
      </div>
    </form>`, sheet => {
    const f = sheet.querySelector('#pomo-form');
    const perm = sheet.querySelector('#pomo-perm');
    if (!('Notification' in window)) perm.textContent = 'Dieses Gerät unterstützt keine Systembenachrichtigungen. Gong und Hinweis gibt es nur, solange Leitstern geöffnet ist.';
    else if (Notification.permission === 'denied') perm.textContent = 'Benachrichtigungen sind für Leitstern blockiert. Erlaube sie in den Browser-Einstellungen, damit du den Hinweis auch in anderen Programmen siehst.';
    else if (Notification.permission === 'default') perm.textContent = 'Beim Start fragt der Browser, ob Leitstern Benachrichtigungen zeigen darf. Erlaube das, damit du den Hinweis auch in anderen Programmen siehst.';
    sheet.querySelector('#pomo-cancel').onclick = closeSheet;
    const pp = sheet.querySelector('#pomo-pause'); if (pp) pp.onclick = () => { closeSheetSilently(); pomoTogglePause(); };
    const ps = sheet.querySelector('#pomo-skip'); if (ps) ps.onclick = () => { closeSheetSilently(); pomoAdvance(false); };
    const stop = sheet.querySelector('#pomo-stop'); if (stop) stop.onclick = () => { closeSheetSilently(); pomoStop(); };
    f.onsubmit = e => {
      e.preventDefault();
      const fm = Math.min(180, Math.max(1, parseInt(f.elements.focus.value, 10) || 25));
      const bm = Math.min(60, Math.max(1, parseInt(f.elements.brk.value, 10) || 5));
      const old = pomoCfg();
      state.settings.pomo = { focus: fm, brk: bm };
      closeSheetSilently();
      if (!active) return pomoStart();
      // Laufende Phase an die neue Länge anpassen (bereits vergangene Zeit bleibt)
      const p = state.pomo, oldLen = (p.phase === 'focus' ? old.focus : old.brk) * 60000, newLen = (p.phase === 'focus' ? fm : bm) * 60000;
      const elapsed = oldLen - pomoLeft();
      if (p.paused) p.left = Math.max(0, newLen - elapsed); else p.endsAt = Date.now() + Math.max(0, newLen - elapsed);
      save(); render();
    };
  });
}

VIEWS.fokus = () => {
  const t = focusTask();
  const queue = focusQueue();
  const doneToday = tasksOn(todayKey()).filter(x => x.done).length;
  const p = state.pomo, c = pomoCfg();
  const pomoBtn = p
    ? `<button type="button" class="pomo-btn on ph-${p.phase} ${p.paused ? 'paused' : ''}" id="pomo-btn" title="Pomodoro – klicken für Anhalten, Pause, Beenden">${ICON.fokus}<span>${p.phase === 'focus' ? 'Fokus' : 'Pause'} <b data-pomo="1">${fmtClock(pomoLeft())}</b>${p.paused ? ' ‖' : ''}</span></button>`
    : `<button type="button" class="pomo-btn" id="pomo-btn" title="Pomodoro: ${c.focus} Min. Fokus, ${c.brk} Min. Pause">${ICON.fokus}<span>Pomodoro</span></button>`;
  const top = () => `<div class="focus-top"><a href="#heute" aria-label="Zurück">${ICON.back}</a><span class="spacer"></span>${pomoBtn}</div>`;
  if (!t) {
    return `<div class="focus">${top()}
      <div class="done-state">${ICON.star}</div>
      <div class="f-title">${doneToday ? 'Alles geschafft.' : 'Nichts geplant.'}</div>
      <p class="sub">${doneToday ? doneToday + (doneToday === 1 ? ' Aufgabe' : ' Aufgaben') + ' heute erledigt.' : 'Plane unter „Heute“ oder „Plan“, was du angehen willst.'}</p>
      <div class="controls"><a class="btn" href="#heute">Zu Heute</a><a class="btn" href="#plan">Zum Plan</a></div></div>`;
  }
  const q = t.questId && questById(t.questId);
  const running = state.running && state.running.taskId === t.id;
  const idx = queue.indexOf(t);
  const next = queue.filter(x => x !== t)[0];
  // Notizen: eingeklappt (false), aufgeklappt (true) oder automatisch (offen, wenn es schon Notizen gibt)
  const showNotes = state.ui.focusNotes === false ? false : (state.ui.focusNotes || !!t.notes);
  return `<div class="focus" data-id="${t.id}">
    ${top()}
    ${q ? chip(q) : ''}
    <div class="f-title">${esc(t.title)}</div>
    <div class="timer" data-tracked="${t.id}" data-always="1">0:00</div>
    <div class="state ${running ? 'on' : ''}">${running ? 'Läuft' : (trackedMs(t.id) ? 'Pausiert' : 'Bereit')}</div>
    <div class="controls">
      <button class="btn" id="f-timer">${running ? ICON.pause + ' Pause' : ICON.play + ' Start'}</button>
      <button class="btn" id="f-done">${ICON.check} Erledigt</button>
    </div>
    <div class="meta">
      ${showNotes ? `<textarea id="f-notes" placeholder="Notizen…">${esc(t.notes)}</textarea><button id="f-hidenotes">Notizen einklappen</button>` : `<button id="f-shownotes">${t.notes ? 'Notizen anzeigen ●' : 'Notizen'}</button>`}
      <div>${next ? 'Danach: ' + esc(next.title) : 'Das ist die letzte Aufgabe für heute.'}</div>
      <button id="f-skip">Später erledigen</button>
    </div>
  </div>`;
};
VIEWS.fokusBind = () => {
  $('#pomo-btn').onclick = openPomoSheet;
  const box = $('.focus[data-id]');
  if (!box) return;
  const t = taskById(box.dataset.id);
  const ft = $('#f-timer'); if (ft) ft.onclick = () => {
    const was = !!(state.running && state.running.taskId === t.id);
    toggleTimer(t.id);
    // Start/Pause der Aufgabe steuert auch den Pomodoro
    const p = state.pomo;
    if (p) {
      if (was && !p.paused) { p.left = pomoLeft(); p.paused = true; }
      else if (!was && p.paused) { p.endsAt = Date.now() + p.left; p.paused = false; }
      alignPomo(); save();
    }
    render();
  };
  $('#f-done').onclick = () => completeInFocus(t);
  $('#f-skip').onclick = () => {
    if (state.running && state.running.taskId === t.id) stopTimer();
    t.order = nextOrder(t.date, 'bottom'); state.ui.focusId = null; save(); render();
  };
  const sn = $('#f-shownotes'); if (sn) sn.onclick = () => { state.ui.focusNotes = true; save(); render(); $('#f-notes')?.focus(); };
  const hn = $('#f-hidenotes'); if (hn) hn.onclick = () => { state.ui.focusNotes = false; save(); render(); };
  $('#f-notes')?.addEventListener('input', e => { t.notes = e.target.value; save(); });
  attachNoteLinks($('#f-notes'));
};
function completeInFocus(t) {
  const wasRunning = state.running && state.running.taskId === t.id;
  setDone(t, true);
  state.ui.focusId = null;
  const next = focusQueue()[0];
  // Die nächste Aufgabe startet nicht automatisch – erst mit „Start“.
  toast('Erledigt ✓' + (next ? ' Drück Start für die nächste Aufgabe.' : ''), 'Rückgängig', () => { setDone(t, false); if (wasRunning) startTimer(t.id); render(); });
  render();
}

VIEWS.kategorien = () => {
  const cats = activeQuests();
  const archived = state.quests.filter(q => q.archived);
  const w = startOfWeek(todayKey());
  const card = q => {
    const week = rangeMs(w, addDays(w, 7), t => t && t.questId === q.id);
    const total = allSessions().filter(s => sessTask(s)?.questId === q.id).reduce((a, s) => a + overlap(s, -Infinity, Infinity), 0);
    const open = state.tasks.filter(t => t.questId === q.id && !t.done).length;
    const done = state.tasks.filter(t => t.questId === q.id && t.done).length;
    return `<article class="card quest" style="--qc:${q.color}" data-q="${q.id}">
      <div class="row"><h3 style="flex:1;min-width:0">${esc(q.name)}</h3><button class="btn small ghost" data-edit="${q.id}">Bearbeiten</button></div>
      <div class="stat"><div><b>${fmtHM(week)}</b>diese Woche</div><div><b>${fmtHM(total)}</b>gesamt</div><div><b>${open}</b>offen</div><div><b>${done}</b>erledigt</div></div>
    </article>`;
  };
  return `
  <h1>Kategorien</h1>
  <p class="sub">Ordne Aufgaben einer Kategorie zu, z. B. Studium, Arbeit oder Sport. Im Rückblick siehst du, wie viel Zeit in jede Kategorie geflossen ist.</p>
  <h2>Kategorien · ${cats.length}</h2>
  <div class="quests">${cats.map(card).join('')}
    <button class="card quest empty" id="new-quest" style="--qc:var(--line);cursor:pointer;font-weight:600;color:var(--text-2)">${ICON.plus} Neue Kategorie</button>
  </div>
  ${archived.length ? `<details class="fold"><summary><h2>Archiv · ${archived.length}</h2></summary><div class="quests">${archived.map(card).join('')}</div></details>` : ''}`;
};
VIEWS.kategorienBind = () => {
  $('#new-quest').onclick = () => openQuestSheet(null);
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openQuestSheet(questById(b.dataset.edit)));
};

// ---------------------------------------------------------------- Kalender (Wochenansicht)
let calWeek = null; // Montag der angezeigten Woche
const CAL_H0 = 0, CAL_H1 = 24;
function weekRangeLabel(w) {
  const a = parseKey(w), b = parseKey(addDays(w, 6));
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}.–${b.getDate()}. ${MON[a.getMonth()].slice(0, 3)}`
    : `${a.getDate()}. ${MON[a.getMonth()].slice(0, 3)} – ${b.getDate()}. ${MON[b.getMonth()].slice(0, 3)}`;
}
function weekNav(w, isThis) {
  return `<div class="range">
    <button class="btn small ghost icon" data-wk="-1" aria-label="Vorige Woche">${ICON.left}</button>
    <span>${weekRangeLabel(w)}</span>
    <button class="btn small ghost icon" data-wk="1" aria-label="Nächste Woche">${ICON.right}</button>
  </div>
  <button class="btn small ${isThis ? 'ghost' : ''}" data-wk="0">${ICON.kalender} Diese Woche</button>`;
}
// Auf schmalen Bildschirmen (iPhone) zeigt der Kalender 1, 3 oder 7 Tage ohne seitliches Scrollen
const isNarrow = () => matchMedia('(max-width: 699px)').matches;
let calStart = null; // erster Tag der Ansicht auf dem Handy (null = heute)
function calRange() {
  const t = todayKey();
  if (!isNarrow()) return { start: calWeek || startOfWeek(t), n: 7 };
  return { start: calStart || t, n: 1 }; // auf dem Handy immer ein Tag, gewechselt wird per Wischen
}
let calSlide = 0; // Richtung der letzten Wisch-/Blätterbewegung (für die kleine Animation)
function calShift(dir) {
  calSlide = dir;
  const t = todayKey(), { start, n } = calRange();
  if (n === 7) calWeek = dir === 0 ? null : addDays(start, dir * 7);
  else calStart = dir === 0 ? null : addDays(start, dir * n);
  render(); scrollCal();
}
function rangeLabel(start, n) {
  if (n === 7) return weekRangeLabel(start);
  const a = parseKey(start);
  if (n === 1) { const r = relDay(start); return `${['Heute', 'Morgen', 'Gestern'].includes(r) ? r : WD[a.getDay()]}, ${a.getDate()}. ${MON[a.getMonth()].slice(0, 3)}`; }
  const b = parseKey(addDays(start, n - 1));
  return a.getMonth() === b.getMonth() ? `${a.getDate()}.–${b.getDate()}. ${MON[a.getMonth()].slice(0, 3)}` : `${a.getDate()}. ${MON[a.getMonth()].slice(0, 3)} – ${b.getDate()}. ${MON[b.getMonth()].slice(0, 3)}`;
}
VIEWS.kalender = () => {
  const t = todayKey();
  const { start: w, n } = calRange();
  const narrow = isNarrow();
  const days = [...Array(n)].map((_, i) => addDays(w, i));
  const total = rangeMs(w, addDays(w, n));
  const H = CAL_H1 - CAL_H0, px = calPx();
  let times = '', lines = '';
  for (let h = CAL_H0; h <= CAL_H1; h++) {
    if ((h > CAL_H0 && h < CAL_H1) || (narrow && (h === CAL_H1 || h === CAL_H0))) times += `<span style="top:${(h - CAL_H0) * px}px">${pad(h % 24)}:00</span>`;
    lines += `<div class="cal-line" style="top:${(h - CAL_H0) * px}px"></div>`;
  }
  const heads = days.map(k => {
    const d = parseKey(k);
    const allDay = agendaOn(k).filter(e => e.allDay);
    return `<div class="cal-head ${k === t ? 'today' : ''}"><div class="d">${WD[d.getDay()]}<span>${d.getDate()}</span></div><div class="h">${fmtHM(rangeMs(k, addDays(k, 1)))}</div>
      ${allDay.map(e => `<div class="allday ${e.ext ? 'ext' : ''}" data-ev="${e.id}" data-date="${e.date}" style="--qc:${evColor(e)}" title="${esc(e.title)}">${esc(e.title)}</div>`).join('')}</div>`;
  }).join('');
  const colHtml = k => {
    const from = parseKey(k).getTime() + CAL_H0 * 36e5, to = parseKey(k).getTime() + CAL_H1 * 36e5;
    return `<div class="cal-col ${k === t ? 'today' : ''}" data-day="${k}" style="height:${H * px}px">${lines}${dayBlocks(k, from, to, px, { compact: true })}</div>`;
  };
  // Handy: Vortag, Tag und Folgetag liegen nebeneinander – beim Wischen gleitet der Nachbartag flüssig herein
  const cols = narrow
    ? `<div class="mcal-pager" id="mcal-pager"><div class="mcal-track" id="mcal-track">${[addDays(w, -1), w, addDays(w, 1)].map(colHtml).join('')}</div></div>`
    : days.map(colHtml).join('');
  // Handy: Aufbau wie eine Kalender-App – Monat, Wochenleiste, Tagesüberschrift, durchgehende Zeitleiste
  const sel = parseKey(w), ws = startOfWeek(w);
  const allDaySel = narrow ? agendaOn(w).filter(e => e.allDay) : [];
  const head = narrow ? `
  <div class="mcal-head">
    <div class="mcal-glass">
    <div class="mcal-top">
      <span class="mcal-month" role="button" tabindex="0" aria-label="Monatsübersicht öffnen">${MON[sel.getMonth()]}${sel.getFullYear() !== new Date().getFullYear() ? ' ' + sel.getFullYear() : ''}</span>
      <span class="spacer"></span>
      <div class="mcal-pill"><button type="button" id="new-event" aria-label="Neuer Termin">${ICON.plus}</button></div>
    </div>
    <div class="mcal-week" id="mcal-week">
      ${[...Array(7)].map((_, i) => { const k = addDays(ws, i), d = parseKey(k); return `<button type="button" data-pick="${k}" class="${k === w ? 'sel' : ''} ${k === t ? 'today' : ''}"><span class="wd">${'SMDMDFS'[d.getDay()]}</span><span class="num">${d.getDate()}</span>${agendaOn(k).length ? '<i></i>' : ''}</button>`; }).join('')}
    </div>
    </div>
    <div class="mcal-day">${WD_LONG[sel.getDay()]} – ${sel.getDate()}. ${MON[sel.getMonth()].slice(0, 3)}. ${sel.getFullYear()}<span class="muted">${(() => { const ms = rangeMs(w, addDays(w, 1)); return ms ? ' · ' + fmtHM(ms) + ' erfasst' : ''; })()}</span></div>
    ${allDaySel.length ? `<div class="mcal-allday">${allDaySel.map(e => `<div class="allday ${e.ext ? 'ext' : ''}" data-ev="${e.id}" data-date="${e.date}" style="--qc:${evColor(e)}">${esc(e.title)}</div>`).join('')}</div>` : ''}
  </div>
  <button type="button" class="mcal-today ${w === t ? 'is-today' : ''}" data-wk="0">Heute</button>` : `
  <div class="page-head">
    <h1>Kalender</h1>
    ${weekNav(w, !calWeek || calWeek === startOfWeek(t))}
    <span class="spacer"></span>
    ${zoomControls('cal')}
    <div class="total"><span class="big">${fmtHM(total)}</span><small>erfasst</small></div>
    <button class="btn small primary" id="new-event">${ICON.plus} Termin</button>
  </div>`;
  return `${head}
  <div class="card cal ${narrow ? 'narrow' : ''}" id="cal">
    <div class="cal-grid" style="grid-template-columns:${narrow ? '40px minmax(0, 1fr)' : `48px repeat(${n}, minmax(0, 1fr))`};${narrow ? 'min-width:0' : ''}">
      ${narrow ? '' : `<div class="cal-head corner"></div>${heads}`}
      <div class="cal-times" style="height:${H * px}px">${times}</div>${cols}
      <div style="position:absolute;left:0;right:0;top:0;pointer-events:none;z-index:3" id="cal-now-wrap"></div>
    </div>
  </div>`;
};
VIEWS.kalenderBind = () => {
  const t = todayKey();
  const { start: w, n } = calRange();
  document.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => calShift(+b.dataset.wk));
  bindLogbook($('#cal'));
  bindZoom('cal', $('#cal'));
  if (isNarrow()) {
    bindDayPager();
    // Datumsleiste liegt durchsichtig über dem Kalender: oben so viel Platz lassen, wie sie hoch ist
    const mh = $('.mcal-head'), c = $('#cal');
    if (mh && c) { const h = mh.offsetHeight + 12; // +12: Platz für die Beschriftung 00:00 oben
      if (c.style.paddingTop !== h + 'px') { const st = c.scrollTop; c.style.paddingTop = h + 'px'; c.scrollTop = st; } }
  } else bindSwipe($('#cal'), dir => calShift(dir));
  // Wochenleiste: Tag antippen, wischen = Woche wechseln
  const wk = $('#mcal-week');
  if (wk) {
    $('.mcal-month')?.addEventListener('click', () => openMonthSheet(w));
    wk.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; calSlide = b.dataset.pick > w ? 1 : -1; calStart = b.dataset.pick; render(); });
    bindSwipe(wk, dir => { calSlide = dir; calStart = addDays(w, dir * 7); render(); });
    $('.mcal-head .allday') && $('.mcal-head').addEventListener('click', e => { const a = e.target.closest('.allday[data-ev]'); if (a) openEventFromEl(a); });
  }
  if (calSlide && isNarrow()) { const g = $('.cal-grid'); g.classList.add(calSlide > 0 ? 'slide-next' : 'slide-prev'); }
  calSlide = 0;
  $('#new-event').onclick = () => openEventSheet(null, { date: isNarrow() ? w : (t >= w && t < addDays(w, n) ? t : w) });
  // Jetzt-Linie über alle Spalten, unter der Kopfzeile
  if (t >= w && t < addDays(w, n)) {
    const head = $('.cal-head');
    const wrap = $('#cal-now-wrap');
    wrap.style.top = (head ? head.offsetHeight : 0) + 'px';
    wrap.innerHTML = `<div class="now" data-px="${calPx()}" data-h0="${CAL_H0}" style="left:${isNarrow() ? 40 : 48}px"></div>`;
  }
};
function scrollCal(cal = $('#cal')) {
  if (!cal) return;
  const h = new Date().getHours();
  cal.scrollTop = Math.max(0, (h < 10 ? 7 : Math.min(h - 3, 15)) - CAL_H0) * calPx();
  const col = cal.querySelector('.cal-col.today');
  if (col && cal.scrollWidth > cal.clientWidth) cal.scrollLeft = Math.max(0, col.offsetLeft - 48 - 20);
}
VIEWS.kalenderEnter = scrollCal;

// ---------------------------------------------------------------- Rückblick
let reviewWeek = null; // Montag der angezeigten Woche
VIEWS.rueckblick = () => {
  const t = todayKey();
  const w = reviewWeek || startOfWeek(t);
  const wEnd = addDays(w, 7);
  const iw = isoWeek(w);
  const isThis = w === startOfWeek(t);
  const allMs = rangeMs(w, wEnd);
  const days = [...Array(7)].map((_, i) => addDays(w, i));
  const perDay = days.map(k => ({ k, ms: rangeMs(k, addDays(k, 1)) }));
  const activeDays = perDay.filter(d => d.ms > 0).length;
  const doneTasks = state.tasks.filter(x => x.done && x.doneAt && x.doneAt >= parseKey(w).getTime() && x.doneAt < parseKey(wEnd).getTime())
    .sort((a, b) => a.doneAt - b.doneAt);
  const maxDay = Math.max(36e5, ...perDay.map(d => d.ms));
  const chart = perDay.map(d => `<button type="button" class="col ${d.k === t ? 'today' : d.k < t ? 'past' : 'future'}" data-day="${d.k}" aria-label="${longDate(d.k)}: ${fmtHM(d.ms)} – Details">
      <div class="val">${fmtHM(d.ms)}</div>
      <div class="track"><div class="barv" style="height:${d.ms / maxDay * 100}%"></div></div>
      <div class="day">${WD[parseKey(d.k).getDay()]}</div></button>`).join('');
  const qRows = state.quests.map(q => ({ q, ms: rangeMs(w, wEnd, x => x && x.questId === q.id) })).filter(x => x.ms > 0 || !x.q.archived);
  const otherMs = rangeMs(w, wEnd, x => !isCatTask(x));
  const maxQ = Math.max(1, ...qRows.map(x => x.ms), otherMs);
  const topCat = qRows.filter(x => x.ms > 0).sort((a, b) => b.ms - a.ms)[0];
  const qbar = (name, color, ms) => `<div class="qbar"><div class="n"><i class="c" style="background:${color}"></i>${esc(name)}</div><div class="bar"><i style="width:${ms / maxQ * 100}%;background:${color}"></i></div><div class="h">${fmtHM(ms)}</div></div>`;

  // Letzte Wochen (8 Wochen bis zur angezeigten)
  const weeks = [...Array(8)].map((_, i) => addDays(w, (i - 7) * 7)).map(ws => ({ ws, ms: rangeMs(ws, addDays(ws, 7)) }));
  const avgOf = i => { const sl = weeks.slice(Math.max(0, i - 3), i + 1); return sl.reduce((a, x) => a + x.ms, 0) / sl.length; };
  const avg4 = avgOf(7);
  weeksData = weeks.map((x, i) => ({ ws: x.ws, ms: x.ms, avg: avgOf(i) }));
  const rev = state.reviews[iw.key] || {};

  return `
  <div class="page-head">
    <div><h1>Wochenrückblick</h1><p class="sub">KW ${iw.week} · Wohin ist deine Zeit diese Woche geflossen?</p></div>
    <span class="spacer"></span>
    ${weekNav(w, isThis)}
  </div>
  <div class="kpis">
    <div class="card kpi"><div class="label">Erfasste Zeit</div><div class="v gold">${fmtHM(allMs)}</div><div class="note">${doneTasks.length} ${doneTasks.length === 1 ? 'Aufgabe' : 'Aufgaben'} erledigt</div></div>
    <div class="card kpi"><div class="label">Tagesschnitt</div><div class="v">${fmtHM(activeDays ? allMs / activeDays : 0)}</div><div class="note">an ${activeDays} ${activeDays === 1 ? 'Tag' : 'Tagen'}</div></div>
    <div class="card kpi"><div class="label">Meiste Zeit</div><div class="v">${topCat ? esc(topCat.q.name) : '–'}</div><div class="note">${topCat && allMs ? Math.round(topCat.ms / allMs * 100) + ' % der Zeit' : '&nbsp;'}</div></div>
  </div>
  <div class="panels">
    <div class="card panel"><div class="label">Stunden pro Tag <span class="hint">· Tag antippen für Details</span></div><div class="days-chart" id="days-chart">${chart}</div></div>
    <div class="card panel"><div class="label">Stunden pro Kategorie</div><div class="qbars">
      ${qRows.map(x => qbar(x.q.name, x.q.color, x.ms)).join('')}
      ${otherMs ? qbar('Ohne Kategorie', 'var(--text-3)', otherMs) : ''}
      ${!qRows.length && !otherMs ? '<div class="muted">Noch keine Zeit erfasst.</div>' : ''}
    </div></div>
  </div>
  <div class="card panel" style="margin-top:16px">
    <div class="weeks-head"><div class="label">Stunden · letzte Wochen</div>
      <div class="weeks-avg"><div class="l">Schnitt 4 Wochen</div><div class="v">${fmtHM(avg4)}<small> /Woche</small></div></div></div>
    <div class="weeks-chart" id="weeks-chart"></div>
  </div>
  <h2>Reflexion</h2>
  <div class="card reflect">
    <div class="field"><label for="r-good">Was lief gut?</label><textarea id="r-good" data-r="good" placeholder="…">${esc(rev.good)}</textarea></div>
    <div class="field"><label for="r-bad">Was lief nicht so gut, und warum?</label><textarea id="r-bad" data-r="bad" placeholder="…">${esc(rev.bad)}</textarea></div>
    <div class="field"><label for="r-change">Was ändere ich nächste Woche?</label><textarea id="r-change" data-r="change" placeholder="…">${esc(rev.change)}</textarea></div>
    <div class="field"><label for="r-goal">Was nehme ich mir für nächste Woche vor?</label><textarea id="r-goal" data-r="next" placeholder="z. B. 10 Stunden Studium, 3 Mal Sport">${esc(rev.next)}</textarea></div>
  </div>
  <h2>Erledigt diese Woche · ${doneTasks.length}</h2>
  <div class="card"><ul class="done-list">${doneTasks.map(x => { const q = questById(x.questId); return `<li><span class="ok">✓</span><span style="flex:1">${esc(x.title)}</span>${q ? `<i class="c" style="background:${q.color}"></i>` : ''}<span class="muted">${WD[new Date(x.doneAt).getDay()]}</span></li>`; }).join('') || '<li class="muted">Noch nichts erledigt in dieser Woche.</li>'}</ul></div>`;
};
// Diagramm „letzte Wochen“ in seiner echten Pixelbreite zeichnen (nicht gestreckt)
let weeksData = [];
function drawWeeksChart() {
  const box = $('#weeks-chart'); if (!box || !weeksData.length) return;
  const W = Math.max(240, box.clientWidth), Hc = 190, padB = 24, padT = 10;
  const maxV = Math.max(36e5, ...weeksData.map(x => Math.max(x.ms, x.avg))) * 1.08;
  const n = weeksData.length, bw = W / n, barW = Math.min(44, bw * 0.45);
  const y = ms => Hc - padB - ms / maxV * (Hc - padB - padT);
  const r1 = v => Math.round(v * 10) / 10;
  const bars = weeksData.map((x, i) => {
    const cur = i === n - 1, cx = i * bw + bw / 2, top = y(x.ms);
    return `<rect x="${r1(cx - barW / 2)}" y="${r1(top)}" width="${r1(barW)}" height="${r1(Math.max(0, Hc - padB - top))}" rx="3" fill="${cur ? 'var(--accent)' : 'var(--teal)'}" opacity="${cur ? 1 : .85}"><title>KW ${isoWeek(x.ws).week}: ${fmtHM(x.ms)}</title></rect>
      <text x="${r1(cx)}" y="${Hc - 6}" text-anchor="middle">KW ${isoWeek(x.ws).week}</text>`;
  }).join('');
  const pts = weeksData.map((x, i) => [r1(i * bw + bw / 2), r1(y(x.avg))]);
  const line = `<polyline points="${pts.slice(0, -1).map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--text)" stroke-width="1.5" stroke-linejoin="round"/>
    <line x1="${pts[n - 2][0]}" y1="${pts[n - 2][1]}" x2="${pts[n - 1][0]}" y2="${pts[n - 1][1]}" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="3 4"/>
    ${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--surface)" stroke="var(--text)" stroke-width="1.5"/>`).join('')}`;
  box.innerHTML = `<svg width="${W}" height="${Hc}" style="width:${W}px;height:${Hc}px" viewBox="0 0 ${W} ${Hc}"><line x1="0" x2="${W}" y1="${Hc - padB}" y2="${Hc - padB}" stroke="var(--line)"/>${bars}${line}</svg>`;
}
let lastNarrow = isNarrowNow();
function isNarrowNow() { return matchMedia('(max-width: 699px)').matches; }
window.addEventListener('resize', () => {
  if (route() === 'rueckblick') drawWeeksChart();
  // Handy gedreht / Fenster schmal ↔ breit: Kalender passend neu aufbauen
  if (isNarrowNow() !== lastNarrow) { lastNarrow = isNarrowNow(); if (route() === 'kalender') render(); }
});

// Statistik für einen einzelnen Tag (Klick auf eine Säule in „Stunden pro Tag“)
function openDaySheet(k) {
  const from = parseKey(k).getTime(), to = parseKey(addDays(k, 1)).getTime();
  const sess = allSessions().filter(x => overlap(x, from, to) > 0).sort((a, b) => a.start - b.start);
  const total = sess.reduce((a, x) => a + overlap(x, from, to), 0);
  const done = state.tasks.filter(x => x.done && x.doneAt >= from && x.doneAt < to).sort((a, b) => a.doneAt - b.doneAt);
  const open = k <= todayKey() ? state.tasks.filter(x => !x.done && x.date === k) : [];
  // Zeit je Kategorie und je Aufgabe
  const byCat = new Map(), byTask = new Map();
  for (const x of sess) {
    const t = sessTask(x), ms = overlap(x, from, to), q = t && isCatTask(t) ? questById(t.questId) : null;
    const ck = q ? q.id : '_';
    byCat.set(ck, { name: q ? q.name : 'Ohne Kategorie', color: q ? q.color : 'var(--text-3)', ms: ((byCat.get(ck) || {}).ms || 0) + ms });
    const tk = x.ev ? 'ev:' + (x.title || '') : x.taskId;
    byTask.set(tk, { title: t ? t.title : '(gelöschte Aufgabe)', color: q ? q.color : 'var(--text-3)', ms: ((byTask.get(tk) || {}).ms || 0) + ms });
  }
  const cats = [...byCat.values()].sort((a, b) => b.ms - a.ms);
  const tasks = [...byTask.values()].sort((a, b) => b.ms - a.ms);
  const maxC = Math.max(1, ...cats.map(c => c.ms));
  const first = sess.length ? Math.max(from, sess[0].start) : 0;
  const last = sess.length ? Math.min(to, Math.max(...sess.map(x => x.end))) : 0;
  openSheet(`
    <h3>${longDate(k)}</h3>
    <div class="day-kpis">
      <div><div class="label">Erfasst</div><div class="v gold">${fmtHM(total)}</div></div>
      <div><div class="label">Erledigt</div><div class="v">${done.length}</div></div>
      <div><div class="label">Zeitraum</div><div class="v small">${sess.length ? fmtTime(first) + '–' + fmtTime(last) : '–'}</div></div>
    </div>
    ${cats.length ? `<div class="label" style="margin-top:18px">Nach Kategorie</div>
    <div class="qbars">${cats.map(c => `<div class="qbar"><div class="n"><i class="c" style="background:${c.color}"></i>${esc(c.name)}</div><div class="bar"><i style="width:${c.ms / maxC * 100}%;background:${c.color}"></i></div><div class="h">${fmtHM(c.ms)}</div></div>`).join('')}</div>
    <div class="label" style="margin-top:18px">Nach Aufgabe</div>
    <ul class="done-list">${tasks.map(x => `<li><i class="c" style="background:${x.color}"></i><span style="flex:1">${esc(x.title)}</span><span class="muted">${fmtHM(x.ms)}</span></li>`).join('')}</ul>
    <div class="label" style="margin-top:18px">Zeitblöcke · ${sess.length}</div>
    <ul class="done-list">${sess.map(x => { const t = sessTask(x); return `<li><span class="muted tnum">${fmtTime(Math.max(from, x.start))}–${fmtTime(Math.min(to, x.end))}</span><span style="flex:1">${esc(t ? t.title : '(gelöscht)')}</span><span class="muted">${fmtHM(overlap(x, from, to))}</span></li>`; }).join('')}</ul>`
    : '<p class="muted" style="margin-top:14px">An diesem Tag wurde keine Zeit erfasst.</p>'}
    <div class="label" style="margin-top:18px">Erledigt · ${done.length}</div>
    <ul class="done-list">${done.map(x => { const q = questById(x.questId); return `<li><span class="ok">✓</span><span style="flex:1">${esc(x.title)}</span>${q ? `<i class="c" style="background:${q.color}"></i>` : ''}<span class="muted">${fmtTime(x.doneAt)}</span></li>`; }).join('') || '<li class="muted">Nichts erledigt.</li>'}</ul>
    ${open.length ? `<div class="label" style="margin-top:18px">Noch offen · ${open.length}</div><ul class="done-list">${open.map(x => `<li><span class="muted">○</span><span style="flex:1">${esc(x.title)}</span></li>`).join('')}</ul>` : ''}
    <div class="actions">
      <button type="button" class="btn" id="d-prev" aria-label="Vorheriger Tag">${ICON.left}</button>
      <button type="button" class="btn" id="d-next" aria-label="Nächster Tag">${ICON.right}</button>
      <span class="spacer"></span>
      <button type="button" class="btn" id="d-close">Schließen</button>
    </div>`, sheet => {
    sheet.querySelector('#d-close').onclick = closeSheet;
    sheet.querySelector('#d-prev').onclick = () => openDaySheet(addDays(k, -1));
    sheet.querySelector('#d-next').onclick = () => openDaySheet(addDays(k, 1));
  });
}

VIEWS.rueckblickBind = () => {
  drawWeeksChart();
  $('#days-chart')?.addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) openDaySheet(b.dataset.day); });
  const w = reviewWeek || startOfWeek(todayKey());
  document.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => {
    const dir = +b.dataset.wk;
    reviewWeek = dir === 0 ? null : addDays(w, dir * 7);
    render();
  });
  const key = isoWeek(w).key;
  document.querySelectorAll('[data-r]').forEach(el => el.addEventListener('input', () => {
    state.reviews[key] = Object.assign(state.reviews[key] || {}, { [el.dataset.r]: el.value });
    save();
  }));
};

// ---------------------------------------------------------------- Sheets (Dialoge)
function openSheet(html, bind) {
  const sheet = $('#sheet'), bd = $('#sheet-backdrop');
  sheet.innerHTML = '<div class="grab"></div>' + html;
  sheet.hidden = false; bd.hidden = false;
  bd.onclick = closeSheet;
  bind(sheet);
  sheet.querySelectorAll('textarea[name="notes"]').forEach(attachNoteLinks);
  const first = sheet.querySelector('[autofocus]');
  if (first && matchMedia('(min-width: 700px)').matches) first.focus();
}
function closeSheet() {
  $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = '';
  render();
}

// Handy: Dialog zum Schließen nach unten ziehen – oben an der Leiste (bzw. im oberen Bereich) oder überall,
// wenn der Dialog ganz nach oben gescrollt ist.
(function sheetSwipeClose() {
  const sheet = $('#sheet'), bd = $('#sheet-backdrop');
  if (!sheet) return;
  let st = null;
  const narrow = () => !matchMedia('(min-width: 700px)').matches;
  const reset = animate => {
    sheet.style.transition = animate ? 'transform .2s ease' : '';
    sheet.style.transform = ''; bd.style.transition = animate ? 'opacity .2s' : ''; bd.style.opacity = '';
  };
  sheet.addEventListener('touchstart', e => {
    if (!narrow() || e.touches.length !== 1 || catMenu) { st = null; return; }
    const t = e.touches[0], r = sheet.getBoundingClientRect();
    const top = t.clientY - r.top < 64;
    const field = e.target.closest('input, textarea, select, [contenteditable]');
    if (!top && (sheet.scrollTop > 0 || field)) { st = null; return; }
    st = { y: t.clientY, x: t.clientX, t: Date.now(), top, dy: 0, on: false };
  }, { passive: true });
  sheet.addEventListener('touchmove', e => {
    if (!st) return;
    const t = e.touches[0], dy = t.clientY - st.y, dx = t.clientX - st.x;
    if (!st.on) {
      if (Math.abs(dx) > Math.abs(dy) || dy < 6) { if (dy < -6 || Math.abs(dx) > 10) st = null; return; }
      if (!st.top && sheet.scrollTop > 0) { st = null; return; }
      st.on = true; sheet.style.transition = 'none'; document.activeElement?.blur?.();
    }
    e.preventDefault();
    st.dy = Math.max(0, dy);
    sheet.style.transform = `translateY(${st.dy}px)`;
    bd.style.opacity = String(Math.max(0.15, 1 - st.dy / (sheet.offsetHeight || 400)));
  }, { passive: false });
  const end = () => {
    if (!st || !st.on) { st = null; return; }
    const v = st.dy / Math.max(1, Date.now() - st.t);
    const close = st.dy > Math.min(140, sheet.offsetHeight * 0.3) || (v > 0.6 && st.dy > 30);
    st = null;
    if (!close) return reset(true);
    sheet.style.transition = 'transform .18s ease-in'; sheet.style.transform = `translateY(${sheet.offsetHeight + 40}px)`;
    bd.style.transition = 'opacity .18s'; bd.style.opacity = '0';
    setTimeout(() => { reset(false); if (!sheet.hidden) closeSheet(); }, 180);
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', () => { if (st && st.on) reset(true); st = null; });
})();

// Notizen mit Checklisten: im Text als Zeilen „☐ …“ (offen) bzw. „☑ …“ (abgehakt) gespeichert,
// im Vollbild-Editor als Zeilen mit antippbarem Kästchen dargestellt.
const CK_OPEN = '☐', CK_DONE = '☑';
function ckLine(text, on) {
  const d = document.createElement('div'); d.className = 'ck' + (on ? ' on' : '');
  const b = document.createElement('span'); b.className = 'box'; b.contentEditable = 'false'; d.appendChild(b);
  if (text) d.appendChild(document.createTextNode(text)); else d.appendChild(document.createElement('br'));
  return d;
}
function notesFromText(ed, text) {
  ed.innerHTML = '';
  for (const line of String(text || '').split('\n')) {
    const m = /^([☐☑])\s?(.*)$/.exec(line);
    if (m) { ed.appendChild(ckLine(m[2], m[1] === CK_DONE)); continue; }
    const d = document.createElement('div');
    if (line) d.textContent = line; else d.appendChild(document.createElement('br'));
    ed.appendChild(d);
  }
}
function notesToText(ed) {
  const lines = [];
  for (const n of ed.childNodes) {
    if (n.nodeType === 3) { if (n.textContent) lines.push(n.textContent); continue; }
    if (n.nodeType !== 1) continue;
    if (n.tagName === 'BR') { lines.push(''); continue; }
    const t = (n.innerText || n.textContent || '').replace(/\n$/, '');
    lines.push(n.classList.contains('ck') ? (n.classList.contains('on') ? CK_DONE : CK_OPEN) + ' ' + t.replace(/^\n/, '') : t);
  }
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n').replace(/^\n+$/, '');
}
function placeCaretEnd(el) {
  const r = document.createRange(); r.selectNodeContents(el.lastChild || el); r.collapse(false);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function bindChecklistEditor(ed, btn) {
  const blockOf = node => { while (node && node.parentNode !== ed) node = node.parentNode; return node && node.nodeType === 1 ? node : null; };
  const curBlock = () => { const s = getSelection(); return s.rangeCount ? blockOf(s.getRangeAt(0).startContainer) : null; };
  // Lose Textknoten in Zeilen (div) packen, damit jede Zeile ein eigenes Element ist
  const normalize = () => {
    for (const n of [...ed.childNodes]) if (n.nodeType === 3 || (n.nodeType === 1 && n.tagName === 'BR')) { const d = document.createElement('div'); ed.insertBefore(d, n); d.appendChild(n); }
    if (!ed.firstChild) ed.appendChild(Object.assign(document.createElement('div'), { innerHTML: '<br>' }));
  };
  const caretAt = (node, off) => { const r = document.createRange(); r.setStart(node, off); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  const caretAfterBox = d => { const box = d.querySelector(':scope > .box'); caretAt(d, box ? 1 : 0); };
  // Checkliste an/aus für die aktuelle Zeile
  btn.addEventListener('pointerdown', e => e.preventDefault()); // Fokus im Text lassen
  btn.addEventListener('click', () => {
    normalize();
    let b = curBlock(); if (!b) { b = ed.lastChild; }
    if (b.classList.contains('ck')) {
      b.querySelector(':scope > .box')?.remove(); b.className = '';
      if (!b.firstChild) b.appendChild(document.createElement('br'));
      caretAt(b, b.childNodes.length && b.lastChild.nodeName === 'BR' ? 0 : b.childNodes.length);
    } else {
      const text = (b.innerText || '').replace(/\n$/, '');
      const nb = ckLine(text, false); ed.replaceChild(nb, b); placeCaretEnd(nb);
    }
    ed.focus();
  });
  // Kästchen antippen = abhaken, ohne dass das Textfeld den Fokus bekommt (sonst springt die Tastatur auf)
  const boxAt = e => e.target.closest && e.target.closest('.box');
  let touchBox = null;
  ed.addEventListener('touchstart', e => { const b = boxAt(e); if (b) { e.preventDefault(); touchBox = b; } }, { passive: false });
  ed.addEventListener('touchend', e => { if (touchBox) { e.preventDefault(); const b = touchBox; touchBox = null; toggleBox(b); } }, { passive: false });
  ed.addEventListener('touchcancel', () => { touchBox = null; });
  ed.addEventListener('mousedown', e => { if (boxAt(e)) e.preventDefault(); });
  ed.addEventListener('click', e => { const b = boxAt(e); if (b) { e.preventDefault(); toggleBox(b); } });
  function toggleBox(box) {
    const item = box.parentNode, on = item.classList.toggle('on');
    // Abgehakte Punkte wandern ans Ende ihrer Checkliste, wieder geöffnete zurück über die abgehakten
    let first = item, last = item;
    while (first.previousElementSibling?.classList.contains('ck')) first = first.previousElementSibling;
    while (last.nextElementSibling?.classList.contains('ck')) last = last.nextElementSibling;
    const run = []; for (let n = first; n; n = n.nextElementSibling) { run.push(n); if (n === last) break; }
    const others = run.filter(n => n !== item);
    if (on) { const lastEl = others[others.length - 1]; if (lastEl) lastEl.after(item); }
    else { const firstDone = others.find(n => n.classList.contains('on')); if (firstDone) firstDone.before(item); else if (others.length) others[others.length - 1].after(item); }
    item.classList.add('moved'); setTimeout(() => item.classList.remove('moved'), 350);
  }
  // Zeilenumbruch: in einer Checkliste entsteht ein neuer Punkt, ein leerer Punkt beendet die Liste
  ed.addEventListener('beforeinput', e => {
    if (e.inputType !== 'insertParagraph' && e.inputType !== 'insertLineBreak') return;
    normalize();
    const b = curBlock(); if (!b || !b.classList.contains('ck')) return;
    e.preventDefault();
    const text = (b.innerText || '').replace(/\n$/, '');
    if (!text.trim()) { b.querySelector(':scope > .box')?.remove(); b.className = ''; if (!b.firstChild) b.appendChild(document.createElement('br')); caretAt(b, 0); return; }
    const s = getSelection(), r = s.getRangeAt(0);
    r.deleteContents();
    const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset);
    tail.setEnd(b, b.childNodes.length);
    const box = b.querySelector(':scope > .box');
    if (box && r.startContainer === b && r.startOffset === 0) tail.setStartAfter(box);
    const frag = tail.extractContents();
    const nb = ckLine('', false); nb.removeChild(nb.lastChild);
    nb.appendChild(frag);
    if (!nb.textContent) nb.appendChild(document.createElement('br'));
    if (!b.textContent) b.appendChild(document.createElement('br'));
    b.after(nb); caretAfterBox(nb);
  });
  // Rücktaste am Zeilenanfang einer Checkliste: Kästchen entfernen statt Zeilen zu verbinden
  ed.addEventListener('beforeinput', e => {
    if (e.inputType !== 'deleteContentBackward') return;
    const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return;
    const b = curBlock(); if (!b || !b.classList.contains('ck')) return;
    const r = s.getRangeAt(0), pre = document.createRange(); pre.setStart(b, 0); pre.setEnd(r.startContainer, r.startOffset);
    if (pre.toString().length) return;
    e.preventDefault();
    b.querySelector(':scope > .box')?.remove(); b.className = ''; if (!b.firstChild) b.appendChild(document.createElement('br')); caretAt(b, 0);
  });
  ed.addEventListener('input', normalize);
}

// Handy: Notizen von Aufgaben und Terminen im Vollbild bearbeiten. Antippen öffnet, „Zurück“ oder Herunterziehen
// an der Kopfleiste schließt; der Text wandert zurück ins Notizfeld des Dialogs (gespeichert wird wie gewohnt dort).
(function notesFullscreen() {
  const narrow = () => !matchMedia('(min-width: 700px)').matches;
  let ov = null, src = null;
  const close = () => {
    if (!ov) return;
    const ed = ov.querySelector('.nf-edit');
    const val = notesToText(ed);
    if (src && document.body.contains(src)) { src.value = val; src.dispatchEvent(new Event('input', { bubbles: true })); }
    ed.blur();
    ov.classList.add('closing');
    const o = ov; ov = null; src = null;
    setTimeout(() => o.remove(), 200);
  };
  const open = ta => {
    src = ta;
    const title = ta.closest('#sheet')?.querySelector('input[name="title"]')?.value || '';
    ov = document.createElement('div');
    ov.className = 'notes-full';
    ov.innerHTML = `<div class="nf-head"><button type="button" class="nf-back">${'‹'} Zurück</button><span class="nf-title">${esc(title || 'Notizen')}</span>
        <button type="button" class="nf-size" data-fs="-1" aria-label="Schrift kleiner">A</button><button type="button" class="nf-size big" data-fs="1" aria-label="Schrift größer">A</button>
        <button type="button" class="nf-check" aria-label="Checkliste"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8L16.2 9.6"/></svg></button><span class="nf-grab"></span></div>
      <div class="nf-edit" contenteditable="true" data-ph="${esc(ta.placeholder || 'Notizen')}"></div>`;
    const area = ov.querySelector('.nf-edit');
    notesFromText(area, ta.value);
    document.body.appendChild(ov);
    ov.querySelector('.nf-back').onclick = close;
    bindChecklistEditor(area, ov.querySelector('.nf-check'));
    bindEditorLinks(area);
    // Schriftgröße (merkt sich das Gerät); die Kreise der Checkliste wachsen mit, da sie in em bemessen sind
    const fs = () => Math.min(34, Math.max(13, state.ui.notesFont || 17));
    area.style.fontSize = fs() + 'px';
    ov.querySelectorAll('[data-fs]').forEach(b => {
      b.addEventListener('pointerdown', e => e.preventDefault()); b.addEventListener('mousedown', e => e.preventDefault());
      b.onclick = () => { state.ui.notesFont = fs() + 2 * +b.dataset.fs; area.style.fontSize = fs() + 'px'; save(); };
    });
    area.focus();
    placeCaretEnd(area);
    // Herunterziehen schließt: an der Kopfleiste immer, im Text, wenn er ganz oben steht (nicht gescrollt)
    const me = ov;
    let st = null;
    me.addEventListener('touchstart', e => {
      st = null;
      if (e.touches.length !== 1 || e.target.closest('.nf-back, .nf-check, .nf-size, .box')) return;
      const t = e.touches[0];
      st = { x: t.clientX, y: t.clientY, head: !!e.target.closest('.nf-head'), on: false, dy: 0, t: Date.now() };
    }, { passive: true });
    me.addEventListener('touchmove', e => {
      if (!st) return;
      const t = e.touches[0], dx = t.clientX - st.x, dy = t.clientY - st.y;
      if (!st.on) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || (!st.head && area.scrollTop > 0)) { st = null; return; }
        st.on = true; me.style.transition = 'none'; area.blur(); getSelection().removeAllRanges();
      }
      e.preventDefault();
      st.dy = Math.max(0, dy);
      me.style.transform = `translateY(${st.dy}px)`;
    }, { passive: false });
    const end = () => {
      if (!st || !st.on) { st = null; return; }
      const fast = st.dy / Math.max(1, Date.now() - st.t) > 0.6 && st.dy > 40;
      const dy = st.dy; st = null;
      me.style.transition = 'transform .2s ease';
      if (dy > 110 || fast) { me.style.transform = `translateY(${innerHeight}px)`; close(); }
      else me.style.transform = '';
    };
    me.addEventListener('touchend', end); me.addEventListener('touchcancel', end);
  };
  document.addEventListener('focusin', e => {
    const ta = e.target;
    if (ov || !narrow() || !ta.matches || !ta.matches('#sheet textarea[name="notes"]')) return;
    ta.blur();
    open(ta);
  });
  // Dialog geht zu (z. B. Speichern über Tastatur) → Vollbild ebenfalls schließen
  document.addEventListener('keydown', e => { if (ov && e.key === 'Escape') close(); });
})();

function openTaskSheet(t) {
  const rule = recurById(t.recurId);
  const repDays = rule ? rule.weekdays : [parseKey(t.date || todayKey()).getDay()];
  const sess = state.sessions.filter(s => s.taskId === t.id).sort((a, b) => b.start - a.start);
  const total = trackedMs(t.id);
  openSheet(`
    <h3>Aufgabe</h3>
    <form class="form" id="task-form" autocomplete="off">
      <label>Titel<input type="text" name="title" value="${esc(t.title)}" required autofocus></label>
      <div class="field-like"><span>Kategorie</span>${catPicker(t.questId, { id: 't-cat', cls: 'wide' })}</div>
      <div class="two">
        <label>Tag<input type="date" name="date" value="${t.date || ''}"></label>
        <label>Geschätzt (Min.)<input type="number" name="estimate" min="0" step="5" inputmode="numeric" value="${t.estimate || ''}"></label>
      </div>
      <label class="check-row"><input type="checkbox" name="later" ${t.date ? '' : 'checked'}> Auf die To-Do-Liste (kein fester Tag)</label>
      <div class="field-like"><span>Wiederholen</span>
        <div class="seg" id="t-rep"><button type="button" data-rep="0" class="${rule ? '' : 'on'}">Nie</button><button type="button" data-rep="1" class="${rule && (rule.every || 1) === 1 ? 'on' : ''}">Jede Woche</button><button type="button" data-rep="2" class="${rule && rule.every === 2 ? 'on' : ''}">Alle 2 Wochen</button></div>
      </div>
      <div class="rep-days" id="t-days" ${rule ? '' : 'hidden'}>${[1, 2, 3, 4, 5, 6, 0].map(d => `<button type="button" data-wd="${d}" class="${repDays.includes(d) ? 'on' : ''}">${WD[d]}</button>`).join('')}</div>
      <label>Notizen<textarea name="notes" placeholder="Details, Links, nächste Schritte…">${esc(t.notes)}</textarea></label>
      <div>
        <div class="row" style="font-size:13px;font-weight:650;color:var(--text-2);margin-bottom:6px">Erfasste Zeit: ${total ? fmtDur(total) : '–'}</div>
        <ul class="sess-list">${sess.slice(0, 8).map(s => `<li>${shortDate(dateKey(new Date(s.start)))} ${fmtTime(s.start)}–${fmtTime(s.end)}<span class="spacer"></span>${fmtDur(overlap(s, -Infinity, Infinity))}${s.pauses ? ` <span class="muted">(+${fmtHM(pauseMs(s))} Pause)</span>` : ''}<button type="button" class="btn small ghost danger" data-del-sess="${s.id}" aria-label="Zeiteintrag löschen">✕</button></li>`).join('')}</ul>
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
    const repSeg = sheet.querySelector('#t-rep'), daysEl = sheet.querySelector('#t-days');
    let repOn = !!rule, every = rule ? (rule.every || 1) : 1;
    repSeg.onclick = e => {
      const b = e.target.closest('[data-rep]'); if (!b) return;
      repOn = b.dataset.rep !== '0'; if (repOn) every = +b.dataset.rep;
      repSeg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      daysEl.hidden = !repOn;
    };
    daysEl.onclick = e => {
      const b = e.target.closest('[data-wd]'); if (!b) return;
      b.classList.toggle('on');
      if (!daysEl.querySelector('.on')) b.classList.add('on'); // mindestens ein Tag
    };
    f.onsubmit = e => {
      e.preventDefault();
      const weekdays = [...daysEl.querySelectorAll('.on')].map(b => +b.dataset.wd);
      let newDate = later.checked ? null : (date.value || todayKey());
      if (repOn && !newDate) newDate = nextWeekday(todayKey(), weekdays);
      if (newDate !== t.date) { t.date = newDate; t.order = nextOrder(newDate, 'bottom'); }
      t.title = f.elements.title.value.trim() || t.title;
      t.questId = sheet.querySelector('#t-cat').dataset.value || null;
      rememberTitle(t.title, t.questId);
      t.estimate = parseInt(f.elements.estimate.value, 10) || 0;
      t.notes = f.elements.notes.value;
      let msg = '';
      if (repOn) {
        const r = rule || { id: uid(), start: t.date, skip: [] };
        // Wechsel auf „alle 2 Wochen“: Rhythmus zählt ab der Woche dieser Aufgabe
        if (rule && (rule.every || 1) !== every) r.start = t.date;
        if (!rule) { state.recurring.push(r); t.recurId = r.id; t.recurDate = t.date; }
        Object.assign(r, { title: t.title, questId: t.questId, estimate: t.estimate, notes: t.notes, weekdays, every });
        if (!rule || (rule && msg === '' && (rule.every || 1) !== every)) msg = recurLabel(r).replace('Wiederholt sich', 'Wiederholt sich ab jetzt');
        // Spätere, noch offene Termine übernehmen die Änderungen; nicht mehr passende Tage fallen weg
        dropFutureRecurring(r.id, t, x => x.date > t.date && !recurOn(r, x.date));
        for (const x of state.tasks) if (x !== t && x.recurId === r.id && !x.done && x.date > t.date) Object.assign(x, { title: r.title, questId: r.questId, estimate: r.estimate });
      } else if (rule) {
        // Serie beenden: diese Aufgabe bleibt, spätere offene Termine werden entfernt
        dropFutureRecurring(rule.id, t, x => x.date > (t.date || ''));
        state.recurring = state.recurring.filter(r => r !== rule);
        delete t.recurId; delete t.recurDate;
        msg = 'Wiederholung beendet';
      }
      genRecurring();
      save(); closeSheet();
      if (msg) toast(msg);
    };
    sheet.querySelector('#t-cancel').onclick = closeSheet;
    sheet.querySelector('#t-del').onclick = () => { if (rule) askDeleteRecurring(t, rule); else { deleteTask(t); closeSheet(); } };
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
      <p class="muted" style="margin:0;font-size:13px">Gezählte Zeit: ${fmtHM(overlap(s, -Infinity, Infinity))}${s.pauses ? ` · darin ${s.pauses.length === 1 ? 'eine Pause' : s.pauses.length + ' Pausen'} (${s.pauses.map(([x, y]) => fmtTime(x) + '–' + fmtTime(y)).join(', ')}), die nicht gezählt ${s.pauses.length === 1 ? 'wird' : 'werden'}` : ''}</p>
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
      // Pausen auf den neuen Zeitraum begrenzen
      if (s.pauses) { s.pauses = s.pauses.map(([a, b]) => [Math.max(a, s.start), Math.min(b, s.end)]).filter(([a, b]) => b > a); if (!s.pauses.length) delete s.pauses; }
      save(); closeSheet();
    };
    sheet.querySelector('#s-del').onclick = () => { state.sessions = state.sessions.filter(x => x !== s); save(); closeSheet(); };
    const open = sheet.querySelector('#s-task'); if (open) open.onclick = () => openTaskSheet(t);
  });
}

function attStatusHtml(ev, occDate) {
  if (!ev || !ev.track || !occDate) return '';
  const rec = state.attend[ev.id + '|' + occDate];
  if (!rec) return '';
  return `<div class="att-status">${rec.yes ? `✓ Stattgefunden · ${fmtHM((rec.minutes || 0) * 60000)} im Rückblick gezählt` : '✕ Nicht stattgefunden · nicht gezählt'}
    <button type="button" class="btn small ghost" id="att-reset">Ändern</button></div>`;
}
function openEventSheet(ev, defaults = {}) {
  const isNew = !ev;
  const recurring = !isNew && isRecurring(ev);
  const occDate = defaults.occDate || (ev ? ev.date : null);
  const start = ev ? ev.start : (defaults.start || pad(Math.min(23, new Date().getHours() + 1)) + ':00');
  const date = ev ? occDate : (defaults.date || todayKey());
  let end, endDate;
  if (ev) { end = ev.end; endDate = addDays(date, evSpan(ev)); }
  else { const e0 = dtMs(date, start) + 60 * 60000; const d0 = new Date(e0); endDate = dateKey(d0); end = fmtTime(e0); }
  const r = Object.assign({ freq: 'none', interval: 1, unit: 'week', weekdays: [], until: null }, ev?.repeat || {});
  if (!r.weekdays.length) r.weekdays = [parseKey(ev ? ev.date : date).getDay()];
  const unitOpt = (v, l) => `<option value="${v}" ${r.unit === v ? 'selected' : ''}>${l}</option>`;
  openSheet(`
    <h3>${isNew ? 'Neuer Termin' : 'Termin'}</h3>
    <form class="form" id="ev-form" autocomplete="off">
      <label>Titel<input type="text" name="title" value="${esc(ev?.title)}" placeholder="z. B. Zahnarzt, Vorlesung, Training" required autofocus></label>
      <div class="time-group">
      <div class="tg-row"><span class="tg-label">Start</span><div class="dt-row">
        <input type="date" name="date" value="${date}" required aria-label="Startdatum">
        <input type="time" name="start" value="${start}" step="300" required aria-label="Startzeit">
      </div></div>
      <div class="tg-row"><span class="tg-label">Ende</span><div class="dt-row">
        <input type="date" name="endDate" value="${endDate}" required aria-label="Enddatum">
        <input type="time" name="end" value="${end}" step="300" required aria-label="Endzeit">
      </div></div>
      <div class="dt-hint" id="dt-hint" hidden></div>
      <div class="tg-row"><span class="tg-label">Wiederholen</span><select name="freq" aria-label="Wiederholen">${Object.entries(REPEAT_LABELS).map(([v, l]) => `<option value="${v}" ${r.freq === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="repeat-custom" id="rep-custom" ${r.freq === 'custom' ? '' : 'hidden'}>
        <div class="rep-every"><span>Alle</span><input type="number" name="interval" min="1" max="99" inputmode="numeric" value="${r.interval || 1}"><select name="unit">${unitOpt('day', 'Tage')}${unitOpt('week', 'Wochen')}${unitOpt('month', 'Monate')}${unitOpt('year', 'Jahre')}</select></div>
        <div class="rep-days" id="rep-days" ${r.unit === 'week' ? '' : 'hidden'}>${[1, 2, 3, 4, 5, 6, 0].map(d => `<button type="button" data-wd="${d}" class="${r.weekdays.includes(d) ? 'on' : ''}">${WD[d]}</button>`).join('')}</div>
        <div class="rep-sum muted" id="rep-sum"></div>
      </div>
      <div id="rep-end" ${r.freq === 'none' ? 'hidden' : ''}>
        <div class="tg-row"><span class="tg-label">Endet</span><div class="dt-row until-row">
          <select name="endmode" aria-label="Endet"><option value="never" ${r.until ? '' : 'selected'}>Nie</option><option value="until" ${r.until ? 'selected' : ''}>Am Datum</option></select>
          <input type="date" name="until" id="until-wrap" value="${r.until || addDays(date, 90)}" aria-label="Letzter Termin" ${r.until ? '' : 'hidden'}>
        </div></div>
      </div>
      </div>
      <div class="field-like"><span>Kategorie</span>${catPicker(ev ? ev.questId : (state.ui.addQuest || ''), { id: 'ev-cat', cls: 'wide' })}</div>
      <label class="check-row track-row"><input type="checkbox" name="track" ${ev?.track ? 'checked' : ''}> Im Rückblick zählen <span class="muted">(nach dem Termin fragt Leitstern, ob er stattgefunden hat)</span></label>
      ${attStatusHtml(ev, occDate)}
      <label>Notizen<textarea name="notes" placeholder="Ort, Details…">${esc(ev?.notes)}</textarea></label>
      <div class="choice" id="ev-choice" hidden>
        <p id="ev-choice-q"></p>
        <div class="choice-btns" id="ev-choice-btns"></div>
      </div>
      <div class="actions" id="ev-actions">
        ${isNew ? '' : '<button type="button" class="btn ghost danger" id="ev-del">Löschen</button>'}
        <span class="spacer"></span>
        <button type="button" class="btn" id="ev-cancel">Abbrechen</button>
        <button type="submit" class="btn primary">Speichern</button>
      </div>
    </form>`, sheet => {
    const f = sheet.querySelector('#ev-form');
    const el = f.elements;
    const ar = sheet.querySelector('#att-reset');
    if (ar) ar.onclick = () => { resetAttendance({ ...ev, date: occDate, occurrenceOf: ev.id }); closeSheet(); toast('Frage „Stattgefunden?“ erscheint wieder in Heute'); };
    let weekdays = r.weekdays.slice();
    // Beginn verschieben -> Ende behält die Dauer
    const toMin = x => { const [h, m] = x.split(':').map(Number); return h * 60 + m; };
    // Dauer merken: Wird der Start verschoben, wandert das Ende mit.
    const startMs = () => dtMs(el.date.value || date, el.start.value || '00:00');
    const endMs = () => dtMs(el.endDate.value || el.date.value || date, el.end.value || '00:00');
    let dur = Math.max(15 * 60000, endMs() - startMs());
    const hint = () => {
      const d = endMs() - startMs();
      const box = sheet.querySelector('#dt-hint');
      box.hidden = d > 0;
      box.textContent = d > 0 ? '' : 'Das Ende liegt vor dem Start.';
    };
    const moveEnd = () => {
      if (!el.date.value || !el.start.value) return;
      const e1 = startMs() + dur;
      el.endDate.value = dateKey(new Date(e1)); el.end.value = fmtTime(e1); hint();
    };
    el.date.addEventListener('change', moveEnd);
    el.start.addEventListener('change', moveEnd);
    const endChanged = () => { const d = endMs() - startMs(); if (d > 0) dur = d; hint(); };
    el.end.addEventListener('change', endChanged);
    el.endDate.addEventListener('change', endChanged);
    hint();

    const readRepeat = () => {
      const freq = el.freq.value;
      if (freq === 'none') return { freq: 'none' };
      const rr = { freq, until: el.endmode.value === 'until' ? (el.until.value || null) : null };
      if (freq === 'custom') Object.assign(rr, { interval: Math.max(1, parseInt(el.interval.value, 10) || 1), unit: el.unit.value, weekdays: el.unit.value === 'week' ? weekdays.slice() : [] });
      return rr;
    };
    const sync = () => {
      const freq = el.freq.value;
      sheet.querySelector('#rep-custom').hidden = freq !== 'custom';
      sheet.querySelector('#rep-days').hidden = el.unit.value !== 'week';
      sheet.querySelector('#rep-end').hidden = freq === 'none';
      sheet.querySelector('#until-wrap').hidden = el.endmode.value !== 'until';
      sheet.querySelector('#rep-sum').textContent = freq === 'custom' ? repeatSummary(readRepeat()) : '';
    };
    ['freq', 'unit', 'endmode', 'interval'].forEach(n => el[n].addEventListener(n === 'interval' ? 'input' : 'change', sync));
    sheet.querySelectorAll('[data-wd]').forEach(b => b.onclick = () => {
      const d = +b.dataset.wd;
      if (weekdays.includes(d)) { if (weekdays.length > 1) weekdays = weekdays.filter(x => x !== d); }
      else weekdays.push(d);
      sheet.querySelectorAll('[data-wd]').forEach(x => x.classList.toggle('on', weekdays.includes(+x.dataset.wd)));
      sync();
    });
    sync();

    // Rückfrage bei wiederkehrenden Terminen ("Nur diesen" / "Alle")
    const ask = (question, options) => {
      sheet.querySelector('#ev-choice-q').textContent = question;
      const box = sheet.querySelector('#ev-choice-btns');
      box.innerHTML = options.map((o, i) => `<button type="button" class="btn ${o.cls || ''}" data-i="${i}">${o.label}</button>`).join('') + '<button type="button" class="btn ghost" data-i="x">Zurück</button>';
      sheet.querySelector('#ev-choice').hidden = false;
      sheet.querySelector('#ev-actions').hidden = true;
      box.onclick = e => {
        const b = e.target.closest('[data-i]'); if (!b) return;
        if (b.dataset.i === 'x') { sheet.querySelector('#ev-choice').hidden = true; sheet.querySelector('#ev-actions').hidden = false; return; }
        options[+b.dataset.i].run();
      };
    };
    const finish = msg => { save(); closeSheet(); toast(msg); };

    f.onsubmit = e => {
      e.preventDefault();
      const title = el.title.value.trim();
      if (!title) return;
      const newDate = el.date.value || date;
      let st = el.start.value, en = el.end.value, newEndDate = el.endDate.value || newDate;
      if (endMs() <= startMs()) { const e1 = startMs() + 30 * 60000; newEndDate = dateKey(new Date(e1)); en = fmtTime(e1); }
      const track = el.track.checked;
      const base = { title, start: st, end: en, questId: sheet.querySelector('#ev-cat').dataset.value || null, notes: el.notes.value, track,
        trackFrom: track ? (ev && ev.track && ev.trackFrom ? ev.trackFrom : todayKey()) : null };
      const repeat = readRepeat();
      const spanDays = Math.max(0, dayNum(newEndDate) - dayNum(newDate));
      if (isNew) { state.events.push({ id: uid(), ...base, date: newDate, endDate: newEndDate, repeat, exceptions: [] }); return finish('Termin eingetragen'); }
      if (!recurring) { Object.assign(ev, base, { date: newDate, endDate: newEndDate, repeat }); return finish('Termin gespeichert'); }
      ask('Dieser Termin wiederholt sich. Was möchtest du ändern?', [
        { label: 'Nur diesen Termin', run: () => {
          ev.exceptions = [...(ev.exceptions || []), occDate];
          state.events.push({ id: uid(), ...base, date: newDate, endDate: newEndDate, repeat: { freq: 'none' }, exceptions: [] });
          finish('Dieser Termin wurde geändert');
        } },
        { label: 'Alle Termine', cls: 'primary', run: () => {
          // Datum verschoben? Dann die ganze Serie um dieselbe Anzahl Tage verschieben.
          const shift = dayNum(newDate) - dayNum(occDate);
          const sd = shift ? addDays(ev.date, shift) : ev.date;
          Object.assign(ev, base, { repeat, date: sd, endDate: addDays(sd, spanDays) });
          if (shift) ev.exceptions = (ev.exceptions || []).map(x => addDays(x, shift));
          finish('Alle Termine wurden geändert');
        } },
      ]);
    };
    sheet.querySelector('#ev-cancel').onclick = closeSheet;
    const del = sheet.querySelector('#ev-del');
    if (del) del.onclick = () => {
      const snapshot = JSON.parse(JSON.stringify(state.events));
      const undo = () => { state.events = snapshot; save(); render(); };
      const removeAll = () => { state.events = state.events.filter(x => x !== ev); save(); closeSheet(); toast(recurring ? 'Alle Termine gelöscht' : 'Termin gelöscht', 'Rückgängig', undo); };
      if (!recurring) return removeAll();
      ask('Dieser Termin wiederholt sich. Was möchtest du löschen?', [
        { label: 'Nur diesen Termin', cls: 'danger', run: () => {
          ev.exceptions = [...(ev.exceptions || []), occDate];
          save(); closeSheet(); toast('Termin gelöscht', 'Rückgängig', undo);
        } },
        { label: 'Diesen und alle folgenden', cls: 'danger', run: () => {
          if (occDate <= ev.date) return removeAll();
          ev.repeat = Object.assign({}, ev.repeat, { until: addDays(occDate, -1) });
          save(); closeSheet(); toast('Folgende Termine gelöscht', 'Rückgängig', undo);
        } },
        { label: 'Alle Termine', cls: 'danger', run: removeAll },
      ]);
    };
  });
}

// Zeit nachtragen: Aufgabe frei eintippen (mit Vorschlägen) oder eine von heute antippen. Gibt es am gewählten Tag
// noch keine Aufgabe mit diesem Titel, wird sie angelegt.
function openAddTimeSheet(day = todayKey()) {
  const quick = tasksOn(day).slice(0, 8);
  const now = new Date();
  const startDefault = pad(Math.max(0, now.getHours() - 1)) + ':' + pad(now.getMinutes());
  openSheet(`
    <h3>Zeit nachtragen</h3>
    <form class="form" id="addtime-form" autocomplete="off">
      <label>Aufgabe<input type="text" name="title" data-suggest placeholder="Wofür? z. B. Lernen" enterkeyhint="next" required></label>
      ${quick.length ? `<div class="at-quick">${quick.map(t => `<button type="button" class="btn small ghost" data-t="${t.id}">${esc(t.title)}</button>`).join('')}</div>` : ''}
      <div class="field-like"><span>Kategorie</span>${catPicker(state.ui.addQuest || '', { id: 'at-cat', cls: 'wide' })}</div>
      <label>Tag<input type="date" name="date" value="${day}"></label>
      <div class="two">
        <label>Beginn<input type="time" name="start" value="${startDefault}" required></label>
        <label>Ende<input type="time" name="end" value="${fmtTime(now)}" required></label>
      </div>
      <label class="check-row" id="at-done-row"><input type="checkbox" name="done" checked> Neue Aufgabe gleich als erledigt markieren</label>
      <div class="actions"><span class="spacer"></span><button type="button" class="btn" id="at-cancel">Abbrechen</button><button type="submit" class="btn primary">Eintragen</button></div>
    </form>`, sheet => {
    const f = sheet.querySelector('#addtime-form'), el = f.elements, cat = sheet.querySelector('#at-cat');
    const existing = () => { const k = el.title.value.trim().toLowerCase(); return k && tasksOn(el.date.value || day).find(t => t.title.trim().toLowerCase() === k); };
    const upd = () => {
      const t = existing();
      sheet.querySelector('#at-done-row').hidden = !!t;
      if (t && t.questId && questById(t.questId)) setCatPick(cat, t.questId);
    };
    el.title.addEventListener('input', upd); el.title.addEventListener('change', upd); el.title.addEventListener('blur', () => setTimeout(upd, 200)); el.date.addEventListener('change', upd);
    sheet.querySelector('.at-quick')?.addEventListener('click', e => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      const t = taskById(b.dataset.t); el.title.value = t.title; el.date.value = t.date || day; setCatPick(cat, t.questId || ''); upd();
    });
    sheet.querySelector('#at-cancel').onclick = closeSheet;
    setTimeout(() => el.title.focus(), 60);
    f.onsubmit = e => {
      e.preventDefault();
      const title = el.title.value.trim();
      if (!title) { toast('Bitte eintragen, wofür die Zeit war'); return; }
      const d = el.date.value || day;
      const st = dtMs(d, el.start.value), en = dtMs(d, el.end.value);
      if (en <= st) { toast('Ende muss nach dem Beginn liegen'); return; }
      let task = existing();
      const questId = cat.dataset.value || null;
      if (!task) {
        task = addTask(title, { date: d, questId });
        if (el.done.checked) { task.done = true; task.doneAt = en; }
      } else if (questId && !task.questId) task.questId = questId;
      state.sessions.push({ id: uid(), taskId: task.id, start: st, end: en });
      save(); closeSheet(); render(); toast('Zeit eingetragen: ' + fmtDur(en - st));
    };
  });
}

function openQuestSheet(q) {
  const isNew = !q;
  const color = q ? q.color : COLORS[state.quests.length % COLORS.length];
  openSheet(`
    <h3>${isNew ? 'Neue Kategorie' : 'Kategorie bearbeiten'}</h3>
    <form class="form" id="q-form" autocomplete="off">
      <label>Name<input type="text" name="name" value="${esc(q?.name)}" placeholder="z. B. Studium" required autofocus></label>
      <div class="field-like"><span>Farbe</span><div class="swatches">${COLORS.map(c => `<button type="button" data-c="${c}" class="${c === color ? 'on' : ''}" style="background:${c}" aria-label="Farbe ${c}"></button>`).join('')}
        <label class="custom-color ${COLORS.includes(color) ? '' : 'on'}" title="Eigene Farbe mischen" ${COLORS.includes(color) ? '' : `style="background:${color}"`}>
          <input type="color" id="q-custom" value="${/^#[0-9a-f]{6}$/i.test(color) ? color : '#888888'}" aria-label="Eigene Farbe mischen">
        </label>
      </div><div class="muted" style="font-size:12px;margin-top:6px">Der bunte Kreis öffnet einen Farbwähler für eine eigene Farbe.</div></div>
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
      const cc = sheet.querySelector('.custom-color'); cc.classList.remove('on'); cc.style.background = '';
    });
    const custom = sheet.querySelector('#q-custom');
    const pickCustom = () => {
      c = custom.value;
      sheet.querySelectorAll('[data-c]').forEach(x => x.classList.remove('on'));
      const cc = sheet.querySelector('.custom-color'); cc.classList.add('on'); cc.style.background = c;
    };
    custom.addEventListener('input', pickCustom);
    custom.addEventListener('change', pickCustom);
    const f = sheet.querySelector('#q-form');
    f.onsubmit = e => {
      e.preventDefault();
      const name = f.elements.name.value.trim();
      if (!name) return;
      if (isNew) state.quests.push({ id: uid(), name, color: c, archived: false });
      else Object.assign(q, { name, color: c });
      save(); closeSheet();
    };
    sheet.querySelector('#q-cancel').onclick = closeSheet;
    if (!isNew) {
      sheet.querySelector('#q-arch').onclick = () => { q.archived = !q.archived; save(); closeSheet(); };
      sheet.querySelector('#q-del').onclick = () => {
        if (!confirm('Kategorie „' + q.name + '“ löschen? Die Aufgaben bleiben erhalten, verlieren aber die Zuordnung.')) return;
        state.tasks.forEach(t => { if (t.questId === q.id) t.questId = null; });
        state.quests = state.quests.filter(x => x !== q);
        save(); closeSheet();
      };
    }
  });
}

function icalCalRows() {
  const n = Math.max(1, icalCalendars.length);
  return Array.from({ length: n }, (_, i) => { const c = icalCal(i); return `<div class="ical-cal">
      <input type="color" value="${c.color}" class="color-input" aria-label="Farbe">
      <input type="text" value="${esc(c.name)}" aria-label="Name von Kalender ${i + 1}">
      <span class="muted">${i === 0 ? 'ICS_URL' : 'ICS_URL_' + (i + 1)}</span></div>`; }).join('');
}
function icalStatusText() {
  if (!icalConfigured()) return 'Nicht verbunden.';
  if (icalStatus.ok === false) return '⚠︎ ' + esc(icalStatus.msg);
  return icalStatus.at ? `Zuletzt aktualisiert: ${fmtTime(icalStatus.at)} Uhr · ${icalCalendars.length} Kalender · ${extInstances.length} Termine` : 'Noch nicht geladen.';
}
// Messwerte zur Bildschirmhöhe (hilft, Abstände auf dem iPhone richtig einzustellen)
function screenDiag() {
  const probe = css => { const e = document.createElement('div'); e.style.cssText = 'position:fixed;left:0;top:0;width:1px;visibility:hidden;' + css; document.body.appendChild(e); const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); e.remove(); return { h: Math.round(r.height), pb: cs.paddingBottom, pt: cs.paddingTop }; };
  const tb = $('.tabbar').getBoundingClientRect();
  return [
    'standalone: ' + (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true),
    'screen: ' + screen.width + ' x ' + screen.height,
    'innerHeight: ' + innerHeight + ' · outerHeight: ' + outerHeight,
    'visualViewport: ' + Math.round(visualViewport ? visualViewport.height : 0),
    'clientHeight: ' + document.documentElement.clientHeight,
    '100vh/dvh/lvh/svh: ' + [probe('height:100vh'), probe('height:100dvh'), probe('height:100lvh'), probe('height:100svh')].map(x => x.h).join(' / '),
    'safe top/bottom: ' + probe('padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)').pt + ' / ' + probe('padding-bottom:env(safe-area-inset-bottom)').pb,
    'Menüleiste top/bottom/höhe: ' + Math.round(tb.top) + ' / ' + Math.round(tb.bottom) + ' / ' + Math.round(tb.height),
    'maxVH: ' + (typeof maxVH !== 'undefined' ? maxVH : '?'),
  ].join('\n');
}
function openSettings(prefill) {
  const s = state.settings;
  const sp = (prefill && prefill.url) ? prefill : (syncOn() ? { url: syncMeta.url, key: syncMeta.key } : { url: s.ical?.url || '', key: s.ical?.key || '' });
  openSheet(`
    <h3>Einstellungen</h3>
    <form class="form" id="set-form">
      <label>Erscheinungsbild<select name="theme">
        <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dunkel</option>
        <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Hell</option>
        <option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>Wie System</option>
      </select></label>
      <details class="ical-box set-sec">
        <summary class="ical-head">Mitteilung<span class="set-sub">${state.ui.lockNotify && lockNoticeOk() ? 'Sperrbildschirm an' : 'aus'}</span></summary>
        <label class="check-row"><input type="checkbox" id="lock-notify" ${state.ui.lockNotify && lockNoticeOk() ? 'checked' : ''}> Laufende Aufgabe auf dem Sperrbildschirm zeigen</label>
        <p class="muted" style="font-size:13px;margin:0">Startest du den Timer einer Aufgabe, erscheint sie als Mitteilung auf dem Sperrbildschirm (mit Startzeit). Stoppst du den Timer, verschwindet sie wieder. Auf dem iPhone geht das nur in der Leitstern-App vom Home-Bildschirm. Die Einstellung gilt nur für dieses Gerät.</p>
        <div class="ical-status" id="lock-status"></div>
      </details>
      <details class="ical-box set-sec">
        <summary class="ical-head">Synchronisation Laptop ↔ iPhone<span class="set-sub">${syncOn() ? 'verbunden' : 'aus'}</span></summary>
        <p class="muted" style="font-size:13px;margin:0 0 4px">Gleicht Aufgaben, Termine, Zeiten und Einstellungen über deinen eigenen Cloudflare-Worker ab. Nutzt dieselbe Worker-Adresse und denselben Schlüssel wie der iCloud-Kalender.</p>
        <label>Verbindungslink einfügen (vom anderen Gerät)<input type="text" id="sync-paste" placeholder="https://…#verbinden=…" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label>Worker-Adresse<input type="text" id="sync-url" value="${esc(sp.url || '')}" placeholder="https://leitstern-kalender.DEINNAME.workers.dev" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label>Schlüssel<input type="text" id="sync-key" value="${esc(sp.key || '')}" placeholder="derselbe Schlüssel wie im Worker (ACCESS_KEY)" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <div class="row" style="flex-wrap:wrap;margin-top:4px">
          <button type="button" class="btn small primary" id="sync-connect">${syncOn() ? 'Jetzt abgleichen' : 'Verbinden'}</button>
          ${syncOn() ? '<button type="button" class="btn small" id="sync-link">Verbindungslink fürs andere Gerät kopieren</button><button type="button" class="btn small ghost danger" id="sync-off">Trennen</button>' : ''}
        </div>
        <div class="ical-status" id="sync-status">${syncStatusText()}</div>
      </details>
      <details class="ical-box set-sec">
        <summary class="ical-head">iCloud-Kalender anzeigen<span class="set-sub">${s.ical?.url ? 'verbunden' : 'aus'}</span></summary>
        <p class="muted" style="font-size:13px;margin:0 0 10px">Zeigt einen freigegebenen iCloud-Kalender nur zum Lesen an und aktualisiert ihn alle 5 Minuten. Die Anleitung findest du in der README.</p>
        <label>Worker-Adresse<input type="text" name="icalUrl" value="${esc(s.ical?.url || '')}" placeholder="https://leitstern-kalender.DEINNAME.workers.dev" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label>Schlüssel<div class="row"><input type="text" name="icalKey" value="${esc(s.ical?.key || '')}" placeholder="langer geheimer Schlüssel" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1"><button type="button" class="btn small" id="ical-gen">Erzeugen</button><button type="button" class="btn small" id="ical-copy">Kopieren</button></div></label>
        <div class="ical-cals" id="ical-cals">${icalCalRows()}</div>
        <div class="row" style="flex-wrap:wrap;margin-top:4px">
          <button type="button" class="btn small primary" id="ical-test">Verbinden &amp; testen</button>
          ${s.ical?.url ? '<button type="button" class="btn small ghost danger" id="ical-off">Trennen</button>' : ''}
        </div>
        <div class="ical-status" id="ical-status">${icalStatusText()}</div>
      </details>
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
      <button type="button" class="btn small ghost" id="diag-btn" style="justify-self:start">Bildschirm-Messwerte anzeigen</button>
      <pre class="diag" id="diag" hidden></pre>
      <div class="actions"><span class="spacer"></span><button type="submit" class="btn primary">Fertig</button></div>
    </form>`, sheet => {
    const f = sheet.querySelector('#set-form');
    f.elements.theme.onchange = () => { s.theme = f.elements.theme.value; save(); applyTheme(); };
    // --- Mitteilung (Sperrbildschirm)
    const ln = sheet.querySelector('#lock-notify'), lst = sheet.querySelector('#lock-status');
    ln.onchange = async () => {
      if (!ln.checked) { state.ui.lockNotify = false; save(); lockNotice(true); lst.textContent = ''; return; }
      if (!('Notification' in window)) { ln.checked = false; lst.className = 'ical-status bad'; lst.textContent = 'Hier nicht möglich. Öffne Leitstern über das Symbol auf dem Home-Bildschirm.'; return; }
      let p = Notification.permission;
      if (p === 'default') { try { p = await Notification.requestPermission(); } catch (e) {} }
      if (p !== 'granted') { ln.checked = false; lst.className = 'ical-status bad'; lst.textContent = 'Mitteilungen sind nicht erlaubt. iPhone: Einstellungen → Mitteilungen → Leitstern → Mitteilungen erlauben.'; return; }
      state.ui.lockNotify = true; save(); lockNotice(true);
      lst.className = 'ical-status good'; lst.textContent = state.running ? 'An. Die laufende Aufgabe wird jetzt angezeigt.' : 'An. Sobald du einen Timer startest, erscheint die Aufgabe auf dem Sperrbildschirm.';
    };
    // --- Synchronisation
    const sst = sheet.querySelector('#sync-status');
    const setSt = (txt, cls) => { sst.textContent = txt; sst.className = 'ical-status ' + (cls || ''); };
    sheet.querySelector('#sync-paste').addEventListener('input', e => {
      const p = parseSyncLink(e.target.value);
      if (p) { sheet.querySelector('#sync-url').value = p.url; sheet.querySelector('#sync-key').value = p.key; setSt('Link erkannt – jetzt „Verbinden“ drücken.', 'good'); }
    });
    sheet.querySelector('#sync-connect').onclick = async () => {
      let url = sheet.querySelector('#sync-url').value.trim(), key = sheet.querySelector('#sync-key').value.trim();
      if (!url || !key) return setSt('Bitte Worker-Adresse und Schlüssel eintragen (oder Verbindungslink einfügen).', 'bad');
      if (!/^https?:\/\//.test(url)) url = 'https://' + url;
      setSt('Verbinde …');
      try {
        if (syncOn() && syncMeta.url === url && syncMeta.key === key) {
          const ok = await syncNow(); setSt(ok ? 'Abgeglichen.' : syncStatus.msg, ok ? 'good' : 'bad');
        } else {
          closeSheetSilently();
          const how = await syncConnect(url, key);
          // Gleiche Zugangsdaten auch für den iCloud-Kalender nutzen, falls dort noch nichts eingetragen ist
          if (!state.settings.ical || !state.settings.ical.url) { state.settings.ical = Object.assign({}, state.settings.ical, { url, key }); saveNow(); syncIcal(); }
          render(); toast(how === 'hochgeladen' ? 'Verbunden – Daten dieses Geräts hochgeladen' : how === 'übernommen' ? 'Verbunden – Daten vom Server übernommen' : 'Verbunden – Daten zusammengeführt');
        }
      } catch (err) { syncMeta.url = ''; syncMeta.key = ''; syncSaveMeta(); if ($('#sync-status')) setSt(err.message === 'Failed to fetch' ? 'Worker nicht erreichbar. Stimmt die Adresse?' : err.message, 'bad'); else toast('Sync: ' + err.message); }
    };
    const sl = sheet.querySelector('#sync-link');
    if (sl) sl.onclick = async () => {
      const link = syncLink();
      try { await navigator.clipboard.writeText(link); } catch (e) { const ta = sheet.querySelector('#sync-paste'); ta.value = link; ta.select(); document.execCommand('copy'); ta.value = ''; }
      setSt('Link kopiert. Schick ihn dir aufs iPhone (z. B. per Notiz oder Mail an dich) und füg ihn dort hier ein. Er enthält deinen Schlüssel – nicht weitergeben.', 'good');
    };
    const so = sheet.querySelector('#sync-off');
    if (so) so.onclick = () => { if (!confirm('Synchronisation auf diesem Gerät trennen? Die Daten hier bleiben erhalten.')) return; syncDisconnect(); closeSheet(); };

    sheet.querySelector('#diag-btn').onclick = () => { const d = sheet.querySelector('#diag'); d.hidden = false; d.textContent = screenDiag(); };
    const readCals = () => [...sheet.querySelectorAll('.ical-cal')].map(r => ({ name: r.querySelector('input[type=text]').value.trim(), color: r.querySelector('input[type=color]').value }));
    const readIcal = () => ({ url: f.elements.icalUrl.value.trim(), key: f.elements.icalKey.value.trim(), cals: readCals() });
    sheet.querySelector('#ical-gen').onclick = () => {
      if (f.elements.icalKey.value && !confirm('Neuen Schlüssel erzeugen? Dann musst du ihn auch im Worker (ACCESS_KEY) ersetzen.')) return;
      const b = new Uint8Array(24); crypto.getRandomValues(b);
      f.elements.icalKey.value = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    };
    sheet.querySelector('#ical-copy').onclick = async () => {
      const v = f.elements.icalKey.value; if (!v) return;
      try { await navigator.clipboard.writeText(v); toast('Schlüssel kopiert'); } catch (e) { f.elements.icalKey.select(); document.execCommand('copy'); toast('Schlüssel kopiert'); }
    };
    sheet.querySelector('#ical-test').onclick = async () => {
      const c = readIcal();
      if (!c.url || !c.key) { sheet.querySelector('#ical-status').textContent = 'Bitte Worker-Adresse und Schlüssel eintragen.'; return; }
      if (!/^https?:\/\//.test(c.url)) c.url = 'https://' + c.url.replace(/^\/+/, '');
      f.elements.icalUrl.value = c.url;
      s.ical = c; save();
      const st = sheet.querySelector('#ical-status'); st.textContent = 'Verbinde …'; st.className = 'ical-status';
      const ok = await syncIcal({ quiet: true });
      st.className = 'ical-status ' + (ok ? 'good' : 'bad');
      st.textContent = ok ? `Verbunden: ${icalCalendars.length} ${icalCalendars.length === 1 ? 'Kalender' : 'Kalender'}, ${extInstances.length} Termine geladen.` : icalStatus.msg;
      if (ok) sheet.querySelector('#ical-cals').innerHTML = icalCalRows();
    };
    const off = sheet.querySelector('#ical-off');
    if (off) off.onclick = () => { if (!confirm('iCloud-Kalender trennen? Die Termine verschwinden aus Leitstern (in iCloud bleiben sie).')) return; delete s.ical; clearIcal(); save(); closeSheet(); };
    f.onsubmit = e => {
      e.preventDefault();
      s.theme = f.elements.theme.value;
      if (s.ical) { s.ical.cals = readCals(); delete s.ical.name; delete s.ical.color; }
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
      if (!confirm('Wirklich alle Aufgaben, Kategorien und Zeiten löschen? Das kann nicht rückgängig gemacht werden.')) return;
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
    if (route() !== 'heute') go('#heute');
    setTimeout(() => $('#add-input')?.focus(), 30);
  } else if (e.key === 'f' || e.key === 'F') { go('#fokus'); }
});

// ---------------------------------------------------------------- Synchronisation Laptop ↔ iPhone (über den eigenen Worker)
// Gespeichert wird ein ganzer Stand mit Versionsnummer (rev). Änderungen auf beiden Geräten werden zusammengeführt:
// Einträge werden über ihre id vereint, bei Konflikten gewinnt der zuletzt geänderte Stand. Gelöschte Einträge
// werden als „deleted“ (Grabstein) gemerkt, damit sie nicht vom anderen Gerät zurückkommen.
const SYNC_KEY = 'leitstern.sync.v1';
const SYNC_COLL = ['tasks', 'events', 'sessions', 'quests', 'recurring'];
let syncMeta = (() => { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || 'null') || {}; } catch (e) { return {}; } })();
if (!syncMeta.device) syncMeta.device = 'g' + Math.random().toString(36).slice(2, 8);
let syncStatus = { ok: null, msg: '', at: syncMeta.lastAt || 0 };
let syncBusy = false, syncAgain = false, syncTimer = null;
const syncSaveMeta = () => localStorage.setItem(SYNC_KEY, JSON.stringify(syncMeta));
const syncOn = () => !!(syncMeta.url && syncMeta.key);
function syncEndpoint() { return syncMeta.url.trim().replace(/\/+$/, '') + '/sync'; }
// Was synchronisiert wird: alles außer der Geräte-Ansicht (ui)
function syncPayload(src = state) { const d = Object.assign({}, src); delete d.ui; return d; }
function syncHash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + str.length; }
function contentHash(src) { const d = syncPayload(src); delete d.updatedAt; return syncHash(JSON.stringify(d)); }
function idsOf(src) { const o = {}; for (const k of SYNC_COLL) o[k] = (src[k] || []).map(x => x.id); return o; }
// Seit dem letzten Abgleich auf diesem Gerät gelöschte Einträge als Grabstein merken
function markLocalDeletions() {
  state.deleted = state.deleted || {};
  const runId = state.running && state.running.id;
  const now = Date.now();
  for (const k of SYNC_COLL) {
    const have = new Set((state[k] || []).map(x => x.id));
    for (const id of (syncMeta.ids && syncMeta.ids[k]) || []) {
      if (!have.has(id) && id !== runId && !state.deleted[id]) state.deleted[id] = { t: now, d: syncMeta.device };
    }
    // Auf diesem Gerät wiederhergestellt (Rückgängig)? Dann eigenen Grabstein entfernen
    for (const id of have) { const g = state.deleted[id]; if (g && g.d === syncMeta.device) delete state.deleted[id]; }
  }
  // Alte Grabsteine (über 90 Tage) aufräumen
  for (const id in state.deleted) if (now - (state.deleted[id].t || 0) > 90 * 864e5) delete state.deleted[id];
}
function mergeStates(local, remote) {
  const lNewer = (local.updatedAt || 0) >= (remote.updatedAt || 0);
  const newer = lNewer ? local : remote, older = lNewer ? remote : local;
  const deleted = Object.assign({}, remote.deleted || {}, local.deleted || {});
  const out = Object.assign({}, older, newer);
  out.deleted = deleted;
  for (const k of SYNC_COLL) {
    const m = new Map();
    for (const x of older[k] || []) m.set(x.id, x);
    for (const x of newer[k] || []) m.set(x.id, x);
    out[k] = [...m.values()].filter(x => !deleted[x.id]);
  }
  for (const k of ['reviews', 'attend', 'titles']) out[k] = Object.assign({}, older[k] || {}, newer[k] || {});
  out.settings = Object.assign({}, older.settings || {}, newer.settings || {});
  if (out.running && !out.tasks.some(t => t.id === out.running.taskId)) out.running = null;
  out.updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
  return out;
}
// Fremden Stand übernehmen, die eigene Ansicht (ui) behalten
function applyRemote(data) {
  const ui = state.ui;
  state = Object.assign(freshState(), data);
  state.settings = Object.assign(freshState().settings, data.settings);
  if (!Array.isArray(state.events)) state.events = [];
  if (!Array.isArray(state.recurring)) state.recurring = [];
  if (!state.attend) state.attend = {};
  state.ui = ui;
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}
function syncRemember(rev) {
  syncMeta.rev = rev; syncMeta.hash = contentHash(state); syncMeta.ids = idsOf(state);
  syncMeta.lastAt = Date.now(); syncSaveMeta();
  syncStatus = { ok: true, msg: '', at: syncMeta.lastAt };
}
async function syncFetch(method, body) {
  const payload = body ? JSON.stringify(body) : undefined;
  // keepalive nur beim Verlassen der App und nur für kleine Stände: Safari bricht keepalive-Anfragen
  // über 64 KB (gezählt in Bytes, nicht Zeichen) bzw. mit CORS-Vorabfrage mit „Load failed“ ab.
  const small = payload ? new Blob([payload]).size < 60000 : true;
  const opts = keepalive => ({
    method, cache: 'no-store', keepalive,
    headers: Object.assign({ 'X-Leitstern-Key': syncMeta.key.trim() }, payload ? { 'Content-Type': 'application/json' } : {}),
    body: payload,
  });
  const step = method === 'PUT' ? 'Hochladen' : 'Abholen';
  let res;
  try {
    const ka = method === 'PUT' && document.hidden && small;
    try { res = await fetch(syncEndpoint(), opts(ka)); }
    catch (e) { if (!ka) throw e; res = await fetch(syncEndpoint(), opts(false)); } // ohne keepalive nochmal
  } catch (e) {
    throw new Error(`Worker nicht erreichbar beim ${step} (offline?) – ${e.message}`);
  }
  let data = null; try { data = await res.json(); } catch (e) {}
  if (res.status === 401) throw new Error('Schlüssel passt nicht zum Worker.');
  if (res.status === 404 || res.status === 405) throw new Error('Der Worker kennt /sync noch nicht – bitte den neuen worker.js einfügen und „Deploy“.');
  if (res.status === 500 && data && /KV/.test(data.error || '')) throw new Error('Im Worker fehlt die KV-Bindung LEITSTERN_KV.');
  return { status: res.status, data };
}
// Ein Abgleich: abholen, ggf. zusammenführen, eigene Änderungen hochladen
async function syncNow({ quiet = true } = {}) {
  if (!syncOn()) return false;
  if (syncBusy) { syncAgain = true; return false; }
  syncBusy = true;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      saveNow();
      markLocalDeletions();
      const localChanged = contentHash(state) !== syncMeta.hash;
      const { status, data: srv } = await syncFetch('GET');
      if (status !== 200 || !srv) throw new Error('Worker antwortet nicht wie erwartet (' + status + ').');
      const remoteChanged = (srv.rev || 0) !== (syncMeta.rev || 0);
      if (remoteChanged && srv.data) {
        if (localChanged && syncMeta.rev != null) { applyRemote(mergeStates(state, srv.data)); }
        else { applyRemote(srv.data); syncRemember(srv.rev); render(); return true; }
      } else if (!localChanged && srv.data) { syncRemember(srv.rev || 0); return true; }
      // Hochladen
      state.updatedAt = Date.now();
      const put = await syncFetch('PUT', { baseRev: srv.rev || 0, device: syncMeta.device, data: syncPayload() });
      if (put.status === 409) { syncMeta.rev = put.data && put.data.rev; continue; } // jemand war schneller → nochmal
      if (put.status !== 200) throw new Error('Speichern im Worker fehlgeschlagen (' + put.status + ').');
      saveNow(); syncRemember(put.data.rev);
      if (remoteChanged) render();
      return true;
    }
    throw new Error('Abgleich gerade nicht möglich, versuche es gleich noch einmal.');
  } catch (err) {
    syncStatus = { ok: false, msg: err.message, at: syncStatus.at };
    if (!quiet) toast('Sync: ' + syncStatus.msg);
    return false;
  } finally {
    syncBusy = false;
    if (syncAgain) { syncAgain = false; setTimeout(() => syncNow(), 500); }
  }
}
function syncSoon() { if (!syncOn()) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), 4000); }
// Erstes Verbinden: Server leer → hochladen; Server hat Daten → fragen, ob übernehmen oder zusammenführen
async function syncConnect(url, key) {
  syncMeta.url = url; syncMeta.key = key; delete syncMeta.rev; delete syncMeta.hash; delete syncMeta.ids; syncSaveMeta();
  const { status, data: srv } = await syncFetch('GET');
  if (status !== 200 || !srv) throw new Error('Worker antwortet nicht wie erwartet (' + status + ').');
  if (!srv.data) { syncMeta.rev = 0; syncSaveMeta(); await syncNow(); return 'hochgeladen'; }
  const n = (srv.data.tasks || []).length, m = (srv.data.events || []).length;
  return new Promise(resolve => {
    openSheet(`
      <h3>Daten auf dem Server gefunden</h3>
      <p style="margin:0 0 16px;font-size:14.5px">Dort liegen schon ${n} Aufgaben und ${m} Termine, z. B. von deinem anderen Gerät. Was soll mit den Daten auf diesem Gerät passieren?</p>
      <div class="form"><div class="choice-btns">
        <button type="button" class="btn primary" id="sc-take">Server-Daten übernehmen (empfohlen für ein neues Gerät)</button>
        <button type="button" class="btn" id="sc-merge">Mit den Daten dieses Geräts zusammenführen</button>
      </div></div>`, sheet => {
      sheet.querySelector('#sc-take').onclick = () => { applyRemote(srv.data); syncRemember(srv.rev); closeSheet(); resolve('übernommen'); };
      sheet.querySelector('#sc-merge').onclick = async () => {
        state.updatedAt = 0; // Server-Stand hat bei Konflikten Vorrang
        applyRemote(mergeStates(state, srv.data)); syncMeta.rev = srv.rev; syncMeta.hash = ''; syncSaveMeta();
        closeSheet(); await syncNow(); resolve('zusammengeführt');
      };
    });
  });
}
function syncDisconnect() { syncMeta = { device: syncMeta.device }; syncSaveMeta(); syncStatus = { ok: null, msg: '', at: 0 }; }
// Verbindungslink: enthält Worker-Adresse und Schlüssel im #-Teil (wird nie an einen Server geschickt)
function syncLink() {
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify({ u: syncMeta.url, k: syncMeta.key })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + '#verbinden=' + enc;
}
function parseSyncLink(text) {
  const m = /#verbinden=([A-Za-z0-9_-]+)/.exec(text || '');
  if (!m) return null;
  try { const o = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); return o && o.u && o.k ? { url: o.u, key: o.k } : null; } catch (e) { return null; }
}
function syncStatusText() {
  if (!syncOn()) return 'Nicht verbunden.';
  if (syncStatus.ok === false) return '⚠︎ ' + esc(syncStatus.msg);
  return syncStatus.at ? `Synchronisiert: ${relDay(dateKey(new Date(syncStatus.at)))}, ${fmtTime(syncStatus.at)} Uhr` : 'Noch nicht abgeglichen.';
}

// ---------------------------------------------------------------- Start
$('#btn-settings').onclick = openSettings;
window.addEventListener('hashchange', render);
// Tageswechsel um Mitternacht mitbekommen
let lastDay = todayKey();
setInterval(() => { if (todayKey() !== lastDay) { lastDay = todayKey(); render(); } }, 30000);
render();
if (state.pomo) tickerOn();
// ---------------------------------------------------------------- Kurzer Scroll-Strich (statt der langen Scrollleisten)
// Ein dünner Strich fester Länge zeigt die Position an. Er läuft nur im sichtbaren Bereich
// zwischen Kopfzeile und Menüleiste und blendet sich kurz nach dem Scrollen wieder aus.
(function scrollIndicator() {
  if (matchMedia('(pointer: coarse)').matches) return; // auf dem iPhone/Touch kein Scroll-Strich
  const THUMB = 44;
  const ind = document.createElement('div');
  ind.className = 'scroll-ind';
  ind.innerHTML = '<i></i>';
  document.body.appendChild(ind);
  let hideT = 0, cur = null, drag = null, hover = false;
  const pageEl = () => document.scrollingElement;
  // Sichtbarer Bereich eines Scrollbereichs: zwischen Kopfzeile(n) und Menüleiste
  const geom = (el, isPage) => {
    const r = isPage ? { top: 0, bottom: innerHeight, right: innerWidth } : el.getBoundingClientRect();
    let top = r.top, bottom = r.bottom;
    const tb = $('.topbar'); if (tb && getComputedStyle(tb).display !== 'none') top = Math.max(top, tb.getBoundingClientRect().bottom);
    if (el.id === 'cal' && $('.mcal-head')) top = Math.max(top, $('.mcal-head').getBoundingClientRect().bottom);
    const bar = $('.tabbar'); if (bar && getComputedStyle(bar).display !== 'none') bottom = Math.min(bottom, bar.getBoundingClientRect().top);
    return { top: top + 4, track: bottom - top - 8, right: r.right };
  };
  const scrollable = el => el && el.scrollHeight - el.clientHeight > 4;
  const show = (el, isPage) => {
    if (!scrollable(el)) return;
    const g = geom(el, isPage);
    if (g.track < THUMB + 10) return;
    cur = { el, isPage, g };
    const ratio = el.scrollTop / (el.scrollHeight - el.clientHeight);
    ind.style.transform = `translate(${g.right - 16}px, ${g.top + ratio * (g.track - THUMB)}px)`;
    ind.classList.add('show');
    clearTimeout(hideT);
    hideT = setTimeout(() => { if (!drag && !hover) ind.classList.remove('show'); }, 1500);
  };
  const fromTarget = t => {
    const isPage = t === document || t === document.documentElement || t === document.body;
    if (isPage) return [pageEl(), true];
    if (getComputedStyle(t).overflowY === 'visible' || getComputedStyle(t).overflowY === 'hidden') return [null];
    return [t, false];
  };
  document.addEventListener('scroll', e => { const [el, isPage] = fromTarget(e.target); if (el) show(el, isPage); }, { passive: true, capture: true });

  // Ziehen (Maus oder Finger)
  ind.addEventListener('pointerdown', e => {
    if (!cur) return;
    e.preventDefault(); e.stopPropagation();
    ind.setPointerCapture(e.pointerId);
    const el = cur.el;
    drag = { y: e.clientY, ratio: el.scrollTop / (el.scrollHeight - el.clientHeight) };
    ind.classList.add('drag');
  });
  ind.addEventListener('pointermove', e => {
    if (!drag || !cur) return;
    e.preventDefault();
    const el = cur.el, span = Math.max(1, cur.g.track - THUMB);
    const ratio = Math.min(1, Math.max(0, drag.ratio + (e.clientY - drag.y) / span));
    el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
    show(el, cur.isPage);
  });
  const end = () => { if (!drag) return; drag = null; ind.classList.remove('drag'); show(cur.el, cur.isPage); };
  ind.addEventListener('pointerup', end);
  ind.addEventListener('pointercancel', end);
  ind.addEventListener('pointerenter', () => { hover = true; clearTimeout(hideT); });
  ind.addEventListener('pointerleave', () => { hover = false; if (cur && !drag) show(cur.el, cur.isPage); });

  // Klick/Ziehen am rechten Rand eines Scrollbereichs (auch wenn der Strich gerade ausgeblendet ist):
  // springt an die Stelle und lässt sich weiterziehen – wie eine normale Scrollleiste.
  const edgeTarget = (x, y) => {
    if (innerWidth - x < 18 && scrollable(pageEl())) return [pageEl(), true];
    let el = document.elementFromPoint(x, y);
    while (el && el !== document.body) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && scrollable(el)) return el.getBoundingClientRect().right - x < 18 ? [el, false] : [null];
      el = el.parentElement;
    }
    return [null];
  };
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('.scroll-ind')) return;
    const [el, isPage] = edgeTarget(e.clientX, e.clientY);
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    const g = geom(el, isPage), span = Math.max(1, g.track - THUMB);
    const setFrom = y => { el.scrollTop = Math.min(1, Math.max(0, (y - g.top - THUMB / 2) / span)) * (el.scrollHeight - el.clientHeight); show(el, isPage); };
    drag = { y: e.clientY }; ind.classList.add('drag'); setFrom(e.clientY);
    const mv = ev => { ev.preventDefault(); setFrom(ev.clientY); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); drag = null; ind.classList.remove('drag'); show(el, isPage); evDragJustEnded = true; setTimeout(() => { evDragJustEnded = false; }, 0); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }, true);
  // Am Laptop: Strich erscheint, wenn die Maus an den rechten Rand eines Scrollbereichs fährt
  let lastMove = 0;
  document.addEventListener('mousemove', e => {
    const now = Date.now(); if (now - lastMove < 80 || drag) return; lastMove = now;
    if (innerWidth - e.clientX < 22) { show(pageEl(), true); return; }
    let el = document.elementFromPoint(e.clientX, e.clientY);
    while (el && el !== document.body) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && scrollable(el)) {
        if (el.getBoundingClientRect().right - e.clientX < 22) show(el, false);
        return;
      }
      el = el.parentElement;
    }
  }, { passive: true });
})();
// ---------------------------------------------------------------- iPhone: Ansichten per seitlichem Wischen wechseln
// Überall wechselt ein Wisch nach links/rechts zur nächsten/vorherigen Ansicht.
// Im Kalender (und auf dem Wochen-Board im Plan) gehört das Wischen in der Mitte dem Inhalt (Tag bzw. Spalten) –
// dort wechselt man die Ansicht über die Menüleiste unten oder am äußersten Rand.
(function modeSwipe() {
  const EDGE = 28;
  const vw = () => document.documentElement.clientWidth || window.innerWidth;
  let s = null;
  const view = () => $('#view');
  const ids = () => ROUTES.map(x => x.id);
  const neighbour = dir => { const l = ids(), i = l.indexOf(route()) + dir; return i >= 0 && i < l.length ? l[i] : null; };
  // Hat die Ansicht auf dem Handy eine Kopfzeile? (Kalender und Fokus nicht)
  const hasTop = r => r !== 'kalender' && r !== 'fokus';
  let ghost = null, ghostDir = 0, topMoves = false;
  // Nachbar-Ansicht vorab zeichnen (nur Bild, ohne Funktionen) und neben die aktuelle legen
  const makeGhost = dir => {
    dropGhost();
    const id = neighbour(dir); if (!id) return;
    const g = document.createElement('div');
    g.className = 'ghost-page'; g.dataset.route = id; g.style.width = vw() + 'px'; g.setAttribute('aria-hidden', 'true');
    const cur = route();
    topMoves = hasTop(cur) !== hasTop(id);
    const top = hasTop(id) ? $('.topbar').outerHTML.replace('class="topbar"', `class="topbar ${hasTop(cur) ? 'hide' : ''}"`) : '';
    try { g.innerHTML = top + `<main>${VIEWS[id]()}</main>`; } catch (e) { return; }
    document.body.appendChild(g);
    tick(); // Timer der laufenden Aufgabe sofort füllen, nicht erst beim nächsten Sekundentakt
    // Kalender: wie beim echten Öffnen zur aktuellen Uhrzeit scrollen und Platz für die Datumsleiste lassen
    const c = g.querySelector('.cal');
    if (c) { const mh = g.querySelector('.mcal-head'); if (mh) c.style.paddingTop = (mh.offsetHeight + 12) + 'px'; scrollCal(c); }
    // Plan: wie beim echten Öffnen gleich die heutige Spalte zeigen
    const b = g.querySelector('.board');
    if (b) scrollBoardToToday(false, b);
    ghost = g; ghostDir = dir;
  };
  const dropGhost = () => { if (ghost) ghost.remove(); ghost = null; ghostDir = 0; };
  const setX = (x, anim) => {
    const v = view(), tb = $('.topbar');
    const tr = anim ? 'transform .26s cubic-bezier(.22,.8,.3,1)' : 'none';
    v.style.transition = tr;
    v.style.transform = x ? `translateX(${x}px)` : '';
    v.style.opacity = '';
    if (tb) { tb.style.transition = tr; tb.style.transform = x && topMoves && hasTop(route()) ? `translateX(${x}px)` : ''; }
    if (ghost) { ghost.style.transition = tr; ghost.style.transform = `translateX(${x + ghostDir * vw()}px)`; }
  };
  document.addEventListener('touchstart', e => {
    s = null;
    if (!isNarrowNow() || e.touches.length !== 1 || !$('#sheet').hidden) return;
    const tch = e.touches[0], el = e.target;
    if (el.closest('input, textarea, select, .catmenu, .filters, .mcal-week, .scroll-ind')) return;
    const onBar = !!el.closest('.tabbar');
    const atEdge = tch.clientX < EDGE || tch.clientX > vw() - EDGE;
    const r = route();
    const contentSwipe = (r === 'kalender' && el.closest('#cal')) || (r === 'plan' && el.closest('.board'));
    if (contentSwipe && !onBar && !atEdge) return;
    s = { x: tch.clientX, y: tch.clientY, t: Date.now(), edge: atEdge && contentSwipe, mode: null, dx: 0, vx: 0, lx: tch.clientX, lt: Date.now() };
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', e => {
    if (!s) return;
    if (s.edge) e.stopPropagation(); // am Rand gehört die Geste dem Ansichtswechsel, nicht dem Inhalt
    if (document.body.classList.contains('dragging') || document.body.classList.contains('ev-dragging')) { s = null; setX(0, true); setTimeout(dropGhost, 280); return; }
    const tch = e.touches[0], dx = tch.clientX - s.x, dy = tch.clientY - s.y;
    if (!s.mode) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      s.mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (s.mode === 'y') { s = null; return; }
    }
    e.preventDefault();
    const now = Date.now(); s.vx = (tch.clientX - s.lx) / Math.max(1, now - s.lt); s.lx = tch.clientX; s.lt = now;
    // Am Anfang/Ende der Reihe nur leicht nachgeben
    const dir = dx < 0 ? 1 : -1;
    s.dx = neighbour(dir) ? dx : dx * .25;
    if (dir !== ghostDir) { if (neighbour(dir)) makeGhost(dir); else dropGhost(); }
    setX(s.dx, false);
  }, { passive: false, capture: true });
  const end = () => {
    if (!s) return;
    const st = s; s = null;
    if (st.mode !== 'x') return;
    const dir = st.dx < 0 ? 1 : -1, next = neighbour(dir);
    const commit = next && (Math.abs(st.dx) > vw() * .28 || Math.abs(st.vx) > .45);
    if (!commit) { setX(0, true); const g = ghost; setTimeout(() => { if (g === ghost && !s) dropGhost(); }, 280); return; }
    if (ghostDir !== dir) makeGhost(dir);
    // Menüleiste sofort auf die neue Ansicht umschalten
    document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + next));
    // alte Ansicht gleitet hinaus, die schon gezeichnete neue gleitet gleichzeitig herein
    setX(-dir * vw(), true);
    setTimeout(() => {
      go('#' + next);
      const v = view(), tb = $('.topbar');
      v.style.transition = 'none'; v.style.transform = ''; v.style.opacity = '';
      if (tb) { tb.style.transition = 'none'; tb.style.transform = ''; }
      dropGhost();
    }, 270);
  };
  document.addEventListener('touchend', end, { passive: true, capture: true });
  document.addEventListener('touchcancel', () => { if (s) { s = null; setX(0, true); setTimeout(dropGhost, 280); } }, { passive: true, capture: true });
})();
// iPhone-App vom Home-Bildschirm: markieren (für die Abstände unten) und den bekannten iOS-Fehler beheben,
// bei dem die Seite nach dem Schließen der Tastatur zu kurz bleibt (schwarzer Streifen unten).
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if (isStandalone) document.documentElement.dataset.standalone = '1';
let maxVH = window.innerHeight;
window.addEventListener('resize', () => { maxVH = Math.max(maxVH, window.innerHeight); });
function healViewport() {
  if (!isStandalone || maxVH - window.innerHeight <= 4) return;
  const el = document.body, sc = window.scrollY;
  el.style.display = 'none'; void el.offsetHeight; el.style.display = '';
  window.scrollTo(0, sc);
}
document.addEventListener('focusout', e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) setTimeout(healViewport, 140); });
// Synchronisation: beim Start, alle 30 Sekunden, beim Zurückkehren in die App und beim Verlassen
const pendingLink = parseSyncLink(location.hash);
if (pendingLink) { history.replaceState(null, '', location.pathname + '#heute'); setTimeout(() => openSettings(pendingLink), 300); }
syncNow();
setInterval(() => { if (!document.hidden) syncNow(); }, 30 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); else if (syncOn() && contentHash(state) !== syncMeta.hash) syncNow(); });
// iCloud-Kalender: beim Start, alle 5 Minuten und beim Zurückkehren in die App aktualisieren
syncIcal();
setInterval(() => syncIcal(), 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - icalStatus.at > 60 * 1000) syncIcal(); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Neue Versionen automatisch übernehmen: Service Worker ohne Browser-Cache prüfen und bei einem Update einmal neu laden.
  // Die Daten (localStorage) bleiben dabei unverändert.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true; saveNow(); location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(err => console.warn('Service Worker:', err));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------------------------------------------------------------- Vorschläge beim Eintippen neuer Aufgaben
// Aus allen bisherigen Aufgaben (auch erledigten/gelöschten, siehe state.titles) werden passende Titel vorgeschlagen:
// zuerst solche, die mit dem Getippten beginnen, dann solche, bei denen ein Wort so beginnt, dann alle, die es enthalten.
function rememberTitle(title, questId) {
  const k = title.trim().toLowerCase(); if (!k) return;
  if (!state.titles || typeof state.titles !== 'object') state.titles = {};
  const o = state.titles[k] || { n: 0 };
  state.titles[k] = { t: title.trim(), n: o.n + 1, at: Date.now(), q: questId || o.q || null };
  const keys = Object.keys(state.titles);
  if (keys.length > 600) keys.sort((a, b) => state.titles[a].at - state.titles[b].at).slice(0, keys.length - 600).forEach(x => delete state.titles[x]);
}
function titleSuggestions(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const map = new Map();
  for (const [k, v] of Object.entries(state.titles || {})) map.set(k, { t: v.t, n: v.n || 1, at: v.at || 0 });
  for (const t of state.tasks) { const k = t.title.trim().toLowerCase(); const o = map.get(k); if (o) o.n = Math.max(o.n, 1); else map.set(k, { t: t.title.trim(), n: 1, at: t.doneAt || 0 }); }
  const rank = k => k.startsWith(q) ? 0 : k.split(/[\s\-–/(]+/).some(w => w.startsWith(q)) ? 1 : k.includes(q) ? 2 : 9;
  return [...map.entries()].map(([k, v]) => ({ ...v, k, r: rank(k) }))
    .filter(x => x.r < 9 && x.k !== q)
    .sort((a, b) => a.r - b.r || b.n - a.n || b.at - a.at || a.t.localeCompare(b.t))
    .slice(0, 5);
}
(function suggestBox() {
  const box = document.createElement('div');
  box.className = 'suggest'; box.hidden = true; box.setAttribute('role', 'listbox');
  document.body.appendChild(box);
  let input = null, items = [], sel = -1;
  const hide = () => { box.hidden = true; items = []; sel = -1; };
  const place = () => {
    if (!input || !document.body.contains(input)) return hide();
    const form = input.closest('.add-task') || input, r = form.getBoundingClientRect();
    box.style.left = Math.max(8, r.left) + 'px';
    box.style.width = Math.min(r.width, document.documentElement.clientWidth - 16) + 'px';
    box.style.top = (r.bottom + 4) + 'px';
  };
  const show = () => {
    items = titleSuggestions(input.value); sel = -1;
    if (!items.length) return hide();
    const ql = input.value.trim().length;
    box.innerHTML = items.map((x, i) => `<button type="button" role="option" data-i="${i}">${x.r === 0 ? `<b>${esc(x.t.slice(0, ql))}</b>${esc(x.t.slice(ql))}` : esc(x.t)}</button>`).join('');
    box.hidden = false; place();
  };
  const mark = () => box.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === sel));
  const pick = i => {
    const x = items[i]; if (!x || !input) return;
    input.value = x.t; hide(); input.focus();
    // Kategorie aus der Vergangenheit übernehmen, falls im Formular noch keine gewählt ist
    const v = (state.titles || {})[x.k], cp = input.closest('form')?.querySelector('.catpick');
    if (v && v.q && cp && !cp.dataset.value && questById(v.q) && typeof setCatPick === 'function') setCatPick(cp, v.q);
  };
  const isAdd = el => el && el.tagName === 'INPUT' && (el.closest('.add-task') || el.hasAttribute('data-suggest'));
  document.addEventListener('input', e => { if (!isAdd(e.target)) return; input = e.target; show(); });
  document.addEventListener('focusin', e => { if (isAdd(e.target)) { input = e.target; if (input.value.trim()) show(); } });
  document.addEventListener('focusout', e => { if (e.target === input) setTimeout(() => { if (document.activeElement !== input) hide(); }, 150); });
  document.addEventListener('keydown', e => {
    if (box.hidden || e.target !== input) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; mark(); }
    else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); pick(sel < 0 ? 0 : sel); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); pick(sel); }
    else if (e.key === 'Escape') hide();
  }, true);
  // Antippen: Fokus im Eingabefeld lassen (Tastatur bleibt offen)
  box.addEventListener('pointerdown', e => e.preventDefault());
  box.addEventListener('mousedown', e => e.preventDefault());
  box.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); });
  window.addEventListener('scroll', () => { if (!box.hidden) place(); }, true);
  window.addEventListener('resize', () => { if (!box.hidden) place(); });
})();
