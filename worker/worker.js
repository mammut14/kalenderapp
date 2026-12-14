/**
 * Leitstern – Worker für Kalender und Synchronisation (Cloudflare Worker)
 *
 * GET  /        → gibt die freigegebenen Kalender (ICS) zusammengeführt weiter (nichts wird gespeichert)
 * GET  /sync    → holt den gespeicherten Leitstern-Stand (für Laptop/iPhone-Abgleich)
 * PUT  /sync    → speichert einen neuen Stand (nur wenn er auf dem aktuellen Stand aufbaut, sonst 409)
 * POST /mcp/<ACCESS_KEY> → MCP-Schnittstelle für Claude (Aufgaben/Termine/Zeiten lesen, Aufgaben/Termine anlegen)
 *
 * Secrets (Cloudflare → Worker → Settings → Variables and Secrets):
 *   ACCESS_KEY            – langer, zufälliger Schlüssel (in Leitstern unter Einstellungen erzeugen)
 *   ICS_URL, ICS_URL_2 …  – Links der freigegebenen/abonnierten Kalender (webcal:// oder https://)
 * Bindung (Cloudflare → Worker → Settings → Bindings):
 *   LEITSTERN_KV          – KV-Namespace für die Synchronisation
 */
export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Leitstern-Key, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version',
      'Access-Control-Max-Age': '86400',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);

    // Claude-Connector: Schlüssel steckt im Pfad (/mcp/<ACCESS_KEY>), da Connectors keine eigenen Header senden.
    // OAuth-Erkennung (/.well-known/…) bewusst mit 404 beantworten → Claude verbindet ohne Anmeldung.
    if (url.pathname.startsWith('/.well-known/')) return new Response('Nicht vorhanden', { status: 404, headers: cors });
    const mcpMatch = /^\/mcp\/([^/]+)\/?$/.exec(url.pathname);
    if (mcpMatch) {
      if (!env.ACCESS_KEY || !timingSafeEqual(decodeURIComponent(mcpMatch[1]), env.ACCESS_KEY)) return new Response('Nicht berechtigt', { status: 403, headers: cors });
      return mcp(request, env, cors);
    }

    // Schlüssel prüfen (Header, ersatzweise ?key=)
    const key = request.headers.get('X-Leitstern-Key') || url.searchParams.get('key') || '';
    if (!env.ACCESS_KEY || !timingSafeEqual(key, env.ACCESS_KEY)) {
      return new Response('Nicht berechtigt', { status: 401, headers: cors });
    }

    if (url.pathname.replace(/\/+$/, '') === '/sync') return sync(request, env, cors);
    if (request.method !== 'GET') return new Response('Nur GET erlaubt', { status: 405, headers: cors });
    return calendars(env, cors);
  },
};

