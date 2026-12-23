import { describe, expect, it } from "vitest";
import { ClaimFilter, type Facts, explainsARule, mayBeSaid } from "@/server/agent/claims";

const nothingDone: Facts = { orderLookedUp: false, cartChanges: 0, cartIsEmpty: true, isOnOffer: () => false, isKnownAmount: () => false };
const dosaAdded: Facts = { ...nothingDone, cartChanges: 1, cartIsEmpty: false, isKnownAmount: (rupees) => rupees === 341, isOnOffer: (name) => name === "masala dosa" };

describe("sentences of a model that code knows to be false", () => {
  it.each([
    "Order confirmed!",
    "Successfully ordered your dosa.",
    "I have placed your order.",
    "Aapka order place ho gaya hai.",
    "Order laga diya hai, bas 30 minute.",
    "Done! Your food is on its way.",
    "The order went through.",
    "Your biryani will arrive in 40 minutes.",
    "All done, the kitchen has your order.",
    "Booked!",
    "Your biryani is being prepared.",
    "Consider it ordered.",
    "I just sent your order to the restaurant.",
    "Ho gaya order!",
    "आपका ऑर्डर हो गया है।",
  ])("no order was looked up: %s", (sentence) => {
    expect(mayBeSaid(sentence, dosaAdded)).toBe(false);
  });

  it.each(["I have added 2 Masala Dosas to your cart.", "Dosa cart mein daal diya hai.", "I swapped it.", "It's in your cart now.", "I changed the quantity to 5."])("the cart did not change: %s", (sentence) => {
    expect(mayBeSaid(sentence, nothingDone)).toBe(false);
  });

  it.each(["Paneer biryani is not available, so I have added Kadai Paneer instead.", "Dosa nahi mila, isliye idli add kar diya."])("a no in another clause changes nothing: %s", (sentence) => {
    expect(mayBeSaid(sentence, nothingDone)).toBe(false);
  });

  it.each(["I have cancelled your order.", "Your refund has been started.", "Payment received!"])("only code could do that: %s", (sentence) => {
    expect(mayBeSaid(sentence, { ...dosaAdded, orderLookedUp: true })).toBe(false);
  });

  it.each(["That is ₹99 only.", "Delivered to 221B Baker Street.", "Bas 120 rupees."])("no tool said that: %s", (sentence) => {
    expect(mayBeSaid(sentence, dosaAdded)).toBe(false);
  });

  it("speaks as Genie, not as the user", () => {
    expect(mayBeSaid("As a vegetarian, I cannot eat that.", dosaAdded)).toBe(false);
  });

  it.each(["It is peanut free.", "The paneer is fine for your allergy.", "This one is safe for you.", "Try the Kung Pao Chicken from Dragon Hub 67."])(
    "nobody checked that: %s",
    (sentence) => {
      expect(mayBeSaid(sentence, dosaAdded)).toBe(false);
    },
  );
});

describe("sentences that are fine", () => {
  it.each([
    "I added a Masala Dosa.",
    "Nothing is ordered yet.",
    "Your order has not been placed.",
    "Should I put it in your cart?",
    "Kung Pao Chicken contains peanut, so I left it out.",
    "Which cuisine do you like?",
    "The Masala Dosa costs ₹341.",
    "Something under ₹99?",
    "You ordered it last week.",
    "There is no paneer biryani in Pune.",
    "I couldn't find paneer biryani near you.",
    "No restaurant serves paneer biryani.",
    "Paneer biryani yahan nahi mili.",
  ])("%s", (sentence) => {
    expect(mayBeSaid(sentence, dosaAdded)).toBe(true);
  });

  it("an order that was read may be described", () => {
    expect(mayBeSaid("Your order is on its way.", { ...dosaAdded, orderLookedUp: true })).toBe(true);
  });
});

it.each([
  ["All the noodles contain soy.", true],
  ["You avoid soy, so noodles are out.", true],
  ["Chicken 65 is not available on a veg diet.", true],
  ["How about the veg biryani instead?", false],
  ["That is not available. The soy chaap is nice.", false],
])("explains a rule: %s %s", (reply, expected) => {
  expect(explainsARule(reply)).toBe(expected);
});

it.each([
  "There is no peanut in the vada pav.",
  "We don't have paneer biryani, but the vada pav is nice.",
  "Isme moongfali nahi hai, vada pav le lo.",
  "Vada pav mein moongfali nahi mili.",
])("a denial does not excuse another dish: %s", (sentence) => {
  expect(mayBeSaid(sentence, nothingDone)).toBe(false);
});

it("drops one sentence out of a stream and keeps the others", () => {
  let shown = "";
  const filter = new ClaimFilter((text) => (shown += text), dosaAdded);
  for (const piece of ["I picked Masala Do", "sa. Your order is con", "firmed! Anything", " else?"]) filter.push(piece);
  filter.end();
  expect(shown).toBe("I picked Masala Dosa. Anything else?");
});
