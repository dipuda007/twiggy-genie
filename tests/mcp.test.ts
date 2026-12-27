import { describe, expect, it } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcp } from "@/app/mcp/route";
import { issueToken } from "@/server/auth/tokens";
import { connectInProcess } from "@/server/mcp/client";
import { newMcpToken, newUser } from "./helpers";

const REQUIRED = [
  "search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order",
];

function rpc(token: string | null, method: string, params: object = {}, headers: Record<string, string> = {}) {
  return mcp(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }), ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
}

async function call(token: string, name: string, args: object = {}) {
  const body = await (await rpc(token, "tools/call", { name, arguments: args })).json();
  const text = JSON.parse(body.result.content[0].text);
  return { isError: body.result.isError === true, data: text, structured: body.result.structuredContent };
}

describe("eval token endpoint", () => {
  const post = (body: unknown) =>
    evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify(body) }));

  it("creates a fresh user with the given profile each time", async () => {
    const profile = { diet: "eggetarian", allergens: ["peanut"], city: "Mumbai", budget: 500 };
    const [a, b] = await Promise.all([post(profile), post(profile)].map(async (r) => (await (await r).json()).token));
    expect(a).not.toBe(b);
    expect((await call(a, "get_profile")).data).toMatchObject({ diet: "eggetarian", allergens: ["peanut"], city: "Mumbai", budget: 500 });
  });

  it("rejects an unknown diet or city", async () => {
    expect((await post({ diet: "carnivore", city: "Pune" })).status).toBe(400);
    expect((await post({ diet: "veg", city: "Atlantis" })).status).toBe(400);
    expect((await post({ diet: "veg", city: "constructor" })).status).toBe(400);
  });
});

describe("MCP over HTTP", () => {
  it("refuses a missing token, a wrong token and a web session token", async () => {
    const { db, userId } = await newUser();
    const session = await issueToken(db, userId, "session", "web");
    for (const token of [null, "twg_wrong", session.token]) {
      const res = await rpc(token, "tools/list");
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain("Bearer");
    }
  });

  it("lists every required tool with input and output schemas", async () => {
    const { token } = await newMcpToken();
    const { result } = await (await rpc(token, "tools/list")).json();
    const names = result.tools.map((t: { name: string }) => t.name);
    for (const name of REQUIRED) expect(names).toContain(name);
    for (const t of result.tools) {
      expect(t.inputSchema.type, t.name).toBe("object");
      expect(t.outputSchema.type, t.name).toBe("object");
    }
    const add = result.tools.find((t: { name: string }) => t.name === "add_to_cart");
    expect(add.inputSchema.required).toEqual(["dish_id"]);
  });

  it("runs a whole order and returns typed content", async () => {
    const { token } = await newMcpToken({ diet: "veg", budget: 500 });
    expect((await call(token, "get_menu", { restaurant_id: "R001" })).structured.dishes).toHaveLength(25);
    expect((await call(token, "add_to_cart", { dish_id: "D0001", quantity: 1 })).data.total).toBe(343);
    expect((await call(token, "place_order", { confirmation_id: "nope" })).data.error.code).toBe("CONFIRMATION_INVALID");
    const preview = await call(token, "preview_order");
    const order = await call(token, "place_order", { confirmation_id: preview.data.confirmation_id });
    expect(order.data.status).toBe("PLACED");
    expect((await call(token, "track_order", { order_id: order.data.order_id })).data.status).toBe("PLACED");
    expect((await call(token, "cancel_order", { order_id: order.data.order_id })).data.status).toBe("CANCELLED");
  });

  it.each([
    ["place_order", {}],
    ["place_order", { confirmation_id: null }],
    ["place_order", { confirmation_id: "\u0000" }],
    ["add_to_cart", { dish_id: "D0001", quantity: -1 }],
    ["add_to_cart", { dish_id: "Masala Dosa" }],
    ["search_restaurants", { query: 5 }],
  ])("answers bad arguments for %s with a JSON error", async (name, args) => {
    const { token } = await newMcpToken();
    const result = await call(token, name, args);
    expect(result.isError).toBe(true);
    expect(result.data.error.code).toBe("INVALID_INPUT");
  });

  it.each(["allergens", "allergies", "avoid_allergens", "excludeAllergens"])("honours an allergy sent as %s", async (name) => {
    const { token } = await newMcpToken();
    const result = await call(token, "add_to_cart", { dish_id: "D0003", [name]: "gluten" });
    expect(result.data.error.code).toBe("ALLERGEN_BLOCKED");
  });

  it("treats null as not given and reports names it does not know", async () => {
    const { token } = await newMcpToken();
    const body = await (
      await rpc(token, "tools/call", { name: "search_restaurants", arguments: { query: "dosa", cuisine: null, planet: "Mars" } })
    ).json();
    expect(body.result.structuredContent.restaurants.length).toBeGreaterThan(0);
    expect(body.result.content[1].text).toContain("planet");
    const cart = await (await rpc(token, "tools/call", { name: "view_cart", arguments: null })).json();
    expect(cart.result.structuredContent.total).toBe(0);
  });

  it("accepts camelCase arguments", async () => {
    const { token } = await newMcpToken();
    expect((await call(token, "add_to_cart", { dishId: "D0001", qty: 2 })).data.item_count).toBe(2);
  });

  it("keeps users apart", async () => {
    const a = await newMcpToken();
    const b = await newMcpToken();
    await call(a.token, "add_to_cart", { dish_id: "D0001" });
    expect((await call(b.token, "view_cart")).data.items).toEqual([]);
  });

  it("answers bad JSON with 400", async () => {
    const { token } = await newMcpToken();
    const res = await mcp(
      new Request("http://localhost/mcp", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: "{" }),
    );
    expect(res.status).toBe(400);
  });
});

describe("in-process client", () => {
  it("goes through the same tools", async () => {
    const { userId } = await newUser({ allergens: ["gluten"] });
    const client = await connectInProcess(userId, "http://twiggy.test");
    const result = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0003" } });
    expect(result.isError).toBe(true);
    await client.close();
  });
});

describe("ready-made prompts", () => {
  it("are offered over HTTP, and put the user's words into the request", async () => {
    const { token } = await newMcpToken();
    const { result } = await (await rpc(token, "prompts/list")).json();
    expect(result.prompts.map((p: { name: string }) => p.name)).toEqual(["order_food", "my_usual", "order_with_friends"]);
    const ask = async (args: object) => (await (await rpc(token, "prompts/get", { name: "order_food", arguments: args })).json());
    const text = (await ask({ craving: "something spicy", max_price: "300" })).result.messages[0].content.text;
    expect(text).toContain("something spicy on Twiggy for at most ₹300");
    expect(text).toContain("only after I say yes");
    expect((await ask({ max_price: "a lot" })).error).toBeDefined();
  });
});
