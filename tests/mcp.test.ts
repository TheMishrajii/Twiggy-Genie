import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initDb } from '../lib/db';
import { createUser } from '../lib/auth';
import { buildMcp } from '../lib/mcp';
import { statedAllergens } from '../lib/rules';

test('stated allergies are picked up', () => {
  assert.deepEqual(statedAllergens('I am allergic to soy'), ['soy']);
  assert.deepEqual(statedAllergens('no nuts please, dairy-free').sort(), ['dairy', 'peanut', 'tree_nut']);
});

test('every MCP step matches its schema and limits hold', async () => {
  await initDb('');
  const uid = await createUser({ diet: 'veg', allergens: ['milk'], city: 'Pune' });
  const client = new Client({ name: 't', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildMcp(uid).connect(b); await client.connect(a);
  await client.listTools(); // lets the client validate outputs against the schemas
  const call = async (name: string, args = {}) => (await client.callTool({ name, arguments: args })) as any;
  const found = (await call('search_restaurants', { exclude_allergens: ['wheat'] })).structuredContent.restaurants[0];
  const menu = (await call('get_menu', { restaurant_id: found.id })).structuredContent;
  assert.ok(menu.dishes.length);
  await call('add_to_cart', { dish_id: found.dishes[0].id });
  await call('view_cart');
  assert.equal((await call('preview_order', { max_total: 1 })).isError, true);
  const p = (await call('preview_order')).structuredContent;
  const o = (await call('place_order', { confirmation_id: p.confirmation_id })).structuredContent;
  await call('track_order', { order_id: o.order_id });
  assert.equal((await call('cancel_order', { order_id: o.order_id })).structuredContent.status, 'CANCELLED');
});
