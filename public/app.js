// Zahi Mandi - screens for farmers, buyers, dealers, arhtis and transporters. Admin screens are in admin.js.
import { art } from './art.js';
import { KIND } from './kinds.js';
import { PRIVACY, TERMS } from './legal.js';
import { S, store, L, esc, nm, fmt, rs, city, item, cat, cityName, unit, per, UNIT, ROLE, role, DELIV, STATUS, status, VEH, veh, dayName, ago, ico, demo, get, post, photos, setToken, toast, ask, opts, field, empty } from './core.js';

const $ = (s, r = document) => r.querySelector(s);
const screens = {}, acts = {};
let route = '', drawn = 0, poll = 0, shots = [], filters = {};
export const go = (r) => { if (location.hash.slice(1) === r) draw(); else location.hash = r; };
const needLogin = () => { store.set('after', location.hash.slice(1)); return `<section class="wrap">${empty(art('wheat'), L('اس کے لیے اکاؤنٹ چاہیے۔ اکاؤنٹ مفت ہے۔', 'You need an account for this. It is free.'), `<div class="row"><a class="btn" href="#register">${L('نیا اکاؤنٹ', 'New account')}</a><a class="btn o" href="#login">${L('لاگ اِن', 'Log in')}</a></div>`)}</section>`; };
const can = (...r) => S.me?.roles.some((x) => r.includes(x));

// ------------------------------------------------------------------ frame
function shell(html, menu) {
  const b = S.boot, tab = (id, ic, ur, en, cls = '') => `<a href="#${id}" class="${cls}" ${menu === id ? 'aria-current="page"' : ''}>${ico(ic)}<span>${L(ur, en)}</span></a>`;
  $('#app').innerHTML = `<header><div class="wrap">${['home', 'rates', 'buy', 'sell', 'account'].includes(route) ? '' : `<button class="ic" data-do="back" aria-label="${L('واپس', 'Back')}" ${S.lang === 'en' ? 'style="transform:scaleX(-1)"' : ''}>${ico('back')}</button>`}
    <a class="brand" href="#home">${L('زاہی منڈی', 'Zahi Mandi')}</a>
    <select class="citysel" id="city" aria-label="${L('شہر', 'City')}"><option value="0">${L('تمام شہر', 'All cities')}</option>${opts(b.cities, S.city)}<option value="gps">${L('میری لوکیشن', 'My location')}</option></select>
    <button class="ic" data-do="lang" aria-label="${L('Switch to English', 'اردو میں دیکھیں')}">${L('EN', 'اردو')}</button>
    ${S.me ? `<a class="ic" href="#notes" aria-label="${L('اطلاعات', 'Alerts')}">${ico('bell')}${S.me.unseen ? `<b>${S.me.unseen > 99 ? '99+' : S.me.unseen}</b>` : ''}</a>` : ''}</div></header>
    <main>${html}</main>
    <nav class="main" aria-label="${L('مینو', 'Menu')}"><div>${tab('home', 'home', 'ہوم', 'Home')}${tab('rates', 'rates', 'ریٹس', 'Rates')}${tab('sell', 'plus', 'بیچیں', 'Sell', 'sell')}${tab('buy', 'buy', 'خریدیں', 'Buy')}${tab('account', 'user', 'اکاؤنٹ', 'Account')}</div></nav>`;
  photos($('#app'));
}
export async function draw(keepScroll) {
  const my = ++drawn;
  clearInterval(poll);
  route = decodeURIComponent(location.hash.slice(1)) || 'home';
  let [name, ...a] = route.split('-');
  if (!screens[name]) name = 'home';
  const s = screens[name];
  if (!['login', 'register'].includes(name)) store.set('after', null);
  document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === 'ur' ? 'rtl' : 'ltr';
  if (!keepScroll && !$('main')) shell(`<p class="busy">${L('کھل رہا ہے', 'Loading')}</p>`);
  let html;
  try { html = s.login && !S.me ? needLogin() : await s.html(...a); }
  catch (e) { if (e.code === 'login') { setToken(''); S.me = null; html = needLogin(); } else html = `<section class="wrap">${empty(art('sack'), esc(e.message), `<a class="btn" href="#home">${L('ہوم پر جائیں', 'Go home')}</a>`)}</section>`; if (!e.code) console.error(e); }
  if (my !== drawn) return;
  const y = scrollY;
  shell(html, s.menu);
  scrollTo(0, keepScroll ? y : 0);
  restoreDraft();
  s.after?.(...a);
}
/** A form that was half filled comes back after a reload. Passwords are never kept. */
const forms = () => [...document.querySelectorAll('form[data-draft]')];
const keyOf = (f) => 'zm_draft_' + route + f.dataset.draft;
function restoreDraft() { for (const f of forms()) { try { const d = JSON.parse(sessionStorage.getItem(keyOf(f)) ?? 'null'); if (d) for (const [k, v] of Object.entries(d)) { const el = f.elements[k]; if (el && !el.length && el.type !== 'password' && el.type !== 'file') el.value = v; else if (el?.tagName === 'SELECT') el.value = v; } } catch { /* storage off */ } } }
document.addEventListener('input', (e) => { const f = e.target.closest('form[data-draft]'); if (f) try { sessionStorage.setItem(keyOf(f), JSON.stringify(Object.fromEntries([...f.elements].filter((x) => x.name && !['password', 'file', 'checkbox', 'radio'].includes(x.type)).map((x) => [x.name, x.value])))); } catch { /* storage off */ } });
const clearDraft = (f) => { try { sessionStorage.removeItem(keyOf(f)); } catch { /* storage off */ } };
/** Opened from the Play Store app? Google wants its own billing for digital extras, so packages are not sold there. */
const inPlay = (() => { try { if (new URLSearchParams(location.search).get('app') === 'play') sessionStorage.setItem('zm_play', '1'); return sessionStorage.getItem('zm_play') === '1'; } catch { return false; } })();
export async function reload() { S.boot = await get('/boot'); if (inPlay) { S.boot.settings.plans = false; S.boot.plans = []; } S.me = S.boot.me; if (!S.me) setToken(''); if (S.city && !city(S.city)) S.city = 0; }
async function entered(token) { setToken(token); await reload(); S.city = S.me.city_id; store.set('city', S.city); const to = S.me.needs2 ? 'admin' : store.get('after') || 'home'; store.set('after', null); go(['login', 'register', 'setup'].includes(to) ? 'home' : to); }

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  e.preventDefault();
  if (b.disabled) return;
  b.disabled = true;
  try { await acts[b.dataset.do]?.(b.dataset, b); } catch (x) { toast(x.message, 1); if (!x.code) console.error(x); if (x.code === 'login') go('login'); } finally { b.disabled = false; }
});
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (!f.dataset.go) return;
  e.preventDefault();
  const btn = f.querySelector('[type=submit],button:not([type])'), d = Object.fromEntries(new FormData(f)), out = f.querySelector('.err');
  f.querySelectorAll('[type=checkbox][data-many]').forEach((c) => { (Array.isArray(d[c.name]) ? d[c.name] : (d[c.name] = [])).push(...(c.checked ? [c.value] : [])); });
  f.querySelectorAll('[type=checkbox]:not([data-many])').forEach((c) => { d[c.name] = c.checked ? 1 : 0; });
  f.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
  if (out) out.textContent = '';
  if (btn) btn.disabled = true;
  try { await acts[f.dataset.go](d, f); clearDraft(f); }
  catch (x) { if (!x.code) console.error(x); if (out) out.textContent = x.message; else toast(x.message, 1); const el = x.field && f.elements[x.field]; if (el?.classList) { el.classList.add('bad'); el.focus(); } }
  finally { if (btn) btn.disabled = false; }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'city' && e.target.value === 'gps') { e.target.value = S.city; locate(); return; }
  if (e.target.id === 'city') { S.city = +e.target.value; store.set('city', S.city); draw(1); }
  if (e.target.dataset.filter) { filters[e.target.dataset.filter] = e.target.value; draw(1); }
  if (e.target.id === 'photo') addPhotos(e.target.files);
  if (e.target.id === 'item_id') { const i = item(+e.target.value), u = $('#unit'); if (i && u) u.value = i.unit; }
});
/** Inside our own Android app. */
const inApp = /ZahiMandiApp/.test(navigator.userAgent);
/** Kilometres between two active cities, or from a point; a straight line, so shown as "about". */
const km = (a, b) => (a?.lat && b?.lat ? Math.round(Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 96.5)) : 0);
function locate() {
  const no = () => toast(L('لوکیشن نہیں ملی، شہر خود چن لیں', 'Location not found. Please choose your city'), 1);
  if (demo && !inApp) return toast(L('لوکیشن اصل سائٹ پر چلے گی', 'Location works on the real site'));
  if (!navigator.geolocation) return no();
  navigator.geolocation.getCurrentPosition((g) => { const me = { lat: g.coords.latitude, lng: g.coords.longitude }, c = S.boot.cities.filter((x) => x.lat).sort((a, b) => km(me, a) - km(me, b))[0]; if (!c) return no(); S.city = c.id; store.set('city', c.id); toast(L('قریب ترین شہر: ' + c.name_ur, 'Nearest city: ' + c.name_en)); draw(1); }, no, { timeout: 10000, maximumAge: 600000 });
}
acts.back = () => (history.length > 1 ? history.back() : go('home'));
acts.retry = () => location.reload();
acts.lang = async () => { S.lang = L('en', 'ur'); store.set('lang', S.lang); if (S.me) post('/lang', { lang: S.lang }).catch(() => {}); await draw(1); };
acts.filter = (d) => { filters[d.k] = d.v; return draw(1); };
acts.go = (d) => go(d.to);

// ------------------------------------------------------------------ pieces
const pic = (l) => (l.photo ? `<img data-p="${esc(l.photo)}" alt="" loading="lazy">` : art(l.art));
const tick = (u) => (u.badge ? ` <span class="tag g">${L('تصدیق شدہ', 'Verified')}</span>` : '');
const card = (l) => `<a class="card" href="#listing-${l.id}"><div class="pic">${pic(l)}${l.featured ? `<span class="tag y">${L('نمایاں', 'Featured')}</span>` : l.status === 'negotiation' ? status('negotiation') : ''}</div>
  <p class="p">${rs(l.price)} <span class="mute">${per(l.unit)}</span></p><h3>${esc(l.title)}</h3><p class="mute">${fmt(l.qty)} ${unit(l.unit)} · ${cityName(l.city_id)}</p></a>`;
