/** Connecting an app through OAuth, driven by the client code of the official MCP SDK. */
import { createHash, randomBytes } from "node:crypto";
import { type OAuthClientProvider, auth } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GET as resourceInfo } from "@/app/.well-known/oauth-protected-resource/mcp/route";
import { GET as serverInfo } from "@/app/.well-known/oauth-authorization-server/route";
import { POST as mcp } from "@/app/mcp/route";
import { POST as decide } from "@/app/oauth/decision/route";
import { POST as register } from "@/app/oauth/register/route";
import { POST as token } from "@/app/oauth/token/route";
import { returnPath } from "@/lib/return-path";
import { startSession } from "@/server/auth/session";
import { listMcpTokens, revokeMcpToken } from "@/server/auth/tokens";
import { oauthCodes, tokens as tokenRows } from "@/server/db/schema";
import { newUser } from "./helpers";

const SITE = "https://twiggy.test";
const CALLBACK = "https://assistant.test/callback";

const routes: Record<string, (req: Request) => Response | Promise<Response>> = {
  "/mcp": mcp,
  "/.well-known/oauth-protected-resource/mcp": resourceInfo,
  "/.well-known/oauth-authorization-server": serverInfo,
  "/oauth/register": register,
  "/oauth/token": token,
};

/** Sends the requests of a client straight to our route handlers. */
const toSite = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const req = new Request(input, init);
  const route = routes[new URL(req.url).pathname];
  req.headers.set("host", new URL(req.url).host);
  req.headers.set("x-forwarded-proto", "https");
  return route ? route(req) : new Response(null, { status: 404 });
};

/** What an app keeps, as the SDK wants it. */
function newApp(redirect = CALLBACK, name = "Test assistant") {
  const kept: { client?: OAuthClientInformationMixed; tokens?: OAuthTokens; verifier?: string; sentTo?: URL } = {};
  const provider: OAuthClientProvider = {
    redirectUrl: redirect,
    clientMetadata: { client_name: name, redirect_uris: [redirect] },
    state: () => "state-1",
    clientInformation: () => kept.client,
    saveClientInformation: (client) => void (kept.client = client),
    tokens: () => kept.tokens,
    saveTokens: (tokens) => void (kept.tokens = tokens),
    redirectToAuthorization: (url) => void (kept.sentTo = url),
    saveCodeVerifier: (verifier) => void (kept.verifier = verifier),
    codeVerifier: () => kept.verifier!,
  };
  const connect = (authorizationCode?: string) => auth(provider, { serverUrl: `${SITE}/mcp`, authorizationCode, fetchFn: toSite });
  return { kept, connect };
}

/** Posts the consent form as the browser of a signed-in user. */
async function press(decision: "allow" | "deny", fields: URLSearchParams, userId: string | null, orders?: string): Promise<Response> {
  const cookie = userId ? (await startSession(userId)).split(";")[0]! : "";
  const body = new URLSearchParams(fields);
  body.set("decision", decision);
  if (orders) body.set("orders", orders);
  return decide(new Request(`${SITE}/oauth/decision`, { method: "POST", body, headers: { cookie, host: "twiggy.test", "x-forwarded-proto": "https" } }));
}

const answerOf = (res: Response) => new URL(res.headers.get("location")!).searchParams;

async function connected(app = newApp(), orders?: string) {
  const { db, userId } = await newUser({ diet: "veg", allergens: ["peanut"], city: "Pune" });
  await app.connect();
  const answer = answerOf(await press("allow", app.kept.sentTo!.searchParams, userId, orders));
  await app.connect(answer.get("code")!);
  return { ...app, db, userId, answer };
}

