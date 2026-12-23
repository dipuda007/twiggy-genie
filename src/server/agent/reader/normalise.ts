/** Rewrites a message so the parser has one form to look for: lower case, digits, "rs 300", "do not". */
import { readDevanagari } from "./devanagari";
import { applySpellings } from "./spellings";
import { isFood } from "./vocabulary";

const NUMBER_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  ek: 1, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, das: 10,
};

/**
 * Lower case Latin words, numbers, and three marks that stand alone: "," "." and "?".
 * Letters of other scripts are kept, so the caller can see that something was not understood.
 */
export function clean(message: string): string {
  // Invisible marks after an emoji or inside a Hindi word say nothing.
  return readDevanagari(message.normalize("NFKC").replace(/[\u200B-\u200D\uFE0E\uFE0F]/g, "").toLowerCase())
    .normalize("NFD")
    .replace(/(?<=[a-z])\p{M}+/gu, "")
    .normalize("NFC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\bw\/o\b/g, "without")
    .replace(/\b([ap])\.m\b\.?/g, "$1m")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/\b(\d+(?:\.\d+)?)k\b/g, (_, n: string) => String(Number(n) * 1000))
    .replace(/(\d) ?[-\u2013] ?(?=\d)/g, "$1 to ")
    .replace(/₹|\/-|(?<![a-z])(?:rs|inr|rupees?|rupaye|rupay|rupiya|bucks)\b\.?/g, " rs ")
    .replace(/\b(?:can|won)'?t\b|\bcan not\b/g, "cannot")
    .replace(/\b(do|does|did|is|are|was|should|would|could|has|have)n'?t\b/g, "$1 not")
    .replace(/\bi'?m\b|\bi m\b/g, "i am")
    .replace(/\b(we|you|they) r\b/g, "$1 are")
    .replace(/\bdnt\b|\bdont\b/g, "do not")
    .replace(/\bcnt\b/g, "cannot")
    .replace(/\bwid\b/g, "with")
    .replace(/\bn\b/g, "and")
    .replace(/\bkr(?: ?(do|de)|(do|de)?)\b/g, (_, apart?: string, joined?: string) => `kar ${apart ?? joined ?? ""}`.trim())
    .replace(/\bkar(do|de)\b/g, "kar $1")
    .replace(/\b(we|they|you)'?re\b/g, (whole, who: string) => (whole.includes("'") ? `${who} are` : whole))
    .replace(/'s\b/g, " is")
    .replace(/'[a-z]*/g, "")
    .replace(/(?<=\D)\+|&/g, " and ")
    .replace(/[!;\n]|\.(?!\d)/g, " . ")
    .replace(/[,/()\u2014]/g, " , ")
    .replace(/\?/g, " ? ")
    .replace(/[^\p{L}\p{M}\d,.? ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the message has letters the parser cannot read, for example Tamil. */
export function hasUnreadLetters(cleaned: string): boolean {
  return /(?![a-z])\p{L}/u.test(cleaned);
}

export function normalise(message: string): string {
  return readNumbers(applySpellings(clean(message))).replace(/\s+/g, " ").trim();
}

/** Number words become digits. "one" and Hinglish "do" are only numbers in some positions. */
function readNumbers(text: string): string {
  return text
    .replace(/\bhalf (?:a )?dozen\b/g, "6")
    .replace(/\b(?:a )?(?:couple|pair)(?: of)?\b/g, "2")
    .replace(/\bhalf (?:an )?hour\b|\b(?:aadhe|aadha) hour\b/g, "30 minute")
    .replace(/\ban hour\b/g, "1 hour")
    .replace(/\bx ?(\d{1,2})\b|\b(\d{1,2}) ?x\b/g, (_, after?: string, before?: string) => `${after ?? before} plate`)
    .replace(/\bdono ke liye\b/g, "for 2")
    .replace(/\bdo (?=(?:kar|plate|log|logon|aur|sau|hazaar|kaafi|hi|chahiye|bas)\b)/g, "2 ")
    .replace(/\bdo (?=([a-z]+))/g, (match, next: string) => (isFood(next) ? "2 " : match))
    // "one more", "just one", "one dosa", but not "the cheaper one".
    .replace(/(?<=^|[,.?] |\b(?:it|for|to|another|just|only|remove|cancel|add|and|get|want|me|give|by|make|need|order) )one\b/g, "1")
    .replace(/\bone (?=([a-z]+))/g, (match, next: string) => (isFood(next) || /^(more|less|hour|plate|of|hundred|thousand)$/.test(next) ? "1 " : match))
    .replace(/\b[a-z]+\b/g, (word) => String(NUMBER_WORDS[word] ?? word))
    // "Ek ek pav bhaji" is one for everybody.
    .replace(/\b(\d) \1\b/g, "$1 each")
    .replace(/\b(\d{1,2}) (?:hundred|sau)\b/g, "$100")
    .replace(/\b(\d{1,2}) (?:thousand|hazaar|hazar)\b/g, "$1000")
    .replace(/\b(\d) dozen\b/g, (_, n: string) => String(Number(n) * 12))
    .replace(/\b(?:a )?dozen\b/g, "12")
    .replace(/\b(\d+) to (\d+) (?=minute|rs)/g, "$2 ");
}
