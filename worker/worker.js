/**
 * Leitstern – Kalender-Weiterleitung (Cloudflare Worker)
 *
 * Holt den öffentlich freigegebenen iCloud-Kalender (ICS) ab und gibt ihn an Leitstern weiter.
 * Der Worker speichert nichts. Der iCloud-Link bleibt geheim (nur als Secret im Worker).
 *
 * Benötigte Secrets (Cloudflare → Worker → Settings → Variables and Secrets):
 *   ICS_URL     – der Link aus „Öffentlicher Kalender“ (webcal://… oder https://…)
 *   ACCESS_KEY  – ein langer, zufälliger Schlüssel (in Leitstern unter Einstellungen erzeugen)
 * Optional:
 *   ICS_URL_2, ICS_URL_3 … – weitere Kalender (werden zusammengeführt)
 */
export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Leitstern-Key',
      'Access-Control-Max-Age': '86400',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response('Nur GET erlaubt', { status: 405, headers: cors });

    // Schlüssel prüfen (Header, ersatzweise ?key=)
    const url = new URL(request.url);
    const key = request.headers.get('X-Leitstern-Key') || url.searchParams.get('key') || '';
    if (!env.ACCESS_KEY || !timingSafeEqual(key, env.ACCESS_KEY)) {
      return new Response('Nicht berechtigt', { status: 401, headers: cors });
    }

    const sources = Object.keys(env)
      .filter(k => /^ICS_URL(_\d+)?$/.test(k) && env[k])
      .sort()
      .map(k => String(env[k]).trim().replace(/^webcals?:\/\//i, 'https://'));
    if (!sources.length) return new Response('ICS_URL fehlt', { status: 500, headers: cors });

    try {
      const texts = await Promise.all(sources.map(async src => {
        const res = await fetch(src, { headers: { 'User-Agent': 'Leitstern-Calendar-Proxy' }, cf: { cacheTtl: 60 } });
        if (!res.ok) throw new Error('iCloud antwortet mit ' + res.status);
        return res.text();
      }));
      return new Response(texts.join('\r\n'), {
        status: 200,
        headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    } catch (err) {
      return new Response('Fehler beim Abrufen: ' + err.message, { status: 502, headers: cors });
    }
  },
};

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
