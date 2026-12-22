// Test version: the real API and the real screens, with the database inside this browser. Nothing leaves the phone.
import { handle } from './src/api.js';
import { pkDay } from './src/lib/util.js';
import SQL_FILES from './migrations.js';

const KEY = 'zahi-mandi-test-1', PW = 'test-1234', store = (mode, fn) => new Promise((ok, no) => { const o = indexedDB.open('zahi-mandi', 1); o.onupgradeneeded = () => o.result.createObjectStore('f'); o.onerror = () => no(o.error); o.onsuccess = () => { const q = fn(o.result.transaction('f', mode).objectStore('f')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }; });
function wrap(raw, changed) {
  const exec = (sql, a) => { const s = raw.prepare(sql), results = []; try { s.bind(a.map((x) => (x === undefined ? null : x))); while (s.step()) results.push(s.getAsObject()); } finally { s.free(); } const w = !/^\s*(SELECT|WITH)/i.test(sql), changes = w ? raw.getRowsModified() : 0; if (w) changed(); return { results, meta: { changes, last_row_id: w ? raw.exec('SELECT last_insert_rowid()')[0].values[0][0] : 0 } }; };
  const st = (sql, a = []) => ({ sql, a, bind: (...x) => st(sql, x), all: async () => exec(sql, a), run: async () => exec(sql, a) });
  return { prepare: (q) => st(q), async batch(l) { raw.exec('BEGIN'); try { const r = l.map((x) => exec(x.sql, x.a)); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } } };
}
export async function open(fresh) {
  const SQL = await globalThis.initSqlJs(), saved = fresh ? null : await store('readonly', (s) => s.get(KEY)).catch(() => null);
  const raw = new SQL.Database(saved || undefined);
  let timer = 0, quiet = true;
  const save = () => store('readwrite', (s) => s.put(raw.export(), KEY)).catch(() => {}), env = { DB: wrap(raw, () => { if (!quiet) { clearTimeout(timer); timer = setTimeout(save, 400); } }), PASSWORD_ITERATIONS: 10000, ADMIN_SETUP_KEY: 'only-in-the-test-version' };
  let n = 0;
  const send = (path, init) => handle(new Request('https://test.local' + path, { ...init, headers: { ...init.headers, 'cf-connecting-ip': 'x' + n++ } }), env);
  if (saved) { const at = raw.exec('PRAGMA user_version')[0].values[0][0] || 2; SQL_FILES.slice(at).forEach((f) => raw.exec(f)); } // an older saved test version is brought up to date
  if (!saved) { SQL_FILES.forEach((f) => raw.exec(f)); await fill(send, raw); }
  raw.exec('PRAGMA user_version = ' + SQL_FILES.length); await save();
  quiet = false;
  return { send, async login(phone) { const r = await (await send('/api/login', { method: 'POST', body: JSON.stringify({ phone, password: PW }) })).json(); return r.token; } };
}
export const PEOPLE = [['03000000001', 'کسان: اللہ بخش', 'Farmer: Allah Bakhsh'], ['03000000002', 'خریدار: عمران ٹریڈرز', 'Buyer: Imran Traders'], ['03000000003', 'آڑھتی: چوہدری سلیم', 'Arhti: Ch. Saleem'], ['03000000004', 'ڈیلر: کسان زرعی مرکز', 'Dealer: Kisan Zarai Markaz'], ['03000000005', 'ٹرانسپورٹر: ملک رفیق', 'Transporter: Malik Rafiq'], ['03000000009', 'سپر ایڈمن', 'Super Admin']];

/** Sample people, goods and rates. Every sample rate is unverified and its source says so. */
async function fill(send, raw) {
  const call = async (path, b, t) => { const r = await send('/api' + path, { method: 'POST', headers: t ? { authorization: 'Bearer ' + t } : {}, body: JSON.stringify(b) }), j = await r.json(); if (!r.ok) throw new Error(path + ' ' + JSON.stringify(j)); return j; };
  const T = {}, join = async (k, phone, name, city_id, roles, more = {}) => { T[k] = (await call('/register', { phone, name, password: PW, city_id, roles, ...more })).token; };
  T.admin = (await call('/setup', { key: 'only-in-the-test-version', phone: '03000000009', name: 'Zahi Tech Admin', password: PW, city_id: 1 })).token;
  raw.exec("UPDATE settings SET v='0' WHERE k IN ('admin_2step','approve_listings','approve_vehicles'); UPDATE plans SET active = 1, price = CASE id WHEN 1 THEN 300 ELSE 1500 END; UPDATE settings SET v = '03000000000' WHERE k = 'pay_jazzcash'; UPDATE settings SET v = 'نمونہ اکاؤنٹ' WHERE k = 'pay_name'");
  await join('kisan', '03000000001', 'اللہ بخش', 1, ['farmer'], { business: '12 ایکڑ' }); await join('buyer', '03000000002', 'عمران ٹریڈرز', 2, ['buyer'], { business: 'غلہ منڈی' });
  await join('arhti', '03000000003', 'چوہدری سلیم', 3, ['arhti', 'buyer'], { business: 'سلیم کمیشن شاپ' }); await join('dealer', '03000000004', 'کسان زرعی مرکز', 1, ['dealer'], { business: 'بیج، کھاد، سپرے', license_no: 'TEST-LIC-01' });
  await join('driver', '03000000005', 'ملک رفیق', 1, ['transporter', 'farmer']); await join('k2', '03000000006', 'غلام مصطفیٰ', 3, ['farmer'], { license_no: '' });
  raw.exec("UPDATE users SET phone_verified = 1 WHERE phone <> '923000000006'; UPDATE users SET badge = 1 WHERE phone IN ('923000000003','923000000004'); UPDATE users SET license_ok = 1 WHERE phone = '923000000004'");
  const it = Object.fromEntries(raw.exec('SELECT name_en, id FROM items')[0].values), L = (t, i, title, qty, unit, price, city_id, more = {}) => call('/listings', { item_id: it[i], title, qty, unit, price, city_id, delivery: 'pickup', ...more }, T[t]);
  await L('dealer', 'Urea', 'یوریا کھاد، اصل بوری', 200, 'bag50', 4600, 1, { delivery: 'both', place: 'مین بازار' }); await L('driver', 'Wheat straw', 'توڑی، خشک اور صاف', 400, 'maund', 520, 1);
  await L('k2', 'Mango', 'چونسہ آم، پیٹی کے لیے تیار', 120, 'maund', 5200, 3); await L('arhti', 'Maize', 'مکئی، نمی 12 فیصد', 900, 'maund', 2350, 3, { place: 'غلہ منڈی' });
  await L('kisan', 'Tractor', 'ٹریکٹر 2016 ماڈل، اچھی حالت', 1, 'piece', 1850000, 1, { cond: 'used', descr: 'ٹائر نئے ہیں، کاغذات مکمل۔' }); await L('k2', 'Onion', 'پیاز، سرخ، موٹا سائز', 250, 'maund', 2800, 3); await L('arhti', 'Cotton (phutti)', 'پھٹی، پہلی چنائی', 300, 'maund', 8300, 3, { delivery: 'both' });
  const w = await L('kisan', 'Wheat', 'خالص گندم، نئی فصل', 500, 'maund', 3450, 1, { place: 'اڈا والی بستی', descr: 'صاف اور خشک گندم۔ مال گودام میں موجود ہے، آ کر دیکھ سکتے ہیں۔' });
  await call('/admin/listings/' + w.id, { action: 'feature', days: 30 }, T.admin);
  await call('/demands', { item_id: it.Wheat, qty: 500, unit: 'maund', city_id: 2, delivery: 'both', descr: 'خشک گندم چاہیے، نقد ادائیگی۔' }, T.buyer); await call('/demands', { item_id: it.Potato, qty: 200, unit: 'maund', price: 1900, city_id: 2, delivery: 'delivery' }, T.buyer); await call('/demands', { item_id: it.Mustard, qty: 100, unit: 'maund', city_id: 3, delivery: 'pickup' }, T.arhti);
  await call('/vehicles', { type: 'mazda', capacity_kg: 5000, city_id: 1, routes: 'بہاولپور، ملتان، لاہور', charge_per: 'trip' }, T.driver); await call('/vehicles', { type: 'trolley', capacity_kg: 8000, city_id: 1, routes: 'خیرپور ٹامیوالی کے آس پاس', charges: 3500, charge_per: 'trip' }, T.driver);
  await call('/threads', { kind: 'listing', target_id: w.id, price: 3350, qty: 500, body: 'سارا مال ایک ساتھ اٹھا لوں گا۔' }, T.buyer);
  await call('/rate-tips', { item_id: it.Sesame, city_id: 3, min: 14800, max: 15300 }, T.arhti);
  // sample rates: 14 days
  const base = { Wheat: 3400, 'Cotton (phutti)': 8200, Maize: 2300, Paddy: 3600, Mustard: 6500, Gram: 8000, Potato: 1700, Onion: 2700, Tomato: 3200, 'Wheat straw': 500 }, admin = raw.exec("SELECT id FROM users WHERE phone = '923000000009'")[0].values[0][0], ins = raw.prepare("INSERT INTO rates (item_id, city_id, day, unit, min, max, avg, source, verified, user_id, created_at) VALUES (?,?,?,'maund',?,?,?,'نمونہ (اصل ریٹ نہیں)',0,?,unixepoch())");
  let k = 0;
  for (const [name, b] of Object.entries(base)) for (const c of [1, 2, 3]) { k++; for (let d = 13; d >= 0; d--) { const v = Math.round((b * (1 + 0.035 * Math.sin((13 - d) / 3 + k) + 0.012 * Math.sin(d * 2.1 + k) + (c - 2) * 0.01)) / 10) * 10, s = Math.round((b * 0.025) / 10) * 10; ins.run([it[name], c, pkDay(-d), v - s, v + s, v, admin]); } }
  ins.free();
  raw.exec("UPDATE settings SET v='1' WHERE k IN ('approve_listings','approve_vehicles','show_plans')");
  await L('k2', 'Rice', 'باسمتی چاول، نیا', 80, 'maund', 9000, 3);
  raw.exec("INSERT INTO banners (title_en, title_ur, sponsor) VALUES ('Your advert can go here', 'یہاں آپ کا اشتہار لگ سکتا ہے', 'Zahi Tech'); DELETE FROM limits; DELETE FROM sessions");
}
