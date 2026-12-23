/**
 * Free model keys allow a fixed number of requests per minute. The runner waits between turns
 * until a whole turn fits, so a run measures the model and not its rate limit. The waiting is
 * not part of the measured times. The app itself never waits: it moves on to the next provider.
 */
import type { Provider } from "../src/server/agent/providers";

const MINUTE_MS = 60_000;
/** Most turns need two to four requests. */
const REQUESTS_PER_TURN = 5;

export function paceTurns(providers: Provider[], perMinute: number): () => Promise<void> {
  const sentAt: number[] = [];
  const send = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    if (providers.some(({ url }) => url === input)) sentAt.push(Date.now());
    return send(input, init);
  };
  return async () => {
    for (;;) {
      const recent = sentAt.filter((at) => at > Date.now() - MINUTE_MS);
      const tooMany = recent.length + REQUESTS_PER_TURN - perMinute;
      if (tooMany <= 0) return;
      const freeAt = (recent[tooMany - 1] ?? recent.at(-1) ?? 0) + MINUTE_MS;
      await new Promise((resolve) => setTimeout(resolve, Math.max(freeAt - Date.now(), 0) + 100));
    }
  };
}
