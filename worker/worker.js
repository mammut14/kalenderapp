/**
 * Leitstern – Worker für Kalender und Synchronisation (Cloudflare Worker)
 *
 * GET  /        → gibt die freigegebenen Kalender (ICS) zusammengeführt weiter (nichts wird gespeichert)
 * GET  /sync    → holt den gespeicherten Leitstern-Stand (für Laptop/iPhone-Abgleich)
 * PUT  /sync    → speichert einen neuen Stand (nur wenn er auf dem aktuellen Stand aufbaut, sonst 409)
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
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Leitstern-Key, Content-Type',
      'Access-Control-Max-Age': '86400',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    // Schlüssel prüfen (Header, ersatzweise ?key=)
    const url = new URL(request.url);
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
