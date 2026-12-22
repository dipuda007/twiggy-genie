/** Rewrites a message so the parser has one spelling to look for: lower case, digits, "rs 300", "do not". */
import { NUMBER_WORDS, SPELLINGS, isFoodWord } from "./vocabulary";

export function normalise(message: string): string {
  let text = message
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/(?:₹|\brs\.?|\binr\b|\brupees?\b)\s*/g, "rs ");
  text = expandContractions(text)
    .replace(/[()-]/g, " ")
    .replace(/[^a-z0-9, ]+/g, " , ")
    .replace(/\s+/g, " ");
  for (const [pattern, word] of SPELLINGS) text = text.replace(pattern, word);
  return readNumbers(text).replace(/\s+/g, " ").trim();
}

/** People often leave the apostrophe out, so "dont" counts too. */
function expandContractions(text: string): string {
  return text
    .replace(/\b(?:can|won)'?t\b/g, "cannot")
    .replace(/\b(do|does|did|is|are|was|should|would|has|have)n'?t\b/g, "$1 not")
    .replace(/\bi'?m\b/g, "i am")
    .replace(/'s\b/g, " is")
    .replace(/'[a-z]*/g, "");
}

/** Number words become digits. "one" and Hinglish "do" are only numbers in some positions. */
function readNumbers(text: string): string {
  return text
    .replace(/\bx ?(\d{1,2})\b/g, "$1")
    .replace(/\b(\d{1,2}) ?x\b/g, "$1")
    .replace(/\bdo (?=(?:kar|plates?|log|logon|aur)\b)/g, "2 ")
    .replace(/\bdo (?=([a-z]+))/g, (match, next: string) => (isFoodWord(next) ? "2 " : match))
    .replace(/\b(it|for|to|another) one\b/g, "$1 1")
    .replace(/\bone (?=([a-z]+))/g, (match, next: string) => (next === "more" || isFoodWord(next) ? "1 " : match))
    .replace(/\b[a-z]+\b/g, (word) => String(NUMBER_WORDS[word] ?? word));
}
