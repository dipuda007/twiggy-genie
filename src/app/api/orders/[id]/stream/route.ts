import { getOrder } from "@/server/commerce/orders";
import { isFinal } from "@/server/domain/lifecycle";
import { respondAs } from "@/server/route";

export const maxDuration = 60;

const POLL_MS = 2000;
/** Close before the platform's time limit does; EventSource reconnects by itself. */
const STREAM_MS = 50_000;

/** Server-sent events: one `status` event at the start and one per status change. */
export function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respondAs(req, async (db, user) => {
    const { id } = await ctx.params;
    let order = await getOrder(db, user.id, id);
    const encoder = new TextEncoder();
    const deadline = Date.now() + STREAM_MS;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = () => controller.enqueue(encoder.encode(`event: status\ndata: ${JSON.stringify(order)}\n\n`));
        try {
          controller.enqueue(encoder.encode("retry: 1000\n\n"));
          send();
          while (!isFinal(order.status) && Date.now() < deadline && !req.signal.aborted) {
            await new Promise((resolve) => setTimeout(resolve, POLL_MS));
            const next = await getOrder(db, user.id, id);
            if (next.status !== order.status) {
              order = next;
              send();
            }
          }
          controller.close();
        } catch {
          // The browser went away, or a read failed: end the stream and let it reconnect.
          controller.error();
        }
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
    });
  });
}
