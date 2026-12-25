import { q } from './db';
import { blockReason, normalizeAllergens, etaMinutes, orderStatus, LARGE_ORDER } from './rules';

export class Refused extends Error {}
const user = async (id: string) => (await q('select * from users where id=$1', [id]))[0];
export type Filters = { query?: string; cuisine?: string; veg_only?: boolean; max_price?: number; min_rating?: number; max_eta?: number; min_spice?: number; exclude_allergens?: string[] };

/** Only returns dishes that are safe for this user, from open restaurants in their city. Descriptions are never returned. */
export async function search(uid: string, f: Filters) {
  const u = await user(uid);
  const rows = await q(
    `select d.*, r.name rname, r.cuisine, r.rating rrating, r.lat, r.lng from dishes d
     join restaurants r on r.id=d.restaurant_id where r.is_open and r.city=$1`, [u.city]);
  // People type "kuch meetha" or "something spicy in 300", so read the intent and match names with what is left.
  const raw = (f.query ?? '').toLowerCase();
  const sweet = /sweet|meetha|mitha|dessert|मीठा/.test(raw);
  if (/spicy|teekha|tikha|तीखा/.test(raw)) f = { ...f, min_spice: f.min_spice ?? 3 };
  if (/\b(veg|vegetarian)\b/.test(raw) && !/non[- ]veg/.test(raw)) f = { ...f, veg_only: true };
  const price = raw.match(/\b(?:under|below|within|in)\s*(?:₹|rs\.?\s*)?(\d{2,5})(?!\d|\s*min)/);
  if (price) f = { ...f, max_price: f.max_price ?? +price[1] };
  const filler = /^(spicy|teekha|tikha|sweets?|meetha|mitha|desserts?|something|some|anything|kuch|khilao|khana|chahiye|food|dish(es)?|veg|vegetarian|non|jain|breakfast|lunch|dinner|snacks?|under|below|within|in|rs|minutes?|mins?|a|an|the|i|me|want|get|order|please|for|light|₹?\d+|[^a-z0-9]+)$/;
  const words = raw.split(/[\s,.!?-]+/).filter(w => w && !filler.test(w));
  const avoid = normalizeAllergens(f.exclude_allergens ?? []);
  const found = new Map<string, any>();
  for (const d of rows.sort((a, b) => b.rating - a.rating)) {
    const eta = etaMinutes(d.prep_minutes, d, u);
    const text = `${d.name} ${d.rname} ${d.cuisine}`.toLowerCase();
    if (sweet && !/rasmalai|custard|chikki|jamun|brownie/i.test(d.name)) continue;
    if (blockReason(d, u) || d.allergens.some((a: string) => avoid.includes(a)) || !words.every(w => text.includes(w))) continue;
    if (f.cuisine && d.cuisine.toLowerCase() !== f.cuisine.toLowerCase()) continue;
    if ((f.veg_only && d.veg_type !== 'veg') || (f.max_price && d.price > f.max_price)) continue;
    if ((f.min_rating && d.rrating < f.min_rating) || (f.max_eta && eta > f.max_eta) || (f.min_spice && d.spice_level < f.min_spice)) continue;
    const r = found.get(d.restaurant_id) ?? { id: d.restaurant_id, name: d.rname, cuisine: d.cuisine, rating: d.rrating, dishes: [] };
    if (r.dishes.length < 3) r.dishes.push({ id: d.id, name: d.name, price: d.price, spice_level: d.spice_level, eta_minutes: eta });
    found.set(d.restaurant_id, r);
  }
  return { restaurants: [...found.values()].slice(0, 6) };
}

export async function menu(uid: string, rid: string) {
  const u = await user(uid);
  const [r] = await q('select id,name,cuisine,rating,is_open,lat,lng from restaurants where id=$1', [rid]);
  if (!r) throw new Refused('Restaurant not found');
  const dishes = (await q('select * from dishes where restaurant_id=$1 order by id', [rid])).map(d => ({
    id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, spice_level: d.spice_level, allergens: d.allergens,
    eta_minutes: etaMinutes(d.prep_minutes, r, u), blocked: blockReason(d, u),
  }));
  return { restaurant: { id: r.id, name: r.name, is_open: r.is_open }, dishes };
}

export async function cart(uid: string) {
  const [c] = await q('select * from carts where user_id=$1', [uid]);
  const items = await q(
    `select d.id dish_id, d.name, d.price, c.qty, d.veg_type, d.jain_friendly, d.allergens from cart_items c
     join dishes d on d.id=c.dish_id where c.user_id=$1 order by d.id`, [uid]);
  return { restaurant_id: (items.length ? c.restaurant_id : null) as string | null, version: (c?.version ?? 0) as number,
    items, total: items.reduce((s, i) => s + i.price * i.qty, 0) as number };
}

export async function history(uid: string) {
  return q(`select r.id restaurant_id, r.name restaurant, o.items from orders o join restaurants r on r.id=o.restaurant_id
    where o.user_id=$1 and o.cancelled_at is null order by o.placed_at desc limit 3`, [uid]);
}

