// Web Push without a library: VAPID (RFC 8292) and message encryption (RFC 8291). Free, no Firebase account needed.
import { fromB64Url, toB64Url, randomBytes } from './crypto.js';
import { all, one, run, batch } from './db.js';
import { now } from './util.js';
import { KIND } from '../../public/kinds.js';

const enc = new TextEncoder(), EC = { name: 'ECDH', namedCurve: 'P-256' };
const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hmac = async (key, data) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data));
/** fixed = {keys, salt} only for the RFC test. */
export async function encrypt(text, p256dh, auth, fixed) {
  const ua = fromB64Url(p256dh), me = fixed?.keys ?? (await crypto.subtle.generateKey(EC, true, ['deriveBits'])), salt = fixed?.salt ?? randomBytes(16);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, EC, false, []) }, me.privateKey, 256));
  const ikm = await hmac(await hmac(fromB64Url(auth), shared), join(enc.encode('WebPush: info\0'), ua, mine, [1])), prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, enc.encode('Content-Encoding: aes128gcm\0\x01'))).slice(0, 16), iv = (await hmac(prk, enc.encode('Content-Encoding: nonce\0\x01'))).slice(0, 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), join(enc.encode(text), [2])));
  return join(salt, [0, 0, 16, 0], [65], mine, body);
}
/** The site's own key pair: made once, kept in the database, never shown or backed up. */
export async function vapid(db) {
  let r = await one(db, "SELECT v FROM settings WHERE k = 'vapid'");
  if (!r) {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    await run(db, "INSERT INTO settings (k, v) VALUES ('vapid', ?) ON CONFLICT DO NOTHING", JSON.stringify({ pub: toB64Url(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) }));
    r = await one(db, "SELECT v FROM settings WHERE k = 'vapid'");
  }
  return JSON.parse(r.v);
}
export async function vapidHeader(v, endpoint, contact) {
  const part = (o) => toB64Url(enc.encode(JSON.stringify(o))), head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: now() + 43200, sub: contact });
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `vapid t=${head}.${toB64Url(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head))))}, k=${v.pub}`;
}
/** Only the browsers' own push services, so nobody can make the server call other addresses. */
export const pushHost = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.port && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(x.hostname); } catch { return false; } };
/** Sends waiting alerts to phones. Called after each action and every 5 minutes. */
export async function flushPush(env, max = 15) {
  const db = env.DB;
  await run(db, 'UPDATE notes SET pushed = 1 WHERE pushed = 0 AND (seen = 1 OR created_at < ? OR user_id NOT IN (SELECT user_id FROM push_subs))', now() - 86400);
  const ids = await all(db, 'UPDATE notes SET pushed = 1 WHERE id IN (SELECT id FROM notes WHERE pushed = 0 ORDER BY id LIMIT ?) RETURNING id', max);
  if (!ids.length) return 0;
  const rows = await all(db, `SELECT n.kind, n.body, n.link, u.lang, p.* FROM notes n JOIN users u ON u.id = n.user_id JOIN push_subs p ON p.user_id = n.user_id WHERE n.id IN (${ids.map(() => '?')}) LIMIT 40`, ...ids.map((x) => x.id));
  const v = await vapid(db), wa = (await one(db, "SELECT v FROM settings WHERE k = 'support_whatsapp'"))?.v, dead = [];
  await Promise.all(rows.map(async (r) => {
    const en = r.lang === 'en', text = (KIND[r.kind]?.[en ? 1 : 0] ?? '') + r.body;
    try {
      const res = await (env.fetch ?? fetch)(r.endpoint, { method: 'POST', headers: { authorization: await vapidHeader(v, r.endpoint, 'https://wa.me/' + wa), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' }, body: await encrypt(JSON.stringify({ title: en ? 'Zahi Mandi' : 'زاہی منڈی', body: text.slice(0, 200), link: r.link }), r.p256dh, r.auth) });
      if (res.status === 404 || res.status === 410) dead.push(r.endpoint);
    } catch (e) { console.error('push', e?.message); }
  }));
  if (dead.length) await batch(db, dead.map((d) => ['DELETE FROM push_subs WHERE endpoint = ?', d]));
  return rows.length;
}
