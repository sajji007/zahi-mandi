// The parts of Cloudflare D1 the API uses, over Node's built-in SQLite, for tests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
export function openDb() {
  const s = new DatabaseSync(':memory:'), dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) s.exec(readFileSync(new URL(f, dir), 'utf8'));
  const exec = (sql, a) => { const p = s.prepare(sql); const results = p.all(...a).map((r) => ({ ...r })); const m = s.prepare('SELECT changes() c, last_insert_rowid() l').get(); return { results, meta: { changes: m.c, last_row_id: m.l } }; };
  const st = (sql, a = []) => ({ sql, a, bind: (...x) => st(sql, x), all: async () => exec(sql, a), run: async () => exec(sql, a) });
  return { raw: s, prepare: (sql) => st(sql), async batch(l) { s.exec('BEGIN'); try { const r = l.map((x) => exec(x.sql, x.a)); s.exec('COMMIT'); return r; } catch (e) { s.exec('ROLLBACK'); throw e; } } };
}
