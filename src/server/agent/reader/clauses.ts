/** Cuts a message into the pieces that are read one by one. */

/** One piece, such as "no peanut" in "masala dosa, no peanuts". */
export type Clause = {
  words: string[];
  /** Joined to the piece before by a comma, "and" or "or", so it may go on with the same list. */
  joined: boolean;
};

const LIST_MARKS = new Set([",", "and", "or", "aur", "ya", "plus"]);
/** After these a new thought starts, so "soy" and "paneer" in "allergic to soy but I want paneer" stay apart. */
const NEW_THOUGHT = new Set([".", "?", "but", "lekin", "magar", "so", "because", "then", "phir", "while", "though"]);
/** A question can follow a request without a full stop: "masala dosa, is it spicy?" */
const QUESTION_AFTER_COMMA = /(?:,|\bbut|\band)(?= (?:just )?(?:is|are|does|do you|how|when|where|what|which|kya|tell me)\b)/g;

export function splitClauses(text: string): Clause[] {
  const clauses: Clause[] = [];
  let current: Clause = { words: [], joined: false };
  for (const word of text.split(" ").filter(Boolean)) {
    if (!LIST_MARKS.has(word) && !NEW_THOUGHT.has(word)) {
      current.words.push(word);
      continue;
    }
    if (current.words.length > 0) clauses.push(current);
    // "peanut, and soy" has two marks in a row. One new thought is enough to end the list.
    const joined = LIST_MARKS.has(word) && (current.words.length > 0 || current.joined);
    current = { words: [], joined };
  }
  if (current.words.length > 0) clauses.push(current);
  return clauses;
}

export function joinClauses(clauses: Clause[]): string {
  return clauses.map((clause) => clause.words.join(" ")).join(" , ");
}

/** Sentences keep their question mark, because it changes what they mean. */
export function splitSentences(text: string): string[] {
  return text
    .replace(QUESTION_AFTER_COMMA, " .")
    // "Doodh to nahi hai na, doctor ne mana kiya hai": the second half is no part of the question.
    .replace(/\b(na|kya) ,/g, "$1 .")
    .split(/(?<=\?)|(?:^| )\.(?= |$)/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[a-z0-9]/.test(sentence));
}
