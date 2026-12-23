const SERVER_NAME = "twiggy-genie";

type Guide = { client: string; steps: string[]; code: string };

const json = (server: object) => JSON.stringify({ mcpServers: { [SERVER_NAME]: server } }, null, 2);

/** Clients that sign the user in themselves. They only need the address. */
export function signInGuides(url: string): Guide[] {
  return [
    {
      client: "Claude (web, desktop and phone)",
      steps: [
        "In Claude, open Customize, then Connectors. Select Add, then Add custom connector.",
        "Paste the address below and finish the dialog.",
        "Press Connect. Claude opens this site, where you allow it.",
      ],
      code: url,
    },
    {
      client: "Claude Code",
      steps: [`Run this in a terminal. Then start claude, type /mcp and choose ${SERVER_NAME} to sign in.`],
      code: `claude mcp add --transport http ${SERVER_NAME} ${url}`,
    },
    {
      client: "Cursor",
      steps: [
        "Open .cursor/mcp.json in your project folder, or ~/.cursor/mcp.json in your home folder for all projects.",
        `Paste the text below and save. If the file already has mcpServers, add only the ${SERVER_NAME} part to it.`,
        "Open the MCP settings in Cursor and sign in where it asks you to.",
      ],
      code: json({ url }),
    },
  ];
}

/** For scripts, and for clients that cannot open a sign-in page. */
export function tokenGuides(url: string, token: string): Guide[] {
  return [
    {
      client: "A client with a settings file",
      steps: ["Send the token in the Authorization header. Many clients, Cursor among them, read this form."],
      code: json({ url, headers: { Authorization: `Bearer ${token}` } }),
    },
    {
      client: "MCP Inspector",
      steps: ["Install an up-to-date Node.js 22, 24 or 26.", "Run this in a terminal. It lists the tools."],
      code: `npx @modelcontextprotocol/inspector --cli ${url} --transport http --method tools/list --header "Authorization: Bearer ${token}"`,
    },
  ];
}
