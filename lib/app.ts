import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createUser, issueToken, login, userFromToken } from './auth';
import { buildMcp } from './mcp';
import * as c from './commerce';
import { chat, newSession, type Session } from './agent';

export const app = express();
app.use(express.json({ limit: '50kb' }), express.static('public'));
const sessions = new Map<string, Session>();
const route = (fn: (req: any, res: any) => Promise<any>) => async (req: any, res: any) => {
  try { await fn(req, res); }
  catch (e: any) { console.error(e.message); res.headersSent ? res.end() : res.status(400).json({ error: e.code ? 'Request failed' : e.message }); }
};
const authed = (fn: (uid: string, req: any, res: any) => Promise<any>) => route(async (req, res) => {
  const uid = await userFromToken(req.headers.authorization);
  return uid ? fn(uid, req, res) : res.status(401).json({ error: 'Unauthorized' });
});
const api = (fn: (uid: string, req: any) => Promise<any>) => authed(async (uid, req, res) => res.json(await fn(uid, req)));

app.post('/api/eval/token', route(async (req, res) => res.json({ token: await issueToken(await createUser(req.body)) })));
app.post('/api/signup', route(async (req, res) => {
  const { email, password, ...profile } = req.body;
  if (!email?.includes('@') || !(password?.length >= 8)) throw new Error('Valid email and 8+ character password required');
  const id = await createUser(profile, email, password).catch(e => { throw e.code === '23505' ? new Error('Email already registered') : e; });
  res.json({ token: await issueToken(id) });
}));
const tries = new Map<string, { n: number; until: number }>();
app.post('/api/login', route(async (req, res) => {
  const email = String(req.body.email).toLowerCase(), now = Date.now();
  let t = tries.get(email);
  if (!t || t.until < now) tries.set(email, t = { n: 0, until: now + 15 * 60_000 });
  if (++t.n > 10) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const token = await login(email, String(req.body.password));
  tries.delete(email);
  res.json({ token });
}));

app.get('/api/restaurants', api((u, r) => c.search(u, {
  query: r.query.query, cuisine: r.query.cuisine, veg_only: r.query.veg_only === 'true',
  max_price: +r.query.max_price || undefined, min_rating: +r.query.min_rating || undefined, max_eta: +r.query.max_eta || undefined })));
app.get('/api/restaurants/:id/menu', api((u, r) => c.menu(u, r.params.id)));
app.get('/api/shield', api(u => c.shield(u)));
app.get('/api/cart', api(u => c.cart(u)));
app.post('/api/cart', api((u, r) => {
  const n = Number(r.body.quantity);
  if (!Number.isInteger(n) || n < 0 || n > 20) throw new Error('quantity must be 0 to 20');
  const s = sessions.get(u);
  if (s) { s.limit = undefined; s.pending = undefined; } // the user edited the cart by hand
  return c.setItem(u, String(r.body.dish_id), n, r.body.replace_cart === true);
}));
app.post('/api/orders/preview', api(async u => {
  const p = await c.preview(u), s = sessions.get(u);
  if (s) s.pending = { id: p.confirmation_id, large: p.needs_large_order_confirmation, turn: s.turn };
  return p;
}));
app.post('/api/orders', api((u, r) => c.place(u, String(r.body.confirmation_id), r.body.confirm_large_order === true)));
app.get('/api/orders', api(u => c.orders(u)));
app.get('/api/orders/:id', api((u, r) => c.track(u, r.params.id)));
app.get('/api/orders/:id/stream', authed(async (uid, req, res) => {
  let o = await c.track(uid, req.params.id);
  res.setHeader('content-type', 'application/x-ndjson');
  while (!res.destroyed) {
    res.write(JSON.stringify(o) + '\n');
    if (o.status === 'DELIVERED' || o.status === 'CANCELLED') break;
    await new Promise(r => setTimeout(r, 3000));
    o = await c.track(uid, req.params.id);
  }
  res.end();
}));
app.post('/api/orders/:id/cancel', api((u, r) => c.track(u, r.params.id, true)));

app.post('/api/chat', authed(async (uid, req, res) => {
  const s = sessions.get(uid) ?? newSession();
  sessions.set(uid, s);
  res.setHeader('content-type', 'application/x-ndjson');
  const emit = (e: any) => res.write(JSON.stringify(e) + '\n');
  try { emit({ type: 'reply', text: (await chat(uid, s, String(req.body.message).slice(0, 1000), emit)).reply }); }
  catch (e: any) { console.error(e.message); sessions.delete(uid); emit({ type: 'reply', text: process.env.LLM_API_KEY ? 'Genie is busy. Please try again in a minute.' : 'Chat needs LLM_API_KEY on the server. The suggestion buttons and menus work without it.' }); }
  res.end();
}));

app.all('/mcp', authed(async (uid, req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const server = buildMcp(uid), transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}));
