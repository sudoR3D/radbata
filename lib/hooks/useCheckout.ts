"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DraftView,
  LogLevel,
  LogSide,
  Order,
  ProductView,
  Stats,
} from "@/lib/types";
import {
  clearDraft,
  getStorageMode,
  readDraft,
  setStorageMode,
  writeDraft,
  type StorageMode,
} from "@/lib/storage";

type LogApi = {
  addLog: (side: LogSide, level: LogLevel, msg: string) => void;
  clearLogs: () => void;
};

const CHANNEL = "radbata-checkout";

export function shortId(id: string | null | undefined): string {
  return id ? `${id.slice(0, 8)}…` : "—";
}

/**
 * All checkout behavior: draft storage, order submission, cross-tab sync and
 * the judge-facing demo commands. UI components stay presentational.
 */
export function useCheckout(product: ProductView, log: LogApi) {
  const { addLog, clearLogs } = log;

  const [order, setOrder] = useState<Order | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [delayMs, setDelayMs] = useState(0);
  const [storageMode, setStorageModeState] =
    useState<StorageMode>("local");
  const [qty, setQtyState] = useState(1);
  const [stats, setStats] = useState<Stats>({
    orders: 0,
    drafts: 0,
    stock: product.stock,
    guard: true,
  });

  const busyRef = useRef(false);
  const draftIdRef = useRef<string | null>(null);
  const delayRef = useRef(0);
  const qtyRef = useRef(1);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const mountRef = useRef(false);

  const applyDraftId = useCallback((id: string | null) => {
    draftIdRef.current = id;
    setDraftId(id);
  }, []);

  const applyDelay = useCallback((ms: number) => {
    delayRef.current = ms;
    setDelayMs(ms);
  }, []);

  const applyStorageMode = useCallback((mode: StorageMode) => {
    setStorageMode(mode);
    setStorageModeState(mode);
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const res = await fetch("/api/stats", { cache: "no-store" });
      if (res.ok) setStats((await res.json()) as Stats);
    } catch {
      /* the terminal shows the real request's network error */
    }
  }, []);

  const setQty = useCallback(
    (next: number) => {
      const value = Math.min(Math.max(next, 1), 3);
      if (value === qtyRef.current) return;
      qtyRef.current = value;
      setQtyState(value);
      if (draftIdRef.current) {
        clearDraft();
        applyDraftId(null);
        addLog("web", "warn", "cart changed → next order mints a new draft");
      }
    },
    [addLog, applyDraftId],
  );

  // Cross-tab sync: one browser, one checkout.
  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL);
    channelRef.current = channel;
    channel.onmessage = (event) => {
      const data = event.data as { type?: string; order?: Order };
      if (data?.type === "draft-completed" && data.order) {
        setOrder(data.order);
        addLog(
          "web",
          "info",
          `[broadcast] another tab completed ${data.order.orderNumber}`,
        );
      }
      if (data?.type === "demo-reset") {
        setOrder(null);
        applyDraftId(null);
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [addLog, applyDraftId]);

  // Resume from the browser-scoped draft on load / refresh.
  useEffect(() => {
    if (mountRef.current) return;
    mountRef.current = true;

    const mode = getStorageMode();
    setStorageModeState(mode);
    void refreshStats();

    const stored = readDraft();
    if (!stored) {
      addLog("web", "info", `storage: ${mode} · no stored draft, starting clean`);
      return;
    }

    addLog(
      "web",
      "info",
      `storage: ${mode} · found draft ${shortId(stored.draftId)} → GET status`,
    );

    fetch(`/api/checkout/draft/${stored.draftId}`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 404 || res.status === 410) {
          clearDraft();
          addLog("web", "warn", "stored draft is gone or expired → cleared");
          return;
        }
        const data = (await res.json()) as DraftView;
        if (data.status === "completed" && data.order) {
          applyDraftId(data.draftId);
          setOrder(data.order);
          addLog(
            "web",
            "info",
            `draft already completed → showing order ${data.order.orderNumber}`,
          );
        } else if (data.status === "open") {
          applyDraftId(data.draftId);
          addLog("web", "info", `resuming draft ${shortId(data.draftId)}`);
        } else {
          clearDraft();
          addLog("web", "warn", `draft status ${data.status} → cleared`);
        }
      })
      .catch(() => addLog("web", "error", "could not resolve stored draft"));
  }, [addLog, applyDraftId, refreshStats]);

  const ensureDraft = useCallback(async (): Promise<string | null> => {
    if (draftIdRef.current) return draftIdRef.current;

    addLog("web", "info", "POST /api/checkout/draft (mint intent)");
    try {
      const res = await fetch("/api/checkout/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cart: [{ productId: product.id, qty: qtyRef.current }],
        }),
      });
      const data = (await res.json()) as DraftView & { error?: string };
      if (!res.ok) {
        addLog("web", "error", `mint failed: ${data.error ?? res.status}`);
        return null;
      }

      writeDraft({
        draftId: data.draftId,
        cartFingerprint: data.fingerprint,
        expiresAt: data.expiresAt,
        updatedAt: new Date().toISOString(),
      });
      applyDraftId(data.draftId);
      void refreshStats();

      if (data.status === "completed" && data.order) {
        setOrder(data.order);
        addLog(
          "web",
          "warn",
          `recent order for same cart → showing ${data.order.orderNumber}, no new order`,
        );
        return null;
      }

      addLog(
        "web",
        "info",
        `draft ${shortId(data.draftId)} saved to ${getStorageMode()}Storage`,
      );
      return data.draftId;
    } catch {
      addLog("web", "error", "network error while minting draft");
      return null;
    }
  }, [addLog, applyDraftId, product.id, refreshStats]);

  const rawSubmit = useCallback(
    async (id: string, delay: number) => {
      addLog(
        "web",
        "info",
        `POST /api/orders { draft: ${shortId(id)}, delay: ${delay}ms }`,
      );
      try {
        const res = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draftId: id, delay }),
        });
        const data = (await res.json()) as {
          order?: Order;
          replayed?: boolean;
          error?: string;
        };

        if ((res.status === 201 || res.status === 200) && data.order) {
          setOrder(data.order);
          addLog(
            "web",
            data.replayed ? "warn" : "info",
            data.replayed
              ? `response 200 replayed → ${data.order.orderNumber}`
              : `response 201 created → ${data.order.orderNumber}`,
          );
          channelRef.current?.postMessage({
            type: "draft-completed",
            order: data.order,
          });
          void refreshStats();
        } else {
          addLog(
            "web",
            "error",
            `response ${res.status}: ${data.error ?? "error"}`,
          );
          if (res.status === 409 || res.status === 410) {
            clearDraft();
            applyDraftId(null);
          }
        }
      } catch {
        addLog(
          "web",
          "error",
          "network error: the request may still have reached the server",
        );
      }
    },
    [addLog, applyDraftId, refreshStats],
  );

  const submitOrder = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const id = await ensureDraft();
      if (id) await rawSubmit(id, delayRef.current);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [ensureDraft, rawSubmit]);

  const burst = useCallback(
    async (n: number) => {
      const id = draftIdRef.current ?? (await ensureDraft());
      if (!id) return;
      addLog(
        "web",
        "warn",
        `burst: firing ${n} concurrent requests with draft ${shortId(id)}`,
      );
      await Promise.all(
        Array.from({ length: n }, () => rawSubmit(id, delayRef.current)),
      );
    },
    [addLog, ensureDraft, rawSubmit],
  );

  const replay = useCallback(async () => {
    const id = draftIdRef.current;
    if (!id) {
      addLog("web", "warn", "nothing to replay: no draft yet");
      return;
    }
    await rawSubmit(id, delayRef.current);
  }, [addLog, rawSubmit]);

  const callDemo = useCallback(
    async (cmd: string) => {
      try {
        const res = await fetch("/api/demo/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cmd, draftId: draftIdRef.current }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          message?: string;
          error?: string;
          guard?: boolean;
          stats?: Stats;
        };
        if (data.stats) setStats(data.stats);
        if (typeof data.guard === "boolean") {
          setStats((prev) => ({ ...prev, guard: data.guard as boolean }));
        }
        addLog(
          "web",
          res.ok ? "info" : "error",
          `${cmd}: ${data.message ?? data.error ?? res.status}`,
        );
        if (res.ok && cmd === "reset-demo") {
          setOrder(null);
          applyDraftId(null);
          clearDraft();
          clearLogs();
          channelRef.current?.postMessage({ type: "demo-reset" });
        }
        if (res.ok && (cmd === "expire-draft" || cmd === "cancel-draft")) {
          clearDraft();
          applyDraftId(null);
        }
      } catch {
        addLog("web", "error", `${cmd}: network error`);
      }
    },
    [addLog, applyDraftId, clearLogs],
  );

  const runCommand = useCallback(
    async (input: string) => {
      const trimmed = input.trim();
      if (!trimmed) return;
      addLog("web", "info", `$ ${trimmed}`);
      const [cmd, ...rest] = trimmed.split(/\s+/);
      const arg = rest[0];

      switch (cmd) {
        case "help":
          addLog(
            "web",
            "info",
            "commands: order, replay, burst <n>, delay <ms>, expire-draft, cancel-draft, toggle-window-guard, storage local|session, reset-demo, clear-logs",
          );
          break;
        case "expire-draft":
        case "cancel-draft":
        case "toggle-window-guard":
        case "reset-demo":
          await callDemo(cmd);
          break;
        case "delay": {
          const ms = Math.min(Math.max(Number(arg) || 0, 0), 10_000);
          applyDelay(ms);
          addLog("web", "info", `slow network: ${ms}ms per order request`);
          break;
        }
        case "burst":
          await burst(Math.min(Math.max(Number(arg) || 5, 1), 20));
          break;
        case "replay":
          await replay();
          break;
        case "storage": {
          const mode: StorageMode = arg === "session" ? "session" : "local";
          setStorageMode(mode);
          applyStorageMode(mode);
          addLog(
            "web",
            "warn",
            `storage → ${mode}Storage (${
              mode === "local" ? "one draft per browser" : "one draft per tab"
            }) · reload to apply`,
          );
          break;
        }
        case "clear-logs":
          clearLogs();
          break;
        case "order":
          await submitOrder();
          break;
        default:
          addLog("web", "error", `unknown command: ${cmd} (try help)`);
      }
    },
    [
      addLog,
      applyDelay,
      applyStorageMode,
      burst,
      callDemo,
      clearLogs,
      replay,
      submitOrder,
    ],
  );

  const startNewIntent = useCallback(() => {
    clearDraft();
    applyDraftId(null);
    setOrder(null);
    addLog(
      "web",
      "warn",
      "new checkout intent: the next click mints a new draft (and can create a second order)",
    );
  }, [addLog, applyDraftId]);

  const dismissConfirmation = useCallback(() => {
    clearDraft();
    applyDraftId(null);
    setOrder(null);
    addLog("web", "info", "confirmation dismissed → stored draft cleared");
  }, [addLog, applyDraftId]);

  return {
    // state
    order,
    draftId,
    busy,
    delayMs,
    storageMode,
    qty,
    stats,
    // actions
    setQty,
    submitOrder,
    burst,
    replay,
    callDemo,
    runCommand,
    applyDelay,
    applyStorageMode,
    startNewIntent,
    dismissConfirmation,
    refreshStats,
  };
}

export type CheckoutApi = ReturnType<typeof useCheckout>;
