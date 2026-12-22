-- Zahi Mandi (Zahi Tech) - database for Cloudflare D1 (SQLite).
-- Times are unix seconds (UTC). Days are YYYY-MM-DD in Pakistan time. Prices are whole rupees.
CREATE TABLE districts (id INTEGER PRIMARY KEY, name_en TEXT NOT NULL UNIQUE, name_ur TEXT NOT NULL, province TEXT NOT NULL DEFAULT 'Punjab', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE cities (id INTEGER PRIMARY KEY, district_id INTEGER NOT NULL REFERENCES districts(id), name_en TEXT NOT NULL UNIQUE, name_ur TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 100);
CREATE TABLE categories (id INTEGER PRIMARY KEY, name_en TEXT NOT NULL, name_ur TEXT NOT NULL, art TEXT NOT NULL DEFAULT 'sack', needs_license INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 100, active INTEGER NOT NULL DEFAULT 1);
-- Items are the sub-categories: Wheat, Onion, Urea, Tractor ...  "rateable" ones appear in mandi rates.
CREATE TABLE items (id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL REFERENCES categories(id), name_en TEXT NOT NULL, name_ur TEXT NOT NULL, aliases TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL DEFAULT 'maund', rateable INTEGER NOT NULL DEFAULT 0, art TEXT NOT NULL DEFAULT 'sack', sort INTEGER NOT NULL DEFAULT 100, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE users (
  id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pass_hash TEXT NOT NULL,
  city_id INTEGER NOT NULL REFERENCES cities(id), business TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'ur',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  verify_code TEXT NOT NULL, phone_verified INTEGER NOT NULL DEFAULT 0, badge INTEGER NOT NULL DEFAULT 0,
  license_no TEXT NOT NULL DEFAULT '', license_ok INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
  totp_secret TEXT, totp_on INTEGER NOT NULL DEFAULT 0, totp_last INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE user_roles (user_id INTEGER NOT NULL REFERENCES users(id), role TEXT NOT NULL CHECK (role IN ('super_admin','regional_admin','farmer','buyer','dealer','arhti','transporter')), district_id INTEGER REFERENCES districts(id), PRIMARY KEY (user_id, role));
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), mfa INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE limits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);

CREATE TABLE listings (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), item_id INTEGER NOT NULL REFERENCES items(id), city_id INTEGER NOT NULL REFERENCES cities(id),
  title TEXT NOT NULL, descr TEXT NOT NULL DEFAULT '', qty REAL NOT NULL, unit TEXT NOT NULL, price INTEGER NOT NULL,
  cmp_price REAL NOT NULL, qty_kg REAL NOT NULL, place TEXT NOT NULL DEFAULT '',
  delivery TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery IN ('pickup','delivery','both')), seller_type TEXT NOT NULL, cond TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','available','negotiation','sold','rejected','hidden','deleted')),
  reason TEXT NOT NULL DEFAULT '', featured_until INTEGER NOT NULL DEFAULT 0, search TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX listings_live ON listings(status, expires_at); CREATE INDEX listings_item ON listings(item_id, status); CREATE INDEX listings_user ON listings(user_id);
CREATE TABLE photos (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, listing_id INTEGER, mime TEXT NOT NULL, data TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX photos_listing ON photos(listing_id);

CREATE TABLE demands (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), item_id INTEGER NOT NULL REFERENCES items(id), city_id INTEGER NOT NULL REFERENCES cities(id),
  qty REAL NOT NULL, unit TEXT NOT NULL, price INTEGER, delivery TEXT NOT NULL DEFAULT 'pickup', descr TEXT NOT NULL DEFAULT '', search TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','hidden')), created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX demands_live ON demands(status, expires_at, item_id);

CREATE TABLE vehicles (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), type TEXT NOT NULL CHECK (type IN ('trolley','truck','mazda','pickup','container')),
  capacity_kg INTEGER NOT NULL, city_id INTEGER NOT NULL REFERENCES cities(id), routes TEXT NOT NULL DEFAULT '', charges INTEGER, charge_per TEXT NOT NULL DEFAULT 'trip' CHECK (charge_per IN ('trip','km','maund')),
  descr TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK (status IN ('pending','available','busy','rejected','hidden','deleted')), created_at INTEGER NOT NULL);

-- One thread per person per listing / demand / vehicle. Offers are messages with price and quantity.
CREATE TABLE threads (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('listing','demand','vehicle')), target_id INTEGER NOT NULL, from_id INTEGER NOT NULL REFERENCES users(id), to_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, last_at INTEGER NOT NULL, UNIQUE (kind, target_id, from_id));
CREATE INDEX threads_from ON threads(from_id); CREATE INDEX threads_to ON threads(to_id);
CREATE TABLE messages (id INTEGER PRIMARY KEY, thread_id INTEGER NOT NULL REFERENCES threads(id), sender_id INTEGER NOT NULL, body TEXT NOT NULL DEFAULT '', price INTEGER, qty REAL, unit TEXT, offer TEXT CHECK (offer IN ('pending','accepted','rejected','replaced')), created_at INTEGER NOT NULL);
CREATE INDEX messages_thread ON messages(thread_id);

-- Mandi rates: never without a day and a source. verified = checked by an admin.
CREATE TABLE rates (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id), city_id INTEGER NOT NULL REFERENCES cities(id), day TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'maund',
  min INTEGER NOT NULL, max INTEGER NOT NULL, avg INTEGER NOT NULL, source TEXT NOT NULL CHECK (length(source) > 1), verified INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, CHECK (min > 0 AND max >= min AND avg BETWEEN min AND max), UNIQUE (item_id, city_id, day));
CREATE INDEX rates_day ON rates(city_id, day);
CREATE TABLE follows (user_id INTEGER NOT NULL, item_id INTEGER NOT NULL, PRIMARY KEY (user_id, item_id));

CREATE TABLE notes (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', seen INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX notes_user ON notes(user_id, seen);
CREATE TABLE reports (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, target_id INTEGER NOT NULL, user_id INTEGER NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL, UNIQUE (kind, target_id, user_id));
CREATE TABLE banners (id INTEGER PRIMARY KEY, title_en TEXT NOT NULL, title_ur TEXT NOT NULL, sponsor TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', city_id INTEGER, sort INTEGER NOT NULL DEFAULT 100, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE plans (id INTEGER PRIMARY KEY, name_en TEXT NOT NULL, name_ur TEXT NOT NULL, price INTEGER NOT NULL DEFAULT 0, days INTEGER NOT NULL DEFAULT 30, detail_en TEXT NOT NULL DEFAULT '', detail_ur TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 100, active INTEGER NOT NULL DEFAULT 0);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE audit (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
