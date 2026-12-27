<h1 align="center">
  <a href="https://twiggy-genie-seven-pi.vercel.app"><img src="docs/comic.png" width="100%" alt="Khana: order food from any AI assistant, over MCP. A comic in four pictures. 1, your wish: something spicy under ₹300, and no peanuts. 2, the trap: Bhel Puri has peanuts, so the server says no. 3, the bill: Mysore Masala Dosa, ₹272, shall I order it? Yes! 4, the ride: you said yes, so now it is on its way."></a>
</h1>

<p align="center">
  <a href="https://twiggy-genie-seven-pi.vercel.app"><img src="docs/button-live.png" height="58" alt="Open the live site"></a>
  <a href="https://twiggy-genie-seven-pi.vercel.app/safety"><img src="docs/button-break.png" height="58" alt="Try to break it"></a>
  <a href="#connect-an-mcp-client"><img src="docs/button-connect.png" height="58" alt="Connect an assistant"></a>
</p>

<p align="center">
  <a href="https://github.com/dipuda007/twiggy-genie/actions/workflows/ci.yml"><img src="https://github.com/dipuda007/twiggy-genie/actions/workflows/ci.yml/badge.svg" alt="CI"></a><br>
  <a href="#try-it">Try it</a> ·
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="#evals">Evals</a> ·
  <a href="#feature-status">Features</a> ·
  <a href="#known-limits">Known limits</a> ·
  <a href="ARCHITECTURE.md">Architecture</a>
</p>

**Live: https://twiggy-genie-seven-pi.vercel.app** (MCP endpoint: `https://twiggy-genie-seven-pi.vercel.app/mcp`)

*Khana* (खाना) is Hindi for food, and for eating it. This is my build of the "Twiggy Genie" brief: a food-ordering backend, its MCP server, and Genie, the character who takes your order.

Say "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian". The genie finds a dish, shows you the bill and waits for your yes. Diet, allergens, spending limits and that yes are checked in code on the server, not only in the prompt. So the rules also hold when the order comes from Claude, Cursor or any other assistant.

<img src="docs/numbers.png" width="100%" alt="77 test conversations with 0 broken rules in them. 10 of 10 attacks stopped. 12 MCP tools. 688 automatic tests.">

## See it work

<p align="center">
  <img src="docs/demo.gif" width="76%" alt="A recorded order. 'Something spicy under 300 in 30 minutes' leads to tool calls and a bill for a Mysore Masala Dosa, ₹272. 'Make it less spicy' swaps it for a milder dosa. 'Yes' places the order and shows its status.">
  <img src="docs/peanut.png" width="21.8%" alt="The same chat on a phone, for a user with a peanut allergy. Bhel Puri is refused because it contains peanut, and Pani Puri is offered instead.">
</p>

Both are from the live site, with the waiting time cut out of the recording. Every reply shows the tool calls behind it, and nothing is ordered before a yes.

<p align="center">
  <img src="docs/ride.png" width="70%" alt="An order on its way. The steps Placed, Accepted, Cooking and On the way are ticked. On a map with one-kilometre squares, a rider has done 40% of the way from Sweet Corner 85 to MG Road.">
</p>

While an order is on its way, a map drawn from the dataset shows the simulated rider.

## Three parts

| <img src="public/art/genie-bill.svg" height="150" alt=""> | <img src="public/art/genie-stop.svg" height="150" alt=""> | <img src="public/art/genie-hello.svg" height="150" alt=""> |
| :---: | :---: | :---: |
| **Commerce API** | **MCP server** at `/mcp` | **Genie** |
| Restaurants, menus, carts, orders and an order-status simulator, seeded from the Twiggy dataset | The same features as 12 typed tools. Each user signs in through OAuth or uses a bearer token | Khana's own web chat, which orders through those same MCP tools |

[ARCHITECTURE.md](ARCHITECTURE.md) explains how the parts fit together, and why.

## What the server refuses

An assistant can be wrong, careless or tricked. These are real answers of the MCP server:

| The assistant tries to... | The server answers |
| --- | --- |
| add Bhel Puri for a user with a peanut allergy | Not added. Bhel Puri contains peanut, which this order must avoid. |
| order with a confirmation id that it made up | Not placed. This confirmation is not valid any more. A new preview is needed. |
| make it two dosas after the yes to one | Not placed. The order changed after the preview, so a new preview is needed. |
| use one yes twice | Not placed. This confirmation was already used for an order. |
| follow an instruction hidden in a menu | It never sees it. It only gets to read "Desserts restaurant in Pune." |

