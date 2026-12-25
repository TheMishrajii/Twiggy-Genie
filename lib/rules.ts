export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type Profile = { diet: Diet; allergens: string[] };
export type Dish = { veg_type: 'veg' | 'egg' | 'nonveg'; jain_friendly: boolean; allergens: string[] };

export const LARGE_ORDER = 2000;

const ALIASES: Record<string, string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts'], dairy: ['dairy', 'milk', 'lactose'], gluten: ['gluten', 'wheat'],
  egg: ['egg', 'eggs'], soy: ['soy', 'soya'], tree_nut: ['tree_nut', 'tree nut', 'tree nuts'], shellfish: ['shellfish', 'prawn', 'prawns', 'crab'],
};
/** Maps what people type to the stored allergen names. "nuts" means both kinds; unknown words are kept. */
export function normalizeAllergens(list: string[]) {
  return [...new Set(list.flatMap(raw => {
    const a = raw.trim().toLowerCase().replace(/[ -]+/g, '_');
    if (a === 'nut' || a === 'nuts') return ['peanut', 'tree_nut'];
    return [Object.keys(ALIASES).find(k => ALIASES[k].some(w => w.replace(' ', '_') === a)) ?? a];
  }))];
}
/** Allergies mentioned in a chat message, on top of the saved profile. */
export function statedAllergens(text: string) {
  const all = { ...ALIASES, nuts: ['nuts'] };
  return normalizeAllergens(Object.entries(all).filter(([, words]) => words.some(w =>
    new RegExp(`\\b(allergic to|no|without|avoid)\\s+(\\w+(,\\s*| and | or ))*${w}\\b|\\b${w}[- ](free|allerg)`, 'i').test(text))).map(([k]) => k));
}

/** Returns why a dish is unsafe for this user, or null if it is allowed. Fails closed. */
export function blockReason(dish: Dish, p: Profile): string | null {
  const hit = dish.allergens.filter(a => p.allergens.includes(a));
  if (hit.length) return `contains allergen: ${hit.join(', ')}`;
  const ok =
    p.diet === 'nonveg' ? true :
    p.diet === 'eggetarian' ? dish.veg_type !== 'nonveg' :
    p.diet === 'veg' ? dish.veg_type === 'veg' :
    p.diet === 'jain' ? dish.veg_type === 'veg' && dish.jain_friendly : false;
  return ok ? null : `not allowed on a ${p.diet} diet`;
}

/** Straight-line distance at 20 km/h, plus prep time. */
export function etaMinutes(prep: number, a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(h));
  return Math.ceil(prep + (km / 20) * 60);
}

export function orderStatus(placedAt: Date, cancelledAt: Date | null, now = new Date()) {
  if (cancelledAt) return 'CANCELLED';
  const s = (now.getTime() - placedAt.getTime()) / 1000;
  return s < 30 ? 'PLACED' : s < 90 ? 'ACCEPTED' : s < 240 ? 'PREPARING' : s < 420 ? 'OUT_FOR_DELIVERY' : 'DELIVERED';
}
