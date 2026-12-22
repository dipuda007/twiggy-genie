/**
 * Reads a reply to "Reply yes to order". A yes spends money, so it must be the whole
 * message: "yes but make it two", "yes?" and "not yet" are not a yes.
 */
const YES =
  /\b(yes|yep|yeah|yup|haan ji|ji haan|haan|haa|sure|confirm(ed)?|go ahead|proceed|place (it|the order|my order|order)|order (it|kar do|kardo)|do it|kar do|kardo|bilkul)\b/g;
const POLITE = /\b(please|pls|ok|okay|thanks|thank you|ji|bhai|yaar|theek hai|thik hai|now|and)\b/g;
const NO =
  /^(no|nope|nah|nahi|nahin|not (now|yet)|cancel( it| that)?|stop|wait|don'?t( order| place)?( it)?|mat karo|rehne do|ruko)( (thanks|thank you|please|ji|bhai|yaar))*$/;

export function readReply(message: string): "yes" | "no" | null {
  if (message.includes("?")) return null;
  const text = message
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (NO.test(text)) return "no";
  const withoutYes = text.replace(YES, " ");
  if (withoutYes === text) return null;
  return withoutYes.replace(POLITE, " ").trim() === "" ? "yes" : null;
}
