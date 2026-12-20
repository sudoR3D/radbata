import { gt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { orderEvents } from "@/lib/schema";
import { sleep, toLogEvent } from "@/lib/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const POLL_MS = () => {
  const raw = Number(process.env.LOG_POLL_MS ?? 500);
  return Number.isFinite(raw) && raw >= 100 ? raw : 500;
};

/**
 * SSE stream of log events. Events are read from Postgres so that the stream
 * sees writes made by any serverless instance, not just this one.
 */
export async function GET(req: Request) {
  const encoder = new TextEncoder();
  const url = new URL(req.url);
  const lastEventHeader = req.headers.get("last-event-id");
  const lastEventQuery = url.searchParams.get("lastEventId");

  // On a fresh connection (no Last-Event-ID) start from "now" so the terminal
  // shows live activity instead of every past scenario run.
  let lastId = Number(lastEventHeader ?? lastEventQuery ?? 0);
  if (!lastId) {
    const [latest] = await db
      .select({ id: sql<number>`coalesce(max(${orderEvents.id}), 0)::int` })
      .from(orderEvents);
    lastId = latest?.id ?? 0;
  }

  let aborted = false;
  const deadline = Date.now() + 55_000;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode("retry: 1000\n\n"));
      try {
        while (!aborted && Date.now() < deadline) {
          const rows = await db
            .select()
            .from(orderEvents)
            .where(gt(orderEvents.id, lastId))
            .orderBy(orderEvents.id)
            .limit(200);

          for (const row of rows) {
            lastId = row.id;
            const payload = JSON.stringify(toLogEvent(row));
            controller.enqueue(
              encoder.encode(`id: ${row.id}\ndata: ${payload}\n\n`),
            );
          }
          await sleep(POLL_MS());
        }
        controller.close();
      } catch {
        // Client went away or the function hit its deadline; EventSource
        // reconnects with Last-Event-ID, so nothing is lost.
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      aborted = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
