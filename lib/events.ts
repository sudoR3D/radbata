import { db } from "./db";
import { orderEvents } from "./schema";
import type { LogEvent, LogLevel, LogSide } from "./types";

export type LogInput = {
  side: LogSide;
  level: LogLevel;
  msg: string;
  draftId?: string | null;
  requestId?: string | null;
};

/**
 * Persist one log line. Events live in Postgres (not memory) because the SSE
 * connection and the order request can land on different serverless instances.
 */
export async function emitEvent(event: LogInput): Promise<void> {
  await db.insert(orderEvents).values({
    side: event.side,
    level: event.level,
    msg: event.msg,
    draftId: event.draftId ?? null,
    requestId: event.requestId ?? null,
  });
}

export function toLogEvent(row: {
  id: number;
  createdAt: Date;
  side: string;
  level: string;
  msg: string;
  draftId: string | null;
  requestId: string | null;
}): LogEvent {
  return {
    id: row.id,
    ts: row.createdAt.getTime(),
    side: row.side as LogSide,
    level: row.level as LogLevel,
    msg: row.msg,
    draftId: row.draftId,
    requestId: row.requestId,
  };
}

export function shortId(id: string | null | undefined): string {
  return id ? `${id.slice(0, 8)}…` : "—";
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
