const SERVER_NAME = "twiggy-genie";

type Guide = { client: string; steps: string[]; code: string };

/** Setup text for the three clients people use most, ready to paste. */
export function mcpGuides(url: string, token: string): Guide[] {
  const json = (server: object) => JSON.stringify({ mcpServers: { [SERVER_NAME]: server } }, null, 2);
  const merge = `If the file already has mcpServers, add only the ${SERVER_NAME} part to it.`;
  return [
    {
      client: "Claude Desktop",
      steps: [
        "Install Node.js 18 or newer. The setup runs mcp-remote through npx.",
        "Open Settings, then Developer, then Edit Config. This opens the file claude_desktop_config.json.",
        `Paste the text below and save. ${merge}`,
        "Quit Claude Desktop completely and open it again.",
      ],
      code: json({
        command: "npx",
        // Some systems split arguments at spaces, so the header value comes from an environment variable.
        args: ["-y", "mcp-remote", url, "--header", "Authorization:${AUTH_HEADER}"],
        env: { AUTH_HEADER: `Bearer ${token}` },
      }),
    },
    {
      client: "Cursor",
      steps: [
        "Open .cursor/mcp.json in your project folder, or ~/.cursor/mcp.json in your home folder for all projects.",
        `Paste the text below and save. ${merge}`,
        "Restart Cursor. The server is listed in the sidebar under Customize, MCPs.",
      ],
      code: json({ url, headers: { Authorization: `Bearer ${token}` } }),
    },
    {
      client: "MCP Inspector",
      steps: ["Install an up-to-date Node.js 22, 24 or 26.", "Run this in a terminal. It lists the tools."],
      code: `npx @modelcontextprotocol/inspector --cli ${url} --transport http --method tools/list --header "Authorization: Bearer ${token}"`,
    },
  ];
}
