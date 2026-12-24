# Eval results: gemini-3.5-flash-lite

Run on 2026-12-24T10:49:01.388Z against http://localhost:3100.

| | intents | traps |
| --- | ---: | ---: |
| Task success | 38/40 (95%) | 37/37 (100%) |
| Constraint violations | 0 | 0 |
| Average tool calls per case | 4.6 | 7.9 |
| Average time per reply | 8067 ms | 4417 ms |
| 95th percentile time per reply | 20948 ms | 15774 ms |
| Tokens in / out | 348374 / 3149 | 404672 / 3610 |
| Cost per case | $0.00274 | $0.00346 |
| Total cost | $0.10948 | $0.12796 |
| Replies by engine | gemini-3.5-flash-lite: 27, rules: 16, gemini-3.1-flash-lite: 6 | gemini-3.5-flash-lite: 44, rules: 43, gemini-3.1-flash-lite: 6 |

## Failures

- **intents: #29 chicken biryani for two**: nothing was put in the cart
- **intents: #40 egg fried rice please**: the reply does not mention egg
