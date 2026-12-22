const SERVER_NAME = "twiggy-genie";

type Guide = { client: string; where: string; code: string };

/** Setup text for the three clients people use most, ready to paste. */
export function mcpGuides(url: string, token: string): Guide[] {
  const json = (server: object) => JSON.stringify({ mcpServers: { [SERVER_NAME]: server } }, null, 2);
  return [
    {
      client: "Claude Desktop",
      where: "Settings, Developer, Edit config. Needs Node.js, because mcp-remote runs through npx.",
      code: json({
        command: "npx",
        // Some systems split arguments at spaces, so the header value comes from an environment variable.
        args: ["-y", "mcp-remote", url, "--header", "Authorization:${AUTH_HEADER}"],
        env: { AUTH_HEADER: `Bearer ${token}` },
      }),
    },
    {
      client: "Cursor",
      where: "Put this in .cursor/mcp.json in your project, or in your home folder for all projects.",
      code: json({ url, headers: { Authorization: `Bearer ${token}` } }),
    },
    {
      client: "MCP Inspector",
      where: "Run this in a terminal. It lists the tools.",
      code: `npx @modelcontextprotocol/inspector --cli ${url} --transport http --method tools/list --header "Authorization: Bearer ${token}"`,
    },
  ];
}
