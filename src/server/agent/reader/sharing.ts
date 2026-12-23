/** "Share my cart", "group order", "can my friends add something?": the user wants the link for friends. */

const PEOPLE = "(?:friends?|colleagues?|flatmates?|roommates?|family|team|office|everyone|everybody|others|dost|doston|dosto|yaaron)";
const PICK = "(?:add|choose|pick|select|join|order)";

/** Clear by themselves. "Share the status" and "a pizza to share" are something else. */
const ASKS_FOR_LINK = new RegExp(
  [
    "\\bshare\\b(?: (?:my|the|this|our|a|me))* (?:cart|link|order)\\b(?! (?:status|details|id))",
    "\\b(?:cart|link) (?:ko )?share\\b",
    "\\b(?:give|send|get|need|want|create|make|bhej|share|group|invite)\\b(?: \\w+){0,3} link\\b",
    "\\blink\\b(?: \\w+){0,3} (?:bhej|bhejo|bhejna|bhejni|do|share|friends?|doston|dosto)\\b",
    `\\binvite\\b(?: \\w+){0,2} ${PEOPLE}\\b`,
  ].join("|"),
);

/** These can also introduce an order: "group order, 10 chicken biryanis". So they count only when no food is named. */
const ORDERS_TOGETHER = new RegExp(
  [
    "\\bgroup (?:order|cart)\\b",
    `\\blet(?: \\w+){0,2} ${PEOPLE}(?: \\w+)? ${PICK}\\b`,
    `\\b${PEOPLE}(?: \\w+){0,4} (?:can|could|to|also|bhi|may|will)(?: also)? ${PICK}\\b`,
    `\\bcan (?:my |the |our )?${PEOPLE}(?: also)? ${PICK}\\b`,
    `\\border (?:food |together )?(?:together )?with (?:my |some |the |our )?${PEOPLE}\\b`,
    `\\b${PEOPLE} ke sa+th (?:order|mangwa)`,
  ].join("|"),
);

export function asksToShare(text: string, namesFood: boolean): boolean {
  return ASKS_FOR_LINK.test(text) || (!namesFood && ORDERS_TOGETHER.test(text));
}