async function callTool(accessToken: string, name: string, args: object = {}) {
  const res = await toSite(`${SITE}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  if (res.status !== 200) return res.status;
  const { result } = await res.json();
  return result.structuredContent ?? JSON.parse(result.content[0].text);
}

const profileFor = (accessToken: string) => callTool(accessToken, "get_profile");

/** Fills the cart, makes the bill and sends the yes. Returns what place_order answered. */
async function orderWith(accessToken: string) {
  expect(await callTool(accessToken, "add_to_cart", { dish_id: await someDish(accessToken) })).toMatchObject({ item_count: 1 });
  const { confirmation_id } = await callTool(accessToken, "preview_order");
  return callTool(accessToken, "place_order", { confirmation_id });
}

async function someDish(accessToken: string): Promise<string> {
  const found = await callTool(accessToken, "search_restaurants", {});
  return found.restaurants[0].matching_dishes[0].dish_id;
}

const askToken = async (form: Record<string, string>) => {
  const res = await toSite(`${SITE}/oauth/token`, { method: "POST", body: new URLSearchParams(form) });
  return { status: res.status, ...(await res.json()) };
};

describe("connecting an app", () => {
  it("works with the official client, from the first 401 to a tool call", async () => {
    const refused = await toSite(`${SITE}/mcp`, { method: "POST", body: "{}" });
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${SITE}/.well-known/oauth-protected-resource/mcp"`);

    const app = await connected();
    expect(app.kept.sentTo!.href).toContain(`${SITE}/oauth/authorize?`);
    expect(app.answer.get("state")).toBe("state-1");
    expect(app.answer.get("iss")).toBe(SITE);
    expect(await profileFor(app.kept.tokens!.access_token)).toMatchObject({ diet: "veg", allergens: ["peanut"], city: "Pune" });
  });

  it("may place orders when the user allows it", async () => {
    const { kept } = await connected(newApp(), "yes");
    const order = await orderWith(kept.tokens!.access_token);
    expect(order.status).toBe("PLACED");
    expect(await callTool(kept.tokens!.access_token, "cancel_order", { order_id: order.order_id })).toMatchObject({ status: "CANCELLED" });
  });

  it("can only fill the cart when the user wants to order alone, also after renewing its token", async () => {
    const { kept, connect, db, userId } = await connected(newApp(), "no");
    const refused = { error: { code: "NOT_PERMITTED", message: expect.stringContaining(SITE) } };
    expect(await orderWith(kept.tokens!.access_token)).toMatchObject(refused);
    const old = kept.tokens!.access_token;
    await connect();
    expect(kept.tokens!.access_token).not.toBe(old);
    expect(await callTool(kept.tokens!.access_token, "place_order", { confirmation_id: "x" })).toMatchObject(refused);
    expect(await callTool(kept.tokens!.access_token, "cancel_order", { order_id: "x" })).toMatchObject(refused);
    expect(await listMcpTokens(db, userId)).toMatchObject([{ canOrder: false }]);
  });

  it("cannot order if the form came without a choice", async () => {
    const { kept } = await connected();
    expect(await orderWith(kept.tokens!.access_token)).toMatchObject({ error: { code: "NOT_PERMITTED" } });
  });

  it("tells the app when the user presses Cancel", async () => {
    const { userId } = await newUser();
    const app = newApp();
    await app.connect();
    const answer = answerOf(await press("deny", app.kept.sentTo!.searchParams, userId));
    expect(Object.fromEntries(answer)).toMatchObject({ error: "access_denied", state: "state-1", iss: SITE });
    expect(answer.has("code")).toBe(false);
  });

  it("gives nothing to someone who is not signed in", async () => {
    const app = newApp();
    await app.connect();
    const res = await press("allow", app.kept.sentTo!.searchParams, null);
    expect(res.status).toBe(401);
    expect(res.headers.get("location")).toBeNull();
  });

  it("is listed for the user, who can end it at once", async () => {
    const { db, userId, kept } = await connected(newApp(CALLBACK, "My\u202Eassistant\n"));
    const [entry] = await listMcpTokens(db, userId);
    expect(entry).toMatchObject({ label: "My assistant", isApp: true });
    expect(entry!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 50 * 86_400_000);
    await revokeMcpToken(db, userId, entry!.id);
    expect(await profileFor(kept.tokens!.access_token)).toBe(401);
    const refresh = { grant_type: "refresh_token", refresh_token: kept.tokens!.refresh_token!, client_id: kept.client!.client_id };
    expect(await askToken(refresh)).toMatchObject({ status: 400, error: "invalid_grant" });
  });
});

describe("the one-time code", () => {
  async function newCode() {
    const { db, userId } = await newUser();
    const app = newApp();
    await app.connect();
    const code = answerOf(await press("allow", app.kept.sentTo!.searchParams, userId)).get("code")!;
    const client_id = app.kept.client!.client_id;
    return { db, form: { grant_type: "authorization_code", code, client_id, redirect_uri: CALLBACK, code_verifier: app.kept.verifier! } };
  }

  it("works once, even when it is sent twice at the same moment", async () => {
    const { form } = await newCode();
    const answers = await Promise.all([askToken(form), askToken(form), askToken(form)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 400, 400]);
  });

  it.each([
    ["another secret", { code_verifier: randomBytes(32).toString("base64url") }],
    ["another app", { client_id: "app_other" }],
    ["another address", { redirect_uri: "https://thief.test/callback" }],
  ])("is worthless with %s, and gone afterwards", async (_, wrong) => {
    const { form } = await newCode();
    expect(await askToken({ ...form, ...wrong })).toMatchObject({ status: 400, error: "invalid_grant" });
    expect(await askToken(form)).toMatchObject({ status: 400, error: "invalid_grant" });
  });

  it("expires", async () => {
    const { db, form } = await newCode();
    await db.update(oauthCodes).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(oauthCodes.clientId, form.client_id));
    expect(await askToken(form)).toMatchObject({ status: 400, error: "invalid_grant" });
  });
});

