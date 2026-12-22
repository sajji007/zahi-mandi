import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './d1.mjs';
import { handle, cleanup } from '../src/api.js';
import { totpAt } from '../src/lib/crypto.js';
import { pkDay, phone, norm } from '../src/lib/util.js';

const db = openDb(), env = { DB: db, PASSWORD_ITERATIONS: 10000, ADMIN_SETUP_KEY: 'test-setup-key-123456' }, PW = 'kisan-2026';
const api = async (method, path, { t, b, ip } = {}) => {
  const r = await handle(new Request('https://x/api' + path, { method, body: b && JSON.stringify(b), headers: { ...(t && { authorization: 'Bearer ' + t }), 'cf-connecting-ip': ip ?? 'ip' + Math.random() } }), env);
  return { s: r.status, ...(r.headers.get('content-type')?.includes('json') ? await r.json() : { raw: r }) };
};
const U = {};
let n = 0;
const join = async (roles, city_id = 1, extra = {}) => { const r = await api('POST', '/register', { b: { name: 'Test ' + ++n, phone: '0300000' + String(1000 + n), password: PW, city_id, roles, ...extra } }); assert.equal(r.s, 200, JSON.stringify(r)); return r.token; };
const id = async (t) => (await api('GET', '/boot', { t })).me.id;
const wheat = { item_id: 1, city_id: 1, qty: 100, unit: 'maund', price: 3000, delivery: 'pickup', title: 'گندم' };
const twoStep = async (t, shift = 0) => { const s = await api('POST', '/2step/start', { t }); assert.equal(s.s, 200); return api('POST', '/2step/check', { t, b: { code: await totpAt(s.secret, Date.now() + shift) } }); };
const live = async (t, over = {}) => { const l = await api('POST', '/listings', { t, b: { ...wheat, ...over } }); assert.equal(l.s, 200, JSON.stringify(l)); assert.equal((await api('POST', `/admin/listings/${l.id}`, { t: U.admin, b: { action: 'approve' } })).s, 200); return l.id; };

before(async () => {
  U.farmer = await join(['farmer', 'transporter']); U.buyer = await join(['buyer']); U.other = await join(['farmer'], 2);
  const s = await api('POST', '/setup', { b: { key: env.ADMIN_SETUP_KEY, name: 'Admin', phone: '03009999999', password: PW, city_id: 1 } });
  assert.equal(s.s, 200); U.admin = s.token;
});

