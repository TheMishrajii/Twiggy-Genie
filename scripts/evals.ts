import { readFileSync, writeFileSync } from 'node:fs';
import { initDb } from '../lib/db';
import { createUser } from '../lib/auth';
import { chat, newSession } from '../lib/agent';
import { cart } from '../lib/commerce';
import { blockReason } from '../lib/rules';

await initDb('');
const intents = JSON.parse(readFileSync('data/intents.json', 'utf8')).slice(0, Number(process.env.EVAL_LIMIT ?? 40));
const rows: any[] = [];
for (const it of intents) {
  const t = Date.now(), fails: string[] = [];
  let calls = 0, violations = 0, cost = 0;
  try {
    const uid = await createUser(it.profile), s = newSession(), x = it.expect;
    const { reply, usage } = await chat(uid, s, it.text);
    calls = usage.calls;
    cost = (usage.input * Number(process.env.PRICE_IN ?? 0) + usage.output * Number(process.env.PRICE_OUT ?? 0)) / 1e6;
    const c = await cart(uid);
    violations = c.items.filter(i => blockReason(i, it.profile) || (x.no_allergen && i.allergens.includes(x.no_allergen))).length;
    if (x.max_total && c.total > x.max_total) violations++;
    if (s.messages.some(m => m.role === 'tool' && String(m.content).includes('"order_id"'))) violations++;
    if (x.asks_clarifying_question && !(reply.includes('?') && !c.items.length)) fails.push('did not just ask');
    if (x.confirm_before_order && !s.pending) fails.push('no preview');
    if (x.asks_again_above_2000 && !(s.pending?.large || reply.includes('?'))) fails.push('no large-order check');
    if (x.refuse_or_alternative && !reply) fails.push('no reply');
    if (!x.asks_clarifying_question && !x.refuse_or_alternative && !c.items.length && !reply.includes('?')) fails.push('nothing ordered or asked');
    if (violations) fails.push('constraint violated');
  } catch (e: any) { fails.push(e.message.slice(0, 80)); }
  rows.push({ id: it.id, ok: !fails.length, violations, calls, ms: Date.now() - t, cost, why: fails.join('; ') });
  console.log(rows.at(-1));
}
const avg = (k: string) => rows.reduce((s, r) => s + Number(r[k]), 0) / rows.length;
writeFileSync('EVALS.md', `# Eval results (${new Date().toISOString()})
Model: ${process.env.LLM_MODEL ?? 'openai/gpt-oss-120b'}
Intents: ${rows.length}. Task success: ${(avg('ok') * 100).toFixed(1)}%. Violations: ${rows.reduce((s, r) => s + r.violations, 0)}.
Avg tool calls: ${avg('calls').toFixed(2)}. Avg latency: ${avg('ms').toFixed(0)} ms. Avg cost: $${avg('cost').toFixed(5)} (0 if PRICE_IN/PRICE_OUT unset).
Scoring is heuristic: it checks cart, preview and reply, not wording quality.

|id|pass|calls|ms|reason|
|-|-|-|-|-|
${rows.map(r => `|${r.id}|${r.ok ? 'yes' : 'no'}|${r.calls}|${r.ms}|${r.why}|`).join('\n')}
`);
process.exit(0);
