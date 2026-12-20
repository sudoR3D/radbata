"use client";

import type { ReactNode } from "react";
import { shortId, type CheckoutApi } from "@/lib/hooks/useCheckout";
import type { LogStreamApi } from "@/lib/hooks/useLogStream";
import type { LogFilter } from "@/lib/types";
import TerminalPanel from "./TerminalPanel";
import CommandInput from "./CommandInput";

const FILTERS: LogFilter[] = ["all", "web", "api", "db"];

function Stat({
  label,
  value,
  mono,
}: {
  label: string;
  value: number | string;
  mono?: boolean;
}) {
  return (
    <div className="stat">
      <span className="stat-value" data-mono={mono || undefined}>
        {value}
      </span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

function ControlGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="control-group">
      <span className="control-label">{label}</span>
      <div className="control-row">{children}</div>
    </div>
  );
}

function Chip({
  children,
  onClick,
  disabled,
  active,
  danger,
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      className={`chip${active ? " active" : ""}${danger ? " danger" : ""}`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      title={title}
    >
      {children}
    </button>
  );
}

export default function ConsolePane({
  checkout,
  log,
  filter,
  setFilter,
  autoscroll,
  setAutoscroll,
}: {
  checkout: CheckoutApi;
  log: LogStreamApi;
  filter: LogFilter;
  setFilter: (filter: LogFilter) => void;
  autoscroll: boolean;
  setAutoscroll: (value: boolean) => void;
}) {
  const {
    stats,
    draftId,
    delayMs,
    storageMode,
    busy,
    order,
    burst,
    replay,
    applyDelay,
    applyStorageMode,
    callDemo,
    runCommand,
  } = checkout;

  const hasDraft = draftId !== null;

  return (
    <div className="console">
      <header className="console-head">
        <div className="console-heading">
          <p className="console-kicker">Live debugger</p>
          <h2 className="console-title">Order console</h2>
        </div>
        <span className={`conn-pill ${log.connected ? "on" : "off"}`}>
          <span className="conn-dot" aria-hidden />
          {log.connected ? "SSE connected" : "reconnecting…"}
        </span>
      </header>

      <div className="stats-strip">
        <Stat label="Orders in DB" value={stats.orders} />
        <Stat label="Drafts" value={stats.drafts} />
        <Stat label="Stock" value={stats.stock} />
        <Stat label="Draft" value={shortId(draftId)} mono />
      </div>

      <div className="control-groups">
        <ControlGroup label="Traffic">
          <Chip
            onClick={() => void burst(2)}
            disabled={busy}
            title="Two rapid clicks"
          >
            Double click
          </Chip>
          <Chip
            onClick={() => applyDelay(delayMs ? 0 : 3000)}
            disabled={busy}
            active={delayMs > 0}
            title="Add latency to the order request"
          >
            {delayMs ? "Slow 3s" : "Slow network"}
          </Chip>
          <Chip
            onClick={() => void burst(5)}
            disabled={busy}
            title="Five concurrent requests with the same draft"
          >
            Burst ×5
          </Chip>
          <Chip
            onClick={() => void replay()}
            disabled={busy || !hasDraft}
            title="Re-send the exact same request, like curl would"
          >
            Replay
          </Chip>
        </ControlGroup>

        <ControlGroup label="Draft">
          <Chip
            onClick={() => void callDemo("expire-draft")}
            disabled={busy || !hasDraft || Boolean(order)}
            title="Pretend the TTL ran out"
          >
            Expire
          </Chip>
          <Chip
            onClick={() => void callDemo("cancel-draft")}
            disabled={busy || !hasDraft || Boolean(order)}
            title="Cancel the checkout intent"
          >
            Cancel
          </Chip>
        </ControlGroup>

        <ControlGroup label="Config">
          <Chip
            onClick={() => void callDemo("toggle-window-guard")}
            active={stats.guard}
            title="Recent-purchase window guard"
          >
            Guard {stats.guard ? "on" : "off"}
          </Chip>
          <Chip
            onClick={() =>
              applyStorageMode(storageMode === "local" ? "session" : "local")
            }
            disabled={busy}
            title="localStorage: one draft per browser · sessionStorage: one per tab"
          >
            Storage: {storageMode}
          </Chip>
          <Chip
            onClick={() => window.location.reload()}
            disabled={busy}
            title="Reload while a request may still be in flight"
          >
            Reload page
          </Chip>
        </ControlGroup>

        <ControlGroup label="Danger">
          <Chip
            onClick={() => void callDemo("reset-demo")}
            disabled={busy}
            danger
            title="Wipe drafts, orders and events; restore stock"
          >
            Reset demo
          </Chip>
        </ControlGroup>
      </div>

      <div className="terminal-wrap">
        <div className="terminal-toolbar">
          <div className="filters" role="group" aria-label="Filter log by source">
            {FILTERS.map((item) => (
              <button
                key={item}
                type="button"
                className={`filter${filter === item ? " active" : ""}`}
                aria-pressed={filter === item}
                onClick={() => setFilter(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="terminal-actions">
            <label className="auto-toggle">
              <input
                type="checkbox"
                checked={autoscroll}
                onChange={(event) => setAutoscroll(event.target.checked)}
              />
              auto-scroll
            </label>
            <button
              type="button"
              className="filter"
              onClick={() => log.clearLogs()}
            >
              clear
            </button>
          </div>
        </div>
        <TerminalPanel
          logs={log.logs}
          filter={filter}
          autoscroll={autoscroll}
        />
      </div>

      <CommandInput onCommand={runCommand} />
    </div>
  );
}
