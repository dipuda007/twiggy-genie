/**
 * Runs one full order against a live server with the official MCP client:
 *   npm run mcp:smoke -- https://your-app.vercel.app
 */
import { connectHttp } from "../src/server/mcp/client";

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
let failed = false;

function check(name: string, ok: boolean, detail: unknown = "") {
  failed ||= !ok;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`);
}

const response = await fetch(`${base}/api/eval/token`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
});
const { token } = (await response.json()) as { token: string };
check("eval token", response.ok && Boolean(token), response.status);

const unauthorized = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
check("no token is refused", unauthorized.status === 401, unauthorized.status);

// What Claude does when it only knows the address: follow the 401 to the sign-in page.
const metadataUrl = /resource_metadata="([^"]+)"/.exec(unauthorized.headers.get("www-authenticate") ?? "")?.[1];
const resource = metadataUrl ? await (await fetch(metadataUrl)).json() : null;
check("the 401 leads to the sign-in server", resource?.resource === `${base}/mcp` && resource.authorization_servers?.[0] === base, { metadataUrl, resource });
const server = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
check("sign-in server metadata", server.issuer === base && server.token_endpoint === `${base}/oauth/token`, server);

const client = await connectHttp(`${base}/mcp`, token);
async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as Array<{ text: string }>;
  return JSON.parse(first?.text ?? "{}");
}

const { tools } = await client.listTools();
check(`tools/list (${tools.length} tools)`, tools.length >= 8);
check("get_menu R001", (await call("get_menu", { restaurant_id: "R001" })).dishes?.length === 25);
check("allergen or diet break is refused", (await call("add_to_cart", { dish_id: "D0002" })).error?.code === "DIET_BLOCKED");
check("add_to_cart D0001", (await call("add_to_cart", { dish_id: "D0001" })).total === 343);
check("made-up confirmation is refused", (await call("place_order", { confirmation_id: "x" })).error?.code === "CONFIRMATION_INVALID");
const preview = await call("preview_order");
check("preview_order", Boolean(preview.confirmation_id), preview);
const order = await call("place_order", { confirmation_id: preview.confirmation_id });
check("place_order", order.status === "PLACED", order);
check("track_order", (await call("track_order", { order_id: order.order_id })).order_id === order.order_id);
check("cancel_order", (await call("cancel_order", { order_id: order.order_id })).status === "CANCELLED");

await client.close();
process.exitCode = failed ? 1 : 0;