// ---------- Kalender (ICS) weiterreichen
async function calendars(env, cors) {
  const sources = Object.keys(env)
    .filter(k => /^ICS_URL(_\d+)?$/.test(k) && env[k])
    .sort((a, b) => (+(a.split('_')[2] || 1)) - (+(b.split('_')[2] || 1)))
    .map(k => String(env[k]).trim().replace(/^webcals?:\/\//i, 'https://'));
  if (!sources.length) return new Response('ICS_URL fehlt', { status: 500, headers: cors });
  try {
    const texts = await Promise.all(sources.map(async src => {
      const res = await fetch(src, { headers: { 'User-Agent': 'Leitstern-Calendar-Proxy' }, cf: { cacheTtl: 60 } });
      if (!res.ok) throw new Error('Kalender antwortet mit ' + res.status);
      return res.text();
    }));
    return new Response(texts.join('\r\n'), {
      status: 200,
      headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return new Response('Fehler beim Abrufen: ' + err.message, { status: 502, headers: cors });
  }
}

// ---------- Synchronisation (ein Stand pro Worker, mit Versionsnummer)
async function sync(request, env, cors) {
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
  if (!env.LEITSTERN_KV) return json({ error: 'KV-Bindung LEITSTERN_KV fehlt' }, 500);
  const read = async () => JSON.parse((await env.LEITSTERN_KV.get('state')) || '{"rev":0,"data":null}');

  if (request.method === 'GET') return json(await read());

  if (request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch (e) { return json({ error: 'Ungültige Daten' }, 400); }
    if (!body || typeof body.data !== 'object' || body.data === null) return json({ error: 'Ungültige Daten' }, 400);
    const cur = await read();
    // Nur speichern, wenn das Gerät den aktuellen Stand kannte – sonst erst abholen und zusammenführen
    if ((body.baseRev || 0) !== (cur.rev || 0)) return json(cur, 409);
    const next = { rev: (cur.rev || 0) + 1, updatedAt: Date.now(), device: String(body.device || '').slice(0, 40), data: body.data };
    await env.LEITSTERN_KV.put('state', JSON.stringify(next));
    // Ab und zu eine Sicherung des vorherigen Stands (spart Schreibvorgänge im kostenlosen KV-Kontingent)
    if (cur.data && next.rev % 25 === 0) await env.LEITSTERN_KV.put('state_backup', JSON.stringify(cur));
    return json({ rev: next.rev, updatedAt: next.updatedAt });
  }
  return json({ error: 'Methode nicht erlaubt' }, 405);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- MCP-Schnittstelle für Claude (Streamable HTTP, zustandslos, JSON-Antworten)
// Claude liest und ändert denselben Stand wie die Apps (KV „state“). Die Geräte holen Änderungen beim nächsten Abgleich.
const TZ = 'Europe/Berlin';
const MCP_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const WDN = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

async function mcp(request, env, cors) {
  const headers = { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (request.method === 'GET' || request.method === 'DELETE') return new Response('Nur POST', { status: 405, headers: { ...cors, Allow: 'POST' } });
  if (request.method !== 'POST') return new Response('Methode nicht erlaubt', { status: 405, headers: cors });
  if (!env.LEITSTERN_KV) return new Response(JSON.stringify(rpcErr(null, -32603, 'KV-Bindung LEITSTERN_KV fehlt')), { status: 500, headers });
  let body;
  try { body = await request.json(); } catch (e) { return new Response(JSON.stringify(rpcErr(null, -32700, 'Parse error')), { status: 400, headers }); }
  const batch = Array.isArray(body);
  const out = [];
  for (const msg of batch ? body : [body]) {
    const res = await handleRpc(msg, env);
    if (res) out.push(res);
  }
  if (!out.length) return new Response(null, { status: 202, headers: cors });
  return new Response(JSON.stringify(batch ? out : out[0]), { status: 200, headers });
}

function rpcErr(id, code, message) { return { jsonrpc: '2.0', id, error: { code, message } }; }

async function handleRpc(msg, env) {
  if (!msg || typeof msg !== 'object') return rpcErr(null, -32600, 'Invalid request');
  const { id, method, params } = msg;
  if (id === undefined || id === null) return null; // Benachrichtigung (z. B. notifications/initialized)
  const ok = result => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize': {
      const want = params && params.protocolVersion;
      return ok({
        protocolVersion: MCP_VERSIONS.includes(want) ? want : MCP_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'leitstern', version: '1.0.0' },
        instructions: 'Leitstern ist Mattes\' Tagesplaner. Daten: Aufgaben (an einem Tag oder in der To-Do-Liste ohne Tag), ' +
          'Termine (feste Zeitblöcke), erfasste Arbeitszeit, Kategorien. Datumsangaben als JJJJ-MM-TT, Uhrzeiten als HH:MM (Zeitzone Europe/Berlin). ' +
          'Zuerst leitstern_uebersicht aufrufen, um das heutige Datum, Kategorien und den Tag zu sehen.',
      });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === (params && params.name));
      if (!tool) return rpcErr(id, -32602, 'Unbekanntes Werkzeug: ' + (params && params.name));
      try {
        const result = await tool.run((params && params.arguments) || {}, env);
        return ok({ content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result, null, 1) }] });
      } catch (err) {
        return ok({ content: [{ type: 'text', text: 'Fehler: ' + err.message }], isError: true });
      }
    }
    case 'resources/list': return ok({ resources: [] });
    case 'prompts/list': return ok({ prompts: [] });
    default: return rpcErr(id, -32601, 'Methode nicht unterstützt: ' + method);
  }
}

// ----- Daten lesen/schreiben
async function readState(env) {
  const cur = JSON.parse((await env.LEITSTERN_KV.get('state')) || '{"rev":0,"data":null}');
  if (!cur.data) throw new Error('Auf dem Server liegen noch keine Leitstern-Daten. Bitte zuerst in der App die Synchronisation einrichten.');
  for (const k of ['tasks', 'events', 'sessions', 'quests', 'recurring']) if (!Array.isArray(cur.data[k])) cur.data[k] = [];
  return cur;
}
// Ändern wie ein weiteres Gerät: neuer Stand mit höherer rev und aktuellem updatedAt
async function mutate(env, fn) {
  const cur = await readState(env);
  const data = cur.data;
  const result = fn(data);
  data.updatedAt = Date.now();
  const next = { rev: (cur.rev || 0) + 1, updatedAt: data.updatedAt, device: 'claude', data };
  await env.LEITSTERN_KV.put('state', JSON.stringify(next));
  return result;
}

