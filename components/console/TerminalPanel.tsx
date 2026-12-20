"use client";

import { useEffect, useMemo, useRef } from "react";
import type { LogEvent, LogFilter } from "@/lib/types";

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${d.toLocaleTimeString("en-GB", { hour12: false })}.${String(
    d.getMilliseconds(),
  ).padStart(3, "0")}`;
}

export default function TerminalPanel({
  logs,
  filter,
  autoscroll,
}: {
  logs: LogEvent[];
  filter: LogFilter;
  autoscroll: boolean;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);

  const ordered = useMemo(
    () =>
      [...logs]
        .filter((line) => filter === "all" || line.side === filter)
        .sort((a, b) => a.ts - b.ts),
    [logs, filter],
  );

  useEffect(() => {
    if (autoscroll) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [ordered.length, autoscroll]);

  return (
    <div
      className="terminal-body"
      role="region"
      aria-label="Request log"
    >
      {ordered.length === 0 && (
        <p className="log-empty">
          No events yet. Place an order to start the trace.
        </p>
      )}
      {ordered.map((line, index) => (
        <div
          key={`${line.id ?? "client"}-${line.ts}-${index}`}
          className={`log-line level-${line.level}`}
        >
          <time className="log-time">{fmtTime(line.ts)}</time>
          <span className={`tag tag-${line.side}`}>{line.side}</span>
          <span className="log-msg">{line.msg}</span>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
