// Zahi Mandi API. Runs unchanged on Cloudflare Workers, in the Node tests and in the browser test version.
import { hashPassword, verifyPassword, randomToken, randomDigits, randomBytes, base32Encode, sha256Hex, totpAt, timingSafeEqual, setIterations } from './lib/crypto.js';
import { all, one, run, batch } from './lib/db.js';
import { vapid, pushHost } from './lib/push.js';
import { KIND } from '../public/kinds.js';
import { smsReady, sendSms } from './lib/sms.js';
import { now, pkDay, UNITS, ApiError, fail, str, num, int, pick, phone, norm } from './lib/util.js';

const DAY = 86400;
const PUBLIC_ROLES = ['farmer', 'buyer', 'dealer', 'arhti', 'transporter'];
const SELLERS = ['farmer', 'dealer', 'arhti'];
const DELIVERY = ['pickup', 'delivery', 'both'];
const LIVE = "l.status IN ('available','negotiation') AND l.expires_at > ?";
const routes = [];
/** level: 'public' | 'user' | 'admin' (regional or super) | 'super' */
const on = (method, path, level, fn) => routes.push({ method, level, fn, re: new RegExp('^/api' + path.replace(/:\w+/g, '([\\w-]+)') + '$') });

// ------------------------------------------------------------------ shared
async function settings(db) { return Object.fromEntries((await all(db, 'SELECT k, v FROM settings')).map((r) => [r.k, r.v])); }
const audit = (db, uid, action, target = '', detail = '') =>
  run(db, 'INSERT INTO audit (user_id, action, target, detail, created_at) VALUES (?,?,?,?,?)', uid, action, String(target), typeof detail === 'string' ? detail : JSON.stringify(detail), now());
const note = (uid, kind, body, link) => ['INSERT INTO notes (user_id, kind, body, link, created_at) VALUES (?,?,?,?,?)', uid, kind, body, link, now()];

async function limit(c, key, max, seconds) {
  const t = now();
  const r = await one(c.db, `INSERT INTO limits (k, n, reset_at) VALUES (?1, 1, ?2)
    ON CONFLICT (k) DO UPDATE SET n = CASE WHEN reset_at < ?3 THEN 1 ELSE n + 1 END, reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END RETURNING n`, key, t + seconds, t);
  if (r.n > max) fail('slow_down', 429);
}

async function loadUser(db, token, set) {
  if (!token) return null;
  const s = await one(db, 'SELECT s.mfa, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?', await sha256Hex(token), now());
  if (!s || s.status !== 'active') return null;
  const roles = await all(db, 'SELECT role, district_id FROM user_roles WHERE user_id = ?', s.id);
  const superA = roles.some((r) => r.role === 'super_admin');
  const reg = roles.find((r) => r.role === 'regional_admin');
  const isAdmin = superA || !!reg;
  return { ...s, roles: roles.map((r) => r.role), superA, isAdmin, district: superA ? null : reg?.district_id ?? null, needs2: isAdmin && set.admin_2step === '1' && !s.mfa };
}
const has = (u, list) => u.roles.some((r) => list.includes(r));
/** Regional admins only reach rows of their own district. */
async function inScope(c, cityId) {
  if (c.user.superA) return;
  const r = await one(c.db, 'SELECT district_id FROM cities WHERE id = ?', cityId);
  if (!r || r.district_id !== c.user.district) fail('forbidden', 403);
}
const activeCity = async (db, id) => (await one(db, 'SELECT * FROM cities WHERE id = ? AND active = 1', int(id, 1, 1e9, 'city_id'))) ?? fail('bad_input', 400, 'city_id');
const activeItem = async (db, id) => (await one(db, 'SELECT i.*, c.needs_license, c.name_en cat_en, c.name_ur cat_ur FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id = ? AND i.active = 1 AND c.active = 1', int(id, 1, 1e9, 'item_id'))) ?? fail('bad_input', 400, 'item_id');
const searchText = (item, city, ...more) => norm([item.name_en, item.name_ur, item.aliases, item.cat_en, item.cat_ur, city.name_en, city.name_ur, ...more].join(' '));
/** Weighed goods compare per maund (40 kg), counted goods per piece. */
const perMaund = (price, unit) => (UNITS[unit] ? (price / UNITS[unit]) * 40 : price);
const paging = (q) => { const page = int(q.get('page') || 0, 0, 500); return [`LIMIT 21 OFFSET ${page * 20}`, (rows) => ({ rows: rows.slice(0, 20), more: rows.length > 20 })]; };

async function session(c, uid, mfa) {
  const token = randomToken(32);
  await run(c.db, 'INSERT INTO sessions (token_hash, user_id, mfa, created_at, expires_at) VALUES (?,?,?,?,?)', await sha256Hex(token), uid, mfa ? 1 : 0, now(), now() + 60 * DAY);
  return token;
}
const me = async (c, u) => ({
  id: u.id, name: u.name, phone: '0' + u.phone.slice(2), city_id: u.city_id, business: u.business, lang: u.lang, roles: u.roles, phone_verified: u.phone_verified, badge: u.badge,
  verify_code: u.phone_verified ? null : u.verify_code, license_no: u.license_no, license_ok: u.license_ok, isAdmin: u.isAdmin, superA: u.superA, district: u.district, needs2: u.needs2, totp_on: u.totp_on, plan_until: u.plan_until > now() ? u.plan_until : 0,
  unseen: (await one(c.db, 'SELECT count(*) n FROM notes WHERE user_id = ? AND seen = 0', u.id)).n,
});

// ------------------------------------------------------------------ start-up data
on('GET', '/boot', 'public', async (c) => {
  const [cities, districts, categories, items] = await Promise.all([
    all(c.db, 'SELECT id, district_id, name_en, name_ur, active, lat, lng FROM cities ORDER BY sort, name_en'), all(c.db, 'SELECT id, name_en, name_ur FROM districts WHERE active = 1 ORDER BY name_en'),
    all(c.db, 'SELECT id, name_en, name_ur, art, needs_license FROM categories WHERE active = 1 ORDER BY sort'), all(c.db, 'SELECT id, category_id, name_en, name_ur, unit, rateable, art, aliases FROM items WHERE active = 1 ORDER BY sort, name_en')]);
  const s = c.set;
  return { cities: cities.filter((x) => x.active), districts, categories, items, today: pkDay(),
    settings: { support: s.support_whatsapp, maxPhotos: +s.max_photos, notice_ur: s.notice_ur, notice_en: s.notice_en, plans: s.show_plans === '1', registration: s.registration_open === '1', otp: s.otp_on === '1' && smsReady(c.env), pay: { name: s.pay_name, jazzcash: s.pay_jazzcash, easypaisa: s.pay_easypaisa }, commission: s.commission_on === '1' ? +s.commission_percent : 0 },
    banners: s.show_banners === '1' ? await all(c.db, 'SELECT id, title_en, title_ur, sponsor, link, city_id FROM banners WHERE active = 1 ORDER BY sort') : [],
    plans: s.show_plans === '1' ? await all(c.db, 'SELECT id, kind, name_en, name_ur, price, days, detail_en, detail_ur FROM plans WHERE active = 1 ORDER BY sort') : [],
    me: c.user ? await me(c, c.user) : null };
});

