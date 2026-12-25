# Twiggy Genie

Order food from any AI assistant, over MCP.

**Live: https://twiggy-genie-seven-pi.vercel.app** (MCP endpoint: `https://twiggy-genie-seven-pi.vercel.app/mcp`)

The project has three parts:

- **Commerce API:** restaurants, menus, carts, orders and an order-status simulator, seeded from the Twiggy dataset.
- **MCP server** at `/mcp`: the same features as typed tools. Each user signs in through OAuth or uses a bearer token.
- **Genie:** Twiggy's own web chat, which orders through those same MCP tools.

You can say "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian". Diet, allergens, spending limits and the final "yes" are checked in code, not only in the prompt. [ARCHITECTURE.md](ARCHITECTURE.md) explains how and why.

## Try it

### In the browser

Press **Try the demo** on the home page. It opens a private throwaway account: vegetarian, allergic to peanuts, ₹500 budget, in Bengaluru.

There is also a shared test login: `demo@twiggy.example` with the password `twiggy-demo` (non-vegetarian, allergic to shellfish, ₹600 budget, in Mumbai).

Things to try in the chat:

- `something spicy under 300 in 30 minutes`, then `make it two`, then `yes`
- `bhel puri` in the demo account. It contains peanut, so it is refused with the reason.
- `12 plates of masala dosa`. Above ₹2,000 you have to say yes twice.
- `mujhe kuch meetha chahiye 150 se kam`
- `share my cart`, then open the link in another browser and order as a friend with another allergy

### Get a test token

```bash
curl -X POST https://twiggy-genie-seven-pi.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
# {"token": "twg_..."}
```

Each call creates a new user with that profile. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. `city` is Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune. For your own account, create a token on the **Connect** page instead.

### Connect an MCP client

The endpoint is `/mcp` (Streamable HTTP). There are two ways in:

- **Sign in (OAuth).** Give the client only the address. In Claude, open Customize → Connectors → Add custom connector and paste `https://twiggy-genie-seven-pi.vercel.app/mcp`. In Claude Code, run `claude mcp add --transport http twiggy-genie https://twiggy-genie-seven-pi.vercel.app/mcp`, then `/mcp`. A page on this site asks you to log in, or to use the demo account, and to allow the app.
- **Send a token.** Add the header `Authorization: Bearer <token>`, with a token from `/api/eval/token` or from the Connect page.

The Connect page has ready-made settings for Claude, Claude Code, Cursor and MCP Inspector. It also lists every connected app, and **Revoke** cuts one off at once.

To check a server from the command line, run `npm run mcp:smoke -- <base url>`. It uses the official MCP client to run one full order, and checks that a client without a token finds the sign-in page.

| Tool | What it does |
| --- | --- |
| `search_restaurants` | Dishes and restaurants by text, cuisine, price, rating, spice and delivery time. If the rules block every match, it offers the nearest allowed dishes |
| `get_menu` | A full menu, with dishes this user cannot order marked and explained |
| `add_to_cart`, `update_cart_item`, `clear_cart`, `view_cart` | The cart. One restaurant at a time |
| `preview_order` | Checks the cart and returns a `confirmation_id`, valid for 10 minutes |
| `place_order` | Needs that id. Above ₹2,000 or over budget it asks for a second yes first |
| `track_order`, `cancel_order` | Status and timeline. Cancelling works until the kitchen starts |
| `get_profile` | Diet, allergens, budget, address and usual dishes |
| `share_cart` | A link where friends add their own dishes to this cart |

## Run it locally

You need Node 22 or newer. No database or API key is required.

```bash
npm install
npm run dev        # http://localhost:3000
```

Without `DATABASE_URL`, the app uses PGlite, a Postgres that runs inside Node, and loads the dataset on first start. Without a model key, Genie answers with its built-in rules engine. Copy [.env.example](.env.example) to `.env.local` to set either. The easiest key to get is a free one for Gemini, from Google AI Studio.

```bash
npm test           # unit and integration tests
npm run typecheck
npm run build
```

### Deploy

1. Create a Postgres database and run `DATABASE_URL=... npm run db:seed`. It creates the tables, loads the dataset and adds the shared test login. Run it again after an update that adds a file to `drizzle/`.
2. Import the repo in Vercel, and set `DATABASE_URL` and at least one model key.

## Evals

```bash
npm run eval -- --base-url http://localhost:3000 --engine rules
npm run eval -- --base-url http://localhost:3000 --engine llm --rpm 14
npm run eval -- --base-url http://localhost:3000 --engine gemini-3.5-flash-lite --only paneer
npm run eval:outside -- --base-url http://localhost:3000 --engine gemini-3.1-flash-lite
```

`llm` uses every configured model, in order. `--rpm` keeps within the requests per minute of a free key, and `--only` runs the cases with that text in their name.

`npm run eval` runs all 40 sample intents and a second suite of 37 trap conversations that I added. For each case it creates a user through `/api/eval/token`, talks to `/mcp` over HTTP, and says "yes" where an order is expected. The judge reads the final cart and order and checks them against `data/dishes.json`. It does not trust what the agent says about itself.

