import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './d1.mjs';
import { handle, cleanup } from '../src/api.js';
import worker from '../src/worker.js';
import { encrypt, vapid, vapidHeader, flushPush, pushHost } from '../src/lib/push.js';
import { fromB64Url, toB64Url } from '../src/lib/crypto.js';
const db = openDb(), sms = [], pushes = [], bucket = new Map();
const env = { DB: db, PASSWORD_ITERATIONS: 10000, ADMIN_SETUP_KEY: 'test-setup-key-123456' }, PW = 'kisan-2026';
const api = async (method, path, { t, b, ip } = {}) => { const r = await handle(new Request('https://x/api' + path, { method, body: b && JSON.stringify(b), headers: { ...(t && { authorization: 'Bearer ' + t }), 'cf-connecting-ip': ip ?? 'ip' + Math.random() } }), env); return { s: r.status, ...(r.headers.get('content-type')?.includes('json') ? await r.json() : { raw: r }) }; };
const U = {}; let n = 0;
const join = async (roles, city_id = 1) => { const r = await api('POST', '/register', { b: { name: 'T' + ++n + 'x', phone: '0301000' + (1000 + n), password: PW, city_id, roles } }); assert.equal(r.s, 200); return r.token; };
const id = async (t) => (await api('GET', '/boot', { t })).me.id, set = (b) => api('POST', '/admin/settings', { t: U.admin, b });
const list = async (t, o = {}) => (await api('POST', '/listings', { t, b: { item_id: 1, city_id: 1, qty: 100, unit: 'maund', price: 3000, delivery: 'pickup', ...o } })).id;
before(async () => {
  U.admin = (await api('POST', '/setup', { b: { key: env.ADMIN_SETUP_KEY, name: 'Admin', phone: '03009999999', password: PW, city_id: 1 } })).token;
  db.raw.exec("UPDATE settings SET v = '0' WHERE k IN ('admin_2step','approve_listings','approve_vehicles')");
  U.farmer = await join(['farmer']); U.buyer = await join(['buyer']); U.arhti = await join(['arhti']);
});
test('push encryption gives the exact RFC 8291 example', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', raw = fromB64Url(pub), P = { name: 'ECDH', namedCurve: 'P-256' };
  const privateKey = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: toB64Url(raw.slice(1, 33)), y: toB64Url(raw.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, P, false, ['deriveBits']);
  const out = await encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { keys: { privateKey, publicKey: await crypto.subtle.importKey('raw', raw, P, true, []) }, salt: fromB64Url('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(toB64Url(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('site key signature is valid and stays private', async () => {
  const v = await vapid(db), h = await vapidHeader(v, 'https://fcm.googleapis.com/fcm/send/x', 'https://wa.me/1'), [a, b, s] = h.slice(8).split(',')[0].split('.');
  const key = await crypto.subtle.importKey('raw', fromB64Url(v.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromB64Url(s), new TextEncoder().encode(a + '.' + b)));
  assert.equal(JSON.parse(atob(b.replace(/-/g, '+').replace(/_/g, '/'))).aud, 'https://fcm.googleapis.com');
  assert.ok(!JSON.stringify([await api('GET', '/boot', { t: U.admin }), await api('GET', '/admin/settings', { t: U.admin }), await api('GET', '/admin/backup', { t: U.admin })]).includes(v.jwk.d));
});
test('alerts reach the phone once, dead phones are forgotten, other addresses are refused', async () => {
  for (const bad of ['http://fcm.googleapis.com/x-long-enough', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.example/xxxx', 'https://127.0.0.1/aaaaaaaaaaaaaa']) assert.ok(!pushHost(bad), bad);
  const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: toB64Url(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))), auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal((await api('POST', '/push', { t: U.farmer, b: { ...sub, endpoint: 'https://evil.example/aaaaaaaaaaaa' } })).s, 400);
  assert.equal((await api('POST', '/push', { t: U.farmer, b: sub })).s, 200);
  let code = 201; env.fetch = async (u, i) => { pushes.push([u, i]); return new Response('', { status: code }); };
  const l = await list(U.farmer); await api('POST', '/threads', { t: U.buyer, b: { kind: 'listing', target_id: l, body: 'salam' } });
  assert.equal(await flushPush(env), 1); assert.equal(await flushPush(env), 0); assert.equal(pushes.length, 1); assert.equal(pushes[0][1].headers['content-encoding'], 'aes128gcm');
  code = 410; await api('POST', '/admin/announce', { t: U.admin, b: { body: 'Aaj mandi band hai' } }); await flushPush(env);
  assert.equal(db.raw.prepare('SELECT count(*) n FROM push_subs').get().n, 0); assert.equal(db.raw.prepare('SELECT count(*) n FROM notes WHERE pushed = 0').get().n, 0); delete env.fetch;
});
test('SMS code: off without a provider, then verify and reset; wrong tries stop', async () => {
  assert.equal((await api('POST', '/otp/send', { t: U.buyer })).error, 'no_sms');
  await set({ otp_on: 1 }); assert.equal((await api('POST', '/otp/send', { t: U.buyer })).error, 'no_sms');
  env.SMS_URL = 'https://sms.example/?k={key}&to={to}&m={text}'; env.SMS_KEY = 'a b'; env.fetch = async (u) => { sms.push(new URL(u)); return new Response('ok'); };
  assert.equal((await api('GET', '/boot')).settings.otp, true);
  await api('POST', '/otp/send', { t: U.buyer });
  assert.equal(sms[0].searchParams.get('to'), '923010001002'); assert.equal(sms[0].searchParams.get('k'), 'a b');
  const code = () => sms.at(-1).searchParams.get('m').match(/\d{6}/)[0];
  assert.equal((await api('POST', '/otp/verify', { t: U.buyer, b: { code: '000000' === code() ? '1' : '000000' } })).error, 'wrong_code');
  assert.equal((await api('POST', '/otp/verify', { t: U.buyer, b: { code: code() } })).s, 200); assert.equal((await api('GET', '/boot', { t: U.buyer })).me.phone_verified, 1);
  assert.equal((await api('POST', '/otp/verify', { t: U.buyer, b: { code: code() } })).s, 403, 'a code works once');
  const k = sms.length; assert.equal((await api('POST', '/otp/send', { b: { phone: '03451112223' } })).s, 200); assert.equal(sms.length, k, 'no SMS to strangers');
  await api('POST', '/otp/send', { b: { phone: '03010001003' } });
  for (let i = 0; i < 5; i++) await api('POST', '/otp/reset', { b: { phone: '03010001003', code: 'x', password: 'new-pass-1' } });
  assert.equal((await api('POST', '/otp/reset', { b: { phone: '03010001003', code: code(), password: 'new-pass-1' } })).error, 'wrong_code', 'five wrong tries kill the code');
  await api('POST', '/otp/send', { b: { phone: '03010001003' } }); const r = await api('POST', '/otp/reset', { b: { phone: '03010001003', code: code(), password: 'new-pass-1' } });
  assert.equal(r.s, 200); assert.equal((await api('GET', '/mine', { t: U.arhti })).s, 401, 'old sessions end'); U.arhti = r.token;
  await api('POST', '/otp/send', { b: { phone: '03010001003' } }); assert.equal((await api('POST', '/otp/send', { b: { phone: '03010001003' } })).error, 'slow_down');
  delete env.SMS_URL; delete env.fetch;
});
test('package payment: checked by admin, a transaction number works once, renewal adds days', async () => {
  const l = await list(U.farmer), other = await list(U.farmer, { title: 'doosra' });
  await api('POST', '/admin/table/plans', { t: U.admin, b: { id: 1, kind: 'feature', name_en: 'Featured', name_ur: 'نمایاں', price: 300, days: 7, active: 1 } }); await api('POST', '/admin/table/plans', { t: U.admin, b: { id: 2, kind: 'dealer', name_en: 'Dealer', name_ur: 'ڈیلر', price: 1000, days: 30, active: 1 } });
  const buy = (o, t = U.farmer) => api('POST', '/orders', { t, b: { plan_id: 1, listing_id: l, method: 'jazzcash', ref: 'TX 123456', ...o } });
  assert.equal((await buy()).s, 404); await set({ show_plans: 1 }); assert.equal((await buy()).field, 'method'); await set({ pay_jazzcash: '03000000000' });
  assert.equal((await buy({}, U.buyer)).s, 403); assert.equal((await buy({ ref: '' })).field, 'ref'); assert.equal((await buy()).s, 200); assert.equal((await buy({ ref: 'OTHER99' })).error, 'exists'); assert.equal((await buy({ listing_id: other, ref: 'tx123456' })).error, 'ref_used');
  const o = (await api('GET', '/admin/money', { t: U.admin })).orders[0]; assert.equal(o.status, 'pending'); assert.equal((await api('GET', '/listings/' + l)).featured, 0);
  const two = await Promise.all([1, 2].map(() => api('POST', '/admin/orders/' + o.id, { t: U.admin, b: { action: 'approve' } }))); assert.deepEqual(two.map((x) => x.s).sort(), [200, 409]);
  assert.equal((await api('GET', '/listings/' + l)).featured, 1); assert.equal((await api('GET', '/listings?item=1')).rows[0].id, l);
  await buy({ ref: 'TX999999' }); const o2 = (await api('GET', '/admin/money', { t: U.admin })).orders[0]; await api('POST', '/admin/orders/' + o2.id, { t: U.admin, b: { action: 'approve' } });
  const left = (db.raw.prepare('SELECT featured_until f FROM listings WHERE id = ?').get(l).f - Date.now() / 1000) / 86400; assert.ok(left > 13.9 && left < 14.1);
  await buy({ plan_id: 2, listing_id: undefined, ref: 'DEALER1' }); const o3 = (await api('GET', '/admin/money', { t: U.admin })).orders[0]; await api('POST', '/admin/orders/' + o3.id, { t: U.admin, b: { action: 'approve' } });
  assert.equal((await api('GET', '/listings/' + other)).featured, 1); assert.equal((await api('GET', '/admin/money', { t: U.admin })).total.packages, 1600);
});
test('deals: commission only when switched on, and only on the agreed price', async () => {
  const deal = async (pc) => { const l = await list(U.farmer), th = await api('POST', '/threads', { t: U.buyer, b: { kind: 'listing', target_id: l, price: 2500, qty: 40 } }), m = (await api('GET', '/threads/' + th.id, { t: U.farmer })).messages[0]; await api('POST', '/offers/' + m.id, { t: U.farmer, b: { answer: 'accepted' } }); await set({ commission_on: pc ? 1 : 0, commission_percent: pc }); await api('POST', `/listings/${l}/status`, { t: U.farmer, b: { status: 'sold' } }); return (await api('GET', '/mine', { t: U.farmer })).deals[0]; };
  let d = await deal(0); assert.deepEqual([d.amount, d.commission, d.status, d.selling], [100000, 0, 'done', 1]);
  d = await deal(1.5); assert.equal(d.commission, 1500); assert.equal((await api('GET', '/admin/money', { t: U.admin })).total.due, 1500);
  await api('POST', `/admin/deals/${d.id}/paid`, { t: U.admin }); assert.equal((await api('GET', '/admin/money', { t: U.admin })).total.due, 0); assert.equal((await api('GET', '/admin/money', { t: U.farmer })).s, 403);
});
test('verified arhti sends a rate, admin publishes it with his name', async () => {
  const b = { item_id: 1, city_id: 1, min: 3000, max: 3100 }, send = () => api('POST', '/rate-tips', { t: U.arhti, b });
  assert.equal((await send()).error, 'badge'); await api('POST', `/admin/users/${await id(U.arhti)}`, { t: U.admin, b: { action: 'badge', value: 1 } }); assert.equal((await send()).s, 200); await send();
  assert.equal((await api('GET', '/rates')).rows.length, 0, 'not public yet'); const t = (await api('GET', '/admin/tips', { t: U.admin })).rows; assert.equal(t.length, 1);
  assert.equal((await api('POST', '/admin/tips/' + t[0].id, { t: U.arhti, b: { action: 'approve' } })).s, 403);
  await api('POST', '/admin/tips/' + t[0].id, { t: U.admin, b: { action: 'approve' } }); const r = (await api('GET', '/rates')).rows[0]; assert.equal(r.verified, 1); assert.match(r.source, /آڑھتی: T3x/); assert.equal((await api('GET', '/admin/tips', { t: U.admin })).rows.length, 0);
});
test('block and report a person', async () => {
  const l = await list(U.farmer), th = await api('POST', '/threads', { t: U.buyer, b: { kind: 'listing', target_id: l, body: 'hi' } }), bid = await id(U.buyer);
  await api('POST', '/block', { t: U.farmer, b: { user_id: bid, on: 1 } }); assert.equal((await api('GET', '/threads/' + th.id, { t: U.farmer })).blocked, true);
  assert.equal((await api('POST', '/threads/' + th.id, { t: U.buyer, b: { body: 'again' } })).error, 'blocked'); assert.equal((await api('POST', '/threads', { t: U.buyer, b: { kind: 'listing', target_id: await list(U.farmer), body: 'x' } })).error, 'blocked');
  await api('POST', '/block', { t: U.farmer, b: { user_id: bid, on: 0 } }); assert.equal((await api('POST', '/threads/' + th.id, { t: U.buyer, b: { body: 'again' } })).s, 200);
  await api('POST', '/reports', { t: U.farmer, b: { kind: 'user', target_id: bid, reason: 'gaali di' } }); const r = (await api('GET', '/admin/reports', { t: U.admin })).rows.find((x) => x.kind === 'user'); assert.equal(r.title, 'T2x'); assert.equal((await api('POST', '/admin/reports/' + r.id, { t: U.admin, b: { hide: 0 } })).s, 200);
});
test('nearest city first by distance', async () => {
  const h = await list(U.farmer, { item_id: 5, city_id: 3 }), k = await list(U.farmer, { item_id: 5, city_id: 1 }), b = await list(U.farmer, { item_id: 5, city_id: 2 });
  assert.deepEqual((await api('GET', '/listings?item=5&near=1')).rows.map((x) => x.id), [k, h, b]); assert.deepEqual((await api('GET', '/listings?item=5&near=2')).rows.map((x) => x.id), [b, k, h]);
});
test('photos move to R2 when it is connected; old ones still open', async () => {
  const png = 'data:image/png;base64,' + btoa('\x89PNG\r\n\x1a\n0123456789012345'), a = await api('POST', '/photos', { t: U.farmer, b: { data: png } });
  env.PHOTOS = { put: async (k, v) => bucket.set(k, v), get: async (k) => bucket.has(k) && { body: bucket.get(k) }, delete: async (k) => bucket.delete(k) }; const b = await api('POST', '/photos', { t: U.farmer, b: { data: png } });
  assert.ok(bucket.has(b.id)); for (const p of [a, b]) assert.equal((await (await api('GET', '/photos/' + p.id)).raw.arrayBuffer()).byteLength, 24);
  db.raw.exec('UPDATE photos SET created_at = 1'); await cleanup(db, env.PHOTOS); assert.equal(bucket.size, 0); delete env.PHOTOS;
});
test('delete my account removes the person', async () => {
  const t = await join(['farmer']), uid = await id(t), l = await list(t); assert.equal((await api('POST', '/me/delete', { t, b: { password: 'wrong-one' } })).s, 403);
  assert.equal((await api('POST', '/me/delete', { t: U.admin, b: { password: PW } })).s, 403); assert.equal((await api('POST', '/me/delete', { t, b: { password: PW } })).s, 200);
  assert.equal((await api('GET', '/mine', { t })).s, 401); assert.equal((await api('GET', '/listings/' + l)).s, 404); const u = db.raw.prepare('SELECT * FROM users WHERE id = ?').get(uid); assert.equal(u.name, 'Deleted'); assert.equal(u.phone, 'x' + uid);
  assert.ok(!(await api('GET', '/admin/users', { t: U.admin })).rows.some((x) => x.id === uid)); assert.equal((await api('POST', '/register', { b: { name: 'Again', phone: '0301000' + (1000 + n), password: PW, city_id: 1, roles: ['farmer'] } })).s, 200, 'the number is free again');
});
test('worker: Android proof file, policy links, security headers', async () => {
  const w = (p, e = {}) => worker.fetch(new Request('https://x' + p), { ...env, ...e, ASSETS: { fetch: async () => new Response('page') } }, { waitUntil() {} });
  assert.equal((await (await w('/.well-known/assetlinks.json', { ANDROID_SHA256: 'AA:BB' })).json())[0].target.package_name, 'pk.zahi.mandi'); assert.equal((await w('/privacy')).headers.get('location'), 'https://x/#privacy'); assert.match((await w('/')).headers.get('content-security-policy'), /default-src 'self'/);
});

test('ratings only between the two people of a deal; saved listings; app alerts', async () => {
  const s = await join(['farmer']), b = await join(['buyer']), x = await join(['buyer']), l = await list(s), th = await api('POST', '/threads', { t: b, b: { kind: 'listing', target_id: l, price: 10, qty: 1 } });
  assert.deepEqual((await api('GET', '/notes/new?after=-1', { t: s })).rows, []); const seen = (await api('GET', '/notes/new?after=0', { t: s })); assert.equal(seen.rows.length, 1); assert.match(seen.rows[0].text, /نئی آفر/); assert.equal((await api('GET', '/notes/new?after=' + seen.last, { t: s })).rows.length, 0); assert.equal((await api('GET', '/notes/new?after=0')).s, 401);
  await api('POST', '/offers/' + (await api('GET', '/threads/' + th.id, { t: s })).messages[0].id, { t: s, b: { answer: 'accepted' } }); await api('POST', `/listings/${l}/status`, { t: s, b: { status: 'sold' } });
  const d = (await api('GET', '/mine', { t: b })).deals[0]; assert.ok((await api('GET', '/notes', { t: b })).rows.some((n) => n.kind === 'rate_deal'));
  assert.equal((await api('POST', `/deals/${d.id}/rate`, { t: x, b: { stars: 1 } })).s, 404); for (const bad of [0, 6, 2.5, 'x']) assert.equal((await api('POST', `/deals/${d.id}/rate`, { t: b, b: { stars: bad } })).s, 400);
  await api('POST', `/deals/${d.id}/rate`, { t: b, b: { stars: 2 } }); await api('POST', `/deals/${d.id}/rate`, { t: b, b: { stars: 4 } });
  const p = await api('GET', '/sellers/' + (await id(s))); assert.deepEqual(p.stars, { avg: 4, n: 1 }); assert.equal(p.deals, 1); assert.ok(!('phone' in p));
  const k = await list(s); assert.equal((await api('POST', '/favs', { t: b, b: { listing_id: k } })).saved, true); assert.equal((await api('GET', '/favs', { t: b })).rows[0].id, k); assert.equal((await api('GET', '/listings/' + k, { t: b })).saved, true); assert.equal((await api('POST', '/favs', { t: b, b: { listing_id: k } })).saved, false);
});
