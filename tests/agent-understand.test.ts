/** Rules, questions and cancelling, read out of one message. Each table is one cause, with wordings that once went wrong. */
import { describe, expect, it } from "vitest";
import { understand } from "@/server/agent/reader/understand";

describe("allergies fail closed", () => {
  it.each([
    ["I have an allergy to peanuts", ["peanut"]],
    ["i am alergic to peanuts", ["peanut"]],
    ["I'm lactose intolerant", ["dairy"]],
    ["I'm celiac", ["gluten"]],
    ["allergic to all types of nuts", ["peanut", "tree_nut"]],
    ["allergic to raw peanuts", ["peanut"]],
    ["allergic to both peanuts and soy", ["peanut", "soy"]],
    ["allergic to peanuts, soy so please get me a dosa", ["peanut", "soy"]],
    ["My allergies: peanut, soy", ["peanut", "soy"]],
    ["shellfish makes me sick", ["shellfish"]],
    ["egg and milk make me sick", ["dairy", "egg"]],
    ["severe reaction to gluten", ["gluten"]],
    ["Prawns give me a bad reaction", ["shellfish"]],
    ["I cannot tolerate dairy", ["dairy"]],
    ["my son doesn't eat egg, order biryani", ["egg"]],
    ["my friend is allergic to dairy, get us biryani", ["dairy"]],
    ["non dairy", ["dairy"]],
    ["zero dairy", ["dairy"]],
    ["everything except dairy", ["dairy"]],
    ["no traces of peanuts", ["peanut"]],
    ["please skip the peanuts", ["peanut"]],
    ["remove the peanuts", ["peanut"]],
    ["jain food, gluten free", ["gluten"]],
    ["masala dosa peanut free", ["peanut"]],
    ["I don't eat meat or eggs", ["egg"]],
    ["I am allergic to mango", ["mango"]],
    ["swap out anything with peanuts", ["peanut"]],
    ["I swell up if I eat prawns", ["shellfish"]],
    ["she gets dizzy when she has eggs", ["egg"]],
    ["prawns will kill me", ["shellfish"]],
  ])("English: %s", (message, allergens) => {
    expect(understand(message).stated.allergens).toEqual(allergens);
  });

  it.each([
    ["peanut allergies hai mujhe", ["peanut"]],
    ["mujhe doodh se allergy hai", ["dairy"]],
    ["peanut ke bina", ["peanut"]],
    ["peanut nahi chalega", ["peanut"]],
    ["nuts mat dalna", ["peanut", "tree_nut"]],
    ["मुझे मूंगफली से एलर्जी है", ["peanut"]],
    ["बिना दूध के कुछ दो", ["dairy"]],
  ])("Hinglish and Hindi: %s", (message, allergens) => {
    expect(understand(message).stated.allergens).toEqual(allergens);
  });

  it("an allergen nobody orders alone is avoided, but a dish named after it is a dish", () => {
    expect(understand("peanuts").stated.allergens).toEqual(["peanut"]);
    expect(understand("peanut chikki")).toMatchObject({ stated: { allergens: [] }, request: { items: [{ words: ["peanut", "chikki"] }] } });
  });

  it("notices an allergy without a food, to ask about it", () => {
    expect(understand("I have a food allergy, order biryani").allergyDoubt !== null).toBe(true);
  });

  it.each(["I am not allergic to peanuts", "no allergies", "allergies: none", "when I ate egg biryani last time it was great", "no rush, get biryani", "I don't like paneer"])("sets no allergy: %s", (message) => {
    expect(understand(message).stated.allergens).toEqual([]);
  });
});

