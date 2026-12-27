import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const said = (text: string) => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text } }] });
const ASK = "Show me the bill with the delivery time, and order only after I say yes.";

/** Ready-made requests that a client offers in its menu, for example Claude under "+". They only say what a user could type. */
export function addPrompts(server: McpServer): void {
  server.registerPrompt(
    "order_food",
    {
      title: "Order food",
      description: "Find a dish that fits your food rules, and order it after your yes.",
      argsSchema: {
        craving: z.string().max(100).optional().describe("What you feel like, for example 'something spicy'"),
        max_price: z.string().regex(/^\d{1,5}$/, "Use a number, such as 300").optional().describe("The most you want to pay, in rupees"),
      },
    },
    ({ craving, max_price }) =>
      said(`Find me ${craving || "something good for this time of day"} on Twiggy${max_price ? ` for at most ₹${max_price}` : ""}. Add the best match to my cart. ${ASK}`),
  );
  server.registerPrompt(
    "my_usual",
    { title: "My usual", description: "Order what you order most often." },
    () => said(`Look up my usual order on Twiggy and put it in my cart. If I have no usual yet, ask me what I want. ${ASK}`),
  );
  server.registerPrompt(
    "order_with_friends",
    { title: "Order with friends", description: "Start a group order and get the link for your friends." },
    () => said("I want to order on Twiggy together with friends. Ask me which dish I want and add it, then share my cart and give me the link for them."),
  );
}
