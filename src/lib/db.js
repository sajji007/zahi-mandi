// Small helpers over the Cloudflare D1 interface. Every value goes through bind(): no SQL is built from user text.
export const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;
export const one = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results[0] ?? null;
export const run = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).run()).meta;
export const batch = (db, list) => db.batch(list.map(([sql, ...a]) => db.prepare(sql).bind(...a)));
