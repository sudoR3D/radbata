"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LogEvent, LogLevel, LogSide } from "@/lib/types";

const MAX_EVENTS = 500;

/**
 * Live trace: server events over SSE, plus locally generated [web] events.
 * Server event ids are deduped so a reconnect never repeats a line.
 */
export function useLogStream() {
  const [logs, setLogs] = useState<LogEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const seen = useRef<Set<number>>(new Set());

  useEffect(() => {
    const source = new EventSource("/api/logs");
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (event) => {
      try {
        const line = JSON.parse(event.data) as LogEvent;
        if (line.id) {
          if (seen.current.has(line.id)) return;
          seen.current.add(line.id);
        }
        setLogs((prev) => [...prev, line].slice(-MAX_EVENTS));
      } catch {
        /* ignore malformed frame */
      }
    };
    return () => source.close();
  }, []);

  const addLog = useCallback(
    (side: LogSide, level: LogLevel, msg: string) => {
      setLogs((prev) =>
        [...prev, { ts: Date.now(), side, level, msg }].slice(-MAX_EVENTS),
      );
    },
    [],
  );

  const clearLogs = useCallback(() => setLogs([]), []);

  const lastLog = logs.length > 0 ? logs[logs.length - 1] : null;

  return { logs, connected, addLog, clearLogs, lastLog };
}

export type LogStreamApi = ReturnType<typeof useLogStream>;
