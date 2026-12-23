/** Apps register themselves (RFC 7591), so a user only has to paste one address. */
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { oauthClients } from "../db/schema";
import { newId } from "../ids";
import { OAuthError } from "./http";

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
/** Schemes that open an app on the device. A list, because "javascript:" is a scheme too. */
const APP_SCHEMES = ["cursor:"];

export type Client = { id: string; name: string; redirectUris: string[] };

export function isLoopback({ protocol, hostname }: URL): boolean {
  return protocol === "http:" && LOOPBACK.includes(hostname);
}

function isAllowedRedirect(uri: string): boolean {
  if (!URL.canParse(uri)) return false;
  const url = new URL(uri);
  if (url.hash || url.username || url.password) return false;
  return url.protocol === "https:" || isLoopback(url) || APP_SCHEMES.includes(url.protocol);
}

/** An exact match, except that an app on the user's computer may listen on any free port (RFC 8252). */
export function isRegisteredRedirect(client: Client, uri: string): boolean {
  if (client.redirectUris.includes(uri)) return true;
  const withoutPort = (value: string) => {
    const url = new URL(value);
    url.port = "";
    return isLoopback(url) ? url.href : null;
  };
  const given = URL.canParse(uri) ? withoutPort(uri) : null;
  return given !== null && client.redirectUris.some((registered) => withoutPort(registered) === given);
}

/** The name is shown on the page where the user decides, so nothing in it may disturb the text around it. */
function cleanName(name: string): string {
  return name.normalize("NFKC").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 60) || "An app without a name";
}

const registration = z.object({
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
  client_name: z.string().max(200).default(""),
});

export async function registerClient(db: Db, body: unknown) {
  const { redirect_uris: redirectUris, client_name: name } = registration.parse(body);
  if (!redirectUris.every(isAllowedRedirect)) {
    throw new OAuthError("invalid_redirect_uri", "Every redirect address has to use https, or http on localhost.");
  }
  const client = { id: newId("app"), name: cleanName(name), redirectUris };
  await db.insert(oauthClients).values(client);
  return {
    client_id: client.id,
    client_name: client.name,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

export async function findClient(db: Db, id: string): Promise<Client | null> {
  const [client] = await db.select().from(oauthClients).where(eq(oauthClients.id, id));
  return client ?? null;
}