describe("refreshing", () => {
  const refreshForm = (app: Awaited<ReturnType<typeof connected>>) => ({
    grant_type: "refresh_token",
    refresh_token: app.kept.tokens!.refresh_token!,
    client_id: app.kept.client!.client_id,
  });

  it("replaces both tokens and keeps the user", async () => {
    const app = await connected();
    const old = app.kept.tokens!;
    await app.db.update(tokenRows).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(tokenRows.userId, app.userId));
    expect(await profileFor(old.access_token)).toBe(401);
    // With a refresh token at hand, the SDK renews instead of asking the user again.
    expect(await app.connect()).toBe("AUTHORIZED");
    expect(app.kept.tokens!.refresh_token).not.toBe(old.refresh_token);
    expect(await profileFor(app.kept.tokens!.access_token)).toMatchObject({ city: "Pune" });
    expect(await profileFor(old.access_token)).toBe(401);
    expect(await listMcpTokens(app.db, app.userId)).toHaveLength(1);
  });

  it("ends the connection when an old refresh token comes back", async () => {
    const app = await connected();
    const stolen = refreshForm(app);
    const renewed = await askToken(stolen);
    expect(renewed.status).toBe(200);
    expect(await askToken(stolen)).toMatchObject({ status: 400, error: "invalid_grant" });
    expect(await profileFor(renewed.access_token)).toBe(401);
  });

  it("is refused for another app", async () => {
    const app = await connected();
    expect(await askToken({ ...refreshForm(app), client_id: "app_other" })).toMatchObject({ status: 400, error: "invalid_grant" });
    expect(await profileFor(app.kept.tokens!.access_token)).toMatchObject({ city: "Pune" });
  });

  it("is not an access token, and an access token cannot refresh", async () => {
    const app = await connected();
    expect(await profileFor(app.kept.tokens!.refresh_token!)).toBe(401);
    expect(await askToken({ ...refreshForm(app), refresh_token: app.kept.tokens!.access_token })).toMatchObject({ error: "invalid_grant" });
  });
});

describe("what an app may register and ask for", () => {
  const registerWith = (redirect_uris: unknown) =>
    toSite(`${SITE}/oauth/register`, { method: "POST", body: JSON.stringify({ client_name: "x", redirect_uris }) });

  it.each(["https://claude.ai/api/mcp/auth_callback", "http://localhost:3118/callback", "http://127.0.0.1/callback", "cursor://anysphere.cursor-mcp/oauth/callback"])(
    "accepts %s",
    async (uri) => expect((await registerWith([uri])).status).toBe(201),
  );

  it.each([["javascript:alert(1)"], ["data:text/html,x"], ["http://shop.test/callback"], ["https://a.test/#x"], ["https://user:pw@a.test/"], ["nonsense"], []])(
    "refuses %s",
    async (...uris) => {
      const res = await registerWith(uris);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/^invalid_/);
    },
  );

  const challenge = createHash("sha256").update("verifier").digest("base64url");
  async function ask(changes: Record<string, string | null>, registered = [CALLBACK]) {
    const { userId } = await newUser();
    const { client_id } = await (await registerWith(registered)).json();
    const fields = new URLSearchParams({
      response_type: "code", client_id, redirect_uri: registered[0]!, code_challenge: challenge, code_challenge_method: "S256", resource: `${SITE}/mcp`,
    });
    for (const [name, value] of Object.entries(changes)) if (value === null) fields.delete(name); else fields.set(name, value);
    return press("allow", fields, userId);
  }

  it.each<Record<string, string>>([
    { redirect_uri: "https://thief.test/callback" },
    { redirect_uri: `${CALLBACK}/more` },
    { redirect_uri: "http://assistant.test/callback" },
    { client_id: "app_unknown" },
    { client_id: "\0" },
  ])("never sends the user to an address nobody registered: %j", async (changes) => {
    const res = await ask(changes);
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
  });

  it.each([
    [{ code_challenge: null }, "invalid_request"],
    [{ code_challenge_method: "plain" }, "invalid_request"],
    [{ response_type: "token" }, "unsupported_response_type"],
    [{ resource: "https://evil.test/mcp" }, "invalid_target"],
  ])("reports %j to the app without a code", async (changes, error) => {
    const answer = answerOf(await ask(changes));
    expect(answer.get("error")).toBe(error);
    expect(answer.has("code")).toBe(false);
  });

  it("lets an app on the user's computer choose its port, and nothing else", async () => {
    const local = ["http://localhost/callback"];
    expect((await ask({ redirect_uri: "http://localhost:49152/callback" }, local)).status).toBe(303);
    expect((await ask({ redirect_uri: "http://localhost:49152/other" }, local)).status).toBe(400);
    expect((await ask({ redirect_uri: "https://assistant.test:444/callback" })).status).toBe(400);
  });

  it("gives no token for another server", async () => {
    expect(await askToken({ grant_type: "refresh_token", resource: "https://evil.test/mcp" })).toMatchObject({ error: "invalid_target" });
  });
});

it.each([
  ["/oauth/authorize?client_id=x", "/oauth/authorize?client_id=x"],
  ["https://evil.test", "/"],
  ["//evil.test/oauth/authorize?", "/"],
  ["/oauth/authorize.evil", "/"],
  [undefined, "/"],
])("after logging in, %s leads to %s", (next, expected) => {
  expect(returnPath(next)).toBe(expected);
});
