// Der kleine Server von Quitt: Namen, Benachrichtigungen, Feedback, Fehler und Dev Screen.
// Die Daten von Klaus€ und Sp\it bleiben in Firebase. Gruppencodes kommen hier nie an, nur ihr Fingerabdruck.
import { gueltigesZiel, senden, zuB64 } from './push.js';

const APP = ['https://rvmn-dev.github.io', 'http://localhost:8765'];
const kors = (r) => {
  const o = r.headers.get('origin') || '';
  return { 'access-control-allow-origin': APP.includes(o) ? o : APP[0], 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400', vary: 'origin' };
};
let K = {};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...K } });
const fehler = (status, was = 'fehler') => json({ fehler: was }, status);
const te = new TextEncoder();
const hash = async (t) => zuB64(await crypto.subtle.digest('SHA-256', te.encode(t)));
const text = (x, max) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const H = /^[A-Za-z0-9_-]{20,64}$/;
const geld = (c) => (Math.round(+c || 0) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const tag = (d) => (/^\d{4}-\d\d-\d\d$/.test(d || '') ? `${+d.slice(8)}.${+d.slice(5, 7)}.` : '');
const gross = (n) => text(n, 30).replace(/\s+/g, ' ').replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

async function gleich(a, b) {
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
async function unterschrift(t, env) {
  const k = await crypto.subtle.importKey('raw', te.encode(env.DEV_PASSWORT + env.PUSH_GEHEIM), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return zuB64(await crypto.subtle.sign('HMAC', k, te.encode(t)));
}
async function istDev(r, env) {
  const [bis, u] = (r.headers.get('authorization') || '').replace(/^Bearer /, '').split('.');
  return !!u && +bis > Date.now() && gleich(u, await unterschrift('dev' + bis, env));
}
// Zählt je Stunde mit. false = Grenze erreicht
async function darf(env, name, max) {
  const st = Math.floor(Date.now() / 36e5);
  const z = await env.DB.prepare('INSERT INTO zaehler (name, stunde, n) VALUES (?, ?, 1) ON CONFLICT (name, stunde) DO UPDATE SET n = n + 1 RETURNING n').bind(name, st).first();
  return z.n <= max;
}

/* ---------- Nachrichten ---------- */
const EMOJI = [[/pizza/i, '🍕'], [/döner|doener|kebab/i, '🥙'], [/burger/i, '🍔'], [/sushi/i, '🍣'], [/kino|film/i, '🎬'], [/uber|taxi|miles|bolt|sixt|share|auto|benzin|tank/i, '🚗'], [/bahn|bvg|zug|ticket/i, '🚆'], [/späti|spaeti|bier|wein|schnaps|vodka|getränk|drinks?/i, '🍻'], [/einkauf|rewe|edeka|lidl|aldi|netto|penny|kaufland/i, '🛒'], [/essen|restaurant|imbiss|mc ?donald|kfc|frühstück/i, '🍽️'], [/kaffee|café|cafe/i, '☕'], [/geburtstag|geschenk/i, '🎁'], [/hotel|airbnb|urlaub|trip|reise/i, '🏕️'], [/kohle|grill/i, '🔥']];
const emo = (t) => (EMOJI.find(([r]) => r.test(t || '')) || [0, '🧾'])[1];
const anteil = (a, wer) => {
  if (!a || !wer) return null;
  const k = Object.keys(a).find((n) => n.toLowerCase() === wer.toLowerCase());
  return k == null ? null : a[k];
};
// art + daten -> Titel und Text für eine Person (fuer = ihr Name). von = wer es gemacht hat.
export function nachricht(art, d, fuer, von) {
  d = d || {};
  const mein = anteil(d.a, fuer), alt = anteil(d.alt, fuer), du = (n) => fuer && n && n.toLowerCase() === fuer.toLowerCase();
  switch (art) {
    case 'k-neu': return { t: '🍻 Neuer Klause-Abend', x: `${von} hat den Abend vom ${tag(d.d)} gespeichert. ` + (mein != null ? `Du warst dabei: ${geld(mein)} 💶` : `${d.n || 0} Leute, ${geld(d.b)} Rechnung.`), z: { b: 'k', id: d.id } };
    case 'k-edit': return { t: '✏️ Abend geändert', x: `${von} hat den Abend vom ${tag(d.d)} bearbeitet.` + (mein != null ? ` Dein Anteil: ${geld(mein)}` + (alt != null && alt !== mein ? ` (vorher ${geld(alt)})` : '') : ''), z: { b: 'k', id: d.id } };
    case 'k-del': return { t: '🗑️ Abend gelöscht', x: `${von} hat den Abend vom ${tag(d.d)} gelöscht.`, z: { b: 'k' } };
    case 's-neu': return { t: `${emo(d.t)} Neue Ausgabe in Sp\\it`, x: `${von} hat „${text(d.t, 40)}“ eingetragen: ${geld(d.b)}` + (mein ? ` · dein Anteil ${geld(mein)}` : ''), z: { b: 's', id: d.id } };
    case 's-edit': return { t: '✏️ Buchung geändert', x: `${von} hat „${text(d.t, 40)}“ bearbeitet: ${geld(d.b)}` + (mein ? ` · dein Anteil ${geld(mein)}` : ''), z: { b: 's', id: d.id } };
    case 's-del': return { t: '🗑️ Buchung gelöscht', x: `${von} hat „${text(d.t, 40)}“ (${geld(d.b)}) gelöscht.`, z: { b: 's' } };
    case 's-pay': return du(d.an) ? { t: '💸 Geld für dich', x: `${text(d.von, 30) || von} hat dir ${geld(d.b)} überwiesen ✅`, z: { b: 's', id: d.id } } : { t: '💸 Überweisung', x: `${text(d.von, 30) || von} hat ${text(d.an, 30)} ${geld(d.b)} überwiesen.`, z: { b: 's', id: d.id } };
    case 's-klause': return { t: '🍺➡️💳 Klause in Sp\\it', x: `${von} hat den Klause-Abend vom ${tag(d.d)} in Sp\\it eingetragen (${d.n || 0} ${d.n === 1 ? 'Buchung' : 'Buchungen'}).` + (mein ? ` Dein Anteil: ${geld(mein)}` : ''), z: { b: 's' } };
    case 'test': return { t: '🔔 Test von Quitt', x: 'Wenn du das liest, kommen die Benachrichtigungen an. 👍', z: {} };
    case 'feedback': return { t: '💬 Feedback von ' + von, x: text(d.t, 300), z: { dev: 1 } };
    default: return null;
  }
}
// Beispiele für den Dev Screen, damit jede Nachricht einmal ausprobiert werden kann
export const BEISPIELE = {
  'k-neu': { d: '2026-12-23', n: 4, b: 6200, a: { '*': 1400 } },
  'k-edit': { d: '2026-12-23', a: { '*': 1350 }, alt: { '*': 1400 } },
  'k-del': { d: '2026-12-23' },
  's-neu': { t: 'Pizza', b: 2400, a: { '*': 600 } },
  's-edit': { t: 'Pizza', b: 2800, a: { '*': 700 } },
  's-del': { t: 'Pizza', b: 2400 },
  's-pay': { von: 'Marius', an: '*', b: 1000 },
  's-klause': { d: '2026-12-23', n: 3, a: { '*': 1400 } },
  test: {},
};
const beispiel = (art, fuer) => JSON.parse(JSON.stringify(BEISPIELE[art]).replaceAll('"*"', JSON.stringify(fuer || 'Du')));

// Schickt an die Handys: die ersten sofort, den Rest holt die Minuten-Wache. -> Anzahl Handys
const SOFORT = 6;
async function verteilen(env, ctx, liste) {
  if (!liste.length) return 0;
  const jetzt = Date.now();
  const ids = (await env.DB.batch(liste.map(([n, m]) => env.DB.prepare('INSERT INTO post (nutzer, nachricht, zeit) VALUES (?, ?, ?) RETURNING id').bind(n, JSON.stringify(m), jetzt)))).map((x) => x.results[0].id);
  const los = abschicken(env, ids.slice(0, SOFORT));
  if (ctx) ctx.waitUntil(los); else await los;
  return liste.length;
}
async function abschicken(env, ids) {
  if (!ids.length) return;
  const { results: l } = await env.DB.prepare(`SELECT p.id, p.nachricht, p.versuche, a.nutzer, a.endpoint, a.p256dh, a.auth FROM post p LEFT JOIN abo a ON a.nutzer = p.nutzer WHERE p.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  for (const p of l) {
    if (!p.endpoint) { await env.DB.prepare('DELETE FROM post WHERE id = ?').bind(p.id).run(); continue; }
    let s = 0;
    try { s = await senden(p, JSON.parse(p.nachricht), env); } catch { s = 0; }
    if (s >= 200 && s < 300) await env.DB.prepare('DELETE FROM post WHERE id = ?').bind(p.id).run();
    else if (s === 404 || s === 410) await env.DB.batch([env.DB.prepare('DELETE FROM abo WHERE nutzer = ?').bind(p.nutzer), env.DB.prepare('DELETE FROM post WHERE nutzer = ?').bind(p.nutzer)]);
    else if (p.versuche >= 4) await env.DB.prepare('DELETE FROM post WHERE id = ?').bind(p.id).run();
    else await env.DB.prepare('UPDATE post SET versuche = versuche + 1 WHERE id = ?').bind(p.id).run();
  }
}
export async function wache(env) {
  const { results: l } = await env.DB.prepare('SELECT id FROM post WHERE zeit < ? ORDER BY id LIMIT 8').bind(Date.now() - 5000).all();
  await abschicken(env, l.map((x) => x.id));
  await env.DB.prepare('DELETE FROM zaehler WHERE stunde < ?').bind(Math.floor(Date.now() / 36e5) - 48).run();
}
const wer = (env, id) => env.DB.prepare('SELECT * FROM nutzer WHERE id = ?').bind(id).first();
const packen = (m, d) => ({ t: m.t, x: m.x, z: m.z, k: d });

/* ---------- Wege der App ---------- */
// Meldet sich beim Öffnen: Name, Gerät, Gruppen und (wenn erlaubt) das Push-Abo
async function hallo(r, env) {
  const b = await r.json();
  if (!ID.test(b.id || '')) return fehler(400);
  if (!(await darf(env, 'hallo:' + b.id, 60))) return fehler(429);
  const alt = await wer(env, b.id), jetzt = Date.now();
  const name = alt ? alt.name : gross(b.name);
  if (!name) return fehler(400, 'name');
  const g = (Array.isArray(b.g) ? b.g : []).filter((x) => (x.t === 'k' || x.t === 's') && H.test(x.h || '')).slice(0, 2);
  const s = [
    alt ? env.DB.prepare('UPDATE nutzer SET geraet = ?, version = ?, zuletzt = ?, offen = offen + ? WHERE id = ?').bind(text(b.geraet, 40), text(b.version, 20), jetzt, b.neu ? 1 : 0, b.id)
      : env.DB.prepare('INSERT INTO nutzer (id, name, geraet, version, seit, zuletzt) VALUES (?, ?, ?, ?, ?, ?)').bind(b.id, name, text(b.geraet, 40), text(b.version, 20), jetzt, jetzt),
    env.DB.prepare('DELETE FROM gruppe WHERE nutzer = ?').bind(b.id),
    ...g.map((x) => env.DB.prepare('INSERT INTO gruppe (nutzer, art, h) VALUES (?, ?, ?)').bind(b.id, x.t, x.h)),
  ];
  const p = b.push;
  if (p === false) s.push(env.DB.prepare('DELETE FROM abo WHERE nutzer = ?').bind(b.id));
  else if (p && gueltigesZiel(p.endpoint) && typeof p.keys?.p256dh === 'string' && typeof p.keys?.auth === 'string') {
    s.push(env.DB.prepare('DELETE FROM abo WHERE endpoint = ? AND nutzer <> ?').bind(p.endpoint, b.id));
    s.push(env.DB.prepare('INSERT INTO abo (nutzer, endpoint, p256dh, auth, seit) VALUES (?, ?, ?, ?, ?) ON CONFLICT (nutzer) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth').bind(b.id, p.endpoint, text(p.keys.p256dh, 200), text(p.keys.auth, 60), jetzt));
  }
  await env.DB.batch(s);
  return json({ name });
}
// Etwas ist passiert -> alle anderen Handys der Gruppe bekommen Bescheid
async function melden(r, env, ctx) {
  const b = await r.json();
  if (!ID.test(b.id || '') || !/^[ks]-[a-z]+$/.test(b.art || '') || b.art[0] !== b.g?.t || !H.test(b.g?.h || '')) return fehler(400);
  const von = await env.DB.prepare('SELECT n.name FROM nutzer n JOIN gruppe g ON g.nutzer = n.id WHERE n.id = ? AND g.art = ? AND g.h = ?').bind(b.id, b.g.t, b.g.h).first();
  if (!von) return fehler(403);
  if (!(await darf(env, 'melden:' + b.id, 40))) return fehler(429);
  if (!nachricht(b.art, b.d, '', von.name)) return fehler(400);
  const { results: l } = await env.DB.prepare('SELECT n.id, n.name FROM gruppe g JOIN nutzer n ON n.id = g.nutzer JOIN abo a ON a.nutzer = n.id WHERE g.art = ? AND g.h = ? AND n.id <> ?').bind(b.g.t, b.g.h, b.id).all();
  const n = await verteilen(env, ctx, l.map((x) => [x.id, packen(nachricht(b.art, b.d, x.name, von.name), b.art + ':' + (b.d?.id || Date.now()))]));
  return json({ ok: 1, an: n });
}
async function feedback(r, env, ctx) {
  const b = await r.json(), t = text(b.text, 1000);
  if (!ID.test(b.id || '') || !t) return fehler(400);
  if (!(await darf(env, 'feedback:' + b.id, 10))) return fehler(429);
  const n = await wer(env, b.id);
  await env.DB.prepare('INSERT INTO feedback (nutzer, name, text, zeit) VALUES (?, ?, ?, ?)').bind(b.id, n?.name || '?', t, Date.now()).run();
  const { results: d } = await env.DB.prepare('SELECT n.id FROM nutzer n JOIN abo a ON a.nutzer = n.id WHERE n.dev = 1').all();
  await verteilen(env, ctx, d.map((x) => [x.id, packen(nachricht('feedback', { t }, '', n?.name || 'jemandem'), 'feedback:' + Date.now())]));
  return json({ ok: 1 });
}
async function fehlerMelden(r, env) {
  const b = await r.json(), t = text(b.text, 1500);
  if (!t) return fehler(400);
  if (!(await darf(env, 'fehler', 120)) || (ID.test(b.id || '') && !(await darf(env, 'fehler:' + b.id, 20)))) return fehler(429);
  const n = ID.test(b.id || '') ? await wer(env, b.id) : null;
  await env.DB.prepare('INSERT INTO fehler (nutzer, name, text, version, zeit) VALUES (?, ?, ?, ?, ?)').bind(n?.id || null, n?.name || null, t, text(b.version, 20), Date.now()).run();
  await env.DB.prepare('DELETE FROM fehler WHERE id NOT IN (SELECT id FROM fehler ORDER BY id DESC LIMIT 200)').run();
  return json({ ok: 1 });
}

/* ---------- Dev Screen ---------- */
async function dev(weg, r, env, ctx) {
  if (weg === 'login') {
    if (!(await darf(env, 'login', 10))) return fehler(429);
    const b = await r.json();
    if (typeof b.p !== 'string' || !(await gleich(b.p, env.DEV_PASSWORT))) return fehler(401);
    if (ID.test(b.id || '')) await env.DB.prepare('UPDATE nutzer SET dev = 1 WHERE id = ?').bind(b.id).run();
    const bis = Date.now() + 1825 * 864e5;
    return json({ token: `${bis}.${await unterschrift('dev' + bis, env)}` });
  }
  if (!(await istDev(r, env))) return fehler(401);
  if (weg === 'stand') {
    const q = await r.json().catch(() => ({}));
    const ich = ID.test(q.id || '') ? await wer(env, q.id) : null;
    const vorschau = Object.fromEntries(Object.keys(BEISPIELE).map((a) => { const m = nachricht(a, beispiel(a, ich?.name || 'Ramon'), ich?.name || 'Ramon', 'Ramon'); return [a, { t: m.t, x: m.x }]; }));
    const [n, g, f, e] = await env.DB.batch([
      env.DB.prepare('SELECT n.id, n.name, n.geraet, n.version, n.seit, n.zuletzt, n.offen, n.dev, (a.nutzer IS NOT NULL) AS push FROM nutzer n LEFT JOIN abo a ON a.nutzer = n.id ORDER BY n.zuletzt DESC'),
      env.DB.prepare('SELECT nutzer, art FROM gruppe'),
      env.DB.prepare('SELECT id, name, text, zeit, ok FROM feedback ORDER BY id DESC LIMIT 100'),
      env.DB.prepare('SELECT id, name, text, version, zeit FROM fehler ORDER BY id DESC LIMIT 100'),
    ]);
    const ber = {};
    g.results.forEach((x) => (ber[x.nutzer] = (ber[x.nutzer] || '') + x.art));
    return json({ nutzer: n.results.map((x) => ({ ...x, push: !!x.push, dev: !!x.dev, b: ber[x.id] || '' })), feedback: f.results.map((x) => ({ ...x, ok: !!x.ok })), fehler: e.results, arten: Object.keys(BEISPIELE), vorschau });
  }
  const b = await r.json();
  if (weg === 'test') {
    if (!BEISPIELE[b.art]) return fehler(400);
    const q = b.an === 'alle' ? env.DB.prepare('SELECT n.id, n.name FROM nutzer n JOIN abo a ON a.nutzer = n.id')
      : env.DB.prepare('SELECT n.id, n.name FROM nutzer n JOIN abo a ON a.nutzer = n.id WHERE n.id = ?').bind(text(b.an, 64));
    const { results: l } = await q.all();
    if (!l.length) return fehler(410, 'kein Abo');
    const n = await verteilen(env, ctx, l.map((x) => [x.id, packen(nachricht(b.art, beispiel(b.art, x.name), x.name, 'Ramon'), 'test:' + Date.now())]));
    return json({ ok: 1, an: n });
  }
  if (weg === 'name') {
    const name = gross(b.name);
    if (!ID.test(b.id || '') || !name) return fehler(400);
    await env.DB.prepare('UPDATE nutzer SET name = ? WHERE id = ?').bind(name, b.id).run();
    return json({ ok: 1, name });
  }
  if (weg === 'entfernen') { await env.DB.batch(['abo', 'gruppe', 'post'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE nutzer = ?`).bind(text(b.id, 64))).concat(env.DB.prepare('DELETE FROM nutzer WHERE id = ?').bind(text(b.id, 64)))); return json({ ok: 1 }); }
  if (weg === 'feedback') { await env.DB.prepare('UPDATE feedback SET ok = ? WHERE id = ?').bind(b.ok ? 1 : 0, +b.id || 0).run(); return json({ ok: 1 }); }
  if (weg === 'fehlerleeren') { await env.DB.prepare('DELETE FROM fehler').run(); return json({ ok: 1 }); }
  return fehler(404);
}

export default {
  async fetch(r, env, ctx) {
    K = kors(r);
    if (r.method === 'OPTIONS') return new Response(null, { status: 204, headers: K });
    const u = new URL(r.url);
    const [, a, b, c] = u.pathname.split('/');
    if (a !== 'api') return fehler(404);
    try {
      if (b === 'schluessel') return json({ k: env.PUSH_OEFFENTLICH });
      if (r.method !== 'POST') return fehler(405);
      if (+(r.headers.get('content-length') || 0) > 20000) return fehler(413);
      if (b === 'hallo') return await hallo(r, env);
      if (b === 'melden') return await melden(r, env, ctx);
      if (b === 'feedback') return await feedback(r, env, ctx);
      if (b === 'fehler') return await fehlerMelden(r, env);
      if (b === 'dev') return await dev(c, r, env, ctx);
      return fehler(404);
    } catch (e) {
      console.error(u.pathname, e?.message);
      return fehler(500);
    }
  },
  async scheduled(e, env, ctx) { ctx.waitUntil(wache(env)); },
};