/** How many dishes in the user's city the safety rules hide, and why. */
export async function shield(uid: string) {
  const u = await user(uid);
  const rows = await q('select d.* from dishes d join restaurants r on r.id=d.restaurant_id where r.city=$1', [u.city]);
  return { total: rows.length, blocked: rows.filter(d => blockReason(d, u)).length, diet: u.diet as string,
    allergens: (u.allergens as string[]).map(a => ({ name: a, dishes: rows.filter(d => d.allergens.includes(a)).length })) };
}

/** Sets the quantity of a dish (0 removes it). One restaurant per cart. */
export async function setItem(uid: string, dishId: string, qty: number, replace = false) {
  const [d] = await q('select d.*, r.is_open from dishes d join restaurants r on r.id=d.restaurant_id where d.id=$1', [dishId]);
  if (!d) throw new Refused('Dish not found');
  const current = await cart(uid);
  if (qty > 0) {
    const why = blockReason(d, await user(uid));
    if (why) throw new Refused(`Blocked: ${d.name} ${why}`);
    if (!d.is_open) throw new Refused('Restaurant is closed');
    if (current.restaurant_id && current.restaurant_id !== d.restaurant_id) {
      if (!replace) throw new Refused('Cart has another restaurant. Ask the user, then set replace_cart.');
      await q('delete from cart_items where user_id=$1', [uid]);
    }
  }
  await q(`insert into carts values($1,$2,1) on conflict(user_id) do update set
    restaurant_id=case when $3>0 then $2 else carts.restaurant_id end, version=carts.version+1`, [uid, d.restaurant_id, qty]);
  if (qty > 0) await q('insert into cart_items values($1,$2,$3) on conflict(user_id,dish_id) do update set qty=$3', [uid, dishId, qty]);
  else await q('delete from cart_items where user_id=$1 and dish_id=$2', [uid, dishId]);
  return cart(uid);
}

export async function preview(uid: string, maxTotal?: number) {
  const c = await cart(uid), u = await user(uid);
  if (!c.items.length) throw new Refused('Cart is empty');
  for (const i of c.items) if (blockReason(i, u)) throw new Refused(`Blocked: ${i.name}`);
  const [r] = await q('select is_open from restaurants where id=$1', [c.restaurant_id]);
  if (!r.is_open) throw new Refused('Restaurant is closed');
  if (maxTotal && c.total > maxTotal) throw new Refused(`Total ${c.total} is over the limit of ${maxTotal}. Change the cart.`);
  const items = c.items.map(i => ({ dish_id: i.dish_id, name: i.name, price: i.price, qty: i.qty }));
  const [k] = await q(`insert into confirmations(user_id,cart_version,total,restaurant_id,items,expires_at)
    values($1,$2,$3,$4,$5,now()+interval '5 minutes') returning id`, [uid, c.version, c.total, c.restaurant_id, JSON.stringify(items)]);
  return { confirmation_id: k.id as string, items, total: c.total, over_budget: !!u.budget && c.total > u.budget, needs_large_order_confirmation: c.total > LARGE_ORDER };
}

export async function place(uid: string, confirmationId: string, confirmLarge = false) {
  if (!/^[0-9a-f-]{36}$/i.test(confirmationId)) throw new Refused('Invalid confirmation id');
  // One statement, so an id cannot be used twice, even by parallel requests.
  const [o] = await q(`with k as (
      update confirmations k set used_at=now() from carts c, restaurants r
      where k.id=$1 and k.user_id=$2 and c.user_id=$2 and r.id=k.restaurant_id and r.is_open
        and k.used_at is null and k.expires_at>now() and k.cart_version=c.version and (k.total<=$3 or $4)
      returning k.*)
    insert into orders(user_id,restaurant_id,confirmation_id,items,total)
    select user_id,restaurant_id,id,items,total from k returning id,total`, [confirmationId, uid, LARGE_ORDER, confirmLarge]);
  if (!o) throw new Refused('Not placed: confirmation is invalid, expired, used, outdated, or a large order needs confirm_large_order after asking the user again.');
  await q('delete from cart_items where user_id=$1', [uid]);
  return { order_id: o.id as string, total: o.total as number, status: 'PLACED' };
}

/** The user's latest orders, oldest first, each with its live status. */
export async function orders(uid: string) {
  const rows = await q(`select o.*, r.name restaurant from orders o join restaurants r on r.id=o.restaurant_id
    where o.user_id=$1 order by o.placed_at desc limit 5`, [uid]);
  return { orders: rows.reverse().map(o => ({ order_id: o.id as string, restaurant: o.restaurant as string, total: o.total as number,
    items: (o.items as any[]).map(i => `${i.qty} × ${i.name}`), status: orderStatus(o.placed_at, o.cancelled_at) })) };
}

export async function track(uid: string, id: string, cancel = false) {
  const [o] = await q('select * from orders where id::text=$1 and user_id=$2', [id, uid]);
  if (!o) throw new Refused('Order not found');
  let status = orderStatus(o.placed_at, o.cancelled_at);
  if (cancel) {
    if (!['PLACED', 'ACCEPTED'].includes(status)) throw new Refused(`Cannot cancel an order that is ${status}`);
    await q('update orders set cancelled_at=now() where id=$1', [o.id]);
    status = 'CANCELLED';
  }
  return { order_id: o.id as string, status, total: o.total as number };
}
