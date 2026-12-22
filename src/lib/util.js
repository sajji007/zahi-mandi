export const now = () => Math.floor(Date.now() / 1000);
/** Calendar day in Pakistan (UTC+5, no daylight saving). */
export const pkDay = (shift = 0) => new Date(Date.now() + 5 * 3600e3 + shift * 86400e3).toISOString().slice(0, 10);

// kg per unit. 40 kg and maund are the same unit, so they are one entry. null = counted, not weighed.
export const UNITS = { kg: 1, maund: 40, bag50: 50, bag100: 100, ton: 1000, dozen: null, piece: null };

const MSG = {
  login: ['پہلے لاگ اِن کریں', 'Please log in first'],
  forbidden: ['آپ کو اس کام کی اجازت نہیں', 'You are not allowed to do this'],
  not_found: ['یہ چیز نہیں ملی', 'Not found'],
  bad_input: ['معلومات درست نہیں', 'Please check what you entered'],
  phone: ['درست موبائل نمبر لکھیں، جیسے 03001234567', 'Enter a valid mobile number, like 03001234567'],
  password: ['پاس ورڈ کم از کم 8 حروف کا ہو', 'Password must be at least 8 characters'],
  phone_taken: ['اس نمبر پر پہلے سے اکاؤنٹ ہے', 'This number already has an account'],
  wrong_login: ['نمبر یا پاس ورڈ غلط ہے', 'Number or password is wrong'],
  locked: ['بہت سی غلط کوششیں۔ 15 منٹ بعد دوبارہ کوشش کریں', 'Too many wrong tries. Try again in 15 minutes'],
  slow_down: ['تھوڑی دیر بعد دوبارہ کوشش کریں', 'Too many requests. Try again later'],
  suspended: ['یہ اکاؤنٹ بند ہے۔ زاہی ٹیک سے رابطہ کریں', 'This account is suspended. Contact Zahi Tech'],
  need_2step: ['ایڈمن کے لیے 2 مرحلہ کوڈ ضروری ہے', 'Admins must enter the 2-step code'],
  wrong_code: ['کوڈ غلط ہے', 'The code is wrong'],
  license: ['بیج، کھاد اور زرعی ادویات بیچنے کے لیے پہلے لائسنس کی تصدیق کروائیں', 'To sell seeds, fertilizer or pesticides, get your licence checked first'],
  own: ['یہ آپ کی اپنی پوسٹ ہے', 'This is your own post'],
  closed: ['یہ سودا اب بند ہے', 'This is no longer open'],
  photo: ['تصویر JPG، PNG یا WebP ہو اور 1 MB سے چھوٹی ہو', 'Photo must be JPG, PNG or WebP and under 1 MB'],
  reg_closed: ['نئے اکاؤنٹ ابھی بند ہیں', 'New accounts are closed right now'],
  need_role: ['اپنے اکاؤنٹ میں متعلقہ کردار چنیں', 'Choose the matching role in your account'],
  rate_order: ['کم سے کم، اوسط اور زیادہ سے زیادہ ریٹ کی ترتیب درست کریں', 'Lowest, average and highest rates are not in order'],
  exists: ['یہ پہلے سے موجود ہے', 'This already exists'],
  blocked: ['آپ اس شخص کو پیغام نہیں بھیج سکتے', 'You cannot message this person'],
  no_sms: ['SMS ابھی دستیاب نہیں۔ زاہی ٹیک کو WhatsApp کریں', 'SMS is not available yet. WhatsApp Zahi Tech'],
  ref_used: ['یہ ٹرانزیکشن نمبر پہلے استعمال ہو چکا ہے', 'This transaction number was already used'],
  badge: ['ریٹ بھیجنے کے لیے تصدیق شدہ آڑھتی ہونا ضروری ہے', 'Only verified arhtis can send rates'],
  setup_done: ['سپر ایڈمن پہلے سے موجود ہے', 'A Super Admin already exists'],
};
export class ApiError extends Error {
  constructor(code, status, field) { super(code); this.code = code; this.status = status; this.field = field; }
  body() { const [ur, en] = MSG[this.code] ?? MSG.bad_input; return { error: this.code, field: this.field, ur, en }; }
}
export const fail = (code, status = 400, field) => { throw new ApiError(code, status, field); };

export const str = (v, max, field, min = 0) => {
  const s = String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (s.length < min || s.length > max) fail('bad_input', 400, field);
  return s;
};
export const num = (v, min, max, field) => {
  const n = typeof v === 'string' ? Number(v.trim() || NaN) : Number(v ?? NaN);
  if (!Number.isFinite(n) || n < min || n > max) fail('bad_input', 400, field);
  return n;
};
export const int = (v, min, max, field) => Math.round(num(v, min, max, field));
export const pick = (v, list, field) => (list.includes(v) ? v : fail('bad_input', 400, field));

export function phone(p) {
  const d = String(p ?? '').replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x6f0).replace(/\D/g, '');
  const m = /^(?:0092|92|0)?(3\d{9})$/.exec(d);
  return m ? '92' + m[1] : fail('phone', 400, 'phone');
}
/** One spelling for search: lower case, Urdu letters unified, marks removed. */
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKC')
  .replace(/[\u064b-\u065f\u0670]/g, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ةۃه]/g, 'ہ').replace(/[أإٱ]/g, 'ا')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
