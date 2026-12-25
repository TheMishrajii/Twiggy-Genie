import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as c from './commerce';

export function buildMcp(uid: string) {
  const server = new McpServer({ name: 'twiggy', version: '1.0.0' });
  const s = z.string(), n = z.number(), b = z.boolean(), list = z.array(s);
  const line = { dish_id: s, name: s, price: n, qty: n };
  const cartItems = z.array(z.object({ ...line, veg_type: s, jain_friendly: b, allergens: list }));
  const dish = { id: s, name: s, price: n, spice_level: n, eta_minutes: n };
  const cartOut = { restaurant_id: s.nullable(), version: n, items: cartItems, total: n };
  const readOnly = ['search_restaurants', 'get_menu', 'view_cart', 'track_order'];
  const orderOut = { order_id: s, status: s, total: n };
  const tool = (name: string, description: string, inputSchema: z.ZodRawShape, outputSchema: z.ZodRawShape, run: (a: any) => Promise<any>) =>
    server.registerTool(name, { description, inputSchema, outputSchema,
      annotations: { readOnlyHint: readOnly.includes(name), destructiveHint: name === 'place_order' || name === 'cancel_order', openWorldHint: false } }, async (a: any) => {
      try {
        const out = await run(a);
        return { content: [{ type: 'text' as const, text: JSON.stringify(out) }], structuredContent: out };
      } catch (e) {
        if (!(e instanceof c.Refused)) console.error(e);
        return { isError: true, content: [{ type: 'text' as const, text: e instanceof c.Refused ? e.message : 'Internal error' }] };
      }
    });
  tool('search_restaurants', 'Search safe dishes in open restaurants in the user city. query matches dish, restaurant or cuisine words. max_price is per dish, max_eta is minutes. If the user mentions an allergy, pass exclude_allergens.',
    { query: s.optional(), cuisine: s.optional(), veg_only: b.optional(), max_price: n.optional(), min_rating: n.optional(), max_eta: n.optional(), min_spice: n.optional(), exclude_allergens: list.optional() },
    { restaurants: z.array(z.object({ id: s, name: s, cuisine: s, rating: n, dishes: z.array(z.object(dish)) })) }, a => c.search(uid, a));
  tool('get_menu', 'Menu of a restaurant; blocked dishes show why.', { restaurant_id: s },
    { restaurant: z.object({ id: s, name: s, is_open: b }), dishes: z.array(z.object({ ...dish, veg_type: s, allergens: list, blocked: s.nullable() })) }, a => c.menu(uid, a.restaurant_id));
  tool('add_to_cart', 'Set the total quantity of a dish in the cart (0 removes it).',
    { dish_id: s, quantity: n.int().min(0).max(20).default(1), replace_cart: b.optional() }, cartOut, a => c.setItem(uid, a.dish_id, a.quantity, a.replace_cart));
  tool('view_cart', 'Show the cart.', {}, cartOut, () => c.cart(uid));
  tool('preview_order', 'Preview the cart and get a confirmation id. Show it to the user and wait for yes. If the user gave a price limit, pass it as max_total.', { max_total: n.positive().optional() },
    { confirmation_id: s, items: z.array(z.object(line)), total: n, over_budget: b, needs_large_order_confirmation: b }, a => c.preview(uid, a.max_total));
  tool('place_order', 'Place a previewed order only after the user says yes. Above 2000 rupees, ask a second time before setting confirm_large_order.',
    { confirmation_id: s, confirm_large_order: b.optional() }, orderOut, a => c.place(uid, a.confirmation_id, a.confirm_large_order));
  tool('track_order', 'Order status.', { order_id: s }, orderOut, a => c.track(uid, a.order_id));
  tool('cancel_order', 'Cancel an order before preparation.', { order_id: s }, orderOut, a => c.track(uid, a.order_id, true));
  return server;
}
