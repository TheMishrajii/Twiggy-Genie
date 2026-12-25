import { readFileSync } from 'node:fs';
import pg from 'pg';
import { seed } from '../lib/seed';

async function main() {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(readFileSync('db/schema.sql', 'utf8'));
  await seed((sql, params) => db.query(sql, params as any[]));
  console.log('Seeded');
  await db.end();
}
main().catch(e => { console.error(e); process.exit(1); });
