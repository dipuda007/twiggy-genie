import type { ChatEvent } from "./events";

/** Collects the reply of one turn and sends it to the browser piece by piece. */
export class Writer {
  text = "";
  constructor(private readonly emit: (event: ChatEvent) => void) {}

  say(part: string): void {
    if (!part) return;
    this.text += part;
    this.emit({ type: "text", delta: part });
  }

  paragraph(part: string): void {
    this.say(this.text && part ? `\n\n${part}` : part);
  }
}