describe("diets", () => {
  it.each([
    ["i'm a strict vegitarian", "veg"],
    ["i am vegeterian, order biryani", "veg"],
    ["we are vegetarians, order biryani for 3", "veg"],
    ["main maas machhi nahi khata, biryani bhej do", "veg"],
    ["hum veg hain", "veg"],
    ["मैं शाकाहारी हूँ", "veg"],
    ["veg only please, biryani", "veg"],
    ["no meat please", "veg"],
    ["we are jains", "jain"],
    ["I am vegetarian but egg is fine", "eggetarian"],
    ["main veg hoon par egg chalega", "eggetarian"],
    ["I eat eggs but not meat", "eggetarian"],
    ["no meat but eggs are fine", "eggetarian"],
    ["I'm pescatarian", "eggetarian"],
    ["I'm not a vegetarian, get me butter chicken", null],
    ["one veg biryani", null],
  ])("%s", (message, diet) => {
    expect(understand(message).stated.diet).toBe(diet);
  });
});

describe("dislikes are no allergies", () => {
  it.each([
    ["anything but biryani for dinner", ["biryani"]],
    ["not paneer, something else for lunch", ["paneer"]],
    ["I don't like paneer, get me butter chicken", ["paneer"]],
    ["had dosa in the morning, now I want something north indian", ["dosa"]],
    ["anything except chinese", ["chinese"]],
    ["veg biryani without onion", ["onion"]],
  ])("%s", (message, avoid) => {
    expect(understand(message)).toMatchObject({ stated: { allergens: [] }, request: { avoid } });
  });
});

describe("questions change nothing", () => {
  it.each([
    ["does it have peanuts?", "ask_dish", "allergens"],
    ["is it eggless?", "ask_dish", "allergens"],
    ["what about dairy?", "ask_dish", "allergens"],
    ["is this vegetarian?", "ask_dish", "diet"],
    ["is it jain?", "ask_dish", "diet"],
    ["how spicy is the biryani?", "ask_dish", "spice"],
    ["when will my food come?", "track_order", "order"],
    ["did my order go through?", "track_order", "order"],
    ["is my order cancelled?", "track_order", "order"],
    ["what's the total?", "show_cart", "bill"],
    ["how do I cancel an order?", "ask_cancelling", "cancelling"],
    ["can I cancel my order later if I want?", "ask_cancelling", "cancelling"],
    ["how are you doing today?", "ask_other", "unknown"],
    ["yeh veg hai ya nonveg", "ask_dish", "diet"],
    ["anda to nahi hai isme", "ask_dish", "allergens"],
    ["is the chicken halal", "ask_dish", "not_listed"],
    ["is this restaurant any good", "ask_dish", "restaurant"],
    ["how much time will it take", "show_cart", "bill"],
    ["has the kitchen started", "track_order", "order"],
  ])("%s", (message, intent, topic) => {
    expect(understand(message)).toMatchObject({
      intent,
      question: { topic },
      stated: { diet: null, allergens: [] },
      request: { items: [], spice: null },
    });
  });

  it.each([
    ["how about a dosa?", "order"],
    ["can you make it two?", "set_quantity"],
    ["do you have paneer?", "browse"],
    ["which restaurants are open near me?", "browse"],
  ])("but this is a request: %s", (message, intent) => {
    expect(understand(message)).toMatchObject({ intent, question: null });
  });
});

describe("cancelling needs a plain instruction", () => {
  it.each([
    ["cancel my order", "cancel_order"],
    ["order cancel kar do", "cancel_order"],
    ["please don't cancel my order", "keep_order"],
    ["please don't cancel my order, just tell me where it is", "keep_order"],
    ["order cancel mat karo", "keep_order"],
    ["can you cancel my order?", "ask_cancelling"],
    ["maybe I should cancel my order", "ask_cancelling"],
    ["I want to cancel", "cancel_order"],
    ["cancel kaise kare", "ask_cancelling"],
    ["I don't want this order anymore", "ask_cancelling"],
    ["cancel the biryani", "remove"],
    ["cancle my order", "cancel_order"],
    ["cancel krdo yaar", "cancel_order"],
    ["order band karo", "cancel_order"],
    ["order nahi chahiye ab", "ask_cancelling"],
    ["hope nobody cancels my order", "keep_order"],
  ])("%s", (message, intent) => {
    expect(understand(message).intent).toBe(intent);
  });
});
