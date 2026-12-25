/** The suggestions on an empty chat are one click away, so each has to work in every city. */
import { expect, it } from "vitest";
import { STARTERS } from "../src/server/agent/replies";
import { startChat } from "./agent-helpers";

it.each(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const)("every suggestion finds a dish in %s", async (city) => {
  for (const starter of STARTERS) {
    const chat = await startChat({ city, diet: "veg" });
    const { text } = await chat.say(starter);
    expect((await chat.cart()).item_count, `${starter}: ${text}`).toBe(1);
  }
});
