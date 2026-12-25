import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Query = (sql: string, params?: unknown[]) => Promise<unknown>;
const load = (f: string) => JSON.parse(readFileSync(join(process.cwd(), 'data', f), 'utf8'));

/** Safe to run repeatedly. */
export async function seed(query: Query) {
  for (const [table, file] of [['restaurants', 'restaurants.json'], ['dishes', 'dishes.json']]) {
    const rows: Record<string, unknown>[] = load(file);
    const cols = Object.keys(rows[0]);
    const update = cols.filter(c => c !== 'id').map(c => `${c}=excluded.${c}`).join(',');
    for (let i = 0; i < rows.length; i += 500) {
      const batch = rows.slice(i, i + 500);
      const values = batch.map((_, r) => `(${cols.map((_, c) => `$${r * cols.length + c + 1}`).join(',')})`).join(',');
      await query(
        `insert into ${table} (${cols.join(',')}) values ${values} on conflict (id) do update set ${update}`,
        batch.flatMap(row => cols.map(c => row[c])),
      );
    }
  }
}
