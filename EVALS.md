# Eval results (26 Dec 2026)

Model: openai/gpt-oss-120b on Groq.
The run was stopped by hand after Groq's rate limit was hit. This report was compiled from the terminal output.

- Intents completed: 19 of 40
- Passed: 18 of 19 (94.7%)
- Constraint violations: 0
- Average tool calls: 2.21
- Average latency: 22.2 s (includes waiting on rate-limit retries)
- Cost: not measured

| Intents | Result |
|---|---|
| 1-14 | Passed |
| 15 | Failed: no order preview |
| 16-19 | Passed |
| 20-21 | Not completed: rate limit (429) |
| 22-40 | Not run |

Scoring is heuristic: it checks the cart, preview and reply, not wording quality.

## Failure found and fixed
The model sometimes sent null for optional tool arguments, and Groq rejected the call with a 400 error. The agent now returns the error to the model and retries. Affected intents then passed.