// ------------------------------------------------------------------ accounts
const roleList = (v) => { const r = [...new Set(Array.isArray(v) ? v : [])]; if (!r.length || r.some((x) => !PUBLIC_ROLES.includes(x))) fail('bad_input', 400, 'roles'); return r; };
async function addUser(c, b, roles) {
  const p = phone(b.phone), name = str(b.name, 60, 'name', 2), city = await activeCity(c.db, b.city_id);
  if (String(b.password ?? '').length < 8 || String(b.password).length > 100) fail('password', 400, 'password');
  if (await one(c.db, 'SELECT 1 x FROM users WHERE phone = ?', p)) fail('phone_taken', 409, 'phone');
  const r = await run(c.db, 'INSERT INTO users (phone, name, pass_hash, city_id, business, lang, verify_code, license_no, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    p, name, await hashPassword(b.password), city.id, str(b.business, 120, 'business'), b.lang === 'en' ? 'en' : 'ur', randomDigits(6), str(b.license_no, 60, 'license_no'), now());
  const id = r.last_row_id;
  await batch(c.db, roles.map((x) => ['INSERT INTO user_roles (user_id, role) VALUES (?,?)', id, x]));
  return id;
}
on('POST', '/register', 'public', async (c, b) => {
  if (c.set.registration_open !== '1') fail('reg_closed', 403);
  await limit(c, 'reg:' + c.ip, 10, 3600);
  const id = await addUser(c, b, roleList(b.roles));
  return { token: await session(c, id, false) };
});
on('POST', '/login', 'public', async (c, b) => {
  await limit(c, 'login:' + c.ip, 30, 900);
  const p = phone(b.phone), u = await one(c.db, 'SELECT * FROM users WHERE phone = ?', p);
  if (u && u.locked_until > now()) fail('locked', 429);
  if (!(await verifyPassword(String(b.password ?? ''), u?.pass_hash))) {
    if (u) {
      const r = await one(c.db, 'UPDATE users SET failed = failed + 1 WHERE id = ? RETURNING failed', u.id);
      if (r.failed >= 5) { await run(c.db, 'UPDATE users SET failed = 0, locked_until = ? WHERE id = ?', now() + 900, u.id); await audit(c.db, u.id, 'login.locked'); }
    }
    fail('wrong_login', 401);
  }
  if (u.status !== 'active') fail('suspended', 403);
  await run(c.db, 'UPDATE users SET failed = 0, locked_until = 0 WHERE id = ?', u.id);
  return { token: await session(c, u.id, false) };
});
on('POST', '/logout', 'user', async (c) => { await run(c.db, 'DELETE FROM sessions WHERE token_hash = ?', await sha256Hex(c.token)); return { ok: 1 }; });
on('POST', '/me', 'user', async (c, b) => {
  const u = c.user, city = await activeCity(c.db, b.city_id), roles = roleList(b.roles), lic = str(b.license_no, 60, 'license_no');
  await batch(c.db, [
    ['UPDATE users SET name = ?, city_id = ?, business = ?, license_ok = CASE WHEN license_no = ? THEN license_ok ELSE 0 END, license_no = ? WHERE id = ?', str(b.name, 60, 'name', 2), city.id, str(b.business, 120, 'business'), lic, lic, u.id],
    ["DELETE FROM user_roles WHERE user_id = ? AND role NOT IN ('super_admin','regional_admin')", u.id],
    ...roles.map((r) => ['INSERT INTO user_roles (user_id, role) VALUES (?,?)', u.id, r])]);
  return { ok: 1 };
});
on('POST', '/lang', 'user', async (c, b) => { await run(c.db, 'UPDATE users SET lang = ? WHERE id = ?', pick(b.lang, ['ur', 'en']), c.user.id); return { ok: 1 }; });
on('POST', '/password', 'user', async (c, b) => {
  await limit(c, 'pass:' + c.user.id, 10, 3600);
  if (!(await verifyPassword(String(b.old ?? ''), c.user.pass_hash))) fail('wrong_login', 403, 'old');
  if (String(b.password ?? '').length < 8 || String(b.password).length > 100) fail('password', 400, 'password');
  await run(c.db, 'UPDATE users SET pass_hash = ? WHERE id = ?', await hashPassword(b.password), c.user.id);
  await run(c.db, 'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', c.user.id, await sha256Hex(c.token));
  return { ok: 1 };
});
// ---- SMS code: verify the number, or set a new password. Off until an SMS provider is added.
const otpHash = (c, p, code) => sha256Hex(`${p}:${code}:zahi-mandi`);
async function checkOtp(c, p, code) {
  const r = await one(c.db, 'UPDATE otp SET tries = tries + 1 WHERE phone = ? AND expires_at > ? AND tries < 5 RETURNING code_hash', p, now());
  if (!r || !timingSafeEqual(r.code_hash, await otpHash(c, p, String(code ?? '').trim()))) fail('wrong_code', 403, 'code');
  await run(c.db, 'DELETE FROM otp WHERE phone = ?', p);
}
on('POST', '/otp/send', 'public', async (c, b) => {
  if (c.set.otp_on !== '1' || !smsReady(c.env)) fail('no_sms', 409);
  const p = c.user ? c.user.phone : phone(b.phone);
  await limit(c, 'otp:' + p, 3, 900); await limit(c, 'otpip:' + c.ip, 10, 3600);
  if (!(await one(c.db, "SELECT 1 x FROM users WHERE phone = ? AND status = 'active'", p))) return { ok: 1 }; // do not reveal who has an account
  await limit(c, 'sms:' + pkDay(), +c.set.sms_daily, DAY); // a daily ceiling on what SMS can cost
  const code = randomDigits(6);
  await run(c.db, 'INSERT INTO otp (phone, code_hash, expires_at) VALUES (?1,?2,?3) ON CONFLICT (phone) DO UPDATE SET code_hash = ?2, tries = 0, expires_at = ?3', p, await otpHash(c, p, code), now() + 600);
  try { await sendSms(c.env, p, `Zahi Mandi code: ${code}`); } catch (e) { console.error(e.message); fail('no_sms', 502); }
  return { ok: 1 };
});
on('POST', '/otp/verify', 'user', async (c, b) => { await checkOtp(c, c.user.phone, b.code); await run(c.db, 'UPDATE users SET phone_verified = 1 WHERE id = ?', c.user.id); return { ok: 1 }; });
on('POST', '/otp/reset', 'public', async (c, b) => {
  await limit(c, 'reset:' + c.ip, 15, 3600);
  const p = phone(b.phone);
  if (String(b.password ?? '').length < 8 || String(b.password).length > 100) fail('password', 400, 'password');
  await checkOtp(c, p, b.code);
  const u = await one(c.db, 'UPDATE users SET pass_hash = ?, failed = 0, locked_until = 0, phone_verified = 1 WHERE phone = ? RETURNING id, status', await hashPassword(b.password), p);
  if (!u || u.status !== 'active') fail('suspended', 403);
  await run(c.db, 'DELETE FROM sessions WHERE user_id = ?', u.id);
  return { token: await session(c, u.id, false) };
});
// Delete my account: personal details and posts go now; finished deals stay without a name.
on('POST', '/me/delete', 'user', async (c, b) => {
  await limit(c, 'pass:' + c.user.id, 10, 3600);
  const u = c.user;
  if (u.isAdmin) fail('forbidden', 403);
  if (!(await verifyPassword(String(b.password ?? ''), u.pass_hash))) fail('wrong_login', 403, 'password');
  if (c.env.PHOTOS) for (const p of await all(c.db, 'SELECT id FROM photos WHERE user_id = ? AND r2 = 1 LIMIT 30', u.id)) await c.env.PHOTOS.delete(p.id);
  await batch(c.db, [["UPDATE listings SET status = 'deleted', title = '-', descr = '', place = '', search = '' WHERE user_id = ?", u.id], ["UPDATE demands SET status = 'hidden', descr = '', search = '' WHERE user_id = ?", u.id], ["UPDATE vehicles SET status = 'deleted', descr = '', routes = '' WHERE user_id = ?", u.id],
    ["UPDATE messages SET body = '' WHERE sender_id = ?", u.id], ['DELETE FROM otp WHERE phone = ?', u.phone], ['DELETE FROM reviews WHERE by_id = ?1 OR about_id = ?1', u.id], ...['photos', 'sessions', 'follows', 'notes', 'push_subs', 'user_roles', 'rate_tips', 'blocks', 'favs'].map((t) => [`DELETE FROM ${t} WHERE user_id = ?`, u.id]),
    ["UPDATE users SET name = 'Deleted', phone = 'x' || id, business = '', license_no = '', license_ok = 0, badge = 0, pass_hash = '', verify_code = '', status = 'suspended' WHERE id = ?", u.id]]);
  await audit(c.db, null, 'account.deleted', u.id);
  return { ok: 1 };
});
on('GET', '/push/key', 'user', async (c) => ({ key: (await vapid(c.db)).pub }));
on('POST', '/push', 'user', async (c, b) => {
  await limit(c, 'push:' + c.user.id, 20, DAY);
  const e = str(b.endpoint, 1000, 'endpoint', 20), k = str(b.p256dh, 100, 'p256dh', 80), a = str(b.auth, 40, 'auth', 20);
  if (!pushHost(e) || !/^[\w-]+$/.test(k) || !/^[\w-]+$/.test(a)) fail('bad_input');
  await run(c.db, 'INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created_at) VALUES (?1,?2,?3,?4,?5) ON CONFLICT (endpoint) DO UPDATE SET user_id = ?2, p256dh = ?3, auth = ?4', e, c.user.id, k, a, now());
  return { ok: 1 };
});
on('POST', '/push/off', 'user', async (c, b) => { await run(c.db, 'DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?', str(b.endpoint, 1000), c.user.id); return { ok: 1 }; });
on('POST', '/block', 'user', async (c, b) => {
  const id = int(b.user_id, 1, 1e12);
  if (id === c.user.id) fail('bad_input');
  await run(c.db, b.on ? 'INSERT INTO blocks (user_id, other_id) VALUES (?,?) ON CONFLICT DO NOTHING' : 'DELETE FROM blocks WHERE user_id = ? AND other_id = ?', c.user.id, id);
  return { ok: 1 };
});
// Admin 2-step code (authenticator app). A code works once.
on('POST', '/2step/start', 'user', async (c) => {
  if (!c.user.isAdmin || c.user.totp_on) fail('forbidden', 403);
  const secret = base32Encode(randomBytes(20));
  await run(c.db, 'UPDATE users SET totp_secret = ? WHERE id = ? AND totp_on = 0', secret, c.user.id);
  return { secret, uri: `otpauth://totp/Zahi%20Mandi:0${c.user.phone.slice(2)}?secret=${secret}&issuer=Zahi%20Mandi` };
});
on('POST', '/2step/check', 'user', async (c, b) => {
  const u = c.user;
  await limit(c, '2step:' + u.id, 10, 900);
  if (!u.isAdmin || !u.totp_secret) fail('forbidden', 403);
  const step = Math.floor(now() / 30), code = String(b.code ?? '').trim();
  for (const s of [step - 1, step, step + 1]) {
    if (s > u.totp_last && timingSafeEqual(await totpAt(u.totp_secret, s * 30e3), code)) {
      const r = await run(c.db, 'UPDATE users SET totp_last = ?, totp_on = 1 WHERE id = ? AND totp_last < ?', s, u.id, s);
      if (!r.changes) break;
      await run(c.db, 'UPDATE sessions SET mfa = 1 WHERE token_hash = ?', await sha256Hex(c.token));
      return { ok: 1 };
    }
  }
  fail('wrong_code', 403, 'code');
});
// First Super Admin: works once, only with the ADMIN_SETUP_KEY secret.
on('POST', '/setup', 'public', async (c, b) => {
  await limit(c, 'setup:' + c.ip, 5, 3600);
  if (!c.env.ADMIN_SETUP_KEY || c.env.ADMIN_SETUP_KEY.length < 16 || !timingSafeEqual(await sha256Hex(String(b.key ?? '')), await sha256Hex(c.env.ADMIN_SETUP_KEY))) fail('forbidden', 403, 'key');
  if (await one(c.db, "SELECT 1 x FROM user_roles WHERE role = 'super_admin'")) fail('setup_done', 409);
  const id = await addUser(c, b, ['super_admin', 'buyer']);
  await run(c.db, 'UPDATE users SET phone_verified = 1 WHERE id = ?', id);
  await audit(c.db, id, 'setup.super_admin');
  return { token: await session(c, id, false) };
});

// ------------------------------------------------------------------ photos
on('POST', '/photos', 'user', async (c, b) => {
  await limit(c, 'photo:' + c.user.id, 60, 3600);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data ?? '')) ?? fail('photo');
  if (m[2].length > 1_400_000) fail('photo');
  const h = atob(m[2].slice(0, 24)), ok = { 'image/jpeg': h.startsWith('\xff\xd8\xff'), 'image/png': h.startsWith('\x89PNG'), 'image/webp': h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP' }[m[1]];
  if (!ok) fail('photo');
  const id = randomToken(12);
  if (c.env.PHOTOS) await c.env.PHOTOS.put(id, Uint8Array.from(atob(m[2]), (x) => x.charCodeAt(0)));
  await run(c.db, 'INSERT INTO photos (id, user_id, mime, data, r2, created_at) VALUES (?,?,?,?,?,?)', id, c.user.id, m[1], c.env.PHOTOS ? '' : m[2], c.env.PHOTOS ? 1 : 0, now());
  return { id };
});
on('GET', '/photos/:id', 'public', async (c, b, [id]) => {
  const p = (await one(c.db, 'SELECT mime, data, r2 FROM photos WHERE id = ?', id)) ?? fail('not_found', 404);
  const file = p.r2 ? ((await c.env.PHOTOS?.get(id))?.body ?? fail('not_found', 404)) : Uint8Array.from(atob(p.data), (x) => x.charCodeAt(0));
  return new Response(file, { headers: { 'content-type': p.mime, 'cache-control': 'public, max-age=31536000, immutable' } });
});

