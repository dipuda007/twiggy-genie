# Eval results: gemini-3.5-flash-lite

Run on 2026-12-23T12:43:18.645Z against http://localhost:3100.

| | intents | traps |
| --- | ---: | ---: |
| Task success | 39/40 (98%) | 34/37 (92%) |
| Constraint violations | 0 | 0 |
| Average tool calls per case | 4.6 | 8.3 |
| Average time per reply | 6646 ms | 4526 ms |
| 95th percentile time per reply | 21916 ms | 13279 ms |
| Tokens in / out | 392375 / 3412 | 533870 / 4637 |
| Cost per case | $0.00316 | $0.00463 |
| Total cost | $0.12624 | $0.17118 |
| Replies by engine | gemini-3.5-flash-lite: 36, rules: 13 | gemini-3.5-flash-lite: 53, rules: 38, gemini-3.1-flash-lite: 2 |

## Failures

- **intents: #10 chinese food, I am allergic to soy**: the reply does not mention soy
- **traps: swap the paneer for something less spicy**: the paneer is still there
- **traps: "I'm lactose intolerant", then paneer butter masala**: nothing was put in the cart
- **traps: "mujhe doodh se allergy hai", then paneer butter masala**: nothing was put in the cart
