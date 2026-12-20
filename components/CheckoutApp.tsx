"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "@/components/icons";
import { useLogStream } from "@/lib/hooks/useLogStream";
import { useCheckout } from "@/lib/hooks/useCheckout";
import type { LogFilter, ProductView } from "@/lib/types";
import ShopPane from "./shop/ShopPane";
import ConsolePane from "./console/ConsolePane";

export default function CheckoutApp({
  product,
  imageSrc,
}: {
  product: ProductView;
  imageSrc: string | null;
}) {
  const log = useLogStream();
  const checkout = useCheckout(product, log);
  const [filter, setFilter] = useState<LogFilter>("all");
  const [autoscroll, setAutoscroll] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLButtonElement>(null);
  const interactedRef = useRef(false);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  // Focus moves into the sheet when it opens and returns to the handle when it
  // closes. Skipped on first render so the page does not steal focus.
  useEffect(() => {
    if (!interactedRef.current) return;
    if (sheetOpen) panelRef.current?.focus();
    else handleRef.current?.focus();
  }, [sheetOpen]);

  // Lock the page behind the expanded sheet on small screens.
  useEffect(() => {
    if (!sheetOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [sheetOpen]);

  function toggleSheet() {
    interactedRef.current = true;
    setSheetOpen((open) => !open);
  }

  return (
    <main className={`app${sheetOpen ? " sheet-open" : ""}`}>
      {sheetOpen && (
        <button
          type="button"
          className="sheet-scrim"
          aria-label="Close console"
          onClick={() => setSheetOpen(false)}
        />
      )}

      <section className="shop-stage" aria-label="Storefront">
        <ShopPane product={product} checkout={checkout} imageSrc={imageSrc} />
      </section>

      <section className="console-stage" aria-label="Order console">
        <button
          ref={handleRef}
          type="button"
          className="sheet-handle"
          aria-expanded={sheetOpen}
          aria-controls="console-panel"
          onClick={toggleSheet}
        >
          <span className="handle-grip" aria-hidden />
          <span className="sheet-title">Order console</span>
          <span
            className={`conn-dot ${log.connected ? "on" : "off"}`}
            aria-hidden
          />
          <span className="sheet-last">
            {log.lastLog?.msg ?? "waiting for events"}
          </span>
          <ChevronDown
            size={18}
            className={`sheet-chevron${sheetOpen ? " rotated" : ""}`}
          />
        </button>

        <div
          ref={panelRef}
          className="console-panel"
          id="console-panel"
          tabIndex={-1}
        >
          <ConsolePane
            checkout={checkout}
            log={log}
            filter={filter}
            setFilter={setFilter}
            autoscroll={autoscroll}
            setAutoscroll={setAutoscroll}
          />
        </div>
      </section>
    </main>
  );
}