// ------------------------------------------------------------------ listings
const CARD = `l.id, l.title, l.qty, l.unit, l.price, l.city_id, l.place, l.delivery, l.status, l.seller_type, l.item_id, l.cond, l.created_at, l.expires_at, (l.featured_until > unixepoch() OR u.plan_until > unixepoch()) featured, l.featured_until > unixepoch() pinned,
  i.art, i.category_id, u.name seller, u.badge, (SELECT id FROM photos p WHERE p.listing_id = l.id ORDER BY sort LIMIT 1) photo`;
const FROM = 'FROM listings l JOIN items i ON i.id = l.item_id JOIN users u ON u.id = l.user_id JOIN cities ct ON ct.id = l.city_id';
on('GET', '/listings', 'public', async (c, _, __, q) => {
  const w = [LIVE, "u.status = 'active'"], a = [now()];
  for (const t of norm(q.get('q')).split(' ').filter(Boolean).slice(0, 6)) { w.push('instr(l.search, ?) > 0'); a.push(t); }
  for (const [k, col] of [['cat', 'i.category_id'], ['item', 'l.item_id'], ['city', 'l.city_id'], ['district', 'ct.district_id'], ['seller', 'l.user_id']]) if (q.get(k)) { w.push(col + ' = ?'); a.push(int(q.get(k), 1, 1e9)); }
  if (q.get('type')) { w.push('l.seller_type = ?'); a.push(pick(q.get('type'), SELLERS)); }
  if (q.get('min')) { w.push('l.cmp_price >= ?'); a.push(num(q.get('min'), 0, 1e10)); }
  if (q.get('max')) { w.push('l.cmp_price <= ?'); a.push(num(q.get('max'), 0, 1e10)); }
  if (q.get('qty')) { w.push('l.qty_kg >= ?'); a.push(num(q.get('qty'), 0, 1e8) * 40); }
  const near = q.get('near') ? int(q.get('near'), 1, 1e9) : 0;
  if (near) a.push(near, near, near);
  const order = { low: 'l.cmp_price, l.id DESC', high: 'l.cmp_price DESC, l.id DESC' }[q.get('sort')]
    ?? `${c.set.show_featured === '1' ? '(l.featured_until > unixepoch() OR u.plan_until > unixepoch()) DESC,' : ''}${near ? 'l.city_id = ? DESC, (SELECT (o.lat - ct.lat) * (o.lat - ct.lat) + (o.lng - ct.lng) * (o.lng - ct.lng) * 0.75 FROM cities o WHERE o.id = ?) IS NULL, (SELECT (o.lat - ct.lat) * (o.lat - ct.lat) + (o.lng - ct.lng) * (o.lng - ct.lng) * 0.75 FROM cities o WHERE o.id = ?),' : ''} l.id DESC`;
  if (near && ['low', 'high'].includes(q.get('sort'))) a.splice(-3);
  const [lim, out] = paging(q);
  return out(await all(c.db, `SELECT ${CARD} ${FROM} WHERE ${w.join(' AND ')} ORDER BY ${order} ${lim}`, ...a));
});
on('GET', '/listings/:id', 'public', async (c, _, [id]) => {
  const l = (await one(c.db, `SELECT ${CARD}, l.user_id, l.descr, l.reason, l.cmp_price, u.phone, u.phone_verified, u.business, u.license_ok ${FROM} WHERE l.id = ? AND l.status <> 'deleted'`, id)) ?? fail('not_found', 404);
  const mine = c.user?.id === l.user_id, live = ['available', 'negotiation', 'sold'].includes(l.status);
  if (!live && !mine) { if (!c.user?.isAdmin || c.user.needs2) fail('not_found', 404); await inScope(c, l.city_id); }
  l.photos = (await all(c.db, 'SELECT id FROM photos WHERE listing_id = ? ORDER BY sort', l.id)).map((p) => p.id);
  l.phone = c.user ? '0' + l.phone.slice(2) : null; // numbers are only for logged-in people
  if (!mine) delete l.reason;
  l.stars = await stars(c, l.user_id);
  l.saved = c.user ? !!(await one(c.db, 'SELECT 1 x FROM favs WHERE user_id = ? AND listing_id = ?', c.user.id, l.id)) : false;
  l.rate = await one(c.db, 'SELECT day, min, max, avg, unit, source, verified FROM rates WHERE item_id = ? AND city_id = ? ORDER BY day DESC LIMIT 1', l.item_id, l.city_id);
  return { ...l, mine };
});
async function listingInput(c, b) {
  const u = c.user, item = await activeItem(c.db, b.item_id), city = await activeCity(c.db, b.city_id);
  const type = b.seller_type && u.roles.includes(b.seller_type) ? pick(b.seller_type, SELLERS) : u.roles.find((r) => SELLERS.includes(r));
  if (!type) fail('need_role', 403);
  if (item.needs_license && !u.license_ok) fail('license', 403);
  const unit = pick(b.unit, Object.keys(UNITS), 'unit'), qty = num(b.qty, 0.01, 1e7, 'qty'), price = int(b.price, 1, 1e9, 'price');
  const title = str(b.title, 80, 'title') || item.name_ur, place = str(b.place, 80, 'place'), descr = str(b.descr, 1500, 'descr');
  return { item, city, v: { item_id: item.id, city_id: city.id, title, descr, qty, unit, price, cmp_price: perMaund(price, unit), qty_kg: qty * (UNITS[unit] ?? 0), place, delivery: pick(b.delivery, DELIVERY, 'delivery'), seller_type: type, cond: pick(b.cond ?? '', ['', 'new', 'used'], 'cond'), search: searchText(item, city, title, place, descr.slice(0, 200)) } };
}
async function linkPhotos(c, id, ids) {
  ids = (Array.isArray(ids) ? ids : []).slice(0, +c.set.max_photos).map(String);
  await batch(c.db, [['UPDATE photos SET listing_id = NULL WHERE listing_id = ? AND user_id = ?', id, c.user.id], ...ids.map((p, i) => ['UPDATE photos SET listing_id = ?, sort = ? WHERE id = ? AND user_id = ? AND listing_id IS NULL', id, i, p, c.user.id])]);
}
/** Tell people who are looking for this item in the same district. */
async function matchListing(c, l) {
  const rows = await all(c.db, `SELECT DISTINCT d.user_id FROM demands d JOIN cities a ON a.id = d.city_id JOIN cities b ON b.id = ?
    WHERE d.item_id = ? AND d.status = 'open' AND d.expires_at > ? AND a.district_id = b.district_id AND d.user_id <> ? LIMIT 40`, l.city_id, l.item_id, now(), l.user_id);
  if (rows.length) await batch(c.db, rows.map((r) => note(r.user_id, 'match_listing', l.title, 'listing-' + l.id)));
}
on('POST', '/listings', 'user', async (c, b) => {
  await limit(c, 'list:' + c.user.id, 30, DAY);
  const { v } = await listingInput(c, b), status = c.set.approve_listings === '1' ? 'pending' : 'available', k = Object.keys(v);
  const r = await run(c.db, `INSERT INTO listings (user_id, status, created_at, expires_at, ${k}) VALUES (?,?,?,?,${k.map(() => '?')})`, c.user.id, status, now(), now() + c.set.listing_days * DAY, ...Object.values(v));
  await linkPhotos(c, r.last_row_id, b.photos);
  if (status === 'available') await matchListing(c, { ...v, id: r.last_row_id, user_id: c.user.id });
  return { id: r.last_row_id, status };
});
/** The last agreed offer becomes the deal. Commission is counted only when the Super Admin has switched it on. */
const stars = async (c, uid) => one(c.db, 'SELECT round(avg(stars), 1) avg, count(*) n FROM reviews WHERE about_id = ?', uid);
on('GET', '/sellers/:id', 'public', async (c, _, [id]) => {
  const u = (await one(c.db, "SELECT id, name, city_id, business, badge, phone_verified, license_ok, created_at FROM users WHERE id = ? AND status = 'active'", id)) ?? fail('not_found', 404);
  return { ...u, stars: await stars(c, u.id), deals: (await one(c.db, "SELECT count(*) n FROM deals WHERE seller_id = ? AND status = 'done'", u.id)).n, listings: await all(c.db, `SELECT ${CARD} ${FROM} WHERE ${LIVE} AND l.user_id = ? ORDER BY l.id DESC LIMIT 40`, now(), u.id) };
});
// One rating per person per deal, only between the two people who agreed it.
on('POST', '/deals/:id/rate', 'user', async (c, b, [id]) => {
  const d = (await one(c.db, "SELECT * FROM deals WHERE id = ?1 AND (seller_id = ?2 OR buyer_id = ?2) AND status <> 'cancelled'", id, c.user.id)) ?? fail('not_found', 404);
  const n = num(b.stars, 1, 5, 'stars');
  if (!Number.isInteger(n)) fail('bad_input', 400, 'stars');
  await run(c.db, 'INSERT INTO reviews (deal_id, by_id, about_id, stars, created_at) VALUES (?1,?2,?3,?4,?5) ON CONFLICT (deal_id, by_id) DO UPDATE SET stars = ?4', d.id, c.user.id, d.seller_id === c.user.id ? d.buyer_id : d.seller_id, n, now());
  return { ok: 1 };
});
on('POST', '/favs', 'user', async (c, b) => {
  const id = int(b.listing_id, 1, 1e12);
  if ((await run(c.db, 'DELETE FROM favs WHERE user_id = ? AND listing_id = ?', c.user.id, id)).changes) return { saved: false };
  if (!(await one(c.db, 'SELECT 1 x FROM listings l WHERE l.id = ? AND ' + LIVE, id, now()))) fail('closed', 409);
  await run(c.db, 'INSERT INTO favs (user_id, listing_id, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING', c.user.id, id, now());
  return { saved: true };
});
on('GET', '/favs', 'user', async (c) => ({ rows: await all(c.db, `SELECT ${CARD} ${FROM} JOIN favs f ON f.listing_id = l.id WHERE f.user_id = ? AND l.status IN ('available','negotiation','sold') ORDER BY f.created_at DESC LIMIT 100`, c.user.id) }));
async function dealDone(c, kind, id) {
  const d = await one(c.db, "SELECT * FROM deals WHERE kind = ? AND target_id = ? AND status = 'agreed' ORDER BY id DESC LIMIT 1", kind, id);
  if (d) await batch(c.db, [d.seller_id, d.buyer_id].map((u) => note(u, 'rate_deal', d.title, 'mine')));
  const pc = c.set.commission_on === '1' ? Number(c.set.commission_percent) || 0 : 0;
  await batch(c.db, [["UPDATE deals SET status = 'done', commission = CAST(round(amount * ? / 100.0) AS INTEGER) WHERE id = (SELECT max(id) FROM deals WHERE kind = ? AND target_id = ? AND status = 'agreed')", pc, kind, id], ["UPDATE deals SET status = 'cancelled' WHERE kind = ? AND target_id = ? AND status = 'agreed'", kind, id]]);
}
const myListing = async (c, id) => { const l = (await one(c.db, "SELECT * FROM listings WHERE id = ? AND status <> 'deleted'", id)) ?? fail('not_found', 404); return l.user_id === c.user.id ? l : fail('forbidden', 403); };
on('POST', '/listings/:id', 'user', async (c, b, [id]) => {
  const l = await myListing(c, id), { v } = await listingInput(c, b);
  if (l.status === 'hidden') fail('forbidden', 403);
  const status = c.set.approve_listings === '1' ? 'pending' : 'available', k = Object.keys(v);
  await run(c.db, `UPDATE listings SET ${k.map((x) => x + ' = ?')}, status = ?, reason = '', expires_at = ? WHERE id = ?`, ...Object.values(v), status, now() + c.set.listing_days * DAY, l.id);
  await linkPhotos(c, l.id, b.photos);
  return { id: l.id, status };
});
on('POST', '/listings/:id/status', 'user', async (c, b, [id]) => {
  const l = await myListing(c, id), to = pick(b.status, ['available', 'negotiation', 'sold', 'deleted', 'renew']);
  if (to !== 'deleted' && !['available', 'negotiation', 'sold'].includes(l.status)) fail('forbidden', 403);
  if (to === 'renew') await run(c.db, "UPDATE listings SET status = 'available', expires_at = ? WHERE id = ?", now() + c.set.listing_days * DAY, l.id);
  else await run(c.db, 'UPDATE listings SET status = ? WHERE id = ?', to, l.id);
  if (to === 'sold') await dealDone(c, 'listing', l.id);
  if (to === 'available' || to === 'deleted') await run(c.db, "UPDATE deals SET status = 'cancelled' WHERE kind = 'listing' AND target_id = ? AND status = 'agreed'", l.id);
  return { ok: 1 };
});

