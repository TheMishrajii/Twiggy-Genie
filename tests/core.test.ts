import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { seed } from '../lib/seed';
import { blockReason, orderStatus } from '../lib/rules';

test('seed loads all rows and can re-run', async () => {
  const db = new PGlite();
  await db.exec(readFileSync('db/schema.sql', 'utf8'));
  const q = (s: string, p?: unknown[]) => db.query(s, p as any[]);
  await seed(q); await seed(q);
  const r = await db.query<{ r: number; d: number }>(
    'select (select count(*)::int from restaurants) r, (select count(*)::int from dishes) d');
  assert.deepEqual(r.rows[0], { r: 120, d: 3000 });
});

test('allergen and diet guards', () => {
  const egg = { veg_type: 'egg' as const, jain_friendly: false, allergens: ['egg'] };
  assert.ok(blockReason(egg, { diet: 'nonveg', allergens: ['egg'] }));
  assert.ok(blockReason(egg, { diet: 'veg', allergens: [] }));
  assert.equal(blockReason(egg, { diet: 'eggetarian', allergens: [] }), null);
});

test('order status', () => {
  assert.equal(orderStatus(new Date(0), null, new Date(100_000)), 'PREPARING');
});

test('order flow guards and Genie confirmation gate', async () => {
  const { initDb } = await import('../lib/db');
  const { createUser } = await import('../lib/auth');
  const c = await import('../lib/commerce');
  const { chat, newSession } = await import('../lib/agent');
  await initDb('');
  const uid = await createUser({ diet: 'veg', allergens: ['dairy'], city: 'Bengaluru' });
  const dish = (await c.search(uid, {})).restaurants[0].dishes[0];
  await assert.rejects(c.setItem(uid, 'D0002', 1), /Blocked/);
  await c.setItem(uid, dish.id, 1);
  const old = await c.preview(uid);
  await c.setItem(uid, dish.id, 2);
  await assert.rejects(c.place(uid, old.confirmation_id), /Not placed/);
  const fresh = await c.preview(uid);
  await c.place(uid, fresh.confirmation_id);
  await assert.rejects(c.place(uid, fresh.confirmation_id), /Not placed/);

  // A model that previews and orders in one turn must be stopped.
  await c.setItem(uid, dish.id, 1);
  let n = 0;
  const fake = async () => ({ choices: [{ message: ['preview_order', 'place_order'][n]
    ? { tool_calls: [{ id: `t${n}`, function: { name: ['preview_order', 'place_order'][n++], arguments: '{"confirmation_id":"x"}' } }] }
    : { content: 'done' } }] });
  const events: any[] = [];
  await chat(uid, newSession(), 'order it', e => events.push(e), fake);
  assert.equal(events.find(e => e.name === 'place_order').ok, false);
});

test('allergen spelling, order history and tracking stream', async () => {
  const { app } = await import('../lib/app');
  const c = await import('../lib/commerce');
  const { q } = await import('../lib/db');
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as any).port}`;
  const post = async (path: string, body: unknown, token = '') => (await fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json() as any;
  const { token } = await post('/api/eval/token', { diet: 'nonveg', allergens: ['Tree Nut'], city: 'Pune' });
  const [u] = await q('select id from users order by ctid desc limit 1');
  assert.deepEqual((await q('select allergens from users where id=$1', [u.id]))[0].allergens, ['tree_nut']);
  await c.setItem(u.id, (await c.search(u.id, {})).restaurants[0].dishes[0].id, 1);
  const order = await c.place(u.id, (await c.preview(u.id)).confirmation_id);
  assert.equal((await c.history(u.id)).length, 1);
  await post(`/api/orders/${order.order_id}/cancel`, {}, token);
  const res = await fetch(`${base}/api/orders/${order.order_id}/stream`, { headers: { authorization: `Bearer ${token}` } });
  assert.match(await res.text(), /CANCELLED/);
  server.close();
});

test('safety shield counts blocked dishes', async () => {
  const c = await import('../lib/commerce');
  const { createUser } = await import('../lib/auth');
  const s = await c.shield(await createUser({ diet: 'veg', allergens: ['dairy'], city: 'Pune' }));
  assert.ok(s.blocked > 0 && s.blocked < s.total);
});