// ----- Datum/Zeit (Europe/Berlin)
const pad2 = n => String(n).padStart(2, '0');
function berlinParts(ms) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))) p[x.type] = x.value;
  return p;
}
function dayKeyOf(ms) { const p = berlinParts(ms); return `${p.year}-${p.month}-${p.day}`; }
function clockOf(ms) { const p = berlinParts(ms); return `${p.hour}:${p.minute}`; }
const todayKey = () => dayKeyOf(Date.now());
function dnum(k) { const [y, m, d] = k.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); }
function addDaysK(k, n) { const d = new Date(Date.UTC(...k.split('-').map((v, i) => i === 1 ? v - 1 : +v)) + n * 864e5); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }
function wday(k) { return new Date(dnum(k) * 864e5).getUTCDay(); }
function startOfWeekK(k) { return addDaysK(k, -((wday(k) + 6) % 7)); }
function normDate(v, field = 'datum') {
  if (v === undefined || v === null || v === '') return undefined;
  const s = String(v).trim().toLowerCase();
  const t = todayKey();
  if (s === 'heute') return t;
  if (s === 'morgen') return addDaysK(t, 1);
  if (s === 'übermorgen' || s === 'uebermorgen') return addDaysK(t, 2);
  if (s === 'gestern') return addDaysK(t, -1);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/.exec(s);
  if (m) return `${m[3] || t.slice(0, 4)}-${pad2(m[2])}-${pad2(m[1])}`;
  throw new Error(`Ungültiges ${field}: „${v}“ (erwartet JJJJ-MM-TT)`);
}
function normTime(v, field) {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(v || '').trim());
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) throw new Error(`Ungültige Uhrzeit für ${field}: „${v}“ (erwartet HH:MM)`);
  return `${pad2(m[1])}:${m[2] || '00'}`;
}
// Wochentage: ["Mo","Mi"], "Mo, Mi", [1,3] (0 = Sonntag)
function parseWeekdays(v) {
  if (v === undefined || v === null || v === '') return null;
  const names = { so: 0, mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6, su: 0, tu: 2, we: 3, th: 4 };
  const list = (Array.isArray(v) ? v : String(v).split(/[\s,;/]+/)).filter(x => x !== '');
  const out = list.map(x => {
    if (typeof x === 'number' || /^\d$/.test(String(x))) { const n = +x; if (n >= 0 && n <= 6) return n; }
    const k = String(x).trim().toLowerCase().slice(0, 2);
    if (k in names) return names[k];
    throw new Error(`Unbekannter Wochentag: „${x}“ (z. B. Mo, Di, Mi, Do, Fr, Sa, So)`);
  });
  return [...new Set(out)].sort();
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ----- Hilfen für die Daten der App
function questName(data, id) { const q = id && data.quests.find(x => x.id === id); return q ? q.name : null; }
function findQuest(data, name) {
  if (name === undefined || name === null || name === '') return null;
  const n = String(name).trim().toLowerCase();
  const q = data.quests.find(x => x.id === name) || data.quests.find(x => x.name.toLowerCase() === n) ||
    data.quests.find(x => x.name.toLowerCase().startsWith(n));
  if (!q) throw new Error(`Kategorie „${name}“ gibt es nicht. Vorhanden: ${data.quests.filter(x => !x.archived).map(x => x.name).join(', ')}`);
  return q;
}
function taskOut(data, t) {
  const o = { id: t.id, titel: t.title, datum: t.date || null, kategorie: questName(data, t.questId), erledigt: !!t.done };
  if (!t.date) o.todo_liste = true;
  if (t.notes) o.notizen = t.notes;
  if (t.estimate) o.schaetzung_min = t.estimate;
  if (t.recurId) { const r = data.recurring.find(x => x.id === t.recurId); o.wiederkehrend = r ? `${r.every === 2 ? 'alle 2 Wochen' : 'jede Woche'} (${(r.weekdays || []).map(d => WDN[d]).join(', ')})` : true; if (r) o.serie_id = r.id; }
  const ms = trackedMs(data, t.id); if (ms) o.erfasst_min = Math.round(ms / 60000);
  if (data.running && data.running.taskId === t.id) o.timer_laeuft = true;
  return o;
}
function sessWork(s, from = -Infinity, to = Infinity) {
  const end = s.end == null ? Date.now() : s.end;
  const ov = (a, b) => Math.max(0, Math.min(b, to) - Math.max(a, from));
  let ms = ov(s.start, end);
  for (const [a, b] of s.pauses || []) ms -= ov(a, b);
  return Math.max(0, ms);
}
function allSessions(data) {
  const list = data.sessions.slice();
  if (data.running) list.push({ taskId: data.running.taskId, start: data.running.start, end: null, pauses: data.running.pauses });
  return list;
}
function trackedMs(data, taskId) { return allSessions(data).filter(s => s.taskId === taskId).reduce((a, s) => a + sessWork(s), 0); }
function nextOrder(data, date) {
  const list = data.tasks.filter(t => date ? t.date === date : (!t.date && !t.done));
  return list.length ? Math.max(...list.map(t => t.order || 0)) + 1 : 1;
}
function rememberTitle(data, title, questId) {
  const k = title.trim().toLowerCase(); if (!k) return;
  if (!data.titles || typeof data.titles !== 'object') data.titles = {};
  const o = data.titles[k] || { n: 0 };
  data.titles[k] = { t: title.trim(), n: o.n + 1, at: Date.now(), q: questId || o.q || null };
}
function tombstone(data, id) { data.deleted = data.deleted || {}; data.deleted[id] = { t: Date.now(), d: 'claude' }; }

// Termine: gleiche Wiederholungsregeln wie in der App
function occursOn(e, k) {
  const r = e.repeat;
  if (!r || r.freq === 'none') return e.date === k;
  if (k < e.date) return false;
  if (r.until && k > r.until) return false;
  if (e.exceptions && e.exceptions.includes(k)) return false;
  const diff = dnum(k) - dnum(e.date);
  const [ay, am, ad] = e.date.split('-').map(Number), [by, bm, bd] = k.split('-').map(Number);
  const sameDom = ad === bd, months = (by - ay) * 12 + bm - am;
  switch (r.freq) {
    case 'daily': return true;
    case 'weekly': return diff % 7 === 0;
    case 'biweekly': return diff % 14 === 0;
    case 'monthly': return sameDom;
    case 'yearly': return sameDom && am === bm;
    case 'custom': {
      const n = Math.max(1, r.interval || 1);
      if (r.unit === 'day') return diff % n === 0;
      if (r.unit === 'week') {
        const days = r.weekdays && r.weekdays.length ? r.weekdays : [wday(e.date)];
        const weeks = Math.round((dnum(startOfWeekK(k)) - dnum(startOfWeekK(e.date))) / 7);
        return weeks % n === 0 && days.includes(wday(k));
      }
      if (r.unit === 'month') return sameDom && months % n === 0;
      if (r.unit === 'year') return sameDom && am === bm && (by - ay) % n === 0;
    }
  }
  return false;
}
function eventsBetween(data, from, to) {
  const out = [];
  for (let k = from; k <= to; k = addDaysK(k, 1)) {
    for (const e of data.events) {
      if (!occursOn(e, k)) continue;
      const span = Math.max(0, dnum(e.endDate || e.date) - dnum(e.date));
      const o = { id: e.id, titel: e.title, datum: k, start: e.start, ende: e.end, kategorie: questName(data, e.questId) };
      if (span) o.end_datum = addDaysK(k, span);
      if (e.repeat && e.repeat.freq && e.repeat.freq !== 'none') o.wiederholung = e.repeat.freq === 'custom' && e.repeat.unit === 'week'
        ? `${e.repeat.interval === 2 ? 'alle 2 Wochen' : 'wöchentlich'} (${(e.repeat.weekdays || []).map(d => WDN[d]).join(', ')})` : e.repeat.freq;
      if (e.notes) o.notizen = e.notes;
      out.push(o);
    }
  }
  return out.sort((a, b) => (a.datum + a.start).localeCompare(b.datum + b.start));
}
function range(args, defDays = 0) {
  const from = normDate(args.von, 'von') || todayKey();
  const to = normDate(args.bis, 'bis') || addDaysK(from, defDays);
  if (to < from) throw new Error('„bis“ liegt vor „von“.');
  if (dnum(to) - dnum(from) > 400) throw new Error('Zeitraum bitte höchstens gut ein Jahr.');
  return { from, to };
}
const fmtH = ms => Math.round(ms / 360000) / 10;

// ----- Werkzeuge
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const RW = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const DATE_DESC = 'JJJJ-MM-TT, oder „heute“, „morgen“';
const TOOLS = [
  {
    name: 'leitstern_uebersicht', title: 'Übersicht', annotations: RO,
    description: 'Heutiges Datum, Kategorien, heutige Aufgaben und Termine, laufender Timer, Arbeitszeit heute/diese Woche und Anzahl offener To-Dos.',
    inputSchema: { type: 'object', properties: {} },
    async run(args, env) {
      const { data, updatedAt } = await readState(env);
      const t = todayKey(), wk = startOfWeekK(t);
      const dayMs = k => Date.parse(k + 'T00:00:00Z') - tzOffsetMs(k);
      const sess = allSessions(data);
      const sum = (a, b) => sess.reduce((x, s) => x + sessWork(s, dayMs(a), dayMs(b)), 0);
      const run = data.running && data.tasks.find(x => x.id === data.running.taskId);
      return {
        heute: t, wochentag: WDN[wday(t)], stand_vom: updatedAt ? new Date(updatedAt).toISOString() : null,
        kategorien: data.quests.filter(q => !q.archived).map(q => q.name),
        aufgaben_heute: data.tasks.filter(x => x.date === t).sort((a, b) => a.order - b.order).map(x => taskOut(data, x)),
        termine_heute: eventsBetween(data, t, t),
        timer: run ? { aufgabe: run.title, seit: clockOf(data.running.start) } : null,
        stunden_heute: fmtH(sum(t, addDaysK(t, 1))), stunden_diese_woche: fmtH(sum(wk, addDaysK(wk, 7))),
        offene_todos: data.tasks.filter(x => !x.date && !x.done).length,
      };
    },
  },
  {
    name: 'aufgaben_lesen', title: 'Aufgaben lesen', annotations: RO,
    description: 'Aufgaben in einem Zeitraum (Standard: heute) und/oder die To-Do-Liste (Aufgaben ohne Tag). Optional nur offene, Filter nach Kategorie oder Suchtext.',
    inputSchema: { type: 'object', properties: {
      von: { type: 'string', description: DATE_DESC }, bis: { type: 'string', description: DATE_DESC },
      todo_liste: { type: 'boolean', description: 'true: die To-Do-Liste statt eines Zeitraums' },
      nur_offene: { type: 'boolean' }, kategorie: { type: 'string' }, suche: { type: 'string', description: 'Teil des Titels' },
    } },
    async run(args, env) {
      const { data } = await readState(env);
      let list;
      if (args.todo_liste) list = data.tasks.filter(x => !x.date);
      else { const { from, to } = range(args); list = data.tasks.filter(x => x.date && x.date >= from && x.date <= to); }
      if (args.nur_offene || args.todo_liste) list = list.filter(x => !x.done);
      if (args.kategorie) { const q = findQuest(data, args.kategorie); list = list.filter(x => x.questId === q.id); }
      if (args.suche) { const s = String(args.suche).toLowerCase(); list = list.filter(x => x.title.toLowerCase().includes(s)); }
      list.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.order || 0) - (b.order || 0));
      return { anzahl: list.length, aufgaben: list.map(x => taskOut(data, x)) };
    },
  },
  {
    name: 'aufgabe_anlegen', title: 'Aufgabe anlegen', annotations: RW,
    description: 'Legt eine Aufgabe an. Ohne datum für heute; todo_liste: true legt sie ohne Tag in die To-Do-Liste. ' +
      'Mit wiederholung („woechentlich“ oder „alle_2_wochen“) und wochentage entsteht eine Serie; die App legt die Termine der nächsten 4 Wochen selbst an.',
    inputSchema: { type: 'object', required: ['titel'], properties: {
      titel: { type: 'string' }, datum: { type: 'string', description: DATE_DESC + '; bei Serien der erste Tag' }, todo_liste: { type: 'boolean' },
      wiederholung: { type: 'string', enum: ['nie', 'woechentlich', 'alle_2_wochen'] },
      wochentage: { type: 'array', items: { type: 'string' }, description: 'z. B. ["Mo","Do"]; Standard: Wochentag von datum' },
      kategorie: { type: 'string', description: 'Name einer vorhandenen Kategorie' }, notizen: { type: 'string' },
      schaetzung_min: { type: 'number', description: 'geschätzte Dauer in Minuten' },
    } },
    async run(args, env) {
      const title = String(args.titel || '').trim();
      if (!title) throw new Error('Titel fehlt.');
      return mutate(env, data => {
        const q = findQuest(data, args.kategorie);
        const every = { woechentlich: 1, alle_2_wochen: 2 }[args.wiederholung] || 0;
        if (every) {
          let date = normDate(args.datum) || todayKey();
          const weekdays = parseWeekdays(args.wochentage) || [wday(date)];
          for (let i = 0; i < 7 && !weekdays.includes(wday(date)); i++) date = addDaysK(date, 1); // erster passender Tag
          const r = { id: uid(), start: date, skip: [], title, questId: q ? q.id : null, estimate: Math.max(0, Math.round(+args.schaetzung_min || 0)),
            notes: String(args.notizen || ''), weekdays, every };
          data.recurring.push(r);
          const t = { id: 'r_' + r.id + '_' + date, title, questId: r.questId, date, order: nextOrder(data, date), done: false, doneAt: null,
            notes: r.notes, estimate: r.estimate, recurId: r.id, recurDate: date };
          data.tasks.push(t);
          rememberTitle(data, title, t.questId);
          return { angelegt: taskOut(data, t), serie: { id: r.id, rhythmus: every === 2 ? 'alle 2 Wochen' : 'jede Woche', wochentage: weekdays.map(d => WDN[d]), ab: date } };
        }
        const date = args.todo_liste ? null : (normDate(args.datum) || todayKey());
        const t = { id: uid(), title, questId: q ? q.id : null, date, order: nextOrder(data, date), done: false, doneAt: null,
          notes: String(args.notizen || ''), estimate: Math.max(0, Math.round(+args.schaetzung_min || 0)) };
        data.tasks.push(t);
        rememberTitle(data, title, t.questId);
        return { angelegt: taskOut(data, t) };
      });
    },
  },
  {
    name: 'aufgabe_aendern', title: 'Aufgabe ändern', annotations: RW,
    description: 'Ändert eine Aufgabe (id aus aufgaben_lesen): abhaken/wieder öffnen, verschieben (datum, oder todo_liste: true), Titel, Kategorie, Notizen, Schätzung.',
    inputSchema: { type: 'object', required: ['id'], properties: {
      id: { type: 'string' }, erledigt: { type: 'boolean' }, datum: { type: 'string', description: DATE_DESC }, todo_liste: { type: 'boolean' },
      titel: { type: 'string' }, kategorie: { type: 'string', description: 'Name, oder leer zum Entfernen' }, notizen: { type: 'string' }, schaetzung_min: { type: 'number' },
    } },
    async run(args, env) {
      return mutate(env, data => {
        const t = data.tasks.find(x => x.id === args.id);
        if (!t) throw new Error('Aufgabe nicht gefunden: ' + args.id);
        if (args.titel !== undefined && String(args.titel).trim()) t.title = String(args.titel).trim();
        if (args.kategorie !== undefined) { const q = findQuest(data, args.kategorie); t.questId = q ? q.id : null; }
        if (args.notizen !== undefined) t.notes = String(args.notizen);
        if (args.schaetzung_min !== undefined) t.estimate = Math.max(0, Math.round(+args.schaetzung_min || 0));
        const newDate = args.todo_liste ? null : normDate(args.datum);
        if (newDate !== undefined && newDate !== t.date) { t.date = newDate; t.order = nextOrder(data, newDate); }
        if (args.erledigt === true && !t.done) {
          if (data.running && data.running.taskId === t.id) {
            const r = data.running, end = Date.now();
            data.sessions.push({ id: r.id || uid(), taskId: t.id, start: r.start, end, ...(r.pauses && r.pauses.length ? { pauses: r.pauses } : {}) });
            data.running = null;
          }
          t.done = true; t.doneAt = Date.now(); if (!t.date) t.date = todayKey();
        } else if (args.erledigt === false) { t.done = false; t.doneAt = null; }
        return { geaendert: taskOut(data, t) };
      });
    },
  },
  {
    name: 'aufgabe_loeschen', title: 'Aufgabe löschen', annotations: { ...RW, destructiveHint: true },
    description: 'Löscht eine Aufgabe (id aus aufgaben_lesen). Erfasste Zeiten bleiben erhalten.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
    async run(args, env) {
      return mutate(env, data => {
        const t = data.tasks.find(x => x.id === args.id);
        if (!t) throw new Error('Aufgabe nicht gefunden: ' + args.id);
        if (data.running && data.running.taskId === t.id) data.running = null;
        if (t.recurId && t.recurDate) { const r = data.recurring.find(x => x.id === t.recurId); if (r) r.skip = [...new Set([...(r.skip || []), t.recurDate])]; }
        data.tasks = data.tasks.filter(x => x !== t);
        tombstone(data, t.id);
        return `Gelöscht: „${t.title}“`;
      });
    },
  },
  {
    name: 'aufgaben_serie_beenden', title: 'Aufgaben-Serie beenden', annotations: { ...RW, destructiveHint: true },
    description: 'Beendet eine wiederkehrende Aufgabe (serie_id aus aufgaben_lesen): offene Aufgaben der Serie ab ab_datum (Standard: heute) werden entfernt, Erledigtes bleibt.',
    inputSchema: { type: 'object', required: ['serie_id'], properties: { serie_id: { type: 'string' }, ab_datum: { type: 'string', description: DATE_DESC } } },
    async run(args, env) {
      return mutate(env, data => {
        const r = data.recurring.find(x => x.id === args.serie_id);
        if (!r) throw new Error('Serie nicht gefunden: ' + args.serie_id);
        const from = normDate(args.ab_datum, 'ab_datum') || todayKey();
        const gone = data.tasks.filter(x => x.recurId === r.id && !x.done && x.date && x.date >= from);
        data.tasks = data.tasks.filter(x => !gone.includes(x));
        gone.forEach(x => tombstone(data, x.id));
        if (from <= r.start) { data.recurring = data.recurring.filter(x => x !== r); tombstone(data, r.id); }
        else r.until = addDaysK(from, -1);
        return `Serie „${r.title}“ ab ${from} beendet (${gone.length} offene Aufgaben entfernt).`;
      });
    },
  },
  {
    name: 'muster_lesen', title: 'Muster aus den Daten', annotations: RO,
    description: 'Wertet die erfasste Zeit der letzten Wochen aus (Standard 8): wann jede Kategorie typischerweise erledigt wird ' +
      '(Wochentage, Tageszeiten, übliche Startzeit, typische Blocklänge) und wie lange Aufgaben wirklich dauern (Median je Aufgabentitel, ' +
      'Vergleich mit der Schätzung). Nutze das, um Zeiten realistisch zu schätzen und Aufgaben passend einzuplanen.',
    inputSchema: { type: 'object', properties: {
      wochen: { type: 'number', description: 'Zeitraum rückwärts ab heute, 1–52 (Standard 8)' },
      kategorie: { type: 'string', description: 'nur diese Kategorie' },
      suche: { type: 'string', description: 'nur Aufgaben, deren Titel das enthält' },
    } },
    async run(args, env) {
      const { data } = await readState(env);
      const weeks = Math.min(52, Math.max(1, Math.round(+args.wochen || 8)));
      const to = todayKey(), from = addDaysK(to, -7 * weeks + 1);
      const fromMs = Date.parse(from + 'T00:00:00Z') - tzOffsetMs(from);
      const q = args.kategorie ? findQuest(data, args.kategorie) : null;
      const needle = args.suche ? String(args.suche).toLowerCase() : '';
      const median = a => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
      const mins = ms => Math.round(ms / 60000);
      const SLOTS = [['früh (vor 8)', 0, 8], ['vormittags (8–12)', 8, 12], ['mittags (12–14)', 12, 14], ['nachmittags (14–18)', 14, 18], ['abends (18–22)', 18, 22], ['spät (ab 22)', 22, 24]];
      const hourOf = ms => { const p = berlinParts(ms); return +p.hour + (+p.minute) / 60; };
      const cats = {}, perTask = {};
      for (const s of allSessions(data)) {
        if (s.start < fromMs) continue;
        const work = sessWork(s); if (work < 60000) continue;
        const t = s.ev ? null : data.tasks.find(x => x.id === s.taskId);
        const qid = s.ev ? s.questId : t && t.questId;
        if (q && qid !== q.id) continue;
        const title = s.ev ? s.title : (t ? t.title : null);
        if (needle && !(title || '').toLowerCase().includes(needle)) continue;
        const cat = questName(data, qid) || 'ohne Kategorie';
        const c = cats[cat] || (cats[cat] = { ms: 0, wd: [0, 0, 0, 0, 0, 0, 0], slot: SLOTS.map(() => 0), starts: [], blocks: [], days: new Set() });
        const k = dayKeyOf(s.start), h = hourOf(s.start);
        c.ms += work; c.wd[wday(k)] += work; c.slot[SLOTS.findIndex(([, a, b]) => h >= a && h < b)] += work;
        c.starts.push(h); c.blocks.push(work); c.days.add(k);
        if (t) { const p = perTask[t.id] || (perTask[t.id] = { title: t.title, cat, ms: 0, est: t.estimate || 0, done: !!t.done }); p.ms += work; }
      }
      const fmtClockH = h => `${pad2(Math.floor(h))}:${pad2(Math.round((h % 1) * 60) % 60)}`;
      const kategorien = Object.entries(cats).sort((a, b) => b[1].ms - a[1].ms).map(([name, c]) => {
        const wdOrder = [1, 2, 3, 4, 5, 6, 0].filter(d => c.wd[d] > 0).sort((a, b) => c.wd[b] - c.wd[a]);
        return {
          kategorie: name, stunden: fmtH(c.ms), stunden_pro_woche: Math.round(c.ms / 36e5 / weeks * 10) / 10, aktive_tage: c.days.size,
          haeufigste_wochentage: wdOrder.slice(0, 3).map(d => `${WDN[d]} (${Math.round(c.wd[d] / c.ms * 100)} %)`),
          tageszeiten: SLOTS.map(([n], i) => [n, c.slot[i]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n}: ${Math.round(v / c.ms * 100)} %`),
          uebliche_startzeit: fmtClockH(median(c.starts)), typischer_block_min: mins(median(c.blocks)), anzahl_bloecke: c.blocks.length,
        };
      });
      // Dauer je Aufgabentitel (Aufgaben mit gleichem Titel zusammengefasst, z. B. wiederkehrende)
      const byTitle = {};
      for (const p of Object.values(perTask)) {
        const k = p.title.trim().toLowerCase();
        const b = byTitle[k] || (byTitle[k] = { titel: p.title.trim(), kategorie: p.cat, dauern: [], schaetzungen: [], erledigt: 0 });
        b.dauern.push(p.ms); if (p.est) b.schaetzungen.push([p.est * 60000, p.ms]); if (p.done) b.erledigt++;
      }
      const aufgaben = Object.values(byTitle).sort((a, b) => b.dauern.length - a.dauern.length || median(b.dauern) - median(a.dauern)).slice(0, 25).map(b => {
        const o = { titel: b.titel, kategorie: b.kategorie, anzahl: b.dauern.length, median_min: mins(median(b.dauern)) };
        if (b.dauern.length > 1) { o.min_min = mins(Math.min(...b.dauern)); o.max_min = mins(Math.max(...b.dauern)); }
        if (b.schaetzungen.length) o.tatsaechlich_vs_geschaetzt = Math.round(median(b.schaetzungen.map(([e, a]) => a / e)) * 100) / 100;
        return o;
      });
      const est = Object.values(perTask).filter(p => p.est && p.done);
      return {
        zeitraum: { von: from, bis: to, wochen: weeks },
        kategorien, aufgaben,
        schaetzgenauigkeit: est.length ? { aufgaben: est.length, faktor_median: Math.round(median(est.map(p => p.ms / (p.est * 60000))) * 100) / 100,
          hinweis: 'Faktor > 1: Aufgaben dauern länger als geschätzt' } : 'Keine erledigten Aufgaben mit Schätzung im Zeitraum',
      };
    },
  },
  {
    name: 'termine_lesen', title: 'Termine lesen', annotations: RO,
    description: 'Termine (feste Zeitblöcke, inkl. Wiederholungen) in einem Zeitraum, Standard: heute bis in 7 Tagen. Ohne die eingebundenen iCloud-Kalender.',
    inputSchema: { type: 'object', properties: { von: { type: 'string', description: DATE_DESC }, bis: { type: 'string', description: DATE_DESC } } },
    async run(args, env) {
      const { data } = await readState(env);
      const { from, to } = range(args, 7);
      return { von: from, bis: to, termine: eventsBetween(data, from, to) };
    },
  },
  {
    name: 'termin_anlegen', title: 'Termin anlegen', annotations: RW,
    description: 'Trägt einen Termin (fester Zeitblock) ein. Optional als Serie: täglich, wöchentlich, alle 2 Wochen (auch an mehreren Wochentagen), monatlich, jährlich, optional mit Enddatum.',
    inputSchema: { type: 'object', required: ['titel', 'datum', 'start', 'ende'], properties: {
      titel: { type: 'string' }, datum: { type: 'string', description: DATE_DESC }, start: { type: 'string', description: 'HH:MM' }, ende: { type: 'string', description: 'HH:MM' },
      end_datum: { type: 'string', description: 'nur bei Terminen über mehrere Tage' }, kategorie: { type: 'string' }, notizen: { type: 'string' },
      wiederholung: { type: 'string', enum: ['nie', 'taeglich', 'woechentlich', 'alle_2_wochen', 'monatlich', 'jaehrlich'] },
      wochentage: { type: 'array', items: { type: 'string' }, description: 'nur bei woechentlich/alle_2_wochen: mehrere Tage, z. B. ["Mo","Mi"]' },
      wiederholung_bis: { type: 'string', description: 'letzter Tag der Serie (optional)' },
    } },
    async run(args, env) {
      const title = String(args.titel || '').trim();
      if (!title) throw new Error('Titel fehlt.');
      const date = normDate(args.datum) || todayKey();
      const start = normTime(args.start, 'start'), end = normTime(args.ende, 'ende');
      let endDate = normDate(args.end_datum, 'end_datum') || date;
      if (endDate < date) throw new Error('end_datum liegt vor datum.');
      if (endDate === date && end <= start) throw new Error('Ende liegt vor dem Start.');
      const freq = { nie: 'none', taeglich: 'daily', woechentlich: 'weekly', alle_2_wochen: 'biweekly', monatlich: 'monthly', jaehrlich: 'yearly' }[args.wiederholung || 'nie'] || 'none';
      const until = normDate(args.wiederholung_bis, 'wiederholung_bis') || null;
      return mutate(env, data => {
        const q = findQuest(data, args.kategorie);
        const wds = (freq === 'weekly' || freq === 'biweekly') ? parseWeekdays(args.wochentage) : null;
        let repeat = freq === 'none' ? { freq } : { freq, until };
        if (wds && !(wds.length === 1 && wds[0] === wday(date))) repeat = { freq: 'custom', interval: freq === 'biweekly' ? 2 : 1, unit: 'week', weekdays: wds, until };
        const e = { id: uid(), title, start, end, questId: q ? q.id : null, notes: String(args.notizen || ''), track: false, trackFrom: null,
          date, endDate, repeat, exceptions: [] };
        data.events.push(e);
        return { angelegt: eventsBetween({ ...data, events: [e] }, date, date)[0] || { id: e.id, titel: title, datum: date, start, ende: end } };
      });
    },
  },
  {
    name: 'termin_loeschen', title: 'Termin löschen', annotations: { ...RW, destructiveHint: true },
    description: 'Löscht einen Termin (id aus termine_lesen). Bei einer Serie: nur_datum angeben, um nur diesen einen Termin zu streichen, sonst wird die ganze Serie gelöscht.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, nur_datum: { type: 'string', description: DATE_DESC } } },
    async run(args, env) {
      return mutate(env, data => {
        const e = data.events.find(x => x.id === args.id);
        if (!e) throw new Error('Termin nicht gefunden: ' + args.id);
        const only = normDate(args.nur_datum, 'nur_datum');
        if (only && e.repeat && e.repeat.freq && e.repeat.freq !== 'none') {
          e.exceptions = [...new Set([...(e.exceptions || []), only])];
          return `Termin „${e.title}“ am ${only} gestrichen (Serie bleibt).`;
        }
        data.events = data.events.filter(x => x !== e);
        tombstone(data, e.id);
        return `Gelöscht: „${e.title}“`;
      });
    },
  },
  {
    name: 'zeiten_lesen', title: 'Erfasste Zeiten', annotations: RO,
    description: 'Tatsächlich gearbeitete Zeit in einem Zeitraum (Standard: diese Woche): Stunden gesamt, pro Tag, pro Kategorie, pro Aufgabe. Mit details: true auch die einzelnen Zeitblöcke.',
    inputSchema: { type: 'object', properties: { von: { type: 'string', description: DATE_DESC }, bis: { type: 'string', description: DATE_DESC }, details: { type: 'boolean' } } },
    async run(args, env) {
      const { data } = await readState(env);
      const wk = startOfWeekK(todayKey());
      const { from, to } = range({ von: args.von || wk, bis: args.bis || (args.von ? undefined : addDaysK(wk, 6)) });
      const dayMs = k => Date.parse(k + 'T00:00:00Z') - tzOffsetMs(k);
      const perDay = {}, perCat = {}, perTask = {}, blocks = [];
      let total = 0;
      for (const s of allSessions(data)) {
        const t = s.ev ? null : data.tasks.find(x => x.id === s.taskId);
        const title = s.ev ? s.title : (t ? t.title : '(gelöschte Aufgabe)');
        const cat = questName(data, s.ev ? s.questId : t && t.questId) || 'ohne Kategorie';
        for (let k = from; k <= to; k = addDaysK(k, 1)) {
          const ms = sessWork(s, dayMs(k), dayMs(addDaysK(k, 1)));
          if (!ms) continue;
          total += ms; perDay[k] = (perDay[k] || 0) + ms; perCat[cat] = (perCat[cat] || 0) + ms; perTask[title] = (perTask[title] || 0) + ms;
          if (args.details) blocks.push({ datum: k, von: clockOf(Math.max(s.start, dayMs(k))), bis: s.end == null ? 'läuft' : clockOf(Math.min(s.end, dayMs(addDaysK(k, 1)))), aufgabe: title, kategorie: cat, minuten: Math.round(ms / 60000) });
        }
      }
      const h = o => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, fmtH(v)]));
      const out = { von: from, bis: to, stunden_gesamt: fmtH(total), pro_tag: Object.fromEntries(Object.keys(perDay).sort().map(k => [k, fmtH(perDay[k])])), pro_kategorie: h(perCat), pro_aufgabe: h(perTask) };
      if (args.details) out.zeitbloecke = blocks.sort((a, b) => (a.datum + a.von).localeCompare(b.datum + b.von));
      return out;
    },
  },
];
// Abstand Berlin–UTC um Mitternacht eines Tages (Sommer-/Winterzeit)
function tzOffsetMs(k) {
  const utcMid = Date.parse(k + 'T00:00:00Z');
  const p = berlinParts(utcMid);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - utcMid;
}