const demandRow = (d, x = '') => `<a class="item" href="#demand-${d.id}"><div class="a">${art(d.art)}</div><div><h3>${L('چاہیے: ', 'Wanted: ')}${nm(item(d.item_id))}، ${fmt(d.qty)} ${unit(d.unit)}</h3><p class="mute">${cityName(d.city_id)} · ${d.price ? rs(d.price) + ' ' + per(d.unit) : L('قیمت بات چیت سے', 'Price open')} · ${ago(d.created_at)}</p>${x}</div></a>`;
export const rateRow = (r, where) => { const i = item(r.item_id), ch = r.prev ? r.avg - r.prev : 0; return `<a class="rr" href="#rate-${r.item_id}-${r.city_id}"><div class="a">${art(i.art)}</div><div><strong>${nm(i)}</strong><small>${where ? cityName(r.city_id) + ' · ' : ''}${dayName(r.day)} · ${r.verified ? esc(r.source) : L('غیر تصدیق شدہ', 'Unverified')}</small></div>
  <div class="pr"><b class="num">${r.avg.toLocaleString('en-PK')}</b><small>${per(r.unit)}${ch ? ` <span class="num ${ch > 0 ? 'up' : 'dn'}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch).toLocaleString('en-PK')}</span>` : ''}</small></div></a>`; };
const more = (r, page) => (r.more || page ? `<div class="row" style="padding-top:20px;justify-content:center">${page ? `<button class="btn o" data-do="filter" data-k="page" data-v="${page - 1}">${L('پچھلا صفحہ', 'Previous')}</button>` : ''}${r.more ? `<button class="btn o" data-do="filter" data-k="page" data-v="${page + 1}">${L('اگلا صفحہ', 'Next')}</button>` : ''}</div>` : '');
const wa = (phone, text) => `https://wa.me/92${phone.slice(1)}?text=${encodeURIComponent(text)}`;
/** Call and WhatsApp. In the test version the numbers are samples, so they are not dialled. */
function contact(o, kind, about) {
  const talk = `<button class="btn y" data-do="talk" data-kind="${kind}" data-id="${o.id}">${ico('chat')}${L('پیغام بھیجیں', 'Send message')}</button>`;
  if (!S.me) return `<div class="panel"><p>${L('نمبر دیکھنے، پیغام یا آفر بھیجنے کے لیے لاگ اِن کریں۔', 'Log in to see the number, send a message or make an offer.')}</p><div class="row" style="margin-top:8px"><a class="btn" href="#login" data-do="login">${L('لاگ اِن', 'Log in')}</a><a class="btn o" href="#register">${L('نیا اکاؤنٹ', 'New account')}</a></div></div>`;
  const ph = o.phone, c = demo ? ['data-do="sample" href="#"', 'data-do="sample" href="#"'] : [`href="tel:+92${ph.slice(1)}"`, `href="${wa(ph, about)}" target="_blank" rel="noopener"`];
  return `<div class="row">${talk}<a class="btn" ${c[0]}>${ico('call')}${L('کال', 'Call')}</a><a class="btn o" ${c[1]}>WhatsApp</a></div><p class="mute" style="margin-top:6px"><span class="num">${esc(ph)}</span> · ${o.phone_verified ? L('نمبر تصدیق شدہ', 'Number verified') : L('نمبر ابھی تصدیق شدہ نہیں', 'Number not verified yet')}</p>`;
}
acts.sample = () => toast(L('یہ نمونے کا نمبر ہے، ٹیسٹ ورژن میں کال نہیں لگتی', 'This is a sample number. Calls are off in the test version'));
acts.login = () => { store.set('after', route); go('login'); };
const safety = () => `<p class="mute">${L('مال دیکھے بغیر پیشگی رقم نہ بھیجیں۔ زاہی منڈی ادائیگی نہیں لیتی۔', 'Do not pay in advance before seeing the goods. Zahi Mandi does not handle payments.')}</p>`;

// ------------------------------------------------------------------ home
screens.home = { menu: 'home', async html() {
  const c = S.city, near = c || S.me?.city_id || 1;
  const [rt, ls, dm] = await Promise.all([get('/rates?city=' + near), get('/listings?near=' + near), get('/demands' + (c ? '?district=' + city(c).district_id : ''))]);
  const b = S.boot, set = b.settings, ban = b.banners.filter((x) => !x.city_id || x.city_id === near)[0], say = L(set.notice_ur, set.notice_en);
  return `<div class="top"><div class="wrap"><form class="find" data-go="find"><input id="q" name="q" type="search" placeholder="${L('گندم، پیاز، ٹریکٹر تلاش کریں', 'Search wheat, onion, tractor')}" aria-label="${L('تلاش', 'Search')}"><button aria-label="${L('تلاش کریں', 'Search')}">${ico('find')}</button></form>
    <div class="board"><div class="hd" style="margin:0 0 6px"><h2>${cityName(near)}: ${L('منڈی کے ریٹ', 'mandi rates')}</h2><a class="all" href="#rates">${L('سب دیکھیں', 'See all')}</a></div>
    ${rt.rows.length ? `<div class="boards">${rt.rows.slice(0, 6).map((r) => rateRow(r)).join('')}</div>` : `<p style="padding:10px 0 14px">${L('ابھی اس شہر کا کوئی ریٹ درج نہیں ہوا۔', 'No rate has been entered for this city yet.')}</p>`}</div></div></div>
  <div class="wrap">${say ? `<div class="banner">${esc(say)}</div>` : ''}
  <section><div class="cats">${b.categories.map((x) => `<a href="#buy-${x.id}">${art(x.art)}${nm(x)}</a>`).join('')}</div></section>
  ${ban ? `<${ban.link ? `a href="${esc(ban.link)}" target="_blank" rel="noopener"` : 'div'} class="banner">${esc(L(ban.title_ur, ban.title_en))}${ban.sponsor ? `<br><small>${L('اشتہار: ', 'Ad: ')}${esc(ban.sponsor)}</small>` : ''}</${ban.link ? 'a' : 'div'}>` : ''}
  <section><div class="hd"><h2>${L('تازہ مال', 'Fresh listings')}</h2><a href="#buy">${L('سب دیکھیں', 'See all')}</a></div>${ls.rows.length ? `<div class="grid">${ls.rows.slice(0, 8).map(card).join('')}</div>` : empty(art('sack'), L('ابھی کوئی مال نہیں لگا۔ پہلا آپ لگائیں۔', 'Nothing listed yet. Be the first.'), `<a class="btn" href="#sell">${L('مال بیچیں', 'Sell')}</a>`)}</section>
  <section><div class="hd"><h2>${L('خریداروں کی ضرورت', 'Buyers are looking for')}</h2><a href="#demands">${L('سب دیکھیں', 'See all')}</a></div>${dm.rows.slice(0, 4).map((d) => demandRow(d)).join('') || `<p class="mute">${L('ابھی کوئی ڈیمانڈ نہیں۔', 'No requirements yet.')}</p>`}
    <p style="padding-top:12px"><a class="btn o" href="#newdemand">${L('اپنی ضرورت لکھیں', 'Post your requirement')}</a></p></section>
  <section><a class="item" href="#transport" style="border:0;background:var(--soft);border-radius:14px;padding:12px 14px;align-items:center"><div class="a">${art('trolley')}</div><div><h2>${L('گاڑی چاہیے؟', 'Need a vehicle?')}</h2><p class="mute">${L('ٹرالی، مزدا اور ٹرک اپنے شہر سے', 'Trolleys, Mazdas and trucks near you')}</p></div></a></section>
  <footer>${L('زاہی ٹیک کی پیشکش', 'A product of Zahi Tech')} · <a href="https://wa.me/${esc(set.support)}" target="_blank" rel="noopener">WhatsApp <span class="num">0${esc(set.support.slice(2))}</span></a><br><a href="#privacy">${L('پرائیویسی پالیسی', 'Privacy policy')}</a> · <a href="#terms">${L('شرائط', 'Terms')}</a></footer></div>`;
} };
acts.find = (d) => { filters = { q: d.q }; go('buy'); if (route === 'buy') draw(); };

// ------------------------------------------------------------------ buy
const chip = (k, v, text, on) => `<button class="chip" data-do="filter" data-k="${k}" data-v="${v}" aria-pressed="${on}">${text}</button>`;
const switcher = (on) => `<div class="scroll"><a class="chip" href="#buy" ${on === 'buy' ? 'aria-current="page"' : ''}>${L('مال', 'Goods')}</a><a class="chip" href="#demands" ${on === 'demands' ? 'aria-current="page"' : ''}>${L('خریداروں کی ضرورت', 'Requirements')}</a><a class="chip" href="#transport" ${on === 'transport' ? 'aria-current="page"' : ''}>${L('گاڑیاں', 'Transport')}</a></div>`;
screens.buy = { menu: 'buy', async html(c) {
  if (c && filters.from !== c) filters = { cat: c, from: c };
  const f = filters, page = +f.page || 0, q = new URLSearchParams({ page }), scope = f.scope ?? (S.city ? 'near' : 'all');
  for (const k of ['q', 'cat', 'item', 'type', 'min', 'max', 'qty', 'sort']) if (f[k]) q.set(k, f[k]);
  if (S.city && scope === 'city') q.set('city', S.city); if (S.city && scope === 'district') q.set('district', city(S.city).district_id); if (S.city && scope === 'near') q.set('near', S.city);
  const r = await get('/listings?' + q), items = S.boot.items.filter((i) => i.category_id === +f.cat), n = ['item', 'type', 'min', 'max', 'qty'].filter((k) => f[k]).length;
  return `<div class="wrap" style="padding-top:14px">${switcher('buy')}<form class="find" data-go="find2"><input id="q" name="q" type="search" value="${esc(f.q)}" placeholder="${L('کیا خریدنا ہے؟', 'What do you want to buy?')}" aria-label="${L('تلاش', 'Search')}"><button aria-label="${L('تلاش کریں', 'Search')}">${ico('find')}</button></form>
  <div class="scroll" style="margin-top:8px">${chip('cat', '', L('سب', 'All'), !f.cat)}${S.boot.categories.map((x) => chip('cat', x.id, nm(x), +f.cat === x.id)).join('')}</div>
  <div class="two">${S.city ? `<select data-filter="scope" aria-label="${L('علاقہ', 'Area')}">${opts([['near', L('قریب والے پہلے', 'Nearest first')], ['city', L('صرف ', 'Only ') + cityName(S.city)], ['district', L('پورا ضلع', 'Whole district')], ['all', L('تمام شہر', 'All cities')]], scope, (x) => x)}</select>` : '<span></span>'}
  <select data-filter="sort" aria-label="${L('ترتیب', 'Sort')}">${opts([['', L('نیا پہلے', 'Newest')], ['low', L('سستا پہلے', 'Lowest price')], ['high', L('مہنگا پہلے', 'Highest price')]], f.sort, (x) => x)}</select></div>
  <details ${n ? 'open' : ''} style="margin:12px 0"><summary style="cursor:pointer;min-height:44px;font-weight:600">${L('مزید فلٹر', 'More filters')}${n ? ` (${n})` : ''}</summary><form class="f" data-go="more"><div class="two">
    ${items.length ? field(L('جنس', 'Item'), `<select name="item"><option value="">${L('سب', 'All')}</option>${opts(items, f.item)}</select>`) : ''}${field(L('بیچنے والا', 'Seller'), `<select name="type"><option value="">${L('سب', 'All')}</option>${opts(['farmer', 'dealer', 'arhti'], f.type, (x) => [x, role(x)])}</select>`)}
    ${field(L('کم سے کم قیمت', 'Lowest price'), `<input name="min" inputmode="numeric" value="${esc(f.min)}">`)}${field(L('زیادہ سے زیادہ قیمت', 'Highest price'), `<input name="max" inputmode="numeric" value="${esc(f.max)}">`)}${field(L('کم سے کم مقدار (من)', 'Minimum quantity (maund)'), `<input name="qty" inputmode="numeric" value="${esc(f.qty)}">`)}</div>
    <p class="mute">${L('وزن والے مال کی قیمت فی من (40 کلو) گنی جاتی ہے۔', 'Weighed goods are compared per maund (40 kg).')}</p><div class="row"><button class="btn">${L('دکھائیں', 'Show')}</button><button class="btn o" type="button" data-do="clear">${L('فلٹر ہٹائیں', 'Clear')}</button></div></form></details>
  ${r.rows.length ? `<div class="grid" id="found">${r.rows.map(card).join('')}</div>${more(r, page)}` : empty(art('sack'), L('اس تلاش میں کچھ نہیں ملا۔ اپنی ضرورت لکھ دیں، بیچنے والے خود رابطہ کریں گے۔', 'Nothing found. Post your requirement and sellers will contact you.'), `<a class="btn" href="#newdemand">${L('ضرورت لکھیں', 'Post requirement')}</a>`)}</div>`;
} };
acts.find2 = (d) => { filters.q = d.q; filters.page = 0; return draw(1); };
acts.more = (d) => { Object.assign(filters, d, { page: 0 }); return draw(1); };
acts.clear = () => { filters = {}; if (route === 'buy') return draw(1); go('buy'); };
acts.filter = (d) => { filters[d.k] = d.v; if (d.k !== 'page') filters.page = 0; if (d.k === 'cat') { filters.item = ''; filters.from = filters.from && route.split('-')[1]; } return draw(d.k !== 'page'); };

screens.listing = { menu: 'buy', async html(id) {
  const l = await get('/listings/' + id), i = item(l.item_id), r = l.rate, w = { kg: 1, maund: 40, bag50: 50, bag100: 100, ton: 1000 }, ph = l.photos.length ? l.photos.map((p) => `<div><img data-p="${esc(p)}" alt="${esc(l.title)}"></div>`).join('') : `<div>${art(l.art)}</div>`;
  return `<div class="wrap" style="padding-top:14px"><div class="det"><div><div class="photos" tabindex="0" aria-label="${L('تصویریں', 'Photos')}">${ph}</div>${l.photos.length ? '' : `<p class="mute">${L('بیچنے والے نے تصویر نہیں لگائی، یہ خاکہ ہے۔', 'The seller added no photo. This is a drawing.')}</p>`}</div>
  <div class="f"><div class="row">${status(l.status)}${l.featured ? `<span class="tag y">${L('نمایاں', 'Featured')}</span>` : ''}</div><h1>${esc(l.title)}</h1><p class="big">${rs(l.price)} <span class="mute">${per(l.unit)}</span></p>
  ${l.reason ? `<p class="err">${L('واپس کرنے کی وجہ: ', 'Why it was sent back: ')}${esc(l.reason)}</p>` : ''}
  <dl><dt>${L('جنس', 'Item')}</dt><dd>${nm(i)}${l.cond ? ' · ' + (l.cond === 'new' ? L('نئی', 'New') : L('استعمال شدہ', 'Used')) : ''}</dd><dt>${L('مقدار', 'Quantity')}</dt><dd>${fmt(l.qty)} ${unit(l.unit)}</dd><dt>${L('جگہ', 'Place')}</dt><dd>${cityName(l.city_id)}${l.place ? '، ' + esc(l.place) : ''}${km(city(S.city), city(l.city_id)) ? `<br><span class="mute">${L(`آپ کے شہر سے تقریباً ${km(city(S.city), city(l.city_id))} کلومیٹر`, `About ${km(city(S.city), city(l.city_id))} km from your city`)}</span>` : ''}</dd><dt>${L('ڈیلیوری', 'Delivery')}</dt><dd>${L(...DELIV[l.delivery])}</dd><dt>${L('بیچنے والا', 'Seller')}</dt><dd>${esc(l.seller)} (${role(l.seller_type)})${tick(l)}${l.business ? '<br><span class="mute">' + esc(l.business) + '</span>' : ''}</dd><dt>${L('لگایا گیا', 'Posted')}</dt><dd>${ago(l.created_at)}</dd></dl>
  ${r && w[l.unit] ? `<a class="panel" style="color:inherit;text-decoration:none" href="#rate-${l.item_id}-${l.city_id}"><strong>${cityName(l.city_id)} ${L('منڈی ریٹ', 'mandi rate')}: <span class="num">${r.min.toLocaleString('en-PK')} - ${r.max.toLocaleString('en-PK')}</span> ${per(r.unit)}</strong><br><span class="mute">${dayName(r.day)} · ${esc(r.source)}${r.verified ? '' : ' · ' + L('غیر تصدیق شدہ', 'unverified')}</span></a>` : ''}
  ${l.descr ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${esc(l.descr)}</p>` : ''}
  ${l.mine ? `<div class="row">${ownerButtons(l)}</div>` : `${['available', 'negotiation'].includes(l.status) ? `<button class="btn" data-do="offer" data-kind="listing" data-id="${l.id}" data-price="${l.price}" data-qty="${l.qty}" data-unit="${l.unit}">${L('اپنی قیمت بتائیں', 'Make an offer')}</button>${contact(l, 'listing', 'Zahi Mandi: ' + l.title)}` : ''}${safety()}<button class="btn o s" style="justify-self:start" data-do="report" data-kind="listing" data-id="${l.id}">${L('شکایت کریں', 'Report')}</button>`}</div></div></div>`;
} };
const ownerButtons = (l) => { const b = (s, t, k = 'o') => `<button class="btn s ${k}" data-do="lst" data-id="${l.id}" data-s="${s}">${t}</button>`; const on = ['available', 'negotiation', 'sold'].includes(l.status);
  return `${l.status !== 'hidden' ? `<a class="btn s o" href="#edit-${l.id}">${L('بدلیں', 'Edit')}</a>` : ''}${on && l.status !== 'sold' ? b('sold', L('فروخت ہو گیا', 'Mark sold'), '') : ''}${on && l.status !== 'available' ? b('available', L('دوبارہ دستیاب', 'Available again')) : ''}${S.boot.settings.plans && !l.featured && l.status === 'available' && S.boot.plans.some((p) => p.kind === 'feature') ? `<a class="btn s y" href="#packages-${l.id}">${L('سب سے اوپر دکھائیں', 'Show on top')}</a>` : ''}${l.expired && on ? b('renew', L('مدت بڑھائیں', 'Renew'), 'y') : ''}${b('deleted', L('ہٹائیں', 'Delete'), 'r')}`; };
acts.lst = async (d) => { if (d.s === 'deleted' && !(await ask(L('یہ پوسٹ ہٹا دیں؟', 'Delete this post?'), `<p>${L('یہ واپس نہیں آئے گی۔', 'It cannot be brought back.')}</p>`, L('ہٹائیں', 'Delete'), 'r'))) return; await post(`/listings/${d.id}/status`, { status: d.s }); toast(L('ہو گیا', 'Done')); d.s === 'deleted' ? go('mine') : await draw(1); };
acts.report = async (d) => { if (!S.me) return acts.login(); const v = await ask(L('شکایت', 'Report'), field(L('کیا مسئلہ ہے؟', 'What is wrong?'), `<textarea id="reason" name="reason" required minlength="3" maxlength="300"></textarea>`), L('بھیجیں', 'Send')); if (!v) return; await post('/reports', { kind: d.kind, target_id: +d.id, reason: v.reason }); toast(L('شکایت ایڈمن کو مل گئی', 'Your report reached the admin')); };
const offerForm = (d) => `<div class="two">${field(L('قیمت (روپے) ', 'Price (Rs) ') + per(d.unit), `<input id="oprice" name="price" inputmode="numeric" required pattern="[0-9]+" value="${esc(d.price)}">`)}${field(L('مقدار ', 'Quantity ') + '(' + unit(d.unit) + ')', `<input id="oqty" name="qty" inputmode="decimal" required value="${esc(d.qty)}">`)}</div>${field(L('پیغام (مرضی ہو تو)', 'Message (optional)'), `<input id="obody" name="body" maxlength="300">`)}`;
acts.offer = async (d) => { if (!S.me) return acts.login(); const v = await ask(L('اپنی قیمت بتائیں', 'Make an offer'), offerForm(d), L('آفر بھیجیں', 'Send offer')); if (!v) return; const r = d.thread ? await post('/threads/' + d.thread, v) : await post('/threads', { kind: d.kind, target_id: +d.id, ...v }); toast(L('آفر چلی گئی', 'Offer sent')); d.thread ? await draw(1) : go('chat-' + r.id); };
acts.talk = async (d) => { const v = await ask(L('پیغام', 'Message'), field(L('کیا پوچھنا ہے؟', 'What do you want to ask?'), `<textarea id="tbody" name="body" required maxlength="1000">${L('السلام علیکم! کیا یہ ابھی دستیاب ہے؟', 'Hello! Is this still available?')}</textarea>`), L('بھیجیں', 'Send')); if (!v) return; const r = await post('/threads', { kind: d.kind, target_id: +d.id, body: v.body }); go('chat-' + r.id); };

// ------------------------------------------------------------------ demands
screens.demands = { menu: 'buy', async html() {
  const page = +filters.page || 0, r = await get(`/demands?page=${page}${S.city ? '&district=' + city(S.city).district_id : ''}${filters.cat ? '&cat=' + filters.cat : ''}`);
  return `<div class="wrap" style="padding-top:14px">${switcher('demands')}<div class="hd"><h1>${L('خریداروں کی ضرورت', 'Buyer requirements')}</h1><a class="btn s" href="#newdemand">${L('ضرورت لکھیں', 'Post')}</a></div><div class="scroll">${chip('cat', '', L('سب', 'All'), !filters.cat)}${S.boot.categories.map((x) => chip('cat', x.id, nm(x), +filters.cat === x.id)).join('')}</div>
  ${r.rows.map((d) => demandRow(d)).join('') || empty(art('sack'), L('ابھی کوئی ڈیمانڈ نہیں۔', 'No requirements yet.'))}${more(r, page)}</div>`;
} };
screens.demand = { menu: 'buy', async html(id) {
  const d = await get('/demands/' + id), i = item(d.item_id), live = d.status === 'open' && d.expires_at > Date.now() / 1000;
  return `<div class="wrap" style="padding-top:14px"><div class="det"><div class="photos"><div>${art(d.art)}</div></div><div class="f"><div class="row">${status(live ? 'open' : d.status === 'open' ? 'expired' : d.status)}</div><h1>${L('چاہیے: ', 'Wanted: ')}${nm(i)}</h1><p class="big">${fmt(d.qty)} <span class="mute">${unit(d.unit)}</span></p>
  <dl><dt>${L('قیمت', 'Price')}</dt><dd>${d.price ? rs(d.price) + ' ' + per(d.unit) : L('بات چیت سے', 'Open to offers')}</dd><dt>${L('کہاں چاہیے', 'Needed at')}</dt><dd>${cityName(d.city_id)}</dd><dt>${L('ڈیلیوری', 'Delivery')}</dt><dd>${{ pickup: L('خریدار خود اٹھائے گا', 'Buyer will collect'), delivery: L('پہنچا کر دیں', 'Must be delivered'), both: L('دونوں ممکن', 'Either way') }[d.delivery]}</dd><dt>${L('خریدار', 'Buyer')}</dt><dd>${esc(d.buyer)}${tick(d)}</dd><dt>${L('لگایا گیا', 'Posted')}</dt><dd>${ago(d.created_at)}</dd></dl>${d.descr ? `<p style="white-space:pre-line">${esc(d.descr)}</p>` : ''}
  ${d.mine ? (live ? `<button class="btn r" data-do="closed" data-id="${d.id}">${L('ضرورت پوری ہو گئی، بند کریں', 'Close this requirement')}</button>` : '') : live ? `<button class="btn" data-do="offer" data-kind="demand" data-id="${d.id}" data-price="${d.price ?? ''}" data-qty="${d.qty}" data-unit="${d.unit}">${L('میرے پاس ہے، قیمت بتائیں', 'I have it: send a price')}</button>${contact(d, 'demand', 'Zahi Mandi: ' + i?.name_en)}${safety()}<button class="btn o s" style="justify-self:start" data-do="report" data-kind="demand" data-id="${d.id}">${L('شکایت کریں', 'Report')}</button>` : ''}</div></div></div>`;
} };
acts.closed = async (d) => { await post(`/demands/${d.id}/close`); toast(L('بند ہو گئی', 'Closed')); await draw(1); };
const itemSelect = (sel, only = () => true) => `<select id="item_id" name="item_id" required><option value="">${L('چنیں', 'Choose')}</option>${S.boot.categories.map((c) => { const x = S.boot.items.filter((i) => i.category_id === c.id && only(i, c)); return x.length ? `<optgroup label="${nm(c)}">${opts(x, sel)}</optgroup>` : ''; }).join('')}</select>`;
const unitSelect = (sel) => `<select id="unit" name="unit">${opts(Object.keys(UNIT), sel, (u) => [u, unit(u, 0)])}</select>`;
screens.newdemand = { menu: 'buy', login: 1, html: () => `<div class="wrap" style="padding-top:16px"><h1>${L('آپ کو کیا چاہیے؟', 'What do you need?')}</h1><form class="f" data-go="savedemand" data-draft="d" style="margin-top:12px">${field(L('جنس', 'Item'), itemSelect())}<div class="two">${field(L('مقدار', 'Quantity'), '<input id="qty" name="qty" inputmode="decimal" required>')}${field(L('اکائی', 'Unit'), unitSelect('maund'))}</div>${field(L('آپ کی قیمت (روپے)', 'Your price (Rs)'), '<input id="price" name="price" inputmode="numeric">', L('خالی چھوڑ سکتے ہیں', 'You may leave this empty'))}<div class="two">${field(L('شہر', 'City'), `<select id="city_id" name="city_id">${opts(S.boot.cities, S.city || S.me.city_id)}</select>`)}${field(L('ڈیلیوری', 'Delivery'), `<select id="delivery" name="delivery"><option value="pickup">${L('خود اٹھاؤں گا', 'I will collect')}</option><option value="delivery">${L('پہنچا کر دیں', 'Deliver to me')}</option><option value="both">${L('دونوں ممکن', 'Either')}</option></select>`)}</div>${field(L('تفصیل', 'Details'), '<textarea id="descr" name="descr" maxlength="1000"></textarea>')}<p class="err" role="alert"></p><button class="btn">${L('ڈیمانڈ لگائیں', 'Post requirement')}</button></form></div>` };
acts.savedemand = async (d) => { const r = await post('/demands', d); toast(L('ڈیمانڈ لگ گئی', 'Posted')); go('demand-' + r.id); };

// ------------------------------------------------------------------ sell
const sellForm = (l = {}) => `<form class="f" data-go="savelisting" data-draft="s" ${l.id ? `data-id="${l.id}"` : ''}>${field(L('کیا بیچنا ہے؟', 'What are you selling?'), itemSelect(l.item_id))}
  <div><strong style="font-size:15px">${L('تصویریں', 'Photos')}</strong><div class="shots" id="shots"></div></div>${field(L('عنوان', 'Title'), `<input id="title" name="title" maxlength="80" value="${esc(l.title)}" placeholder="${L('جیسے: خالص گندم، نئی فصل', 'e.g. Clean wheat, new crop')}">`)}
  <div class="two">${field(L('مقدار', 'Quantity'), `<input id="qty" name="qty" inputmode="decimal" required value="${esc(l.qty)}">`)}${field(L('اکائی', 'Unit'), unitSelect(l.unit ?? 'maund'))}</div>${field(L('قیمت (روپے) فی اکائی', 'Price (Rs) per unit'), `<input id="price" name="price" inputmode="numeric" required value="${esc(l.price)}">`, L('جیسے فی من یا فی عدد کی قیمت', 'The price of one maund, bag or piece'))}
  <div class="two">${field(L('شہر', 'City'), `<select id="city_id" name="city_id">${opts(S.boot.cities, l.city_id ?? S.me.city_id)}</select>`)}${field(L('گاؤں / منڈی / جگہ', 'Village / mandi / place'), `<input id="place" name="place" maxlength="80" value="${esc(l.place)}">`)}</div>
  <div class="two">${field(L('ڈیلیوری', 'Delivery'), `<select id="delivery" name="delivery">${opts(Object.keys(DELIV), l.delivery, (x) => [x, L(...DELIV[x])])}</select>`)}${field(L('حالت (مشینری)', 'Condition (machinery)'), `<select id="cond" name="cond">${opts([['', '-'], ['new', L('نئی', 'New')], ['used', L('استعمال شدہ', 'Used')]], l.cond, (x) => x)}</select>`)}</div>
  ${S.me.roles.filter((r) => ['farmer', 'dealer', 'arhti'].includes(r)).length > 1 ? field(L('کس حیثیت سے بیچ رہے ہیں؟', 'Selling as'), `<select id="seller_type" name="seller_type">${opts(S.me.roles.filter((r) => ['farmer', 'dealer', 'arhti'].includes(r)), l.seller_type, (x) => [x, role(x)])}</select>`) : ''}
  ${field(L('تفصیل', 'Details'), `<textarea id="descr" name="descr" maxlength="1500">${esc(l.descr)}</textarea>`)}<p class="err" role="alert"></p><button class="btn">${l.id ? L('محفوظ کریں', 'Save') : L('مال لگائیں', 'Post listing')}</button></form>`;
screens.sell = { menu: 'sell', login: 1, html() {
  shots = [];
  if (!can('farmer', 'dealer', 'arhti')) return `<section class="wrap">${empty(art('sack'), L('بیچنے کے لیے اپنے اکاؤنٹ میں کسان، ڈیلر یا آڑھتی کا کردار چنیں۔', 'To sell, choose Farmer, Dealer or Arhti in your account.'), `<a class="btn" href="#profile">${L('کردار چنیں', 'Choose role')}</a>`)}</section>`;
  return `<div class="wrap" style="padding-top:16px"><h1>${L('مال بیچیں', 'Sell')}</h1><p class="mute" style="margin-bottom:12px">${S.me.license_ok ? '' : L('بیج، کھاد اور زرعی ادویات کے لیے لائسنس کی تصدیق ضروری ہے۔ ', 'Seeds, fertilizer and pesticides need a checked licence. ')}${can('transporter') ? `<a href="#newvehicle">${L('گاڑی لگانی ہے؟', 'Adding a vehicle?')}</a>` : ''}</p>${sellForm()}</div>`;
}, after: () => drawShots() };
screens.edit = { menu: 'sell', login: 1, async html(id) { const l = await get('/listings/' + id); shots = l.photos.map((p) => ({ id: p })); return `<div class="wrap" style="padding-top:16px"><h1 style="margin-bottom:12px">${L('مال کی تفصیل بدلیں', 'Edit listing')}</h1>${sellForm(l)}</div>`; }, after: () => drawShots() };
function drawShots() { const b = $('#shots'); if (!b) return; const max = S.boot.settings.maxPhotos; b.innerHTML = shots.map((s, i) => `<div><img ${s.src ? `src="${s.src}"` : `data-p="${esc(s.id)}"`} alt=""><button type="button" data-do="unshot" data-i="${i}" aria-label="${L('تصویر ہٹائیں', 'Remove photo')}">×</button></div>`).join('') + (shots.length < max ? `<label class="addp">${ico('plus')}<span>${L('تصویر لگائیں', 'Add photo')}</span><input type="file" id="photo" accept="image/*" multiple></label>` : ''); photos(b); }
acts.unshot = (d) => { shots.splice(+d.i, 1); drawShots(); };
async function addPhotos(files) {
  for (const f of [...files].slice(0, S.boot.settings.maxPhotos - shots.length)) {
    try {
      const im = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      let src = c.toDataURL('image/jpeg', 0.8); if (src.length > 1.3e6) src = c.toDataURL('image/jpeg', 0.5);
      const r = await post('/photos', { data: src }); shots.push({ id: r.id, src }); drawShots();
    } catch (e) { toast(e.code ? e.message : L('یہ تصویر نہیں کھلی، دوسری آزمائیں', 'This photo could not be read. Try another'), 1); }
  }
}
acts.savelisting = async (d, f) => { const r = await post('/listings' + (f.dataset.id ? '/' + f.dataset.id : ''), { ...d, photos: shots.map((s) => s.id) }); shots = []; toast(r.status === 'pending' ? L('مال لگ گیا، منظوری کے بعد سب کو نظر آئے گا', 'Saved. Everyone will see it after approval') : L('مال لگ گیا', 'Posted')); clearDraft(f); go('listing-' + r.id); };

// ------------------------------------------------------------------ transport
screens.transport = { menu: 'buy', async html() {
  const f = filters, page = +f.page || 0, r = await get(`/vehicles?page=${page}${S.city ? '&city=' + S.city : ''}${f.vtype ? '&type=' + f.vtype : ''}`);
  return `<div class="wrap" style="padding-top:14px">${switcher('transport')}<div class="hd"><h1>${L('گاڑیاں', 'Transport')}</h1>${can('transporter') ? `<a class="btn s" href="#newvehicle">${L('گاڑی لگائیں', 'Add vehicle')}</a>` : ''}</div><div class="scroll">${chip('vtype', '', L('سب', 'All'), !f.vtype)}${Object.keys(VEH).map((v) => chip('vtype', v, veh(v), f.vtype === v)).join('')}</div>
  ${r.rows.map((v) => `<div class="item"><div class="a">${art(v.type)}</div><div><h3>${veh(v.type)}، ${fmt(v.capacity_kg / 40)} ${L('من تک', 'maund')}${tick(v)}</h3><p class="mute">${esc(v.owner)} · ${cityName(v.city_id)}${v.routes ? ' · ' + esc(v.routes) : ''}</p><p><strong>${v.charges ? rs(v.charges) + ' ' + { trip: L('فی چکر', 'per trip'), km: L('فی کلومیٹر', 'per km'), maund: L('فی من', 'per maund') }[v.charge_per] : L('کرایہ بات چیت سے', 'Charges open')}</strong></p>${v.descr ? `<p class="mute">${esc(v.descr)}</p>` : ''}<div style="margin-top:8px">${v.mine ? '' : S.me ? contact(v, 'vehicle', 'Zahi Mandi: ' + VEH[v.type][1]) : `<button class="btn s" data-do="login">${L('رابطہ کریں', 'Contact')}</button>`}</div></div></div>`).join('') || empty(art('trolley'), L('اس شہر میں ابھی کوئی گاڑی نہیں لگی۔', 'No vehicles in this city yet.'), S.me && !can('transporter') ? `<a class="btn o" href="#profile">${L('میں ٹرانسپورٹر ہوں', 'I am a transporter')}</a>` : '')}${more(r, page)}</div>`;
} };
screens.newvehicle = { menu: 'sell', login: 1, html: () => (can('transporter') ? `<div class="wrap" style="padding-top:16px"><h1>${L('گاڑی لگائیں', 'Add vehicle')}</h1><form class="f" data-go="savevehicle" data-draft="v" style="margin-top:12px"><div class="two">${field(L('گاڑی', 'Vehicle'), `<select id="type" name="type">${opts(Object.keys(VEH), '', (v) => [v, veh(v)])}</select>`)}${field(L('وزن کی گنجائش (من)', 'Capacity (maund)'), '<input id="cap" name="cap" inputmode="numeric" required>')}</div><div class="two">${field(L('شہر', 'City'), `<select id="city_id" name="city_id">${opts(S.boot.cities, S.me.city_id)}</select>`)}${field(L('کہاں کہاں جاتی ہے', 'Goes to'), `<input id="routes" name="routes" maxlength="200" placeholder="${L('ملتان، لاہور', 'Multan, Lahore')}">`)}</div><div class="two">${field(L('کرایہ (روپے)', 'Charges (Rs)'), '<input id="charges" name="charges" inputmode="numeric">')}${field(L('کس حساب سے', 'Charged'), `<select id="charge_per" name="charge_per"><option value="trip">${L('فی چکر', 'per trip')}</option><option value="km">${L('فی کلومیٹر', 'per km')}</option><option value="maund">${L('فی من', 'per maund')}</option></select>`)}</div>${field(L('تفصیل', 'Details'), '<textarea id="descr" name="descr" maxlength="500"></textarea>')}<p class="err" role="alert"></p><button class="btn">${L('گاڑی لگائیں', 'Add vehicle')}</button></form></div>` : `<section class="wrap">${empty(art('truck'), L('گاڑی لگانے کے لیے اکاؤنٹ میں ٹرانسپورٹر کا کردار چنیں۔', 'Choose Transporter in your account first.'), `<a class="btn" href="#profile">${L('کردار چنیں', 'Choose role')}</a>`)}</section>`) };
acts.savevehicle = async (d) => { const r = await post('/vehicles', { ...d, capacity_kg: d.cap * 40 }); toast(r.status === 'pending' ? L('گاڑی لگ گئی، منظوری کے بعد نظر آئے گی', 'Saved. Visible after approval') : L('گاڑی لگ گئی', 'Added')); go('mine'); };
acts.vst = async (d) => { await post(`/vehicles/${d.id}/status`, { status: d.s }); await draw(1); };

// ------------------------------------------------------------------ rates
screens.rates = { menu: 'rates', async html() {
  const r = await get('/rates' + (S.city ? '?city=' + S.city : '')), today = r.rows.some((x) => dayName(x.day) === L('آج', 'Today')), by = S.boot.categories.map((c) => [c, r.rows.filter((x) => item(x.item_id)?.category_id === c.id)]).filter(([, x]) => x.length);
  return `<div class="wrap" style="padding-top:16px"><h1>${S.city ? cityName(S.city) : L('تمام شہر', 'All cities')}: ${L('منڈی کے ریٹ', 'mandi rates')}</h1><p class="mute">${L('اوسط ریٹ، روپے میں۔ ہر ریٹ کے ساتھ دن اور ذریعہ لکھا ہے۔', 'Average rate in rupees. Every rate shows its day and source.')}${r.rows.length && !today ? ' ' + L('آج کا ریٹ ابھی درج نہیں ہوا۔', 'Today’s rates are not in yet.') : ''}</p>
  ${S.me?.badge && can('arhti') ? `<p style="margin-top:10px"><a class="btn s" href="#tip">${L('آج کا ریٹ بھیجیں', 'Send today’s rates')}</a></p>` : ''}
  ${by.map(([c, x]) => `<section><h2>${nm(c)}</h2><div class="boards list">${x.map((y) => rateRow(y, !S.city)).join('')}</div></section>`).join('') || empty(art('wheat'), L('ابھی کوئی ریٹ درج نہیں ہوا۔ ہم اندازے سے ریٹ نہیں لکھتے۔', 'No rates yet. We never publish guesses.'))}</div>`;
} };
screens.tip = { menu: 'rates', login: 1, html: () => `<div class="wrap" style="padding-top:16px"><h1>${L('آج کا ریٹ بھیجیں', 'Send today’s rates')}</h1><p class="mute">${L('جو ریٹ آپ کو پکا معلوم ہو صرف وہ لکھیں۔ ایڈمن کی جانچ کے بعد آپ کے نام کے ساتھ لگے گا۔', 'Enter only what you know for sure. After a check it is published with your name.')}</p><form data-go="sendtips" data-draft="t"><div class="f" style="margin:12px 0">${field(L('منڈی', 'Mandi'), `<select id="city_id" name="city_id">${opts(S.boot.cities, S.me.city_id)}</select>`)}</div><table><thead><tr><th>${L('جنس', 'Item')}</th><th>${L('کم', 'Low')}</th><th>${L('زیادہ', 'High')}</th></tr></thead><tbody>${S.boot.items.filter((i) => i.rateable).map((i) => `<tr><td><strong>${nm(i)}</strong><br><small class="mute">${per('maund')}</small></td><td><input name="min${i.id}" inputmode="numeric" aria-label="${nm(i)} ${L('کم', 'low')}"></td><td><input name="max${i.id}" inputmode="numeric" aria-label="${nm(i)} ${L('زیادہ', 'high')}"></td></tr>`).join('')}</tbody></table><p class="err" role="alert"></p><button class="btn" style="margin-top:12px">${L('بھیجیں', 'Send')}</button></form></div>` };
acts.sendtips = async (d) => { let n = 0; for (const i of S.boot.items) { const a = d['min' + i.id], b = d['max' + i.id]; if (!a && !b) continue; await post('/rate-tips', { item_id: i.id, city_id: +d.city_id, min: a || b, max: b || a }).catch((e) => { throw Object.assign(new Error(nm(i) + ': ' + e.message), { code: e.code }); }); n++; } if (!n) throw Object.assign(new Error(L('پہلے کوئی ریٹ لکھیں', 'Enter at least one rate first')), { code: 'x' }); toast(L(`شکریہ، ${n} ریٹ جانچ کے لیے چلے گئے`, `Thank you, ${n} rates sent for checking`)); go('rates'); };
let hist = null;
screens.rate = { menu: 'rates', async html(i, c) {
  const it = item(+i); hist = await get(`/rates/history?item=${+i}&city=${+c}`);
  const last = hist.rows.at(-1), w = { kg: 1, maund: 40, bag100: 100 }, pm = (r) => (r.avg / w[r.unit]) * 40, top = Math.max(...hist.cities.map(pm), 1);
  if (!last) return `<section class="wrap">${empty(art(it?.art), L('اس شہر میں اس جنس کا ریٹ نہیں۔', 'No rate for this item here.'))}</section>`;
  return `<div class="wrap" style="padding-top:14px"><div class="det"><div class="f"><div class="row" style="flex-wrap:nowrap"><div style="width:84px;border-radius:12px;overflow:hidden;flex:none">${art(it.art)}</div><div><h1>${nm(it)}</h1><p class="mute">${cityName(+c)} · ${dayName(last.day)}</p></div></div><p class="big">${rs(last.avg)} <span class="mute">${per(last.unit)}</span></p>
  <dl><dt>${L('کم سے کم', 'Lowest')}</dt><dd>${rs(last.min)}</dd><dt>${L('زیادہ سے زیادہ', 'Highest')}</dt><dd>${rs(last.max)}</dd><dt>${L('ذریعہ', 'Source')}</dt><dd>${esc(last.source)}</dd><dt>${L('تصدیق', 'Checked')}</dt><dd>${last.verified ? `<span class="tag g">${L('تصدیق شدہ', 'Verified')}</span>` : `<span class="tag y">${L('غیر تصدیق شدہ، صرف اندازہ', 'Unverified, indicative only')}</span>`}</dd></dl>
  <div class="row">${S.me ? `<button class="btn ${hist.following ? 'o' : ''}" data-do="follow" data-id="${it.id}">${ico('bell')}${hist.following ? L('اطلاع بند کریں', 'Stop alerts') : L('ریٹ بدلے تو بتائیں', 'Tell me about new rates')}</button>` : ''}<button class="btn o" data-do="see" data-id="${it.id}" data-c="${it.category_id}">${L('یہ مال دیکھیں', 'See listings')}</button></div></div>
  <div class="f">${hist.rows.length > 1 ? `<h2>${L('پچھلے دن', 'Past days')}</h2><svg class="chart" id="chart" role="img" aria-label="${L('ریٹ کی تاریخ', 'Rate history')}"></svg><p class="mute">${L('لکیر اوسط ہے، پٹی کم سے کم اور زیادہ سے زیادہ ریٹ ہے۔', 'The line is the average, the band is lowest to highest.')}</p>` : ''}
  ${hist.cities.length > 1 ? `<h2>${L('دوسرے شہر، فی من', 'Other cities, per maund')}</h2>${hist.cities.map((r) => `<div class="barr"><span>${cityName(r.city_id)}</span><i style="width:${(pm(r) / top) * 100}%"></i><b class="num">${Math.round(pm(r)).toLocaleString('en-PK')}</b><small class="mute" style="grid-column:2/4;margin-top:-6px">${dayName(r.day)}${r.verified ? '' : ' · ' + L('غیر تصدیق شدہ', 'unverified')}</small></div>`).join('')}` : ''}</div></div></div>`;
}, after() {
  const v = $('#chart'); if (!v) return;
  const w = v.clientWidth, h = 220, R = hist.rows.filter((r) => r.unit === hist.rows.at(-1).unit), lo = Math.min(...R.map((r) => r.min)), hi = Math.max(...R.map((r) => r.max)), pad = (hi - lo) * 0.12 || 1, x = (i) => 52 + (i * (w - 66)) / Math.max(1, R.length - 1), y = (n) => 12 + ((hi + pad - n) / (hi - lo + 2 * pad)) * (h - 44);
  const line = (k, l = R) => l.map((r) => `${x(R.indexOf(r)).toFixed(1)} ${y(r[k]).toFixed(1)}`).join('L'), d = (s) => s.slice(8) + '/' + s.slice(5, 7);
  v.innerHTML = [lo, (lo + hi) / 2, hi].map((n) => `<path d="M52 ${y(n)}H${w - 10}" stroke="var(--line)"/><text x="46" y="${y(n) + 4}" text-anchor="end">${Math.round(n).toLocaleString('en-PK')}</text>`).join('') + `<path d="M${line('max')}L${line('min', [...R].reverse())}Z" fill="var(--wheat)" opacity=".45"/><path d="M${line('avg')}" fill="none" stroke="var(--link)" stroke-width="3" stroke-linejoin="round"/><circle cx="${x(R.length - 1)}" cy="${y(R.at(-1).avg)}" r="5" fill="var(--link)"/><text x="52" y="${h - 6}">${d(R[0].day)}</text><text x="${w - 10}" y="${h - 6}" text-anchor="end">${d(R.at(-1).day)}</text>`;
} };
acts.follow = async (d) => { const r = await post('/follow', { item_id: +d.id }); toast(r.following ? L('نیا ریٹ آتے ہی اطلاع ملے گی', 'You will be told about new rates') : L('اطلاع بند', 'Alerts off')); await draw(1); };
acts.see = (d) => { filters = { cat: d.c, item: d.id }; go('buy'); };

// ------------------------------------------------------------------ messages and alerts
const word = (t) => (VEH[t] ? veh(t) : esc(t));
screens.notes = { login: 1, async html() { const r = await get('/notes'); S.me.unseen = 0; return `<div class="wrap" style="padding-top:16px"><h1>${L('اطلاعات', 'Alerts')}</h1>${r.rows.map((n) => `<a class="item" style="grid-template-columns:minmax(0,1fr)" ${n.link ? `href="#${esc(n.link)}"` : ''}><div><p style="font-weight:${n.seen ? 400 : 700}">${L(...(KIND[n.kind] ?? ['', '']))}${word(n.body)}</p><p class="mute">${ago(n.created_at)}</p></div></a>`).join('') || empty(art('wheat'), L('ابھی کوئی اطلاع نہیں۔', 'No alerts yet.'))}</div>`; } };
screens.chats = { menu: 'account', login: 1, async html() { const r = await get('/threads'); return `<div class="wrap" style="padding-top:16px"><h1>${L('پیغام اور آفریں', 'Messages and offers')}</h1>${r.rows.map((t) => `<a class="item" style="grid-template-columns:minmax(0,1fr)" href="#chat-${t.id}"><div><div class="row sp"><h3>${esc(t.other)}</h3><span class="mute">${ago(t.last_at)}</span></div><p>${word(t.title)}</p><p class="mute">${t.mine ? L('آپ: ', 'You: ') : ''}${t.offer ? L('آفر ', 'Offer ') + rs(t.price) + ' ' + per(t.unit) : esc(t.body)}</p></div></a>`).join('') || empty(art('sack'), L('ابھی کوئی پیغام نہیں۔', 'No messages yet.'))}</div>`; } };
let last = '';
screens.chat = { menu: 'account', login: 1, async html(id) {
  const t = await get('/threads/' + id), o = t.other, lo = [...t.messages].reverse().find((m) => m.offer); last = JSON.stringify(t.messages);
  const OF = { pending: ['جواب کا انتظار', 'Waiting', 'y'], accepted: ['منظور', 'Accepted', 'g'], rejected: ['نامنظور', 'Declined', 'r'], replaced: ['بدل دی گئی', 'Replaced', ''] };
  return `<div class="wrap" style="padding-top:14px;max-width:760px"><div class="row sp"><div><h2>${esc(o.name)}${tick(o)}</h2><a href="#${t.kind === 'vehicle' ? 'transport' : t.kind + '-' + t.target_id}">${word(t.title)}</a></div><span class="num mute">${esc(o.phone)}</span></div><div class="row"><button class="btn s o" data-do="block" data-id="${o.id}" data-on="${t.blocked ? '' : 1}">${t.blocked ? L('بلاک ہٹائیں', 'Unblock') : L('بلاک کریں', 'Block')}</button><button class="btn s o" data-do="report" data-kind="user" data-id="${o.id}">${L('شکایت کریں', 'Report')}</button></div>
  <div class="msgs">${t.messages.map((m) => `<div class="m ${m.mine ? 'me' : ''} ${m.offer ? 'of' : ''}">${m.offer ? `<div class="row"><strong>${L('آفر: ', 'Offer: ')}${rs(m.price)} ${per(m.unit)}، ${fmt(m.qty)} ${unit(m.unit)}</strong><span class="tag ${OF[m.offer][2]}">${L(OF[m.offer][0], OF[m.offer][1])}</span></div>` : ''}${m.body ? `<p style="white-space:pre-line">${esc(m.body)}</p>` : ''}${m.offer === 'pending' && !m.mine && t.open ? `<div class="row" style="margin-top:6px"><button class="btn s" data-do="answer" data-id="${m.id}" data-a="accepted">${L('منظور ہے', 'Accept')}</button><button class="btn s r" data-do="answer" data-id="${m.id}" data-a="rejected">${L('نامنظور', 'Decline')}</button></div>` : ''}<time>${ago(m.created_at)}</time></div>`).join('')}</div>
  ${lo?.offer === 'accepted' ? `<div class="panel"><strong>${L('قیمت طے ہو گئی۔ اب فون پر مال دیکھنے اور اٹھانے کا وقت طے کریں۔', 'Price agreed. Now fix a time by phone to see and collect the goods.')}</strong><p style="margin-top:6px"><a class="btn o s" href="#transport">${L('گاڑی ڈھونڈیں', 'Find a vehicle')}</a></p></div>` : ''}
  ${t.open ? '' : `<p class="mute">${L('یہ سودا بند ہو چکا ہے۔', 'This deal is closed.')}</p>`}
  ${t.blocked ? `<p class="mute">${L('آپ نے اس شخص کو بلاک کیا ہوا ہے۔', 'You have blocked this person.')}</p>` : ''}
  <form class="bar" data-go="say" ${t.blocked ? 'hidden' : ''} data-draft="m" data-id="${t.id}"><input id="body" name="body" maxlength="1000" autocomplete="off" required placeholder="${L('پیغام لکھیں', 'Write a message')}" aria-label="${L('پیغام', 'Message')}"><button class="btn">${L('بھیجیں', 'Send')}</button>${t.open ? `<button class="btn y" type="button" data-do="offer" data-thread="${t.id}" data-price="${lo?.price ?? ''}" data-qty="${lo?.qty ?? ''}" data-unit="${t.unit}">${L('آفر', 'Offer')}</button>` : ''}</form></div>`;
}, after(id) { scrollTo(0, document.body.scrollHeight); poll = setInterval(async () => { if (document.hidden || document.querySelector('dialog') || $('#body')?.value) return; const t = await get('/threads/' + id).catch(() => null); if (t && JSON.stringify(t.messages) !== last && route === 'chat-' + id) draw(1); }, 8000); } };
acts.block = async (d) => { if (d.on && !(await ask(L('بلاک کریں؟', 'Block this person?'), `<p>${L('پھر آپ دونوں ایک دوسرے کو پیغام نہیں بھیج سکیں گے۔', 'Neither of you will be able to message the other.')}</p>`, L('بلاک کریں', 'Block'), 'r'))) return; await post('/block', { user_id: +d.id, on: d.on ? 1 : 0 }); await draw(1); };
acts.say = async (d, f) => { await post('/threads/' + f.dataset.id, d); clearDraft(f); await draw(); };
acts.answer = async (d) => { await post('/offers/' + d.id, { answer: d.a }); toast(d.a === 'accepted' ? L('مبارک ہو، قیمت طے ہو گئی', 'Price agreed') : L('جواب چلا گیا', 'Answer sent')); await draw(1); };

// ------------------------------------------------------------------ account
const pass = (n, label, auto) => field(label, `<input id="${n}" name="${n}" type="password" required minlength="8" autocomplete="${auto}">`);
const phoneIn = () => field(L('موبائل نمبر', 'Mobile number'), '<input id="phone" name="phone" type="tel" inputmode="tel" required autocomplete="tel" placeholder="03001234567" dir="ltr">');
const roleBoxes = (sel) => `<div><strong style="font-size:15px">${L('آپ کیا کرتے ہیں؟ (ایک سے زیادہ چن سکتے ہیں)', 'What do you do? (choose one or more)')}</strong><div class="checks" style="margin-top:6px">${['farmer', 'buyer', 'arhti', 'dealer', 'transporter'].map((r) => `<label><input type="checkbox" data-many name="roles" value="${r}" ${sel.includes(r) ? 'checked' : ''}>${role(r)}</label>`).join('')}</div></div>`;
const extra = (u = {}) => `${field(L('کھیت یا کاروبار', 'Farm or business'), `<input id="business" name="business" maxlength="120" value="${esc(u.business)}">`, L('مرضی ہو تو لکھیں', 'Optional'))}${field(L('ڈیلر لائسنس نمبر', 'Dealer licence number'), `<input id="license_no" name="license_no" maxlength="60" value="${esc(u.license_no)}">`, L('صرف بیج، کھاد اور زرعی ادویات بیچنے والوں کے لیے', 'Only for sellers of seeds, fertilizer and pesticides'))}`;
screens.login = { menu: 'account', html: () => `<div class="wrap" style="padding-top:20px"><h1>${L('لاگ اِن', 'Log in')}</h1><form class="f" data-go="dologin" style="margin-top:12px">${phoneIn()}${pass('password', L('پاس ورڈ', 'Password'), 'current-password')}<p class="err" role="alert"></p><button class="btn">${L('لاگ اِن', 'Log in')}</button></form><p style="margin-top:16px">${L('اکاؤنٹ نہیں ہے؟', 'No account?')} <a href="#register">${L('نیا بنائیں', 'Create one')}</a></p>${S.boot.settings.otp ? `<p><a href="#forgot">${L('پاس ورڈ بھول گئے؟ SMS سے نیا بنائیں', 'Forgot your password? Reset it by SMS')}</a></p>` : ''}<p class="mute">${L('پاس ورڈ بھول گئے؟ زاہی ٹیک کو WhatsApp کریں: ', 'Forgot your password? WhatsApp Zahi Tech: ')}<span class="num">0${esc(S.boot.settings.support.slice(2))}</span></p></div>` };
screens.forgot = { menu: 'account', html: () => `<div class="wrap" style="padding-top:20px"><h1>${L('نیا پاس ورڈ', 'New password')}</h1><form class="f" data-go="sendcode" style="margin:12px 0 20px">${phoneIn()}<p class="err" role="alert"></p><button class="btn o">${L('SMS پر کوڈ منگوائیں', 'Send me a code')}</button></form><form class="f" data-go="doreset">${field(L('SMS میں آیا کوڈ', 'Code from the SMS'), '<input id="code" name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required dir="ltr">')}${pass('password', L('نیا پاس ورڈ', 'New password'), 'new-password')}<p class="err" role="alert"></p><button class="btn">${L('پاس ورڈ بدلیں', 'Set password')}</button></form></div>` };
acts.sendcode = async (d) => { await post('/otp/send', d); toast(L('اگر اس نمبر پر اکاؤنٹ ہے تو کوڈ آ رہا ہے', 'If this number has an account, a code is on its way')); };
acts.doreset = async (d) => entered((await post('/otp/reset', { ...d, phone: $('#phone').value })).token);
acts.verifysms = async () => { await post('/otp/send'); const v = await ask(L('SMS کوڈ', 'SMS code'), field(L('آپ کے نمبر پر آیا کوڈ', 'The code sent to your number'), '<input id="vcode" name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required dir="ltr">'), L('تصدیق کریں', 'Verify')); if (!v) return; await post('/otp/verify', v); await reload(); toast(L('نمبر تصدیق ہو گیا', 'Number verified')); await draw(1); };
acts.dologin = async (d) => entered((await post('/login', d)).token);
screens.register = { menu: 'account', html: () => `<div class="wrap" style="padding-top:20px"><h1>${L('نیا اکاؤنٹ', 'New account')}</h1><form class="f" data-go="doregister" data-draft="r" style="margin-top:12px">${field(L('نام', 'Name'), '<input id="name" name="name" required maxlength="60" autocomplete="name">')}${phoneIn()}${pass('password', L('پاس ورڈ (کم از کم 8 حروف)', 'Password (at least 8 characters)'), 'new-password')}${field(L('شہر', 'City'), `<select id="city_id" name="city_id">${opts(S.boot.cities, S.city)}</select>`)}${roleBoxes(['farmer'])}${extra()}<p class="err" role="alert"></p><button class="btn">${L('اکاؤنٹ بنائیں', 'Create account')}</button><p class="mute">${L('اکاؤنٹ بنانے سے آپ ہماری ', 'By creating an account you accept our ')}<a href="#terms">${L('شرائط', 'terms')}</a>${L(' اور ', ' and ')}<a href="#privacy">${L('پرائیویسی پالیسی', 'privacy policy')}</a>${L(' مانتے ہیں۔', '.')}</p></form><p style="margin-top:14px">${L('پہلے سے اکاؤنٹ ہے؟', 'Have an account?')} <a href="#login">${L('لاگ اِن', 'Log in')}</a></p></div>` };
acts.doregister = async (d) => entered((await post('/register', { ...d, lang: S.lang })).token);
screens.setup = { menu: 'account', html: () => `<div class="wrap" style="padding-top:20px"><h1>${L('پہلا سپر ایڈمن', 'First Super Admin')}</h1><p class="mute">${L('یہ صفحہ صرف ایک بار کام کرتا ہے۔', 'This page works only once.')}</p><form class="f" data-go="dosetup" style="margin-top:12px">${field(L('سیٹ اپ کوڈ', 'Setup key'), '<input id="key" name="key" type="password" required>')}${field(L('نام', 'Name'), '<input id="name" name="name" required>')}${phoneIn()}${pass('password', L('پاس ورڈ', 'Password'), 'new-password')}${field(L('شہر', 'City'), `<select id="city_id" name="city_id">${opts(S.boot.cities, 1)}</select>`)}<p class="err" role="alert"></p><button class="btn">${L('بنائیں', 'Create')}</button></form></div>` };
acts.dosetup = async (d) => { store.set('after', 'admin'); await entered((await post('/setup', d)).token); };
screens.account = { menu: 'account', html() {
  const u = S.me, b = S.boot;
  if (!u) return `<section class="wrap">${empty(art('wheat'), L('اکاؤنٹ بنا کر مال بیچیں، آفر دیں اور ریٹ کی اطلاع پائیں۔', 'Create an account to sell, make offers and get rate alerts.'), `<div class="row"><a class="btn" href="#register">${L('نیا اکاؤنٹ', 'New account')}</a><a class="btn o" href="#login">${L('لاگ اِن', 'Log in')}</a></div>`)}</section>`;
  const go1 = (h, t) => `<a class="item" style="grid-template-columns:minmax(0,1fr) 22px;align-items:center" href="#${h}"><strong>${t}</strong><span style="transform:scaleX(${S.lang === 'ur' ? -1 : 1})">${ico('back')}</span></a>`;
  return `<div class="wrap" style="padding-top:16px;max-width:760px"><h1>${esc(u.name)}${tick(u)}</h1><p class="mute"><span class="num">${esc(u.phone)}</span> · ${cityName(u.city_id)} · ${u.roles.map(role).join('، ')}</p>
  ${u.phone_verified ? '' : `<div class="panel" style="margin-top:14px"><h3>${L('اپنا نمبر تصدیق کروائیں', 'Verify your number')}</h3>${b.settings.otp ? `<p style="margin:6px 0"><button class="btn s" data-do="verifysms">${L('SMS کوڈ سے تصدیق', 'Verify by SMS')}</button></p>` : ''}<p>${L('اپنے اسی نمبر کے WhatsApp سے یہ کوڈ زاہی ٹیک کو بھیجیں: ', 'Send this code to Zahi Tech from WhatsApp on this same number: ')}<b class="num" style="font-size:22px">${esc(u.verify_code)}</b></p><p style="margin-top:8px"><a class="btn s" target="_blank" rel="noopener" href="https://wa.me/${esc(b.settings.support)}?text=${encodeURIComponent('Zahi Mandi code ' + u.verify_code)}">${L('WhatsApp پر بھیجیں', 'Send on WhatsApp')}</a></p></div>`}
  <div style="margin-top:14px">${u.isAdmin ? go1('admin', L('ایڈمن پینل', 'Admin panel')) : ''}${go1('mine', L('میرا مال، ڈیمانڈ اور گاڑیاں', 'My listings, requirements and vehicles'))}${go1('chats', L('پیغام اور آفریں', 'Messages and offers'))}${b.settings.plans ? go1('packages', L('پیکج اور ادائیگی', 'Packages and payment')) : ''}${go1('profile', L('میری معلومات اور کردار', 'My details and roles'))}${go1('password', L('پاس ورڈ بدلیں', 'Change password'))}</div>
  <div class="panel" id="pushbox" style="margin-top:16px"><h3>${L('فون پر اطلاع', 'Phone notifications')}</h3><p class="mute">${L('نیا پیغام، آفر یا ریٹ آئے تو فون خود بتائے، چاہے ایپ بند ہو۔', 'Your phone tells you about messages, offers and rates, even when the app is closed.')}</p><p style="margin-top:8px"><button class="btn s" data-do="push" id="pushbtn">${L('چالو کریں', 'Turn on')}</button></p></div>
  <p style="margin-top:20px"><button class="btn r" data-do="logout">${L('لاگ آؤٹ', 'Log out')}</button></p><p class="row" style="margin-top:22px;font-size:14px"><a href="#privacy">${L('پرائیویسی پالیسی', 'Privacy policy')}</a> · <a href="#terms">${L('شرائط', 'Terms')}</a> · <a href="#delete">${L('اکاؤنٹ ختم کریں', 'Delete my account')}</a></p></div>`;
}, async after() { const x = $('#pushbtn'); if (x && !demo && (await subscription().catch(() => null))) { x.textContent = L('بند کریں', 'Turn off'); x.dataset.off = 1; x.className = 'btn s o'; } } };
const subscription = async () => (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
acts.push = async (d) => {
  if (demo) return toast(L('فون کی اطلاع اصل سائٹ پر چلے گی', 'Phone notifications work on the real site'));
  const old = await subscription().catch(() => null);
  if (d.off && old) { await post('/push/off', { endpoint: old.endpoint }); await old.unsubscribe(); return draw(1); }
  if (!('PushManager' in window) || !navigator.serviceWorker) { toast(L('یہ براؤزر اطلاع نہیں دکھا سکتا۔ آئی فون پر پہلے ایپ کو ہوم سکرین پر لگائیں', 'This browser cannot show notifications. On iPhone, add the app to the Home Screen first'), 1); return; }
  if ((await Notification.requestPermission()) !== 'granted') { toast(L('فون کی سیٹنگز میں زاہی منڈی کو اطلاع کی اجازت دیں', 'Allow notifications for Zahi Mandi in your phone settings'), 1); return; }
  const { key } = await get('/push/key'), raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0)), sub = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }), j = sub.toJSON();
  await post('/push', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }); toast(L('اطلاعات چالو ہو گئیں', 'Notifications are on')); await draw(1);
};
acts.logout = async () => { const old = await subscription().catch(() => null); if (old) await post('/push/off', { endpoint: old.endpoint }).catch(() => {}); await post('/logout').catch(() => {}); setToken(''); await reload(); go('home'); };
screens.packages = { menu: 'account', login: 1, async html(lid) {
  const b = S.boot, pay = b.settings.pay, m = await get('/mine'), ways = [['jazzcash', 'JazzCash', pay.jazzcash], ['easypaisa', 'Easypaisa', pay.easypaisa]].filter((x) => x[2]), mine = m.listings.filter((l) => l.status === 'available' && !l.expired);
  return `<div class="wrap" style="padding-top:16px;max-width:760px"><h1>${L('پیکج', 'Packages')}</h1>${S.me.plan_until ? `<p class="tag g">${L('ڈیلر پیکج چالو ہے، باقی دن: ', 'Dealer package is on, days left: ')}${Math.ceil((S.me.plan_until - Date.now() / 1000) / 86400)}</p>` : ''}
  ${b.plans.map((p) => `<div class="panel" style="margin-top:14px"><div class="row sp"><h2>${nm(p)}</h2><b class="num" style="font-size:20px">${p.price ? 'Rs ' + p.price.toLocaleString('en-PK') : L('مفت', 'Free')}</b></div><p class="mute">${esc(L(p.detail_ur, p.detail_en))} · ${fmt(p.days)} ${L('دن', 'days')}</p>
    ${p.kind === 'feature' && !mine.length ? `<p>${L('پہلے کوئی منظور شدہ مال ہونا چاہیے۔', 'You need an approved listing first.')}</p>` : p.price && !ways.length ? `<p>${L('لینے کے لیے زاہی ٹیک کو WhatsApp کریں۔', 'To buy, WhatsApp Zahi Tech.')}</p>` : `<form class="f" data-go="order" data-id="${p.id}" style="margin-top:8px">${p.kind === 'feature' ? field(L('کون سا مال؟', 'Which listing?'), `<select id="lid${p.id}" name="listing_id">${opts(mine, lid, (l) => [l.id, esc(l.title)])}</select>`) : ''}${p.price ? `<p>${L('پہلے اس نمبر پر رقم بھیجیں، پھر ٹرانزیکشن نمبر لکھیں:', 'First send the money to this number, then enter the transaction number:')}</p>${ways.map(([k, n, x], i) => `<label class="sw"><input type="radio" name="method" value="${k}" ${i ? '' : 'checked'}>${n}: <b class="num" style="user-select:all">${esc(x)}</b></label>`).join('')}${pay.name ? `<p class="mute">${L('اکاؤنٹ کا نام: ', 'Account name: ')}${esc(pay.name)}</p>` : ''}${field(L('ٹرانزیکشن نمبر (TID)', 'Transaction number (TID)'), `<input id="ref${p.id}" name="ref" required minlength="6" maxlength="40" dir="ltr">`)}` : ''}<p class="err" role="alert"></p><button class="btn">${p.price ? L('رقم بھیج دی، پیکج چالو کریں', 'I have paid, turn it on') : L('چالو کریں', 'Turn on')}</button></form>`}</div>`).join('')}
  ${m.orders.length ? `<section><h2>${L('میری درخواستیں', 'My requests')}</h2>${m.orders.map((o) => `<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><h3>${nm(o)}</h3><p class="mute">${ago(o.created_at)}</p></div><span class="tag ${{ pending: 'y', approved: 'g', rejected: 'r' }[o.status]}">${{ pending: L('جانچ جاری', 'Checking'), approved: L('چالو', 'On'), rejected: L('ادائیگی نہیں ملی', 'Payment not found') }[o.status]}</span></div>`).join('')}</section>` : ''}</div>`;
} };
acts.order = async (d, f) => { await post('/orders', { ...d, plan_id: +f.dataset.id, listing_id: d.listing_id && +d.listing_id }); toast(L('درخواست چلی گئی، جانچ کے بعد اطلاع ملے گی', 'Sent. You will be told after the check')); await draw(1); };
const legal = (title, list) => ({ menu: 'account', html: () => `<div class="wrap" style="padding-top:16px;max-width:720px"><h1>${L(...title)}</h1><p class="mute">${L('زاہی ٹیک · دسمبر 2026', 'Zahi Tech · December 2026')} · WhatsApp <span class="num">0${esc(S.boot.settings.support.slice(2))}</span></p>${list.map((x) => `<section style="padding-top:18px"><h2>${L(x[0], x[1])}</h2><p>${L(x[2], x[3])}</p></section>`).join('')}</div>` });
screens.privacy = legal(['پرائیویسی پالیسی', 'Privacy policy'], PRIVACY); screens.terms = legal(['شرائط', 'Terms of use'], TERMS);
screens.delete = { menu: 'account', html: () => `<div class="wrap" style="padding-top:16px;max-width:620px"><h1>${L('اکاؤنٹ ختم کریں', 'Delete my account')}</h1><p style="margin:10px 0">${L('آپ کا نام، نمبر، مال، ڈیمانڈ، گاڑیاں، تصویریں اور پیغام فوراً ہٹ جائیں گے۔ یہ واپس نہیں آ سکتے۔ طے شدہ سودوں کا حساب بغیر نام کے رہتا ہے۔', 'Your name, number, listings, requirements, vehicles, photos and messages are removed at once and cannot be brought back. Records of agreed deals stay without your name.')}</p>${S.me ? `<form class="f" data-go="dodelete">${pass('password', L('پکا کرنے کے لیے پاس ورڈ لکھیں', 'Enter your password to confirm'), 'current-password')}<p class="err" role="alert"></p><button class="btn r">${L('ہمیشہ کے لیے ختم کریں', 'Delete for ever')}</button></form>` : `<p>${L('پہلے لاگ اِن کریں۔ لاگ اِن نہ ہو سکے تو اسی نمبر سے زاہی ٹیک کو WhatsApp کریں۔', 'Log in first. If you cannot, WhatsApp Zahi Tech from the same number.')}</p><p style="margin-top:10px"><button class="btn" data-do="login">${L('لاگ اِن', 'Log in')}</button></p>`}</div>` };
acts.dodelete = async (d) => { await post('/me/delete', d); setToken(''); await reload(); toast(L('اکاؤنٹ ختم ہو گیا', 'Your account is deleted')); go('home'); };
screens.profile = { menu: 'account', login: 1, html: () => `<div class="wrap" style="padding-top:16px"><h1>${L('میری معلومات', 'My details')}</h1><form class="f" data-go="saveprofile" style="margin-top:12px">${field(L('نام', 'Name'), `<input id="name" name="name" required maxlength="60" value="${esc(S.me.name)}">`)}${field(L('شہر', 'City'), `<select id="city_id" name="city_id">${opts(S.boot.cities, S.me.city_id)}</select>`)}${roleBoxes(S.me.roles)}${extra(S.me)}${S.me.license_no ? `<p>${S.me.license_ok ? `<span class="tag g">${L('لائسنس تصدیق شدہ', 'Licence checked')}</span>` : `<span class="tag y">${L('لائسنس کی جانچ باقی', 'Licence waiting for a check')}</span>`}</p>` : ''}<p class="err" role="alert"></p><button class="btn">${L('محفوظ کریں', 'Save')}</button></form></div>` };
acts.saveprofile = async (d) => { await post('/me', d); await reload(); toast(L('محفوظ ہو گیا', 'Saved')); go('account'); };
screens.password = { menu: 'account', login: 1, html: () => `<div class="wrap" style="padding-top:16px"><h1>${L('پاس ورڈ بدلیں', 'Change password')}</h1><form class="f" data-go="savepass" style="margin-top:12px">${pass('old', L('موجودہ پاس ورڈ', 'Current password'), 'current-password')}${pass('password', L('نیا پاس ورڈ', 'New password'), 'new-password')}<p class="err" role="alert"></p><button class="btn">${L('بدلیں', 'Change')}</button></form></div>` };
acts.savepass = async (d) => { await post('/password', d); toast(L('پاس ورڈ بدل گیا', 'Password changed')); go('account'); };
screens.mine = { menu: 'account', login: 1, async html() {
  const m = await get('/mine');
  return `<div class="wrap" style="padding-top:16px;max-width:860px"><div class="hd"><h1>${L('میرا مال', 'My listings')}</h1><a class="btn s" href="#sell">${L('نیا مال', 'New')}</a></div>${m.listings.map((l) => `<div class="item"><a class="a" href="#listing-${l.id}" tabindex="-1">${pic(l)}</a><div><div class="row"><h3><a href="#listing-${l.id}">${esc(l.title)}</a></h3>${status(l.expired && ['available', 'negotiation'].includes(l.status) ? 'expired' : l.status)}</div><p class="mute">${fmt(l.qty)} ${unit(l.unit)} · ${rs(l.price)} ${per(l.unit)}</p>${l.reason ? `<p class="err">${esc(l.reason)}</p>` : ''}<div class="row" style="margin-top:6px">${ownerButtons(l)}</div></div></div>`).join('') || `<p class="mute">${L('ابھی کوئی مال نہیں لگایا۔', 'Nothing listed yet.')}</p>`}
  <section><h2>${L('میری ڈیمانڈ', 'My requirements')}</h2>${m.demands.map((d) => demandRow(d, status(d.expired && d.status === 'open' ? 'expired' : d.status))).join('') || `<p class="mute">${L('کوئی نہیں', 'None')}</p>`}</section>
  <section><h2>${L('میری گاڑیاں', 'My vehicles')}</h2>${m.vehicles.map((v) => `<div class="item"><div class="a">${art(v.type)}</div><div><div class="row"><h3>${veh(v.type)}</h3>${status(v.status)}</div><p class="mute">${fmt(v.capacity_kg / 40)} ${L('من', 'maund')}</p><div class="row">${['available', 'busy'].includes(v.status) ? `<button class="btn s o" data-do="vst" data-id="${v.id}" data-s="${v.status === 'busy' ? 'available' : 'busy'}">${v.status === 'busy' ? L('دستیاب ہے', 'Available') : L('مصروف ہے', 'Busy')}</button>` : ''}<button class="btn s r" data-do="vst" data-id="${v.id}" data-s="deleted">${L('ہٹائیں', 'Remove')}</button></div></div></div>`).join('') || `<p class="mute">${L('کوئی نہیں', 'None')}</p>`}</section>
  ${m.deals.length ? `<section><h2>${L('میرے سودے', 'My deals')}</h2>${m.deals.map((d) => `<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><h3>${esc(d.title)}</h3><p class="mute">${d.selling ? L('بیچا', 'Sold') : L('خریدا', 'Bought')} · ${fmt(d.qty)} ${unit(d.unit)} × ${rs(d.price)} · ${ago(d.created_at)}</p>${d.selling && d.commission > d.paid ? `<p class="err">${L('کمیشن باقی: ', 'Commission due: ')}${rs(d.commission - d.paid)}</p>` : ''}</div><b>${rs(d.amount)}</b></div>`).join('')}</section>` : ''}</div>`;
} };

// ------------------------------------------------------------------ admin loads only when opened
for (const n of ['admin']) screens[n] = { menu: 'account', login: 1, html: async (...a) => (await import('./admin.js')).html(...a), after: async (...a) => (await import('./admin.js')).after?.(...a) };
export { acts, $ };

// ------------------------------------------------------------------ start
export async function start() {
  S.lang = store.get('lang') === 'en' ? 'en' : 'ur'; S.token = store.get('token') ?? ''; const c = store.get('city'); S.city = c === null ? 1 : +c;
  try { await reload(); } catch (e) { $('#app').innerHTML = `<p class="busy">${esc(e.message)}<br><button class="btn" data-do="retry">${L('دوبارہ کوشش', 'Try again')}</button></p>`; return; }
  await draw();
}
addEventListener('hashchange', () => { if (!/^#(buy|demands|transport)/.test(location.hash)) filters.page = 0; draw(); });
if (!demo) { start(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); }
export const signIn = async (token) => { setToken(token); await reload(); S.city = S.me?.city_id ?? S.city; };
