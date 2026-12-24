// Web-Push ohne fremde Bibliothek: Verschlüsselung nach RFC 8291 (aes128gcm), Absender nach RFC 8292 (VAPID)
const te = new TextEncoder();
export const zuB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const vonB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const kette = (...t) => {
  const r = new Uint8Array(t.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of t) { r.set(x, o); o += x.length; }
  return r;
};

// Nur an die Push-Dienste der Handyhersteller senden, nie an eine beliebige Adresse
const DIENSTE = [/^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export function gueltigesZiel(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && endpoint.length < 1000 && DIENSTE.some((d) => d.test(u.hostname));
  } catch { return false; }
}

async function hkdf(salz, material, info, laenge) {
  const k = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salz, info }, k, laenge * 8));
}

export async function verschluesseln(p256dh, auth, text) {
  const handy = vonB64(p256dh);
  const eigen = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const eigenOeff = new Uint8Array(await crypto.subtle.exportKey('raw', eigen.publicKey));
  const handyKey = await crypto.subtle.importKey('raw', handy, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const geheim = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: handyKey }, eigen.privateKey, 256));
  const ikm = await hkdf(vonB64(auth), geheim, kette(te.encode('WebPush: info\0'), handy, eigenOeff), 32);
  const salz = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salz, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salz, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const inhalt = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, kette(te.encode(text), new Uint8Array([2]))));
  return kette(salz, new Uint8Array([0, 0, 16, 0, 65]), eigenOeff, inhalt);
}

export async function absender(endpoint, env, jetzt = Date.now()) {
  const teil = (o) => zuB64(te.encode(JSON.stringify(o)));
  const kopf = `${teil({ typ: 'JWT', alg: 'ES256' })}.${teil({ aud: new URL(endpoint).origin, exp: Math.floor(jetzt / 1000) + 12 * 3600, sub: env.PUSH_KONTAKT })}`;
  const roh = vonB64(env.PUSH_OEFFENTLICH);
  const k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: zuB64(roh.slice(1, 33)), y: zuB64(roh.slice(33, 65)), d: env.PUSH_GEHEIM }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const u = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, te.encode(kopf));
  return `vapid t=${kopf}.${zuB64(u)}, k=${env.PUSH_OEFFENTLICH}`;
}

// Antwort: Statuszahl des Push-Dienstes (201 = angenommen, 404/410 = Handy abgemeldet)
export async function senden(abo, nachricht, env, hole = fetch) {
  const a = await hole(abo.endpoint, {
    method: 'POST',
    headers: { authorization: await absender(abo.endpoint, env), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' },
    body: await verschluesseln(abo.p256dh, abo.auth, JSON.stringify(nachricht)),
    redirect: 'manual',
  });
  return a.status;
}
