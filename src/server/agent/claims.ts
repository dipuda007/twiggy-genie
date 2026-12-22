/**
 * Streams model text to the user one sentence at a time and drops sentences that claim an
 * order was placed. Only code can place an order, so the claim is wrong unless the model has
 * just looked an order up.
 */
const ORDER_CLAIM =
  /\border(ed)?\b[^.!?]*\b(is|has been|was|been|have)\b[^.!?]*\b(placed|confirmed|on (its|the) way)\b|\bi('ve| have)? (just )?(placed|ordered|confirmed)\b|\border (ho gaya|kar diya|placed)\b/i;

export class ClaimFilter {
  private buffer = "";

  constructor(
    private readonly say: (text: string) => void,
    private readonly orderWasLookedUp: boolean,
  ) {}

  push(delta: string): void {
    this.buffer += delta;
    const sentences = this.buffer.split(/(?<=[.!?\n])(?=\s|$)/);
    this.buffer = sentences.pop() ?? "";
    sentences.forEach((sentence) => this.release(sentence));
  }

  end(): void {
    this.release(this.buffer);
    this.buffer = "";
  }

  private release(sentence: string): void {
    if (sentence && (this.orderWasLookedUp || !ORDER_CLAIM.test(sentence))) this.say(sentence);
  }
}
