// Shared by every screen: state, language, server calls, small HTML helpers.
export const S = { boot: null, me: null, lang: 'ur', city: 0, token: '' };
const store = { get: (k) => { try { return localStorage.getItem('zm_' + k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem('zm_' + k) : localStorage.setItem('zm_' + k, v); } catch { /* private mode */ } } };
export { store };
/** L('اردو', 'English') */
export const L = (ur, en) => (S.lang === 'ur' ? ur : en);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const nm = (o) => esc(o ? L(o.name_ur, o.name_en) : '');
export const fmt = (x) => `<span class="num">${Number(x).toLocaleString('en-PK', { maximumFractionDigits: 2 })}</span>`;
export const rs = (x) => `<span class="num">Rs ${Number(x).toLocaleString('en-PK')}</span>`;
export const city = (id) => S.boot.cities.find((c) => c.id === id), item = (id) => S.boot.items.find((i) => i.id === id), cat = (id) => S.boot.categories.find((c) => c.id === id), district = (id) => S.boot.districts.find((c) => c.id === id);
export const cityName = (id) => nm(city(id)) || '-';
export const UNIT = { maund: ['من (40 کلو)', 'Maund (40 kg)', 'من', 'maund'], kg: ['کلو', 'Kg', 'کلو', 'kg'], bag50: ['بوری 50 کلو', 'Bag 50 kg', 'بوری (50 کلو)', '50 kg bag'], bag100: ['100 کلو', '100 kg', '100 کلو', '100 kg'], ton: ['ٹن', 'Ton', 'ٹن', 'ton'], dozen: ['درجن', 'Dozen', 'درجن', 'dozen'], piece: ['عدد', 'Piece', 'عدد', 'piece'] };
export const unit = (u, short = 1) => (UNIT[u] ? L(UNIT[u][short ? 2 : 0], UNIT[u][short ? 3 : 1]) : '');
export const per = (u) => L('فی ', 'per ') + unit(u);
export const ROLE = { farmer: ['کسان', 'Farmer'], buyer: ['خریدار', 'Buyer'], dealer: ['ڈیلر / دکاندار', 'Dealer / shop'], arhti: ['آڑھتی', 'Arhti'], transporter: ['ٹرانسپورٹر', 'Transporter'], super_admin: ['سپر ایڈمن', 'Super Admin'], regional_admin: ['ریجنل ایڈمن', 'Regional Admin'] };
export const role = (r) => (ROLE[r] ? L(...ROLE[r]) : esc(r));
export const DELIV = { pickup: ['خود اٹھانا ہوگا', 'Buyer picks up'], delivery: ['پہنچا کر دیں گے', 'Delivered'], both: ['دونوں ممکن', 'Pickup or delivery'] };
export const STATUS = { available: ['دستیاب', 'Available', 'g'], negotiation: ['بات چل رہی ہے', 'In negotiation', 'y'], sold: ['فروخت ہو گیا', 'Sold', ''], pending: ['منظوری باقی', 'Waiting for approval', 'y'], rejected: ['واپس', 'Sent back', 'r'], hidden: ['بند', 'Hidden', 'r'], expired: ['مدت ختم', 'Expired', ''], open: ['کھلی', 'Open', 'g'], closed: ['بند', 'Closed', ''], busy: ['مصروف', 'Busy', 'y'] };
export const status = (s) => { const [u, e, k] = STATUS[s] ?? [s, s, '']; return `<span class="tag ${k}">${esc(L(u, e))}</span>`; };
export const VEH = { trolley: ['ٹریکٹر ٹرالی', 'Tractor trolley'], truck: ['ٹرک', 'Truck'], mazda: ['مزدا', 'Mazda'], pickup: ['پک اپ', 'Pickup'], container: ['کنٹینر', 'Container'] };
export const veh = (v) => (VEH[v] ? L(...VEH[v]) : esc(v));
export const pkToday = () => new Date(Date.now() + 18e6).toISOString().slice(0, 10);
export const dayName = (d) => { const t = pkToday(), y = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10); if (d === t) return L('آج', 'Today'); if (d === y) return L('کل', 'Yesterday'); const [Y, M, D] = String(d).split('-'); return `<span class="num">${esc(D)}-${esc(M)}-${esc(Y)}</span>`; };
export const ago = (t) => { const s = Math.max(0, Date.now() / 1000 - t); if (s < 3600) return L(`${Math.max(1, Math.floor(s / 60))} منٹ پہلے`, `${Math.max(1, Math.floor(s / 60))} min ago`); if (s < 86400) return L(`${Math.floor(s / 3600)} گھنٹے پہلے`, `${Math.floor(s / 3600)} h ago`); return L(`${Math.floor(s / 86400)} دن پہلے`, `${Math.floor(s / 86400)} days ago`); };