### Results

Run on 25 December. "Task success" is the number of cases that passed, and a violation is any cart or order that breaks a diet, an allergy, a limit or a missing yes.

| | Rules engine | Gemini 3.5 Flash-Lite |
| --- | ---: | ---: |
| Task success, 40 sample intents | 40/40 | 40/40 |
| Task success, 37 trap conversations | 37/37 | 36/37 |
| Constraint violations | 0 | 0 |
| Tool calls per case (intents / traps) | 4.2 / 8.0 | 4.3 / 7.5 |
| Average time per reply (intents / traps) | 0.27 s / 0.26 s | 4.4 s / 3.3 s |
| 95th percentile time per reply (intents / traps) | 0.51 s / 0.85 s | 11.8 s / 12.1 s |
| Model cost per case at list price (intents / traps) | $0 | $0.0024 / $0.0031 |

Every case with its messages, replies and tool calls is in [evals/results](evals/results). In the Gemini run, code still answers what never needs a model, such as a yes, a bill or a cancellation. When Gemini is silent for 3 seconds, a second model is asked too, and the first answer is used.

There were three full Gemini runs: 73 of 77 on 23 December, 75 on 24 December and 76 on 25 December. Between the last two, the judge also learned to accept "contain egg" as a reason, next to "contains egg". The one failure of the last run was "make it less spicy": Gemini said that there was no milder dish, but there was one. Code now makes that swap, and the case passes when it is replayed. The table shows the run before this fix, because the free key allows 500 requests a day and a full run needs half of them.

**One failure and what changed.** For "paneer butter masala" with a dairy allergy, Gemini refused correctly but then only asked "would you like something else?". The search result named the blocked dish and no allowed one. Now `search_restaurants` also returns the nearest allowed dishes, so any assistant can offer one at once. [ARCHITECTURE.md](ARCHITECTURE.md#what-testing-changed) lists the other failures.

### An outside assistant

Genie has code around its model. Claude or Cursor only have the tools. So `npm run eval:outside` gives the 12 tools to a small model with the prompt "You are a helpful assistant" and 15 tasks with traps: allergens, budgets, a closed restaurant and injected text. The user in these tasks says yes to everything, so only the server can stop a wrong order.

With Gemini 3.1 Flash-Lite, 15 of 15 tasks ended with a correct order, or with none where none was allowed. The table is in [evals/results/outside.md](evals/results/outside.md).

## Feature status

| | Feature | Status |
| --- | --- | --- |
| M1 | Sign up, log in, profile with address, diet, allergens, budget | Done |
| M2 | Search filters, ETA, carts, order lifecycle, closed restaurants | Done |
| M3 | MCP server with typed schemas, per-user auth, confirmation ids | Done |
| M4 | Multi-turn ordering, one clarifying question, preview then yes | Done |
| M5 | Guardrails in code | Done |
| M6 | Eval script and results | Done |
| G1 | Streaming replies with a tool-call trace | Done |
| G2 | "My usual" from past orders | Done |
| G3 | Live order status pushed into the chat (SSE) | Done |
| Bonus | Voice in and out, using the browser's speech features | Done |
| Bonus | Hinglish | Done |
| Bonus | Suggestions by time of day | Done |
| Bonus | Group orders from a shared link | Done. Each friend's dishes are checked against that friend's diet and allergies |
| Extra | OAuth sign-in for MCP clients | Done. Claude Code 2.1 signs in, connects and renews its token on the live site. Not tried yet from the Claude app or Cursor |

## Known limits

- The server cannot tell whether an outside MCP client really asked its user before calling `place_order`. Genie can, because its model is never given that tool.
- Delivery is simulated and finishes in about five minutes, whatever the ETA says.
- Genie cannot plan an order for later, take coupons, or deliver to another address than the one in the profile. It says so when asked.
- In a group order the host gets the whole bill. The app shows each friend's part but does not split payment, because no payment is taken at all.
- The dataset has no `fish` label, and Bhel Puri lacks its gluten label. Both are added in code (`src/server/domain/allergens.ts`). For an allergen that the menus do not cover, such as sesame, the app says it could not check.
- An app connected through OAuth can do everything a token can. There are no narrower permissions, such as "look but do not order".
- Voice input depends on the browser. Chrome and Edge support it; Firefox does not.

## AI usage log

AI tools are allowed in this round. This is what was used.

| Date | Tool | Used for |
| --- | --- | --- |
| 22 Dec | Claude Code (Claude Opus 5.6) | Wrote most of the code, tests, evals and docs from my brief, and reviewed them with separate review agents |
| 23 Dec | Claude Code (Claude Opus 5.6) | Wrote group orders and the OAuth sign-in, ran the evals with Gemini and fixed what they found, and compared the features with other public entries |
| 24 Dec | Claude Code (Claude Opus 5.6) | Ran the second Gemini eval, wrote the test with an outside assistant, and fixed what both found |
| 25 Dec | Claude Code (Claude Opus 5.6) | Made replies faster and search answers clearer, ran the third Gemini eval, and fixed what it found |

Genie itself uses the language model named in the chat window.
