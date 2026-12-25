# Twiggy Genie
Food ordering over MCP, with a web agent on the same tools.

## Run
`npm install && npm start`, then open http://localhost:3000.
Env: `LLM_API_KEY` (needed for chat), `LLM_BASE_URL`, `LLM_MODEL`, `DATABASE_URL` (in-memory if unset).
`npm test` runs guard tests. `npm run evals` writes EVALS.md (`EVAL_LIMIT`, `PRICE_IN`, `PRICE_OUT` per million tokens).

## Test token and MCP
    curl -X POST http://localhost:3000/api/eval/token -H 'content-type: application/json' -d '{"diet":"veg","allergens":["peanut"],"city":"Pune","budget":500}'
In MCP Inspector choose Streamable HTTP, URL `/mcp`, header `Authorization: Bearer <token>`.

## Deploy (Render)
Build `npm install`, start `npm start`, set the env variables above.

## Extras
Safety Shield (shows what your rules block), spin-the-plate dish picker, animated genie mascot and voice on/off.
Live tracking for your last five orders, order memory ("my usual") and voice input and replies (Chrome or Edge).

## Also
- Three Wishes: picks up to three dishes within a budget, no AI key needed.
- Menu explorer: shows why a dish is blocked for you.
- Stays signed in for the browser tab.

## Choices and limits
- `add_to_cart` sets the total quantity; 0 removes.
- `is_open` is enforced; `open_hours` is not.
- For external MCP clients, the second large-order confirmation relies on the client asking before it sets `confirm_large_order`.
- Chat history is in memory, so it resets on restart. Replies are not token-streamed; tool events are.
- `/api/eval/token` is open because the contest tests require it.


## Eval results
19 intents completed, 18 passed, 0 constraint violations. See EVALS.md.