const POSITIONS = [/\b(first|1st|1|pehla|pehli)\b/, /\b(second|2nd|2|doosra|dusra|doosri)\b/, /\b(third|3rd|3|teesra|teesri)\b/];
const ONLY_A_CHOICE =
  /^(?:(?:the|i want|i will take|give me|get me|ok|okay|please|option|number|add|order)[ ,]+)*[a-z0-9]+(?: (?:one|option|wala|wali|please))*[.!]?$/;

/**
 * "the second one" only means something next to the last question. This turns it into the
 * option it stands for, so the parser reads "Order Dabeli from Urban Junction 109" instead.
 */
export function pickOffered(message: string, offered: string[]): string {
  const text = message.toLowerCase().trim();
  if (!ONLY_A_CHOICE.test(text)) return message;
  const position = POSITIONS.findIndex((pattern) => pattern.test(text));
  return offered[position] ?? message;
}