test('admin needs the 2-step code, and a code works only once', async () => {
  assert.equal((await api('GET', '/admin/stats', { t: U.admin })).error, 'need_2step');
  assert.equal((await api('POST', '/2step/start', { t: U.farmer })).s, 403);
  assert.equal((await twoStep(U.admin)).s, 200);
  assert.equal((await api('GET', '/admin/stats', { t: U.admin })).s, 200);
  const l = await api('POST', '/login', { b: { phone: '03009999999', password: PW } });
  const secret = db.raw.prepare("SELECT totp_secret s FROM users WHERE phone = '923009999999'").get().s;
  assert.equal((await api('GET', '/admin/users', { t: l.token })).error, 'need_2step');
  assert.equal((await api('POST', '/2step/check', { t: l.token, b: { code: await totpAt(secret, Date.now()) } })).error, 'wrong_code');
});
test('setup works once and only with the key', async () => {
  const b = { name: 'X', phone: '03008888888', password: PW, city_id: 1 };
  assert.equal((await api('POST', '/setup', { b: { ...b, key: 'wrong' } })).s, 403);
  assert.equal((await api('POST', '/setup', { b: { ...b, key: env.ADMIN_SETUP_KEY } })).error, 'setup_done');
});
test('one account per number, whatever way the number is typed', async () => {
  assert.equal(phone('+92 300 1234567'), '923001234567'); assert.equal(phone('۰۳۰۰۱۲۳۴۵۶۷'), '923001234567');
  assert.equal((await api('POST', '/register', { b: { name: 'Dup', phone: '+92300-0001001', password: PW, city_id: 1, roles: ['buyer'] } })).error, 'phone_taken');
  assert.equal((await api('POST', '/register', { b: { name: 'Bad', phone: '12345', password: PW, city_id: 1, roles: ['buyer'] } })).error, 'phone');
});
test('nobody can register as admin, or into a city that is not open', async () => {
  const b = { name: 'Sly', phone: '03007777777', password: PW };
  assert.equal((await api('POST', '/register', { b: { ...b, city_id: 1, roles: ['super_admin'] } })).s, 400);
  assert.equal((await api('POST', '/register', { b: { ...b, city_id: 12, roles: ['buyer'] } })).field, 'city_id');
  const me = (await api('GET', '/boot', { t: U.buyer })).me;
  assert.equal((await api('POST', '/me', { t: U.buyer, b: { ...me, roles: ['buyer', 'regional_admin'] } })).s, 400);
});
test('one person can be farmer and transporter', async () => assert.deepEqual((await api('GET', '/boot', { t: U.farmer })).me.roles.sort(), ['farmer', 'transporter']));
test('five wrong passwords lock the account', async () => {
  await join(['buyer'], 1, { phone: '03005550000' });
  for (let i = 0; i < 5; i++) assert.equal((await api('POST', '/login', { b: { phone: '03005550000', password: 'nope-nope' } })).s, 401);
  assert.equal((await api('POST', '/login', { b: { phone: '03005550000', password: PW } })).error, 'locked');
});
test('every admin route refuses guests and normal users', async () => {
  const { routeList } = await import('../src/api.js'); let k = 0;
  for (const r of routeList().filter((r) => ['admin', 'super'].includes(r.level))) {
    const p = r.path.slice(1, -1).replaceAll('\\/', '/').replace(/^\/api/, '').replaceAll('([\\w-]+)', '1');
    assert.equal((await api(r.method, p, { b: r.method === 'POST' ? {} : undefined })).s, 401, p);
    assert.equal((await api(r.method, p, { t: U.farmer, b: r.method === 'POST' ? {} : undefined })).s, 403, p); k++;
  }
  assert.ok(k > 18);
});
test('suspended user is out at once', async () => {
  const t = await join(['buyer']), uid = await id(t);
  assert.equal((await api('GET', '/mine', { t })).s, 200);
  await api('POST', `/admin/users/${uid}`, { t: U.admin, b: { action: 'suspend' } });
  assert.equal((await api('GET', '/mine', { t })).s, 401);
});
test('regional admin stays in the district', async () => {
  await api('POST', '/admin/table/cities', { t: U.admin, b: { id: 10, name_en: 'Multan', name_ur: 'ملتان', district_id: 4, active: 1 } });
  const far = await join(['farmer'], 10), farId = await id(far), nearId = await id(U.other), reg = await join(['buyer']);
  assert.equal((await api('POST', `/admin/users/${await id(reg)}`, { t: U.admin, b: { action: 'regional', district_id: 1 } })).s, 200);
  assert.equal((await twoStep(reg)).s, 200);
  assert.ok(!(await api('GET', '/admin/users', { t: reg })).rows.some((u) => u.id === farId));
  assert.equal((await api('POST', `/admin/users/${farId}`, { t: reg, b: { action: 'verify', value: 1 } })).s, 403);
  assert.equal((await api('POST', `/admin/users/${nearId}`, { t: reg, b: { action: 'verify', value: 1 } })).s, 200);
  assert.equal((await api('POST', `/admin/users/${await id(U.admin)}`, { t: reg, b: { action: 'suspend' } })).s, 403);
  assert.equal((await api('POST', `/admin/users/${nearId}`, { t: reg, b: { action: 'regional', district_id: 1 } })).s, 403);
  const l = await api('POST', '/listings', { t: far, b: { ...wheat, city_id: 10 } });
  assert.equal((await api('POST', `/admin/listings/${l.id}`, { t: reg, b: { action: 'approve' } })).s, 403);
  assert.equal((await api('GET', '/listings/' + l.id, { t: reg })).s, 403);
  assert.equal((await api('GET', '/admin/settings', { t: reg })).s, 403);
  assert.equal((await api('POST', '/admin/rates', { t: reg, b: { item_id: 1, city_id: 10, day: pkDay(), min: 1, max: 2, source: 'abc' } })).s, 403);
});
test('a listing is public only after approval; phone only for logged-in people', async () => {
  const l = await api('POST', '/listings', { t: U.farmer, b: { ...wheat, title: 'خالص گندم' } });
  assert.equal(l.status, 'pending');
  assert.equal((await api('GET', '/listings/' + l.id)).s, 404);
  assert.ok(!(await api('GET', '/listings')).rows.some((x) => x.id === l.id));
  await api('POST', `/admin/listings/${l.id}`, { t: U.admin, b: { action: 'approve' } });
  assert.equal((await api('GET', '/listings/' + l.id)).phone, null);
  assert.match((await api('GET', '/listings/' + l.id, { t: U.buyer })).phone, /^03/);
  assert.equal((await api('POST', '/listings/' + l.id, { t: U.other, b: wheat })).s, 403);
  assert.equal((await api('POST', '/listings/' + l.id, { t: U.farmer, b: { ...wheat, price: 3100 } })).status, 'pending', 'an edit is checked again');
});
test('pesticide and fertilizer need a checked licence', async () => {
  const t = await join(['dealer'], 1, { license_no: 'PB-1' }), urea = { ...wheat, item_id: 26, unit: 'bag50', title: '' };
  assert.equal((await api('POST', '/listings', { t, b: urea })).error, 'license');
  await api('POST', `/admin/users/${await id(t)}`, { t: U.admin, b: { action: 'license', value: 1 } });
  assert.equal((await api('POST', '/listings', { t, b: urea })).s, 200);
  const me = (await api('GET', '/boot', { t })).me;
  await api('POST', '/me', { t, b: { ...me, license_no: 'PB-2' } });
  assert.equal((await api('POST', '/listings', { t, b: urea })).error, 'license', 'a new number is checked again');
});
test('buyers cannot sell', async () => assert.equal((await api('POST', '/listings', { t: U.buyer, b: wheat })).error, 'need_role'));
test('search in Urdu, English and Roman; prices compare per maund', async () => {
  const a = await live(U.farmer, { item_id: 15, title: 'پیاز', price: 2000 }), b = await live(U.other, { item_id: 15, title: 'onion', price: 60, unit: 'kg', qty: 5000, city_id: 2 });
  for (const q of ['پیاز', 'onion', 'piyaz', 'ONION bahawalpur', 'پياز']) assert.ok((await api('GET', '/listings?q=' + encodeURIComponent(q))).rows.some((x) => x.id === b), q);
  assert.deepEqual((await api('GET', '/listings?item=15&sort=low')).rows.map((x) => x.id), [a, b]);
  assert.deepEqual((await api('GET', '/listings?item=15&sort=low&near=2')).rows.map((x) => x.id), [a, b]);
  assert.deepEqual((await api('GET', '/listings?item=15&max=2100')).rows.map((x) => x.id), [a]);
  assert.deepEqual((await api('GET', '/listings?item=15&near=2')).rows.map((x) => x.id), [b, a]);
  assert.deepEqual((await api('GET', '/listings?item=15&city=1')).rows.map((x) => x.id), [a]);
  assert.equal((await api('GET', "/listings?q=' OR 1=1 --")).rows.length, 0);
  assert.equal(norm('كپاس'), norm('کپاس'));
});
test('a deal: offer, counter offer, accept, sold', async () => {
  const l = await live(U.farmer, { title: 'سودا' });
  assert.equal((await api('POST', '/threads', { t: U.farmer, b: { kind: 'listing', target_id: l, body: 'hi' } })).error, 'own');
  const th = await api('POST', '/threads', { t: U.buyer, b: { kind: 'listing', target_id: l, price: 2800, qty: 100 } });
  let v = await api('GET', '/threads/' + th.id, { t: U.farmer});
  assert.equal(v.messages[0].offer, 'pending');
  assert.equal((await api('GET', '/threads/' + th.id, { t: U.other })).s, 404, 'others cannot read it');
  assert.equal((await api('POST', '/offers/' + v.messages[0].id, { t: U.buyer, b: { answer: 'accepted' } })).s, 403, 'not your own offer');
  await api('POST', '/threads/' + th.id, { t: U.farmer, b: { price: 2950, qty: 100 } });
  v = await api('GET', '/threads/' + th.id, { t: U.buyer });
  assert.deepEqual(v.messages.map((m) => m.offer), ['replaced', 'pending']);
  const two = await Promise.all([1, 2].map(() => api('POST', '/offers/' + v.messages[1].id, { t: U.buyer, b: { answer: 'accepted' } })));
  assert.deepEqual(two.map((x) => x.s).sort(), [200, 409], 'accepted only once');
  assert.equal((await api('GET', '/listings/' + l)).status, 'negotiation');
  await api('POST', `/listings/${l}/status`, { t: U.farmer, b: { status: 'sold' } });
  assert.equal((await api('POST', '/threads', { t: U.other, b: { kind: 'listing', target_id: l, body: 'x' } })).error, 'closed');
  assert.ok((await api('GET', '/notes', { t: U.farmer })).rows.some((x) => x.kind === 'offer'));
});
test('a demand reaches sellers of that item, and a new listing reaches that buyer', async () => {
  await live(U.farmer, { item_id: 5, title: 'مکئی' });
  const d = await api('POST', '/demands', { t: U.buyer, b: { item_id: 5, city_id: 2, qty: 500, unit: 'maund', delivery: 'pickup' } });
  assert.ok((await api('GET', '/notes', { t: U.farmer })).rows.some((x) => x.link === 'demand-' + d.id));
  const l = await live(U.other, { item_id: 5, city_id: 2, title: 'مکئی نئی' });
  assert.ok((await api('GET', '/notes', { t: U.buyer })).rows.some((x) => x.link === 'listing-' + l));
  assert.ok((await api('GET', '/demands?q=makai')).rows.some((x) => x.id === d.id));
  await api('POST', `/demands/${d.id}/close`, { t: U.farmer }); assert.ok((await api('GET', '/demands')).rows.some((x) => x.id === d.id));
  await api('POST', `/demands/${d.id}/close`, { t: U.buyer }); assert.ok(!(await api('GET', '/demands')).rows.some((x) => x.id === d.id));
});
test('no rates out of thin air: empty at start, source needed, not for tomorrow', async () => {
  assert.equal((await api('GET', '/rates')).rows.length, 0);
  const r = { item_id: 1, city_id: 1, day: pkDay(), min: 100, max: 120, source: 'Test source' }, add = (o) => api('POST', '/admin/rates', { t: U.admin, b: { ...r, ...o } });
  assert.equal((await add({ source: '' })).field, 'source');
  assert.equal((await add({ day: pkDay(1) })).field, 'day');
  assert.equal((await add({ min: 130 })).error, 'rate_order');
  await api('POST', '/follow', { t: U.buyer, b: { item_id: 1 } });
  await add({ day: pkDay(-1), min: 90, max: 100 }); await add({}); await add({ min: 110 }); await add({ city_id: 2, unit: 'bag100', min: 250, max: 300 });
  const x = (await api('GET', '/rates?city=1')).rows;
  assert.equal(x.length, 1); assert.equal(x[0].avg, 115); assert.equal(x[0].prev, 95); assert.equal(x[0].verified, 0); assert.equal(x[0].source, 'Test source');
  const h = await api('GET', '/rates/history?item=1&city=1', { t: U.buyer });
  assert.equal(h.rows.length, 2); assert.equal(h.cities.length, 2); assert.equal(h.following, true);
  assert.equal((await api('GET', '/notes', { t: U.buyer })).rows.filter((n) => n.kind === 'rate' && n.link === 'rate-1-1').length, 1, 'a correction is not a second alert');
});
test('transport: only transporters add, admin approves', async () => {
  const v = { type: 'mazda', capacity_kg: 5000, city_id: 1, charges: 9000, charge_per: 'trip' };
  assert.equal((await api('POST', '/vehicles', { t: U.buyer, b: v })).s, 403);
  const r = await api('POST', '/vehicles', { t: U.farmer, b: v });
  assert.equal((await api('GET', '/vehicles')).rows.length, 0);
  await api('POST', '/admin/vehicles/' + r.id, { t: U.admin, b: { action: 'approve' } });
  const g = (await api('GET', '/vehicles?type=mazda&kg=4000')).rows; assert.equal(g.length, 1); assert.equal(g[0].phone, null);
  assert.equal((await api('POST', '/threads', { t: U.buyer, b: { kind: 'vehicle', target_id: r.id, body: 'gari chahiye' } })).s, 200);
});
test('photos: real pictures only, and only on your own listing', async () => {
  assert.equal((await api('POST', '/photos', { t: U.farmer, b: { data: 'data:image/png;base64,' + btoa('<script>alert(1)</script>') } })).error, 'photo');
  assert.equal((await api('POST', '/photos', { t: U.farmer, b: { data: 'data:image/svg+xml;base64,AAAA' } })).error, 'photo');
  const p = await api('POST', '/photos', { t: U.farmer, b: { data: 'data:image/png;base64,' + btoa('\x89PNG\r\n\x1a\n0123456789012345') } });
  const g = (await api('GET', '/photos/' + p.id)).raw; assert.equal(g.headers.get('content-type'), 'image/png'); assert.equal((await g.arrayBuffer()).byteLength, 24);
  const bad = await live(U.other, { photos: [p.id] }), good = await live(U.farmer, { photos: [p.id] });
  assert.equal((await api('GET', '/listings/' + bad)).photos.length, 0); assert.deepEqual((await api('GET', '/listings/' + good)).photos, [p.id]);
});
test('reports, new city without code, settings, audit, backup', async () => {
  const l = await live(U.farmer);
  await api('POST', '/reports', { t: U.buyer, b: { kind: 'listing', target_id: l, reason: 'ghalat qeemat' } });
  const r = (await api('GET', '/admin/reports', { t: U.admin })).rows.find((x) => x.target_id === l);
  await api('POST', '/admin/reports/' + r.id, { t: U.admin, b: { hide: 1 } });
  assert.equal((await api('GET', '/listings/' + l)).s, 404);
  assert.equal((await api('POST', '/admin/table/cities', { t: U.admin, b: { name_en: 'Dunyapur', name_ur: 'دنیاپور', district_id: 3, active: 1 } })).s, 200);
  assert.ok((await api('GET', '/boot')).cities.some((c) => c.name_en === 'Dunyapur'));
  assert.equal((await api('POST', '/admin/table/cities', { t: U.admin, b: { name_en: 'Dunyapur', name_ur: 'دنیاپور', district_id: 3 } })).error, 'exists');
  assert.equal((await api('GET', '/admin/table/users', { t: U.admin })).s, 404);
  assert.equal((await api('POST', '/admin/table/banners', { t: U.admin, b: { title_en: 'aa', title_ur: 'aa', link: 'javascript:alert(1)' } })).field, 'link');
  await api('POST', '/admin/settings', { t: U.admin, b: { approve_listings: 0 } });
  assert.equal((await api('POST', '/listings', { t: U.farmer, b: wheat })).status, 'available');
  assert.ok((await api('GET', '/admin/audit', { t: U.admin })).rows.some((x) => x.action === 'settings'));
  const bk = JSON.stringify(await api('GET', '/admin/backup', { t: U.admin })); assert.ok(bk.includes('"rates"')); assert.ok(!/pass_hash|totp_secret|verify_code/.test(bk));
});
test('expired listings disappear and can be renewed; cleanup runs', async () => {
  const l = await live(U.farmer, { title: 'پرانی' });
  db.raw.prepare('UPDATE listings SET expires_at = 1 WHERE id = ?').run(l);
  assert.ok(!(await api('GET', '/listings?q=' + encodeURIComponent('پرانی'))).rows.length);
  await api('POST', `/listings/${l}/status`, { t: U.farmer, b: { status: 'renew' } });
  assert.equal((await api('GET', '/listings?q=' + encodeURIComponent('پرانی'))).rows.length, 1);
  await cleanup(db);
});
test('long Urdu search words and people search work', async () => {
  const long = 'خیرپورٹامیوالی'.repeat(4); assert.equal((await api('GET', '/listings?q=' + encodeURIComponent(long))).s, 200);
  assert.equal((await api('GET', '/admin/users?q=0300-0001001', { t: U.admin })).rows.length, 1); assert.ok((await api('GET', '/admin/users?q=test', { t: U.admin })).rows.length > 3);
});
