import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "./server";

/**
 * Genie's connection to the MCP server. It speaks the same protocol as an outside client but
 * skips the network, because a serverless function should not call its own public URL.
 */
export async function connectInProcess(userId: string, origin: string, canOrder = true): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer(userId, origin, canOrder).connect(serverSide);
  const client = new Client({ name: "genie", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}

/** The connection an outside client makes. Used by the evals and the smoke test. */
export async function connectHttp(url: string, token: string): Promise<Client> {
  const client = new Client({ name: "genie-http", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
  );
  return client;
}