// ------------------------------------------------------------------ demands (buy requirements)
const DCARD = "d.id, d.item_id, d.city_id, d.qty, d.unit, d.price, d.delivery, d.descr, d.status, d.created_at, d.expires_at, d.user_id, u.name buyer, u.badge, i.art";
const DFROM = 'FROM demands d JOIN users u ON u.id = d.user_id JOIN items i ON i.id = d.item_id JOIN cities ct ON ct.id = d.city_id';
on('GET', '/demands', 'public', async (c, _, __, q) => {
  const w = ["d.status = 'open' AND d.expires_at > ? AND u.status = 'active'"], a = [now()];
  for (const t of norm(q.get('q')).split(' ').filter(Boolean).slice(0, 6)) { w.push('instr(d.search, ?) > 0'); a.push(t); }
  for (const [k, col] of [['cat', 'i.category_id'], ['item', 'd.item_id'], ['city', 'd.city_id'], ['district', 'ct.district_id']]) if (q.get(k)) { w.push(col + ' = ?'); a.push(int(q.get(k), 1, 1e9)); }
  const [lim, out] = paging(q);
  return out(await all(c.db, `SELECT ${DCARD} ${DFROM} WHERE ${w.join(' AND ')} ORDER BY d.id DESC ${lim}`, ...a));
});
on('GET', '/demands/:id', 'public', async (c, _, [id]) => {
  const d = (await one(c.db, `SELECT ${DCARD}, u.phone, u.phone_verified, u.business ${DFROM} WHERE d.id = ?`, id)) ?? fail('not_found', 404);
  const mine = c.user?.id === d.user_id;
  if (d.status === 'hidden' && !mine && !c.user?.isAdmin) fail('not_found', 404);
  d.phone = c.user ? '0' + d.phone.slice(2) : null;
  return { ...d, mine };
});
on('POST', '/demands', 'user', async (c, b) => {
  await limit(c, 'demand:' + c.user.id, 20, DAY);
  const item = await activeItem(c.db, b.item_id), city = await activeCity(c.db, b.city_id), descr = str(b.descr, 1000, 'descr');
  const r = await run(c.db, 'INSERT INTO demands (user_id, item_id, city_id, qty, unit, price, delivery, descr, search, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', c.user.id, item.id, city.id,
    num(b.qty, 0.01, 1e7, 'qty'), pick(b.unit, Object.keys(UNITS), 'unit'), b.price ? int(b.price, 1, 1e9, 'price') : null, pick(b.delivery, DELIVERY, 'delivery'), descr, searchText(item, city, descr), now(), now() + c.set.demand_days * DAY);
  const id = r.last_row_id;
  const sellers = await all(c.db, `SELECT DISTINCT l.user_id FROM listings l JOIN cities a ON a.id = l.city_id WHERE l.item_id = ? AND ${LIVE} AND a.district_id = ? AND l.user_id <> ? LIMIT 40`, item.id, now(), city.district_id, c.user.id);
  if (sellers.length) await batch(c.db, sellers.map((s) => note(s.user_id, 'match_demand', item.name_ur, 'demand-' + id)));
  return { id };
});
on('POST', '/demands/:id/close', 'user', async (c, _, [id]) => {
  const r = await run(c.db, "UPDATE demands SET status = 'closed' WHERE id = ? AND user_id = ?", id, c.user.id);
  if (!r.changes) fail('not_found', 404);
  await dealDone(c, 'demand', id);
  return { ok: 1 };
});

// ------------------------------------------------------------------ transport
const VCARD = 'v.id, v.type, v.capacity_kg, v.city_id, v.routes, v.charges, v.charge_per, v.descr, v.status, v.user_id, v.created_at, u.name owner, u.badge, u.phone, u.phone_verified';
const VTYPES = ['trolley', 'truck', 'mazda', 'pickup', 'container'];
on('GET', '/vehicles', 'public', async (c, _, __, q) => {
  const w = ["v.status = 'available' AND u.status = 'active'"], a = [];
  if (q.get('type')) { w.push('v.type = ?'); a.push(pick(q.get('type'), VTYPES)); }
  if (q.get('city')) { w.push('v.city_id = ?'); a.push(int(q.get('city'), 1, 1e9)); }
  if (q.get('kg')) { w.push('v.capacity_kg >= ?'); a.push(num(q.get('kg'), 0, 1e6)); }
  const [lim, out] = paging(q);
  const r = out(await all(c.db, `SELECT ${VCARD} FROM vehicles v JOIN users u ON u.id = v.user_id WHERE ${w.join(' AND ')} ORDER BY v.id DESC ${lim}`, ...a));
  r.rows.forEach((v) => { v.phone = c.user ? '0' + v.phone.slice(2) : null; v.mine = c.user?.id === v.user_id; });
  return r;
});
on('POST', '/vehicles', 'user', async (c, b) => {
  if (!c.user.roles.includes('transporter')) fail('need_role', 403);
  await limit(c, 'veh:' + c.user.id, 20, DAY);
  const city = await activeCity(c.db, b.city_id), status = c.set.approve_vehicles === '1' ? 'pending' : 'available';
  const r = await run(c.db, 'INSERT INTO vehicles (user_id, type, capacity_kg, city_id, routes, charges, charge_per, descr, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', c.user.id, pick(b.type, VTYPES, 'type'),
    int(b.capacity_kg, 100, 100000, 'capacity_kg'), city.id, str(b.routes, 200, 'routes'), b.charges ? int(b.charges, 1, 1e7, 'charges') : null, pick(b.charge_per ?? 'trip', ['trip', 'km', 'maund'], 'charge_per'), str(b.descr, 500, 'descr'), status, now());
  return { id: r.last_row_id, status };
});
on('POST', '/vehicles/:id/status', 'user', async (c, b, [id]) => {
  const v = await one(c.db, 'SELECT * FROM vehicles WHERE id = ? AND user_id = ?', id, c.user.id) ?? fail('not_found', 404), to = pick(b.status, ['available', 'busy', 'deleted']);
  if (to !== 'deleted' && !['available', 'busy'].includes(v.status)) fail('forbidden', 403);
  await run(c.db, 'UPDATE vehicles SET status = ? WHERE id = ?', to, v.id);
  return { ok: 1 };
});

on('GET', '/mine', 'user', async (c) => ({
  listings: await all(c.db, `SELECT ${CARD}, l.reason, l.expires_at < unixepoch() expired ${FROM} WHERE l.user_id = ? AND l.status <> 'deleted' ORDER BY l.id DESC LIMIT 100`, c.user.id),
  demands: await all(c.db, `SELECT ${DCARD}, d.expires_at < unixepoch() expired ${DFROM} WHERE d.user_id = ? ORDER BY d.id DESC LIMIT 100`, c.user.id),
  vehicles: await all(c.db, "SELECT * FROM vehicles WHERE user_id = ? AND status <> 'deleted' ORDER BY id DESC LIMIT 50", c.user.id),
  deals: await all(c.db, "SELECT id, title, price, qty, unit, amount, commission, paid, status, created_at, seller_id = ?1 selling, (SELECT stars FROM reviews WHERE deal_id = deals.id AND by_id = ?1) stars FROM deals WHERE (seller_id = ?1 OR buyer_id = ?1) AND status <> 'cancelled' ORDER BY id DESC LIMIT 50", c.user.id),
  orders: await all(c.db, 'SELECT o.id, o.amount, o.status, o.until, o.created_at, p.name_en, p.name_ur FROM orders o JOIN plans p ON p.id = o.plan_id WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 20', c.user.id),
}));

