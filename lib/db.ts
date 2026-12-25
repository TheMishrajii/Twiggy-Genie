import { readFileSync } from 'node:fs';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { seed } from './seed';

export let q: <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;

/** Postgres when DATABASE_URL is set, otherwise in-memory (local and tests). */
export async function initDb(url = process.env.DATABASE_URL) {
  const schema = readFileSync('db/schema.sql', 'utf8');
  if (url) {
    const pool = new pg.Pool({ connectionString: url });
    q = async (s, p) => (await pool.query(s, p as any[])).rows;
    await pool.query(schema);
  } else {
    const db = new PGlite();
    q = async (s, p) => (await db.query(s, p as any[])).rows as any;
    await db.exec(schema);
  }
  const [{ n }] = await q('select count(*)::int n from dishes');
  if (!n) await seed(q);
}
