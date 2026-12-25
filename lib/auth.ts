import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { q } from './db';
import { normalizeAllergens } from './rules';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const profileSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
  allergens: z.array(z.string()).default([]).transform(normalizeAllergens),
  city: z.string(), address: z.string().default(''),
  budget: z.number().int().positive().nullish(),
});

export async function createUser(input: unknown, email?: string, password?: string) {
  const p = profileSchema.parse(input);
  const [c] = await q('select min(city) city, avg(lat) lat, avg(lng) lng from restaurants where lower(city)=lower($1)', [p.city]);
  if (!c.city) throw new Error('Unsupported city');
  let hash = null;
  if (password) { const salt = randomBytes(16).toString('hex'); hash = `${salt}:${scryptSync(password, salt, 32).toString('hex')}`; }
  const [u] = await q(
    'insert into users(email,password_hash,diet,allergens,city,address,lat,lng,budget) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id',
    [email?.toLowerCase() ?? null, hash, p.diet, p.allergens, c.city, p.address, c.lat, c.lng, p.budget ?? null]);
  return u.id as string;
}

export async function issueToken(userId: string) {
  const token = randomBytes(32).toString('hex');
  await q(`insert into api_tokens values($1,$2,now()+interval '7 days')`, [sha(token), userId]);
  return token;
}

export async function login(email: string, password: string) {
  const [u] = await q('select id,password_hash from users where email=$1', [email.toLowerCase()]);
  const [salt, hash] = (u?.password_hash ?? ':').split(':');
  if (!hash || !timingSafeEqual(scryptSync(password, salt, 32), Buffer.from(hash, 'hex'))) throw new Error('Wrong email or password');
  return issueToken(u.id);
}

export async function userFromToken(header = '') {
  const [r] = await q('select user_id from api_tokens where token_hash=$1 and expires_at>now()', [sha(header.replace(/^Bearer /i, ''))]);
  return r?.user_id as string | undefined;
}