// ------------------------------------------------------------------ talk and offers
async function target(c, kind, id) {
  if (kind === 'listing') { const l = await one(c.db, `SELECT l.id, l.user_id, l.title, l.unit FROM listings l WHERE l.id = ? AND ${LIVE}`, id, now()); return l ?? fail('closed', 409); }
  if (kind === 'demand') { const d = await one(c.db, "SELECT d.id, d.user_id, d.unit, i.name_ur title FROM demands d JOIN items i ON i.id = d.item_id WHERE d.id = ? AND d.status = 'open' AND d.expires_at > ?", id, now()); return d ?? fail('closed', 409); }
  const v = await one(c.db, "SELECT id, user_id, type title, 'piece' unit FROM vehicles WHERE id = ? AND status = 'available'", id); return v ?? fail('closed', 409);
}
const messageInput = (b, unit) => {
  const offer = b.price !== undefined && b.price !== null && b.price !== '';
  return { body: str(b.body, 1000, 'body', offer ? 0 : 1), price: offer ? int(b.price, 1, 1e9, 'price') : null, qty: offer ? num(b.qty, 0.01, 1e7, 'qty') : null, unit: offer ? unit : null, offer: offer ? 'pending' : null };
};
const blocked = (c, a) => one(c.db, 'SELECT user_id FROM blocks WHERE (user_id = ?1 AND other_id = ?2) OR (user_id = ?2 AND other_id = ?1)', c.user.id, a);
async function post(c, th, m) {
  const other = th.from_id === c.user.id ? th.to_id : th.from_id;
  if (await blocked(c, other)) fail('blocked', 403);
  await batch(c.db, [
    ...(m.offer ? [["UPDATE messages SET offer = 'replaced' WHERE thread_id = ? AND offer = 'pending'", th.id]] : []),
    ['INSERT INTO messages (thread_id, sender_id, body, price, qty, unit, offer, created_at) VALUES (?,?,?,?,?,?,?,?)', th.id, c.user.id, m.body, m.price, m.qty, m.unit, m.offer, now()],
    ['UPDATE threads SET last_at = ? WHERE id = ?', now(), th.id], note(other, m.offer ? 'offer' : 'message', th.title, 'chat-' + th.id)]);
}
on('POST', '/threads', 'user', async (c, b) => {
  await limit(c, 'thread:' + c.user.id, 60, DAY);
  const kind = pick(b.kind, ['listing', 'demand', 'vehicle']), t = await target(c, kind, int(b.target_id, 1, 1e12)), m = messageInput(b, t.unit);
  if (t.user_id === c.user.id) fail('own', 409);
  if (await blocked(c, t.user_id)) fail('blocked', 403);
  await run(c.db, 'INSERT INTO threads (kind, target_id, from_id, to_id, title, last_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING', kind, t.id, c.user.id, t.user_id, t.title, now());
  const th = await one(c.db, 'SELECT * FROM threads WHERE kind = ? AND target_id = ? AND from_id = ?', kind, t.id, c.user.id);
  await post(c, th, m);
  return { id: th.id };
});
const myThread = async (c, id) => (await one(c.db, 'SELECT * FROM threads WHERE id = ?1 AND (from_id = ?2 OR to_id = ?2)', id, c.user.id)) ?? fail('not_found', 404);
on('GET', '/threads', 'user', async (c) => ({ rows: await all(c.db, `SELECT t.id, t.kind, t.title, t.last_at, u.name other, m.body, m.price, m.offer, m.unit, m.sender_id = ?1 mine FROM threads t
  JOIN users u ON u.id = CASE WHEN t.from_id = ?1 THEN t.to_id ELSE t.from_id END JOIN messages m ON m.id = (SELECT max(id) FROM messages WHERE thread_id = t.id) WHERE t.from_id = ?1 OR t.to_id = ?1 ORDER BY t.last_at DESC LIMIT 100`, c.user.id) }));
on('GET', '/threads/:id', 'user', async (c, _, [id]) => {
  const t = await myThread(c, id), other = await one(c.db, 'SELECT id, name, phone, badge, phone_verified FROM users WHERE id = ?', t.from_id === c.user.id ? t.to_id : t.from_id);
  await run(c.db, 'UPDATE notes SET seen = 1 WHERE user_id = ? AND link = ?', c.user.id, 'chat-' + t.id);
  const open = await target(c, t.kind, t.target_id).catch(() => null);
  const bl = await one(c.db, 'SELECT 1 x FROM blocks WHERE user_id = ? AND other_id = ?', c.user.id, other.id);
  return { ...t, blocked: !!bl, open: !!open, unit: open?.unit, other: { ...other, phone: '0' + other.phone.slice(2) }, messages: (await all(c.db, 'SELECT id, sender_id = ? mine, body, price, qty, unit, offer, created_at FROM messages WHERE thread_id = ? ORDER BY id DESC LIMIT 200', c.user.id, t.id)).reverse() };
});
on('POST', '/threads/:id', 'user', async (c, b, [id]) => {
  await limit(c, 'msg:' + c.user.id, 120, 3600);
  const t = await myThread(c, id);
  const tg = await target(c, t.kind, t.target_id).catch(() => null);
  const m = messageInput(b, tg?.unit);
  if (m.offer && !tg) fail('closed', 409);
  await post(c, t, m);
  return { ok: 1 };
});
on('POST', '/offers/:id', 'user', async (c, b, [id]) => {
  const m = (await one(c.db, 'SELECT * FROM messages WHERE id = ? AND offer IS NOT NULL', id)) ?? fail('not_found', 404), t = await myThread(c, m.thread_id), to = pick(b.answer, ['accepted', 'rejected']);
  if (m.sender_id === c.user.id) fail('forbidden', 403);
  if (to === 'accepted') await target(c, t.kind, t.target_id);
  const r = await run(c.db, "UPDATE messages SET offer = ? WHERE id = ? AND offer = 'pending'", to, m.id);
  if (!r.changes) fail('closed', 409);
  await batch(c.db, [note(m.sender_id, 'offer_' + to, t.title, 'chat-' + t.id), ['UPDATE threads SET last_at = ? WHERE id = ?', now(), t.id],
    ...(to === 'accepted' && t.kind !== 'vehicle' ? [["UPDATE deals SET status = 'cancelled' WHERE thread_id = ? AND status = 'agreed'", t.id], ['INSERT INTO deals (thread_id, kind, target_id, seller_id, buyer_id, title, price, qty, unit, amount, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', t.id, t.kind, t.target_id, ...(t.kind === 'listing' ? [t.to_id, t.from_id] : [t.from_id, t.to_id]), t.title, m.price, m.qty, m.unit, Math.round(m.price * m.qty), now()]] : []),
    ...(to === 'accepted' && t.kind === 'listing' ? [["UPDATE listings SET status = 'negotiation' WHERE id = ? AND status = 'available'", t.target_id]] : [])]);
  return { ok: 1 };
});

// ------------------------------------------------------------------ mandi rates
const RATE = 'r.id, r.item_id, r.city_id, r.day, r.unit, r.min, r.max, r.avg, r.source, r.verified';
on('GET', '/rates', 'public', async (c, _, __, q) => {
  // newest rate of every item in every (chosen) city, with the one before it for the change arrow
  const w = [], a = [];
  if (q.get('city')) { w.push('r.city_id = ?'); a.push(int(q.get('city'), 1, 1e9)); }
  if (q.get('district')) { w.push('ct.district_id = ?'); a.push(int(q.get('district'), 1, 1e9)); }
  if (q.get('item')) { w.push('r.item_id = ?'); a.push(int(q.get('item'), 1, 1e9)); }
  const rows = await all(c.db, `SELECT * FROM (SELECT ${RATE}, lead(r.avg) OVER w prev, lead(r.unit) OVER w prev_unit, row_number() OVER w n, i.sort isort, ct.sort csort FROM rates r JOIN items i ON i.id = r.item_id JOIN cities ct ON ct.id = r.city_id
    WHERE i.active = 1 AND ct.active = 1 ${w.map((x) => 'AND ' + x).join(' ')} WINDOW w AS (PARTITION BY r.item_id, r.city_id ORDER BY r.day DESC)) WHERE n = 1 ORDER BY isort, csort LIMIT 300`, ...a);
  return { rows: rows.map(({ n, isort, csort, prev_unit, ...r }) => ({ ...r, prev: prev_unit === r.unit ? r.prev : null })) };
});
on('GET', '/rates/history', 'public', async (c, _, __, q) => ({
  rows: (await all(c.db, `SELECT ${RATE} FROM rates r WHERE r.item_id = ? AND r.city_id = ? ORDER BY r.day DESC LIMIT 60`, int(q.get('item'), 1, 1e9), int(q.get('city'), 1, 1e9))).reverse(),
  cities: await all(c.db, `SELECT ${RATE} FROM rates r JOIN cities ct ON ct.id = r.city_id WHERE ct.active = 1 AND r.item_id = ?1 AND r.day = (SELECT max(day) FROM rates x WHERE x.item_id = ?1 AND x.city_id = r.city_id) ORDER BY r.avg DESC`, int(q.get('item'), 1, 1e9)),
  following: c.user ? !!(await one(c.db, 'SELECT 1 x FROM follows WHERE user_id = ? AND item_id = ?', c.user.id, q.get('item'))) : false,
}));
on('POST', '/follow', 'user', async (c, b) => {
  const id = (await activeItem(c.db, b.item_id)).id;
  if ((await run(c.db, 'DELETE FROM follows WHERE user_id = ? AND item_id = ?', c.user.id, id)).changes) return { following: false };
  await run(c.db, 'INSERT INTO follows (user_id, item_id) VALUES (?,?)', c.user.id, id);
  return { following: true };
});

