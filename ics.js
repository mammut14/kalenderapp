/* Leitstern – kleiner ICS-Leser (iCalendar) für den iCloud-Kalender.
   Unterstützt: VEVENT mit DTSTART/DTEND/DURATION (Zeitzonen, UTC, ganztägig), RRULE (DAILY, WEEKLY,
   MONTHLY, YEARLY mit INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, BYMONTH, BYSETPOS), EXDATE,
   RECURRENCE-ID (geänderte Einzeltermine) und abgesagte Termine. */
'use strict';
const ICS = (() => {
  // ---------- Zeilen entfalten und zerlegen
  function lines(text) {
    return text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  }
  function parseLine(line) {
    const i = line.indexOf(':');
    if (i < 0) return null;
    const head = line.slice(0, i), value = line.slice(i + 1);
    const parts = head.split(';');
    const params = {};
    for (const p of parts.slice(1)) { const [k, v] = p.split('='); if (k) params[k.toUpperCase()] = (v || '').replace(/^"|"$/g, ''); }
    return { name: parts[0].toUpperCase(), params, value };
  }
  const unescape = v => v.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');

  // ---------- Zeitzonen: Wanduhrzeit in Zone -> UTC-Millisekunden
  const dtfCache = {};
  function tzOffsetMs(utcMs, tz) {
    let f = dtfCache[tz];
    if (!f) {
      try { f = dtfCache[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
      catch (e) { return null; }
    }
    const p = {};
    for (const x of f.formatToParts(new Date(utcMs))) p[x.type] = +x.value;
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utcMs;
  }
  // Windows-Namen, die manchmal statt IANA-Namen auftauchen
  const TZ_ALIAS = { 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'GMT Standard Time': 'Europe/London', 'Romance Standard Time': 'Europe/Paris' };
  function wallToUtc(c, tz) {
    if (!tz) return new Date(c.y, c.m - 1, c.d, c.h, c.mi, c.s).getTime(); // „floating“ = lokale Zeit
    tz = TZ_ALIAS[tz] || tz;
    const guess = Date.UTC(c.y, c.m - 1, c.d, c.h, c.mi, c.s);
    const o1 = tzOffsetMs(guess, tz);
    if (o1 === null) return new Date(c.y, c.m - 1, c.d, c.h, c.mi, c.s).getTime();
    const o2 = tzOffsetMs(guess - o1, tz);
    return guess - o2;
  }

  // ---------- Datumswerte
  function parseDT(value, params) {
    const v = value.trim();
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
    if (!m) return null;
    const c = { y: +m[1], m: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0) };
    const allDay = params.VALUE === 'DATE' || !m[4];
    if (allDay) return { c, allDay: true, utc: false, tz: null };
    if (m[7]) return { c, allDay: false, utc: true, tz: 'UTC' };
    return { c, allDay: false, utc: false, tz: params.TZID || null };
  }
  function dtToMs(dt) {
    if (dt.allDay) return new Date(dt.c.y, dt.c.m - 1, dt.c.d).getTime();
    if (dt.utc) return Date.UTC(dt.c.y, dt.c.m - 1, dt.c.d, dt.c.h, dt.c.mi, dt.c.s);
    return wallToUtc(dt.c, dt.tz);
  }
  function parseDuration(v) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
    if (!m) return 0;
    const ms = ((+m[2] || 0) * 7 * 864e5) + ((+m[3] || 0) * 864e5) + ((+m[4] || 0) * 36e5) + ((+m[5] || 0) * 6e4) + ((+m[6] || 0) * 1e3);
    return m[1] === '-' ? -ms : ms;
  }

  // ---------- Kalender lesen
  function parse(text) {
    const events = [];
    const calendars = [];   // je zusammengeführtem Kalender: { name }
    let cur = null, depth = 0, cal = -1;
    for (const raw of lines(text)) {
      if (!raw) continue;
      if (raw === 'BEGIN:VCALENDAR') { cal++; calendars[cal] = { name: '' }; continue; }
      if (raw === 'BEGIN:VEVENT') { cur = { exdates: [], rdates: [], cal: Math.max(0, cal) }; depth = 0; continue; }
      if (!cur) {
        if (cal >= 0 && raw.startsWith('X-WR-CALNAME')) { const l = parseLine(raw); if (l) calendars[cal].name = unescape(l.value); }
        continue;
      }
      if (raw.startsWith('BEGIN:')) { depth++; continue; } // z. B. VALARM überspringen
      if (raw.startsWith('END:') && depth > 0) { depth--; continue; }
      if (raw === 'END:VEVENT') { if (cur.start) events.push(cur); cur = null; continue; }
      if (depth > 0) continue;
      const l = parseLine(raw);
      if (!l) continue;
      switch (l.name) {
        case 'UID': cur.uid = l.value; break;
        case 'SUMMARY': cur.title = unescape(l.value); break;
        case 'DESCRIPTION': cur.notes = unescape(l.value); break;
        case 'LOCATION': cur.location = unescape(l.value); break;
        case 'STATUS': cur.status = l.value.toUpperCase(); break;
        case 'DTSTART': cur.start = parseDT(l.value, l.params); break;
        case 'DTEND': cur.end = parseDT(l.value, l.params); break;
        case 'DURATION': cur.duration = parseDuration(l.value); break;
        case 'RRULE': cur.rrule = Object.fromEntries(l.value.split(';').map(x => x.split('=')).map(([k, v]) => [k.toUpperCase(), v])); break;
        case 'EXDATE': for (const v of l.value.split(',')) { const d = parseDT(v, l.params); if (d) cur.exdates.push(d); } break;
        case 'RDATE': for (const v of l.value.split(',')) { const d = parseDT(v, l.params); if (d) cur.rdates.push(d); } break;
        case 'RECURRENCE-ID': cur.recurrenceId = parseDT(l.value, l.params); break;
      }
    }
    events.calendars = calendars;
    return events;
  }

  // ---------- Kalender-Arithmetik auf Wanduhr-Komponenten
  const DOW = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dow = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  function addDaysC(c, n) { const t = new Date(Date.UTC(c.y, c.m - 1, c.d + n)); return { ...c, y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; }
  const key = c => c.y * 10000 + c.m * 100 + c.d;

  // Liefert die Starttermine (als Wanduhr-Komponenten) einer Serie bis zur Grenze
  function occurrences(ev, limitKey, maxCount = 5000) {
    const r = ev.rrule, s = ev.start.c;
    if (!r) return [s];
    const freq = r.FREQ, interval = Math.max(1, +(r.INTERVAL || 1));
    const count = r.COUNT ? +r.COUNT : Infinity;
    let untilMs = Infinity;
    if (r.UNTIL) { const u = parseDT(r.UNTIL, {}); if (u) untilMs = u.allDay ? new Date(u.c.y, u.c.m - 1, u.c.d, 23, 59, 59).getTime() : dtToMs(u.utc ? u : { ...u, tz: ev.start.tz }); }
    const byday = r.BYDAY ? r.BYDAY.split(',').map(x => { const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(x); return m ? { n: m[1] ? +m[1] : 0, wd: DOW[m[2]] } : null; }).filter(Boolean) : null;
    const bymonthday = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
    const bymonth = r.BYMONTH ? r.BYMONTH.split(',').map(Number) : null;
    const bysetpos = r.BYSETPOS ? r.BYSETPOS.split(',').map(Number) : null;
    const out = [];
    let n = 0;
    const startKey = key(s);
    const push = c => {
      if (key(c) < startKey) return true;
      const ms = dtToMs({ ...ev.start, c });
      if (ms > untilMs || n >= count) return false;
      n++; out.push(c);
      return n < maxCount;
    };
    const withSetPos = list => {
      list.sort((a, b) => key(a) - key(b));
      if (!bysetpos) return list;
      return bysetpos.map(p => list[p > 0 ? p - 1 : list.length + p]).filter(Boolean);
    };
    // Tage eines Monats nach BYDAY (mit Ordnungszahl) / BYMONTHDAY
    const monthDays = (y, m) => {
      const res = [];
      const dim = daysIn(y, m);
      if (byday) {
        for (const b of byday) {
          const all = [];
          for (let d = 1; d <= dim; d++) if (dow(y, m, d) === b.wd) all.push(d);
          if (b.n === 0) all.forEach(d => res.push(d));
          else { const d = b.n > 0 ? all[b.n - 1] : all[all.length + b.n]; if (d) res.push(d); }
        }
        if (bymonthday) return res.filter(d => bymonthday.some(x => (x > 0 ? x : dim + x + 1) === d));
        return res;
      }
      const mds = bymonthday || [s.d];
      for (const x of mds) { const d = x > 0 ? x : dim + x + 1; if (d >= 1 && d <= dim) res.push(d); }
      return res;
    };

    if (freq === 'DAILY') {
      for (let c = s; key(c) <= limitKey; c = addDaysC(c, interval)) {
        if (bymonth && !bymonth.includes(c.m)) continue;
        if (byday && !byday.some(b => b.wd === dow(c.y, c.m, c.d))) continue;
        if (!push(c)) break;
      }
    } else if (freq === 'WEEKLY') {
      const days = byday ? byday.map(b => b.wd) : [dow(s.y, s.m, s.d)];
      // Wochenanfang (Montag, wie WKST=MO) der Startwoche
      const sw = addDaysC(s, -((dow(s.y, s.m, s.d) + 6) % 7));
      outer: for (let w = sw; key(w) <= limitKey; w = addDaysC(w, 7 * interval)) {
        const list = [];
        for (let i = 0; i < 7; i++) { const c = addDaysC(w, i); if (days.includes(dow(c.y, c.m, c.d))) list.push({ ...c, h: s.h, mi: s.mi, s: s.s }); }
        for (const c of withSetPos(list)) { if (key(c) > limitKey) break outer; if (!push(c)) break outer; }
      }
    } else if (freq === 'MONTHLY') {
      outer: for (let y = s.y, m = s.m; y * 100 + m <= Math.floor(limitKey / 100); m += interval) {
        while (m > 12) { m -= 12; y++; }
        if (bymonth && !bymonth.includes(m)) continue;
        const list = monthDays(y, m).map(d => ({ ...s, y, m, d }));
        for (const c of withSetPos(list)) { if (key(c) > limitKey) break outer; if (!push(c)) break outer; }
      }
    } else if (freq === 'YEARLY') {
      const months = bymonth || [s.m];
      outer: for (let y = s.y; y * 10000 <= limitKey; y += interval) {
        const list = [];
        for (const m of months) {
          if (byday || bymonthday) monthDays(y, m).forEach(d => list.push({ ...s, y, m, d }));
          else if (s.d <= daysIn(y, m)) list.push({ ...s, y, m, d: s.d });
        }
        for (const c of withSetPos(list)) { if (key(c) > limitKey) break outer; if (!push(c)) break outer; }
      }
    } else {
      return [s];
    }
    return out;
  }

  // ---------- Termine im Zeitraum als einzelne Instanzen
  function expand(events, fromMs, toMs) {
    const limit = new Date(toMs);
    const limitKey = limit.getFullYear() * 10000 + (limit.getMonth() + 1) * 100 + limit.getDate() + 1;
    // Geänderte Einzeltermine (RECURRENCE-ID) nach UID sammeln
    const overrides = {};
    for (const e of events) if (e.recurrenceId) (overrides[e.uid] = overrides[e.uid] || {})[dtToMs(e.recurrenceId.allDay ? e.recurrenceId : { ...e.recurrenceId, tz: e.recurrenceId.tz })] = e;
    const out = [];
    const make = (e, startMs, idx) => {
      const allDay = e.start.allDay;
      let dur;
      if (e.end) dur = dtToMs(e.end) - dtToMs(e.start);
      else if (e.duration) dur = e.duration;
      else dur = allDay ? 864e5 : 0;
      if (dur < 0) dur = 0;
      let endMs = startMs + dur;
      if (allDay && e.end) {
        // ganztägig: Ende = Starttag + Anzahl Tage (DST-sicher über Kalendertage)
        const days = Math.round(dur / 864e5) || 1;
        const sd = new Date(startMs); endMs = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate() + days).getTime();
      }
      if (endMs <= fromMs || startMs >= toMs) return;
      if (e.status === 'CANCELLED') return;
      out.push({ id: 'ext:' + (e.cal || 0) + ':' + (e.uid || 'x') + ':' + startMs, uid: e.uid, cal: e.cal || 0, title: e.title || '(Ohne Titel)', notes: e.notes || '', location: e.location || '', startMs, endMs, allDay, recurring: !!e.rrule || !!e.recurrenceId });
    };
    for (const e of events) {
      if (e.recurrenceId) continue; // werden über overrides eingefügt
      const ex = new Set(e.exdates.map(d => dtToMs(d.allDay ? d : { ...d, tz: d.tz || e.start.tz })));
      const starts = occurrences(e, limitKey).map(c => dtToMs({ ...e.start, c }));
      for (const r of e.rdates) starts.push(dtToMs(r.allDay ? r : { ...r, tz: r.tz || e.start.tz }));
      const ov = overrides[e.uid] || {};
      starts.forEach((ms, i) => {
        if (ex.has(ms)) return;
        if (ov[ms]) { const o = ov[ms]; delete ov[ms]; make(o, dtToMs(o.start), i); return; }
        make(e, ms, i);
      });
    }
    // Übrig gebliebene Einzeländerungen (z. B. Serie selbst fehlt)
    for (const uid in overrides) for (const ms in overrides[uid]) { const o = overrides[uid][ms]; make(o, dtToMs(o.start), 0); }
    return out.sort((a, b) => a.startMs - b.startMs);
  }

  return { parse, expand };
})();
