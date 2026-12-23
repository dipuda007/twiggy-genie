/** Reads price, time and rating limits, and takes their numbers out so they are never read as an amount of food. */

export type Limits = {
  maxTotal: number | null;
  /** "300 each": the limit has to be multiplied by the number of people. */
  perPerson: boolean;
  maxEta: number | null;
  minRating: number | null;
  /** The user named a time of day. Orders cannot be scheduled, so Genie has to say so. */
  clockTime: boolean;
  /** The text without the limits. */
  rest: string;
};

const RUPEES = "(?:rs )?(\\d{2,5})\\b(?: rs)?";

const CLOCK_TIMES = [/\b(?:(?:at|by|around|before|after|till) )?\d{1,2}(?:[ .]\d{2})? ?(?:am|pm|baje|o clock|oclock)\b/g, /\bat \d{1,2}\b(?! (?:rs|minute))/g];

const RATINGS = [
  /\b(?:rated|rating)(?: (?:is|of|above|over|at least|more than|minimum|atleast))* (\d(?:\.\d)?)\b(?: stars?)?/g,
  /\b(?:above |over |at least )?(\d(?:\.\d)?) (?:plus |or more |and above )?(?:stars?|rated|rating)\b/g,
];

/** "After 1 hour" plans the order for later. */
const LATER = /\b(?:after|in the next) \d{1,2} hour\b|\bafter \d{1,3} minute\b|\b\d{1,2} hour (?:later|baad)\b/g;
/** Minutes that are not a delivery limit: "ek min", "wait 2 minutes", "I waited 50 minutes", "not before 45 minutes". */
const OTHER_MINUTES = /\b(?:not )?(?:wait|waited|waiting|after|before|at least|more than|over|took|late|since)(?: [a-z]+){0,2} \d{1,3} minute\b|\b\d{1,3} minute (?:ago|late|back)\b|(?<!\b(?:in|within|under|less than|max) )\b[1-9] minute\b(?! (?:mein|ke andar|tak))/g;
const MINUTES = /\b(?:(?:in|within|under|less than|max|about|around|by) )*(\d{1,3}) minute\b(?: (?:mein|me|ke andar|tak|max))*/g;
const HOURS = /\b(?:(?:in|within|under|less than|max|about|around|by) )*(\d) hour\b(?: (?:mein|me|ke andar|tak|max))*/g;

const EACH = new RegExp(`\\b(?:(?:under|below|within|max|at most|up ?to|budget|of|is) )*${RUPEES}(?: (?:max|maximum|only))? (?:per|each|apiece|a head)\\b(?: (?:person|head|plate|dish|one))?(?: max| maximum)?`, "g");
/** "Above 200 rupees" is a wish for something better, not a spending limit. */
const AT_LEAST = new RegExp(`\\b(?:above|over|more than|at least|minimum) ${RUPEES}`, "g");
const AT_MOST = [
  new RegExp(`\\bbetween ${RUPEES} (?:and|to) ${RUPEES}`, "g"),
  new RegExp(`\\b(?:(?:under|below|within|less than|cheaper than|max|maximum|up ?to|at most|budget|limit|spend|total|is|of|only) )*(?:under|below|within|less than|cheaper than|max|maximum|up ?to|at most|budget|limit|budget is|limit is|budget of|limit of|spend) ${RUPEES}`, "g"),
  new RegExp(`\\b${RUPEES} (?:(?:ka|ki|ke|hai|is) )*(?:budget|limit|max|maximum|total|andar|se kam|tak|neeche|or less|mein|altogether|overall|all in|in all|in total)\\b`, "g"),
  /\b(?:(?:for|in|around|about|only|have) )*(?:rs (\d{2,5})\b|(\d{2,5}) rs\b)(?: (?:only|hai|total))*/g,
  /\bfor (\d{3,5})\b/g,
];

export function readLimits(text: string): Limits {
  const found: Limits = { maxTotal: null, perPerson: false, maxEta: null, minRating: null, clockTime: false, rest: text };

  /** Removes every match and hands over the last number in it. */
  const cut = (pattern: RegExp, use: (value: number) => void = () => undefined) => {
    found.rest = found.rest.replace(pattern, (whole: string) => {
      use(Number(whole.match(/\d+(?:\.\d+)?/g)?.at(-1)));
      return " ";
    });
  };

  // Times first: "within 30 minutes" must not become a limit of Rs 30.
  cut(LATER, () => (found.clockTime = true));
  cut(OTHER_MINUTES);
  cut(MINUTES, (n) => (found.maxEta = n));
  cut(HOURS, (n) => (found.maxEta = n * 60));
  for (const pattern of CLOCK_TIMES) cut(pattern, () => (found.clockTime = true));
  for (const pattern of RATINGS) cut(pattern, (n) => (found.minRating = n));

  cut(EACH, (n) => Object.assign(found, { maxTotal: n, perPerson: true }));
  cut(AT_LEAST);
  for (const pattern of AT_MOST) cut(pattern, (n) => (found.maxTotal = n));
  found.rest = found.rest.replace(/\s+/g, " ").trim();
  return found;
}
