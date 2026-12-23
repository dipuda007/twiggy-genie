/**
 * Reads a reply to "Reply yes to order". A yes spends money, so every word of the message has to
 * be a known yes word or a polite one. Anything else ("if", "but", a number, a dish) makes it no yes.
 */
import { clean } from "./normalise";

const YES =
  /\b(?:yes+|y|ya|yep|yeah|yea|yup|haan+|haa+n?|han|hanji|sure|confirm(?:ed)?|go ahead|go for it|proceed|do it|done|book it|place it|place (?:the |my |this )?order|order (?:it|kar do|kardo|karo)|kar do|kardo|mangwa (?:do|lo)|mangwao|sounds good|looks good|bilkul|absolutely|definitely|of course|pakka)\b/g;
const POLITE =
  /\b(?:please|pls|plz|ok|okay|k|thanks|thank you|ji|bhai|yaar|genie|(?:theek|thik|sahi) hai|now|and|then|fine|great|perfect|good|cool|nice|i|that is|it|the|my|this|order|abhi)\b/g;
const NO =
  /^(?:no|nope|nah|nahi|nahin|na|not (?:now|yet|this)|cancel(?: it| that)?|stop|wait|hold on|do not(?: (?:order|place|do|confirm))?(?: it)?|nahi chahiye|mat karo|rehne do|ruko|leave it|never mind|forget it|later)(?: (?:no|thanks|thank you|please|ji|bhai|yaar|ok|now|yet|the|order|it))*$/;

/** Emoji that go with a yes. Any other one, such as a thumbs down, makes the answer unclear. */
const GLAD = /[👍👌✅✔☑🙏😀😃😄😁😊🙂😋🤤😍🥰🎉💯❤🔥]/gu;
const UNSURE = /\p{Extended_Pictographic}|:\s?-?[(/|]/u;

export function readReply(message: string): "yes" | "no" | null {
  if (message.includes("?") || UNSURE.test(message.replace(GLAD, ""))) return null;
  const text = clean(message).replace(/ ?[.,] ?/g, " ").replace(/\s+/g, " ").trim();
  if (NO.test(text)) return "no";
  const withoutYes = text.replace(YES, " ");
  return withoutYes !== text && withoutYes.replace(POLITE, " ").trim() === "" ? "yes" : null;
}