// Verified arhtis send today's rate; an admin publishes it.
on('POST', '/rate-tips', 'user', async (c, b) => {
  if (!c.user.badge || !c.user.roles.includes('arhti')) fail('badge', 403);
  await limit(c, 'tip:' + c.user.id, 80, DAY);
  const item = await activeItem(c.db, b.item_id), city = await activeCity(c.db, b.city_id), min = int(b.min, 1, 1e8, 'min'), max = int(b.max, 1, 1e8, 'max');
  if (!item.rateable) fail('bad_input', 400, 'item_id');
  if (max < min) fail('rate_order', 400, 'max');
  await run(c.db, "INSERT INTO rate_tips (user_id, item_id, city_id, day, min, max, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT (user_id, item_id, city_id, day) DO UPDATE SET min = ?5, max = ?6, status = 'pending'", c.user.id, item.id, city.id, pkDay(), min, max, now());
  return { ok: 1 };
});
on('GET', '/admin/tips', 'admin', async (c) => { const [s, ...a] = scope(c, 't.city_id'); return { rows: await all(c.db, `SELECT t.*, u.name, u.business FROM rate_tips t JOIN users u ON u.id = t.user_id WHERE ${s} AND t.status = 'pending' ORDER BY t.id LIMIT 200`, ...a) }; });
on('POST', '/admin/tips/:id', 'admin', async (c, b, [id]) => {
  const t = (await one(c.db, "SELECT t.*, u.name FROM rate_tips t JOIN users u ON u.id = t.user_id WHERE t.id = ? AND t.status = 'pending'", id)) ?? fail('not_found', 404), ok = pick(b.action, ['approve', 'reject']) === 'approve';
  await inScope(c, t.city_id);
  if (ok) await saveRate(c, { item_id: t.item_id, city_id: t.city_id, day: t.day, min: t.min, max: t.max, unit: 'maund', source: ('آڑھتی: ' + t.name).slice(0, 80), verified: 1 });
  await batch(c.db, [['UPDATE rate_tips SET status = ? WHERE id = ?', ok ? 'approved' : 'rejected', t.id], ...(ok ? [note(t.user_id, 'tip_ok', '', `rate-${t.item_id}-${t.city_id}`)] : [])]);
  return { ok: 1 };
});

// ------------------------------------------------------------------ packages: the user pays by JazzCash / Easypaisa and gives the transaction number; an admin checks it
on('POST', '/orders', 'user', async (c, b) => {
  if (c.set.show_plans !== '1') fail('not_found', 404);
  await limit(c, 'order:' + c.user.id, 10, DAY);
  const p = (await one(c.db, 'SELECT * FROM plans WHERE id = ? AND active = 1', int(b.plan_id, 1, 1e9))) ?? fail('not_found', 404), list = p.kind === 'feature' ? (await myListing(c, int(b.listing_id, 1, 1e12, 'listing_id'))).id : null;
  const method = p.price ? pick(b.method, ['jazzcash', 'easypaisa'], 'method') : 'free', ref = p.price ? str(b.ref, 40, 'ref', 6).replace(/\s/g, '').toUpperCase() : '';
  if (p.price && !c.set['pay_' + method]) fail('bad_input', 400, 'method');
  if (await one(c.db, "SELECT 1 x FROM orders WHERE user_id = ? AND plan_id = ? AND listing_id IS ? AND status = 'pending'", c.user.id, p.id, list)) fail('exists', 409);
  try { await run(c.db, 'INSERT INTO orders (user_id, plan_id, listing_id, amount, method, ref, created_at) VALUES (?,?,?,?,?,?,?)', c.user.id, p.id, list, p.price, method, ref, now()); }
  catch (e) { if (/UNIQUE/i.test(e.message)) fail('ref_used', 409, 'ref'); throw e; }
  return { ok: 1 };
});
on('GET', '/admin/money', 'super', async (c) => ({
  orders: await all(c.db, "SELECT o.*, p.name_en, p.name_ur, u.name, u.phone, l.title FROM orders o JOIN plans p ON p.id = o.plan_id JOIN users u ON u.id = o.user_id LEFT JOIN listings l ON l.id = o.listing_id ORDER BY o.status = 'pending' DESC, o.id DESC LIMIT 60"),
  deals: await all(c.db, "SELECT d.*, s.name seller, b.name buyer FROM deals d JOIN users s ON s.id = d.seller_id JOIN users b ON b.id = d.buyer_id WHERE d.status <> 'cancelled' ORDER BY d.commission > d.paid DESC, d.id DESC LIMIT 60"),
  total: await one(c.db, "SELECT (SELECT coalesce(sum(amount), 0) FROM orders WHERE status = 'approved' AND created_at > ?1) packages, (SELECT coalesce(sum(paid), 0) FROM deals WHERE created_at > ?1) commission, (SELECT coalesce(sum(commission - paid), 0) FROM deals WHERE status = 'done') due, (SELECT coalesce(sum(amount), 0) FROM deals WHERE status = 'done' AND created_at > ?1) traded", now() - 30 * DAY),
}));
on('POST', '/admin/orders/:id', 'super', async (c, b, [id]) => {
  const ok = pick(b.action, ['approve', 'reject']) === 'approve', o = (await one(c.db, "UPDATE orders SET status = ? WHERE id = ? AND status = 'pending' RETURNING *", ok ? 'approved' : 'rejected', id)) ?? fail('closed', 409);
  const p = await one(c.db, 'SELECT * FROM plans WHERE id = ?', o.plan_id), t = p.kind === 'dealer' ? 'users' : 'listings', col = p.kind === 'dealer' ? 'plan_until' : 'featured_until', target = p.kind === 'dealer' ? o.user_id : o.listing_id;
  if (ok) { // a renewal adds to the days that are left
    const r = await one(c.db, `UPDATE ${t} SET ${col} = max(${col}, ?) + ? WHERE id = ? RETURNING ${col} u`, now(), p.days * DAY, target);
    await run(c.db, 'UPDATE orders SET until = ? WHERE id = ?', r.u, o.id);
  }
  await batch(c.db, [note(o.user_id, ok ? 'order_approve' : 'order_reject', p.name_ur, 'packages')]);
  await audit(c.db, c.user.id, 'order.' + (ok ? 'approve' : 'reject'), o.id, { amount: o.amount, ref: o.ref });
  return { ok: 1 };
});
on('POST', '/admin/deals/:id/paid', 'super', async (c, _, [id]) => { const r = await run(c.db, "UPDATE deals SET paid = commission WHERE id = ? AND status = 'done'", id); if (!r.changes) fail('not_found', 404); await audit(c.db, c.user.id, 'commission.paid', id); return { ok: 1 }; });

// ------------------------------------------------------------------ notes and reports
on('GET', '/notes', 'user', async (c) => {
  const rows = await all(c.db, 'SELECT id, kind, body, link, seen, created_at FROM notes WHERE user_id = ? ORDER BY id DESC LIMIT 60', c.user.id);
  await run(c.db, 'UPDATE notes SET seen = 1 WHERE user_id = ? AND seen = 0', c.user.id);
  return { rows };
});
// For our Android app: what is new since the last look, already in the person's language. Marks nothing as seen.
on('GET', '/notes/new', 'user', async (c, _, __, q) => {
  const after = int(q.get('after') ?? -1, -1, 1e12), last = (await one(c.db, 'SELECT coalesce(max(id), 0) n FROM notes WHERE user_id = ?', c.user.id)).n;
  const rows = after < 0 ? [] : await all(c.db, 'SELECT id, kind, body, link FROM notes WHERE user_id = ? AND id > ? AND seen = 0 ORDER BY id DESC LIMIT 5', c.user.id, after);
  return { last, rows: rows.map((r) => ({ id: r.id, link: r.link, text: ((KIND[r.kind]?.[c.user.lang === 'en' ? 1 : 0] ?? '') + r.body).slice(0, 200) })) };
});
on('POST', '/reports', 'user', async (c, b) => {
  await limit(c, 'report:' + c.user.id, 20, DAY);
  const kind = pick(b.kind, ['listing', 'demand', 'vehicle', 'user']), id = int(b.target_id, 1, 1e12);
  if (!(await one(c.db, `SELECT 1 x FROM ${kind}s WHERE id = ?`, id))) fail('not_found', 404);
  await run(c.db, 'INSERT INTO reports (kind, target_id, user_id, reason, created_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING', kind, id, c.user.id, str(b.reason, 300, 'reason', 3), now());
  return { ok: 1 };
});

