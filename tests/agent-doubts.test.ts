/** Messages that could be read two ways. Genie has to ask, or take the reading that keeps the user safe. */
import { describe, expect, it } from "vitest";
import { understand } from "@/server/agent/reader/understand";
import { startChat } from "./agent-helpers";

describe("misspelled and indirect allergies", () => {
  it.each([
    ["i am allergic to peanats", ["peanut"]],
    ["no diary products please", ["dairy"]],
    ["egg khane se khujli hoti hai", ["egg"]],
    ["prawns and i are enemies", ["shellfish"]],
    ["doodh wala to nahi hai na, doctor ne mana kiya hai doodh", ["dairy"]],
    ["झींगा खाने से तबियत बिगड़ती है", ["shellfish"]],
  ])("%s", (message, allergens) => {
    expect(understand(message).stated.allergens).toEqual(allergens);
  });

  it.each(["daily dose of dosa, no rush", "better biryani, not the bland one"])("does not see an allergen in an ordinary word: %s", (message) => {
    expect(understand(message).stated.allergens).toEqual([]);
  });
});

describe("diets told as a story", () => {
  it.each([
    ["we r veggitarian", "veg"],
    ["plant based food only", "veg"],
    ["chicken mutton sab mana hai", "eggetarian"],
    ["i left eating chicken and mutton last year", "eggetarian"],
  ])("%s", (message, diet) => {
    expect(understand(message).stated.diet).toBe(diet);
  });
});

describe("a food that may be wanted or refused", () => {
  it("asks once, and 'no' leaves it out for good", async () => {
    const chat = await startChat({ city: "Hyderabad" });
    const question = await chat.say("prawns, my old nemesis");
    expect(question.text).toBe("Do you want prawn, or should I leave prawn out?");
    expect((await chat.say("no")).state.stated.allergens).toEqual(["shellfish"]);
    expect((await chat.say("prawn curry")).text).toContain("contains shellfish");
  });

  it.each(["egg please", "chicken with extra spice", "kuch prawn wala khilao"])("a plain wish is no question: %s", (message) => {
    expect(understand(message).unclearFood).toBeNull();
  });
});

describe("an allergy without a known food", () => {
  it("orders nothing until the user names it", async () => {
    const chat = await startChat({ city: "Mumbai" });
    expect((await chat.say("i have a food allergy")).text).toContain("which food are you allergic to?");
    expect((await chat.say("bhel puri")).text).toContain("which food are you allergic to?");
    expect(await chat.dishes()).toBe("");
    expect((await chat.say("peanuts")).state.stated.allergens).toEqual(["peanut"]);
    expect((await chat.say("bhel puri")).text).toContain("contains peanut");
  });

  it("says what the menus cannot tell, and goes on only when told to", async () => {
    const chat = await startChat({ city: "Bengaluru" });
    expect((await chat.say("i am allergic to mango")).text).toContain("The menus do not list mango");
    expect((await chat.say("masala dosa")).text).toContain("The menus do not list mango");
    await chat.say("go on");
    const bill = await chat.say("masala dosa");
    expect(bill.text).toContain("Please check with the restaurant: the menus say nothing about mango.");
  });
});