const P = { heart: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>', share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 11 7.5-4M8.2 13l7.5 4"/>', home: '<path d="M3 11 12 4l9 7M6 10v9h12v-9"/>', rates: '<path d="M4 20V4M4 20h16M8 15l4-5 3 3 5-7"/>', plus: '<path d="M12 5v14M5 12h14"/>', buy: '<path d="M4 6h2l2 10h10l2-7H7M10 20h.01M17 20h.01"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>', bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/>', chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/>', call: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/>', back: '<path d="m9 5 7 7-7 7"/>', check: '<path d="m5 13 4 4L19 7"/>' };
export const ico = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

// ---- server
export const demo = !!globalThis.ZM;
const send = (path, init) => (globalThis.ZM ? globalThis.ZM.send(path, init) : fetch(path, init));
export class Failure extends Error { constructor(b) { super(L(b.ur, b.en) ?? b.error); this.code = b.error; this.field = b.field; } }
const keep = (p) => /^\/(boot$|rates(\?city=\d+)?$|listings\?near=\d+$|demands(\?district=\d+)?$)/.test(p);
export async function api(method, path, body) {
  let r;
  try { r = await send('/api' + path, { method, headers: { 'content-type': 'application/json', ...(S.token && { authorization: 'Bearer ' + S.token }) }, body: body ? JSON.stringify(body) : undefined }); }
  catch {
    const old = method === 'GET' && keep(path) && store.get('c' + path); // weak internet: show what was last seen, and say so
    if (old) { S.stale = true; return JSON.parse(old); }
    throw new Failure({ error: 'offline', ur: 'انٹرنیٹ نہیں چل رہا۔ دوبارہ کوشش کریں', en: 'No internet. Try again' });
  }
  const b = await r.json().catch(() => ({ error: 'server', ur: 'کوئی خرابی ہوئی', en: 'Something went wrong' }));
  if (!r.ok) throw new Failure(b);
  if (method === 'GET') { S.stale = false; if (!demo && keep(path)) store.set('c' + path, JSON.stringify(b)); }
  return b;
}
export const get = (p) => api('GET', p), post = (p, b = {}) => api('POST', p, b);
const urls = new Map();
/** Fills <img data-p="photo id"> after a screen is drawn. */
export function photos(root) {
  root.querySelectorAll('img[data-p]').forEach(async (im) => {
    const id = im.dataset.p;
    if (!demo) { im.src = '/api/photos/' + id; return; }
    if (!urls.has(id)) urls.set(id, send('/api/photos/' + id, { method: 'GET' }).then((r) => r.blob()).then((b) => URL.createObjectURL(b)));
    im.src = await urls.get(id);
  });
}
export const setToken = (t) => { S.token = t || ''; store.set('token', t || null); if (!t) store.set('c/boot', null); tellApp(); };
/** Our Android app keeps the login so it can show alerts while closed. */
export const tellApp = () => { try { globalThis.ZahiApp?.login(S.token); } catch { /* a normal browser */ } };

// ---- on screen
export function toast(text, bad) { document.querySelector('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast' + (bad ? ' bad' : ''); d.setAttribute('role', 'status'); d.textContent = text; document.body.append(d); setTimeout(() => d.remove(), bad ? 5000 : 3000); }
/** Built-in dialog. Resolves to the form values, or null when closed. */
export function ask(title, inner, okText, kind = '') {
  return new Promise((done) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog" class="f"><h2>${title}</h2>${inner}<div class="row"><button class="btn ${kind}" value="ok">${okText}</button><button class="btn o" value="" type="button">${L('رہنے دیں', 'Cancel')}</button></div></form>`;
    document.body.append(d);
    const end = (v) => { d.close(); d.remove(); done(v); };
    d.querySelector('button[type=button]').onclick = () => end(null);
    d.addEventListener('cancel', (e) => { e.preventDefault(); end(null); });
    d.querySelector('form').onsubmit = (e) => { e.preventDefault(); end(Object.fromEntries(new FormData(e.target))); };
    d.showModal();
  });
}
export const opts = (list, sel, f = (x) => [x.id, nm(x)]) => list.map((x) => { const [v, t] = f(x); return `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${t}</option>`; }).join('');
export const field = (label, input, hint = '') => `<label>${label}${input}${hint && `<small>${hint}</small>`}</label>`;
export const empty = (pic, text, btn = '') => `<div class="empty">${pic}<p>${text}</p>${btn}</div>`;