// ------------------------------------------------------------------ admin
function scope(c, col) { return (c.user.superA ? ['1=1'] : [`${col} IN (SELECT id FROM cities WHERE district_id = ?)`, c.user.district]); }
on('GET', '/admin/stats', 'admin', async (c) => {
  const count = async (table, where, ...a) => { const [s, ...sa] = scope(c, 'city_id'); return (await one(c.db, `SELECT count(*) n FROM ${table} WHERE ${where} AND ${s}`, ...a, ...sa)).n; };
  const [us, ...ua] = scope(c, 'u.city_id'), week = now() - 7 * DAY;
  return { users: await count('users', "substr(phone, 1, 1) <> 'x'"), tips: await count('rate_tips', "status = 'pending'"), orders: c.user.superA ? (await one(c.db, "SELECT count(*) n FROM orders WHERE status = 'pending'")).n : 0, users_new: await count('users', 'created_at > ?', week), unverified: await count('users', "phone_verified = 0 AND status = 'active'"),
    pending: await count('listings', "status = 'pending'"), live: await count('listings', "status IN ('available','negotiation') AND expires_at > ?", now()), sold: await count('listings', "status = 'sold'"),
    demands: await count('demands', "status = 'open' AND expires_at > ?", now()), vehicles_pending: await count('vehicles', "status = 'pending'"), vehicles: await count('vehicles', "status = 'available'"),
    rates_today: await count('rates', 'day = ?', pkDay()), reports: (await one(c.db, "SELECT count(*) n FROM reports WHERE status = 'open'")).n,
    offers: (await one(c.db, "SELECT count(*) n FROM messages WHERE offer = 'accepted'")).n,
    roles: await all(c.db, `SELECT r.role, count(*) n FROM user_roles r JOIN users u ON u.id = r.user_id WHERE ${us} GROUP BY r.role ORDER BY n DESC`, ...ua),
    top: await all(c.db, `SELECT i.name_en, i.name_ur, count(*) n FROM listings l JOIN items i ON i.id = l.item_id WHERE l.status <> 'deleted' GROUP BY i.id ORDER BY n DESC LIMIT 6`) };
});
on('GET', '/admin/users', 'admin', async (c, _, __, q) => {
  const [s, ...a] = scope(c, 'u.city_id'), w = [s, "substr(u.phone, 1, 1) <> 'x'"], t = str(q.get('q'), 60);
  if (t) { w.push('(instr(lower(u.name), ?) > 0 OR instr(u.phone, ?) > 0)'); a.push(t.toLowerCase(), t.replace(/\D/g, '').replace(/^0/, '') || '-'); }
  if (q.get('filter') === 'unverified') w.push('u.phone_verified = 0');
  if (q.get('filter') === 'license') w.push("u.license_no <> '' AND u.license_ok = 0");
  if (q.get('filter') === 'suspended') w.push("u.status = 'suspended'");
  const [lim, out] = paging(q), r = out(await all(c.db, `SELECT u.id, u.name, u.phone, u.city_id, u.business, u.status, u.phone_verified, u.verify_code, u.badge, u.license_no, u.license_ok, u.created_at,
    (SELECT group_concat(role) FROM user_roles WHERE user_id = u.id) roles, (SELECT district_id FROM user_roles WHERE user_id = u.id AND role = 'regional_admin') district FROM users u WHERE ${w.join(' AND ')} ORDER BY u.id DESC ${lim}`, ...a));
  r.rows.forEach((u) => { u.phone = '0' + u.phone.slice(2); u.roles = (u.roles ?? '').split(','); });
  return r;
});
on('POST', '/admin/users/:id', 'admin', async (c, b, [id]) => {
  const u = (await one(c.db, 'SELECT * FROM users WHERE id = ?', id)) ?? fail('not_found', 404), roles = (await all(c.db, 'SELECT role FROM user_roles WHERE user_id = ?', u.id)).map((r) => r.role);
  await inScope(c, u.city_id);
  if (u.id === c.user.id || (!c.user.superA && has({ roles }, ['super_admin', 'regional_admin']))) fail('forbidden', 403);
  const act = pick(b.action, ['verify', 'badge', 'license', 'suspend', 'activate', 'regional', 'password']), val = b.value ? 1 : 0;
  if (act === 'verify') await run(c.db, 'UPDATE users SET phone_verified = ? WHERE id = ?', val, u.id);
  if (act === 'badge') await run(c.db, 'UPDATE users SET badge = ? WHERE id = ?', val, u.id);
  if (act === 'license') { if (val && !u.license_no) fail('bad_input'); await run(c.db, 'UPDATE users SET license_ok = ? WHERE id = ?', val, u.id); }
  if (act === 'suspend') await batch(c.db, [["UPDATE users SET status = 'suspended' WHERE id = ?", u.id], ['DELETE FROM sessions WHERE user_id = ?', u.id]]);
  if (act === 'activate') await run(c.db, "UPDATE users SET status = 'active', failed = 0, locked_until = 0 WHERE id = ?", u.id);
  if (act === 'regional') {
    if (!c.user.superA || roles.includes('super_admin')) fail('forbidden', 403);
    await run(c.db, "DELETE FROM user_roles WHERE user_id = ? AND role = 'regional_admin'", u.id);
    if (b.district_id) { const d = (await one(c.db, 'SELECT id FROM districts WHERE id = ?', b.district_id)) ?? fail('bad_input'); await run(c.db, "INSERT INTO user_roles (user_id, role, district_id) VALUES (?, 'regional_admin', ?)", u.id, d.id); }
  }
  let password;
  if (act === 'password') { password = randomDigits(8); await batch(c.db, [['UPDATE users SET pass_hash = ?, failed = 0, locked_until = 0 WHERE id = ?', await hashPassword(password), u.id], ['DELETE FROM sessions WHERE user_id = ?', u.id]]); }
  await audit(c.db, c.user.id, 'user.' + act, u.id, { value: val, district: b.district_id });
  if (val && ['verify', 'badge', 'license'].includes(act)) await batch(c.db, [note(u.id, 'ok_' + act, '', 'account')]);
  return { ok: 1, password };
});
on('GET', '/admin/listings', 'admin', async (c, _, __, q) => {
  const [s, ...a] = scope(c, 'l.city_id'), [lim, out] = paging(q), st = q.get('status') || 'pending';
  return out(await all(c.db, `SELECT ${CARD}, l.descr, l.reason, l.user_id ${FROM} WHERE ${s} AND l.status = ? ORDER BY l.id ${st === 'pending' ? '' : 'DESC'} ${lim}`, ...a, pick(st, ['pending', 'available', 'negotiation', 'sold', 'rejected', 'hidden'])));
});
on('POST', '/admin/listings/:id', 'admin', async (c, b, [id]) => {
  const l = (await one(c.db, "SELECT * FROM listings WHERE id = ? AND status <> 'deleted'", id)) ?? fail('not_found', 404), act = pick(b.action, ['approve', 'reject', 'hide', 'feature', 'unfeature']);
  await inScope(c, l.city_id);
  const reason = act === 'reject' ? str(b.reason, 300, 'reason', 3) : '';
  if (act === 'approve') {
    await run(c.db, "UPDATE listings SET status = 'available', reason = '', expires_at = ? WHERE id = ?", now() + c.set.listing_days * DAY, l.id);
    if (l.status === 'pending') await matchListing(c, l);
  }
  if (act === 'reject' || act === 'hide') await run(c.db, 'UPDATE listings SET status = ?, reason = ? WHERE id = ?', act === 'hide' ? 'hidden' : 'rejected', reason, l.id);
  if (act === 'feature') await run(c.db, 'UPDATE listings SET featured_until = ? WHERE id = ?', now() + int(b.days ?? 7, 1, 365) * DAY, l.id);
  if (act === 'unfeature') await run(c.db, 'UPDATE listings SET featured_until = 0 WHERE id = ?', l.id);
  if (['approve', 'reject', 'hide'].includes(act)) await batch(c.db, [note(l.user_id, 'listing_' + act, l.title + (reason ? ' - ' + reason : ''), 'listing-' + l.id)]);
  await audit(c.db, c.user.id, 'listing.' + act, l.id, reason);
  return { ok: 1 };
});
on('GET', '/admin/vehicles', 'admin', async (c) => { const [s, ...a] = scope(c, 'v.city_id'); return { rows: (await all(c.db, `SELECT ${VCARD} FROM vehicles v JOIN users u ON u.id = v.user_id WHERE ${s} AND v.status <> 'deleted' ORDER BY v.status = 'pending' DESC, v.id DESC LIMIT 100`, ...a)).map((v) => ({ ...v, phone: '0' + v.phone.slice(2) })) }; });
on('POST', '/admin/vehicles/:id', 'admin', async (c, b, [id]) => {
  const v = (await one(c.db, "SELECT * FROM vehicles WHERE id = ? AND status <> 'deleted'", id)) ?? fail('not_found', 404), act = pick(b.action, ['approve', 'reject', 'hide']);
  await inScope(c, v.city_id);
  await run(c.db, 'UPDATE vehicles SET status = ? WHERE id = ?', { approve: 'available', reject: 'rejected', hide: 'hidden' }[act], v.id);
  await batch(c.db, [note(v.user_id, 'vehicle_' + act, '', 'mine')]);
  await audit(c.db, c.user.id, 'vehicle.' + act, v.id);
  return { ok: 1 };
});
on('GET', '/admin/rates', 'admin', async (c, _, __, q) => { const [s, ...a] = scope(c, 'r.city_id'); return { rows: await all(c.db, `SELECT ${RATE}, u.name by_name FROM rates r LEFT JOIN users u ON u.id = r.user_id WHERE ${s} AND r.day = ? ORDER BY r.city_id, r.id DESC`, ...a, str(q.get('day'), 10) || pkDay()) }; });
async function saveRate(c, b) {
  const item = await activeItem(c.db, b.item_id), city = await activeCity(c.db, b.city_id), day = str(b.day, 10, 'day', 10);
  await inScope(c, city.id);
  if (!item.rateable) fail('bad_input', 400, 'item_id');
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(Date.parse(day)) || day > pkDay()) fail('bad_input', 400, 'day'); // no rates for tomorrow
  const min = int(b.min, 1, 1e8, 'min'), max = int(b.max, 1, 1e8, 'max'), avg = b.avg ? int(b.avg, 1, 1e8, 'avg') : Math.round((min + max) / 2);
  if (max < min || avg < min || avg > max) fail('rate_order', 400, 'max');
  const old = await one(c.db, 'SELECT * FROM rates WHERE item_id = ? AND city_id = ? AND day = ?', item.id, city.id, day), ver = b.verified ? 1 : 0;
  await run(c.db, `INSERT INTO rates (item_id, city_id, day, unit, min, max, avg, source, verified, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT (item_id, city_id, day) DO UPDATE SET unit = excluded.unit, min = excluded.min, max = excluded.max, avg = excluded.avg, source = excluded.source, verified = excluded.verified, user_id = excluded.user_id`,
    item.id, city.id, day, pick(b.unit ?? 'maund', ['kg', 'maund', 'bag100'], 'unit'), min, max, avg, str(b.source, 80, 'source', 2), ver, c.user.id, now());
  await audit(c.db, c.user.id, old ? 'rate.change' : 'rate.add', `${item.name_en}/${city.name_en}/${day}`, { old: old && [old.min, old.avg, old.max], new: [min, avg, max] });
  if (!old && day === pkDay()) await run(c.db, "INSERT INTO notes (user_id, kind, body, link, created_at) SELECT f.user_id, 'rate', ?, ?, ? FROM follows f JOIN users u ON u.id = f.user_id JOIN cities x ON x.id = u.city_id WHERE f.item_id = ? AND x.district_id = ?", `${item.name_ur} - ${city.name_ur}: ${avg}`, 'rate-' + item.id + '-' + city.id, now(), item.id, city.district_id);
  return { ok: 1 };
}
on('POST', '/admin/rates', 'admin', saveRate);
on('POST', '/admin/rates/:id', 'admin', async (c, b, [id]) => {
  const r = (await one(c.db, 'SELECT * FROM rates WHERE id = ?', id)) ?? fail('not_found', 404), act = pick(b.action, ['verify', 'delete']);
  await inScope(c, r.city_id);
  await run(c.db, act === 'verify' ? 'UPDATE rates SET verified = 1 - verified WHERE id = ?' : 'DELETE FROM rates WHERE id = ?', r.id);
  await audit(c.db, c.user.id, 'rate.' + act, r.id, r);
  return { ok: 1 };
});
on('GET', '/admin/reports', 'admin', async (c) => {
  const rows = await all(c.db, `SELECT r.*, u.name by_name, coalesce(l.title, i.name_ur, v.type, p.name) title, coalesce(l.city_id, d.city_id, v.city_id, p.city_id) city_id FROM reports r JOIN users u ON u.id = r.user_id LEFT JOIN listings l ON r.kind = 'listing' AND l.id = r.target_id
    LEFT JOIN demands d ON r.kind = 'demand' AND d.id = r.target_id LEFT JOIN items i ON i.id = d.item_id LEFT JOIN vehicles v ON r.kind = 'vehicle' AND v.id = r.target_id LEFT JOIN users p ON r.kind = 'user' AND p.id = r.target_id WHERE r.status = 'open' ORDER BY r.id LIMIT 200`);
  if (c.user.superA) return { rows };
  const ids = (await all(c.db, 'SELECT id FROM cities WHERE district_id = ?', c.user.district)).map((x) => x.id);
  return { rows: rows.filter((r) => ids.includes(r.city_id)) };
});
on('POST', '/admin/reports/:id', 'admin', async (c, b, [id]) => {
  const r = (await one(c.db, 'SELECT * FROM reports WHERE id = ?', id)) ?? fail('not_found', 404), t = await one(c.db, `SELECT city_id FROM ${pick(r.kind, ['listing', 'demand', 'vehicle', 'user'])}s WHERE id = ?`, r.target_id);
  await inScope(c, t?.city_id);
  if (b.hide && r.kind === 'user') fail('bad_input'); // people are suspended from the People tab, with its own checks
  if (b.hide) await run(c.db, `UPDATE ${r.kind}s SET status = 'hidden' WHERE id = ?`, r.target_id);
  await run(c.db, "UPDATE reports SET status = 'closed' WHERE kind = ? AND target_id = ?", r.kind, r.target_id);
  await audit(c.db, c.user.id, b.hide ? 'report.hide' : 'report.dismiss', `${r.kind} ${r.target_id}`, r.reason);
  return { ok: 1 };
});

