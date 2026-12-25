# Architecture
    Browser -> /api/chat -> agent -> MCP tools -> commerce.ts -> Postgres
    External MCP client -> /mcp ------^              (rules.ts)

- Guardrails live in commerce.ts, so every caller gets them.
- A confirmation is bound to user and cart version, expires in 5 minutes and is consumed in one SQL statement.
- Genie also requires a yes in a later turn than the preview.
- Restaurant descriptions never reach the model, which removes that injection path.
- Order status is derived from elapsed time, so no background worker is needed.
- ETA uses straight-line distance at 20 km/h from the city centre.

## Guardrail details
- Allergies said in chat are added to the saved ones (agent), and MCP clients can pass `exclude_allergens`.
- `preview_order` refuses a cart above `max_total`.
- Login allows 10 attempts per email in 15 minutes (kept in memory).

## Data model
| Table | Holds | Links to |
|---|---|---|
| users | login, diet, allergens, location, budget | - |
| api_tokens | hashed bearer tokens with expiry | users |
| restaurants | city, location, open flag | - |
| dishes | price, diet type, allergens, prep time | restaurants |
| carts, cart_items | one cart per user, with a version number | users, restaurants, dishes |
| confirmations | previewed cart, expiry, used time | users, restaurants |
| orders | items, total, placed and cancelled times | users, restaurants, one confirmation |

## Trade-offs
- Order status comes from elapsed time: simple, but only a simulation.
- Restaurant descriptions are hidden from the model: safer, but the agent can't describe a restaurant.
- One app serves UI, API and MCP: easy to deploy, but chat history is lost on restart.
- ETA uses straight-line distance: no maps service, but it ignores traffic.