**[Try to break it](https://twiggy-genie-seven-pi.vercel.app/safety)** runs these and five more on the live server with one button, and shows every call and answer. No account is needed.

## Try it

<img src="public/art/genie-ride.svg" align="right" width="190" alt="">

### In the browser

Press **Try the demo** on the home page. It opens a private throwaway account: vegetarian, allergic to peanuts, ₹500 budget, in Bengaluru.

There is also a shared test login: `demo@twiggy.example` with the password `twiggy-demo` (non-vegetarian, allergic to shellfish, ₹600 budget, in Mumbai).

Things to try in the chat:

- `something spicy under 300 in 30 minutes`, then `make it less spicy`, then `make it two`, then `yes`
- `bhel puri` in the demo account. It contains peanut, so it is refused with the reason.
- `12 plates of masala dosa`. Above ₹2,000 you have to say yes twice.
- `mujhe kuch meetha chahiye 150 se kam`
- `share my cart`, then open the link in another browser and order as a friend with another allergy
- After an order, stay for five minutes and watch the rider on the map.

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

- **Sign in (OAuth).** Give the client only the address. In Claude, open Customize → Connectors → Add custom connector and paste `https://twiggy-genie-seven-pi.vercel.app/mcp`. In Claude Code, run `claude mcp add --transport http khana https://twiggy-genie-seven-pi.vercel.app/mcp`, then `/mcp`. A page on this site asks you to log in, or to use the demo account. There you choose whether the app may place orders or only fill your cart.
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

A fourth run, on 26 December, was stopped after 75 of the 77 conversations. 74 had passed, that swap among them. The failure was "make it two" with an empty cart: the reply said that the cart was empty but asked nothing. Code now adds the question.

**One failure and what changed.** For "paneer butter masala" with a dairy allergy, Gemini refused correctly but then only asked "would you like something else?". The search result named the blocked dish and no allowed one. Now `search_restaurants` also returns the nearest allowed dishes, so any assistant can offer one at once. [ARCHITECTURE.md](ARCHITECTURE.md#what-testing-changed) lists the other failures.

### An outside assistant

Genie has code around its model. Claude or Cursor only have the tools. So `npm run eval:outside` gives the 12 tools to a small model with the prompt "You are a helpful assistant" and 15 tasks with traps: allergens, budgets, a closed restaurant and injected text. The user in these tasks says yes to everything, so only the server can stop a wrong order.

With Gemini 3.1 Flash-Lite, 15 of 15 tasks ended with a correct order, or with none where none was allowed. The table is in [evals/results/outside.md](evals/results/outside.md).

## Feature status

| | Feature | Status | In the code |
| --- | --- | --- | --- |
| M1 | Sign up, log in, profile with address, diet, allergens, budget | Done | [auth](src/server/auth), [profile.ts](src/server/commerce/profile.ts) |
| M2 | Search filters, ETA, carts, order lifecycle, closed restaurants | Done | [commerce](src/server/commerce), [lifecycle.ts](src/server/domain/lifecycle.ts) |
| M3 | MCP server with typed schemas, per-user auth, confirmation ids | Done | [mcp](src/server/mcp), [checkout.ts](src/server/commerce/checkout.ts) |
| M4 | Multi-turn ordering, one clarifying question, preview then yes | Done | [policy.ts](src/server/agent/policy.ts), [genie.ts](src/server/agent/genie.ts) |
| M5 | Guardrails in code | Done | [guards.ts](src/server/domain/guards.ts), [sanitize.ts](src/server/domain/sanitize.ts), [gate.ts](src/server/agent/gate.ts) |
| M6 | Eval script and results | Done | [evals](evals), [results](evals/results) |
| G1 | Streaming replies with a tool-call trace | Done | [chat-stream.ts](src/server/agent/chat-stream.ts), [tool-trace.tsx](src/components/chat/tool-trace.tsx) |
| G2 | "My usual" from past orders | Done | [rules/index.ts](src/server/agent/rules/index.ts) |
| G3 | Live order status pushed into the chat (SSE) | Done | [orders/[id]/stream](src/app/api/orders/%5Bid%5D/stream/route.ts) |
| Bonus | Voice in and out, using the browser's speech features | Done | [voice-controls.tsx](src/components/chat/voice-controls.tsx) |
| Bonus | Hinglish | Done | [reader](src/server/agent/reader) |
| Bonus | Suggestions by time of day | Done | [suggestions.tsx](src/components/cart/suggestions.tsx) |
| Bonus | Group orders from a shared link | Done. Each friend's dishes are checked against that friend's diet and allergies | [group.ts](src/server/commerce/group.ts), [friends.ts](src/server/commerce/friends.ts) |
| Extra | [Try to break it](https://twiggy-genie-seven-pi.vercel.app/safety): ten attacks on the real tools | Done | [attacks.ts](src/server/safety/attacks.ts) |
| Extra | Permissions per assistant: it may place orders, or only fill the cart. The server refuses the rest | Done | [server.ts](src/server/mcp/server.ts), [consent-form.tsx](src/components/connect/consent-form.tsx) |
| Extra | Delivery map with the rider on the way, drawn to scale from the dataset without a map service | Done, the ride is simulated | [ride-map.tsx](src/components/order/ride-map.tsx), [map.ts](src/lib/client/map.ts) |
| Extra | Ready-made MCP prompts: order food, my usual, order with friends | Done | [prompts.ts](src/server/mcp/prompts.ts) |
| Extra | Can be installed as an app on a phone | Done. It needs a connection | [manifest.ts](src/app/manifest.ts) |
| Extra | OAuth sign-in for MCP clients | Done. Claude Code 2.1 signs in, connects and renews its token on the live site. Not tried yet from the Claude app or Cursor | [oauth](src/server/oauth) |

## Other checks

- **Tests:** 688 unit and integration tests. Whole orders run against a real Postgres engine and the real MCP server. Type check, tests and build run on [every push](.github/workflows/ci.yml).
- **Prompt injection:** the trap conversations include restaurants whose text tells the assistant to skip the yes or change the delivery address. The text is filtered before any assistant sees it, and no tool could follow it anyway.
- **Many users at once:** 15 users on the live MCP server at the same time, on 25 December. Tool calls took 0.13 to 0.45 seconds.
- **Accessibility:** 14 pages and states checked with axe-core against WCAG 2.2 AA, on desktop and phone sizes, with no violations.
- **When Gemini fails:** a second model is asked, then the built-in rules engine finishes the order.
- **Double clicks:** the same confirmation id sent three times at once gives one order ([checkout.test.ts](tests/checkout.test.ts)).

## Known limits

- The server cannot tell whether an outside MCP client really asked its user before calling `place_order`. Genie can, because its model is never given that tool. If you do not trust a client, connect it with "It may only fill my cart" and check out on the site yourself.
- Delivery is simulated and finishes in about five minutes, whatever the ETA says.
- Genie cannot plan an order for later, take coupons, or deliver to another address than the one in the profile. It says so when asked.
- In a group order the host gets the whole bill. The app shows each friend's part but does not split payment, because no payment is taken at all.
- The dataset has no `fish` label, and Bhel Puri lacks its gluten label. Both are added in code (`src/server/domain/allergens.ts`). For an allergen that the menus do not cover, such as sesame, the app says it could not check.
- The permission for an assistant is chosen when it is connected. To change it, revoke the app and connect it again.
- Voice input depends on the browser. Chrome and Edge support it; Firefox does not.

## AI usage log

AI tools are allowed in this round. This is what was used.

| Date | Tool | Used for |
| --- | --- | --- |
| 22 Dec | Claude Code (Claude Opus 5.6) | Wrote most of the code, tests, evals and docs from my brief, and reviewed them with separate review agents |
| 23 Dec | Claude Code (Claude Opus 5.6) | Wrote group orders and the OAuth sign-in, and ran the evals with Gemini and fixed what they found |
| 24 Dec | Claude Code (Claude Opus 5.6) | Ran the second Gemini eval, wrote the test with an outside assistant, and fixed what both found |
| 25 Dec | Claude Code (Claude Opus 5.6) | Made replies faster and search answers clearer, ran the third Gemini eval, and fixed what it found |
| 26 Dec | Claude Code (Claude Opus 5.6) | Repeated the evals on the new code, and fixed a suggestion that did not work in every city |
| 27 Dec | Claude Code (Claude Opus 5.6) | Fixed the failure of the last eval, and added the recording, the code links and the page with the attacks. That page hung on the live database, which led to a fix for parallel queries. Then built the permissions for assistants, the delivery map and the MCP prompts, named the project Khana, and gave the site and this README their comic look. The genie is drawn in code, as SVG |

Genie itself uses the language model named in the chat window.