// Simple tables the Super Admin edits freely. Rows are switched off, never deleted, so old posts keep their names.
const flag = (v) => (v && v !== '0' ? 1 : 0), txt = (max, min = 0) => (v, f) => str(v, max, f, min), sort = (v) => int(v || 100, 0, 9999, 'sort');
const ref = (table) => async (v, f, db) => ((await one(db, `SELECT id FROM ${table} WHERE id = ?`, int(v, 1, 1e9, f))) ?? fail('bad_input', 400, f)).id;
const link = (v) => (/^(https:\/\/|$)/.test(v ?? '') ? str(v, 300, 'link') : fail('bad_input', 400, 'link'));
const TABLES = {
  districts: { name_en: txt(60, 2), name_ur: txt(60, 2), province: txt(40, 2), active: flag },
  cities: { name_en: txt(60, 2), name_ur: txt(60, 2), district_id: ref('districts'), lat: (v, f) => (v === '' || v == null ? null : num(v, 23, 38, f)), lng: (v, f) => (v === '' || v == null ? null : num(v, 60, 78, f)), sort, active: flag },
  categories: { name_en: txt(60, 2), name_ur: txt(60, 2), art: txt(20, 2), needs_license: flag, sort, active: flag },
  items: { name_en: txt(60, 2), name_ur: txt(60, 2), category_id: ref('categories'), aliases: txt(200), unit: (v) => pick(v, Object.keys(UNITS), 'unit'), art: txt(20, 2), rateable: flag, sort, active: flag },
  banners: { title_en: txt(120, 2), title_ur: txt(120, 2), sponsor: txt(60), link, sort, active: flag },
  plans: { kind: (v, f) => pick(v, ['feature', 'dealer'], f), name_en: txt(60, 2), name_ur: txt(60, 2), price: (v) => int(v || 0, 0, 1e7, 'price'), days: (v) => int(v || 30, 1, 3650, 'days'), detail_en: txt(200), detail_ur: txt(200), sort, active: flag },
};
on('GET', '/admin/table/:name', 'super', async (c, _, [name]) => { if (!Object.hasOwn(TABLES, name)) fail('not_found', 404); return { cols: Object.keys(TABLES[name]), rows: await all(c.db, `SELECT * FROM ${name} ORDER BY active DESC, id`) }; });
on('POST', '/admin/table/:name', 'super', async (c, b, [name]) => {
  if (!Object.hasOwn(TABLES, name)) fail('not_found', 404);
  const v = {};
  for (const [k, f] of Object.entries(TABLES[name])) v[k] = await f(b[k], k, c.db);
  const k = Object.keys(v), old = b.id ? (await one(c.db, `SELECT * FROM ${name} WHERE id = ?`, b.id)) ?? fail('not_found', 404) : null;
  try {
    if (old) await run(c.db, `UPDATE ${name} SET ${k.map((x) => x + ' = ?')} WHERE id = ?`, ...Object.values(v), old.id);
    else await run(c.db, `INSERT INTO ${name} (${k}) VALUES (${k.map(() => '?')})`, ...Object.values(v));
  } catch (e) { if (/UNIQUE/i.test(e.message)) fail('exists', 409, 'name_en'); throw e; }
  await audit(c.db, c.user.id, name + (old ? '.edit' : '.add'), old?.id ?? v.name_en ?? '', { old, new: v });
  return { ok: 1 };
});
const SETTINGS = { support_whatsapp: phone, approve_listings: flag, approve_vehicles: flag, listing_days: (v) => int(v, 1, 365, 'listing_days'), demand_days: (v) => int(v, 1, 365, 'demand_days'), max_photos: (v) => int(v, 1, 8, 'max_photos'),
  show_banners: flag, show_featured: flag, show_plans: flag, registration_open: flag, admin_2step: flag, notice_ur: txt(200), notice_en: txt(200), otp_on: flag, sms_daily: (v) => int(v, 1, 100000, 'sms_daily'), pay_name: txt(60), pay_jazzcash: txt(40), pay_easypaisa: txt(40), commission_on: flag, commission_percent: (v) => num(v || 0, 0, 20, 'commission_percent') };
on('GET', '/admin/settings', 'super', async (c) => ({ values: Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, c.set[k] ?? ''])), sms_ready: smsReady(c.env) }));
on('POST', '/admin/settings', 'super', async (c, b) => {
  const ch = [];
  for (const [k, f] of Object.entries(SETTINGS)) if (k in b) { const v = String(f(b[k], k)); if (v !== c.set[k]) ch.push([k, v]); }
  if (ch.length) await batch(c.db, ch.map(([k, v]) => ['INSERT INTO settings (k, v) VALUES (?,?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, v]));
  await audit(c.db, c.user.id, 'settings', '', Object.fromEntries(ch.map(([k, v]) => [k, [c.set[k], v]])));
  return { ok: 1 };
});
on('POST', '/admin/announce', 'super', async (c, b) => {
  const r = await run(c.db, "INSERT INTO notes (user_id, kind, body, created_at) SELECT id, 'announce', ?, ? FROM users WHERE status = 'active'", str(b.body, 300, 'body', 3), now());
  await audit(c.db, c.user.id, 'announce', r.changes, b.body);
  return { sent: r.changes };
});
on('GET', '/admin/audit', 'super', async (c, _, __, q) => { const [lim, out] = paging(q); return out(await all(c.db, `SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC ${lim}`)); });
// Full copy for the owner's own computer. Password hashes, 2-step secrets and sessions stay out.
on('GET', '/admin/backup', 'super', async (c) => {
  const out = { product: 'Zahi Mandi', made_at: new Date().toISOString() };
  for (const t of ['districts', 'cities', 'categories', 'items', 'user_roles', 'listings', 'demands', 'vehicles', 'threads', 'messages', 'rates', 'follows', 'reports', 'banners', 'plans', 'orders', 'deals', 'rate_tips', 'blocks', 'reviews', 'favs', 'audit']) out[t] = await all(c.db, 'SELECT * FROM ' + t);
  out.settings = await all(c.db, "SELECT k, v FROM settings WHERE k <> 'vapid'"); // the notification key stays on the server
  out.users = await all(c.db, 'SELECT id, phone, name, city_id, business, lang, status, phone_verified, badge, license_no, license_ok, created_at FROM users');
  await audit(c.db, c.user.id, 'backup');
  return out;
});

/** Runs daily: removes old sessions, counters and photos that were never attached to a listing. */
export async function cleanup(db, bucket) {
  if (bucket) for (const p of await all(db, "SELECT id FROM photos WHERE r2 = 1 AND ((listing_id IS NULL AND created_at < ?) OR listing_id IN (SELECT id FROM listings WHERE status = 'deleted')) LIMIT 500", now() - DAY)) await bucket.delete(p.id);
  await batch(db, [['DELETE FROM sessions WHERE expires_at < ?', now()], ['DELETE FROM limits WHERE reset_at < ?', now()], ['DELETE FROM photos WHERE listing_id IS NULL AND created_at < ?', now() - DAY],
    ["DELETE FROM photos WHERE listing_id IN (SELECT id FROM listings WHERE status = 'deleted')"], ['DELETE FROM notes WHERE created_at < ?', now() - 90 * DAY], ['DELETE FROM otp WHERE expires_at < ?', now()]]);
}

// ------------------------------------------------------------------ entry
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
export async function handle(req, env) {
  try {
    const url = new URL(req.url), hits = routes.map((r) => [r, r.re.exec(url.pathname)]).filter(([, m]) => m), hit = hits.find(([r]) => r.method === req.method);
    if (!hit) return json({ error: 'not_found' }, hits.length ? 405 : 404);
    const [r, m] = hit, db = env.DB;
    setIterations(env.PASSWORD_ITERATIONS ?? 100000);
    let b = {};
    if (req.method === 'POST') {
      const raw = await req.text();
      if (raw.length > 1_500_000) fail('bad_input', 413);
      try { b = raw ? JSON.parse(raw) : {}; } catch { fail('bad_input'); }
      if (!b || typeof b !== 'object' || Array.isArray(b)) fail('bad_input');
    }
    if (url.pathname.startsWith('/api/photos/')) return await r.fn({ db, env }, b, m.slice(1));
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, ''), set = await settings(db), user = await loadUser(db, token, set);
    const c = { db, env, set, user, token, ip: req.headers.get('cf-connecting-ip') ?? 'local' };
    if (r.level !== 'public' && !user) fail('login', 401);
    if (r.level === 'admin' || r.level === 'super') {
      if (!(r.level === 'super' ? user.superA : user.isAdmin)) fail('forbidden', 403);
      if (user.needs2) fail('need_2step', 403);
    }
    const out = await r.fn(c, b, m.slice(1), url.searchParams);
    return out instanceof Response ? out : json(out);
  } catch (e) {
    if (e instanceof ApiError) return json(e.body(), e.status);
    console.error('api error', e?.stack ?? e);
    return json({ error: 'server', ur: 'کوئی خرابی ہوئی۔ دوبارہ کوشش کریں', en: 'Something went wrong. Try again' }, 500);
  }
}
export const routeList = () => routes.map((r) => ({ method: r.method, level: r.level, path: r.re.source }));
