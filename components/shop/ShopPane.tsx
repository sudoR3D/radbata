"use client";

import { useState } from "react";
import {
  BagIcon,
  CheckIcon,
  ChevronLeft,
  LockIcon,
  MinusIcon,
  PlusIcon,
  ReturnIcon,
  TruckIcon,
} from "@/components/icons";
import { shortId, type CheckoutApi } from "@/lib/hooks/useCheckout";
import type { ProductView } from "@/lib/types";

export function money(cents: number): string {
  return `৳${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function ShopPane({
  product,
  checkout,
  imageSrc,
}: {
  product: ProductView;
  checkout: CheckoutApi;
  imageSrc: string | null;
}) {
  const {
    order,
    busy,
    draftId,
    qty,
    setQty,
    submitOrder,
    stats,
    startNewIntent,
    dismissConfirmation,
  } = checkout;

  const total = product.priceCents * qty;
  const [bagOpen, setBagOpen] = useState(false);

  return (
    <article className="shop-frame" aria-label="Storefront">
      <header className="shop-bar">
        <a className="icon-btn" href="/" aria-label="Back to shop">
          <ChevronLeft />
        </a>
        <span className="shop-wordmark">
          RAD<span className="wordmark-dot">.</span>
        </span>
        <button
          className="icon-btn bag"
          type="button"
          aria-label={`Bag, ${qty} item${qty > 1 ? "s" : ""}`}
          aria-expanded={bagOpen}
          onClick={() => setBagOpen((open) => !open)}
        >
          <BagIcon />
          <span className="bag-count">{qty}</span>
        </button>
      </header>

      {bagOpen && (
        <div className="bag-peek" role="status">
          <span className="bag-peek-item">
            {product.name} × {qty}
          </span>
          <span className="bag-peek-total">{money(total)}</span>
        </div>
      )}

      <div className="shop-scroll">
        <div className="shop-main">
          <figure className="product-media">
          {imageSrc ? (
            <img src={imageSrc} alt={`${product.name} sneaker`} />
          ) : (
            <div
              className="media-art"
              role="img"
              aria-label={`${product.name} product visual`}
            >
              <span className="media-glow" aria-hidden />
              <span className="media-ring media-ring-a" aria-hidden />
              <span className="media-ring media-ring-b" aria-hidden />
              <span className="media-num" aria-hidden>
                01
              </span>
              <span className="media-word" aria-hidden>
                Runner
              </span>
            </div>
          )}
          <figcaption className="media-caption">
            <span>RAD Runner</span>
            <span>FW26</span>
          </figcaption>
        </figure>

        <div className="shop-info">
          <div className="product-head">
          <p className="product-kicker">Everyday trainer</p>
          <h1 className="product-name">{product.name}</h1>
          <div className="price-row">
            <span className="price">{money(product.priceCents)}</span>
            <span className="price-note">incl. VAT</span>
          </div>
        </div>

        <p className="product-desc">
          Lightweight knit upper, a foam midsole that gives back, and a grippy
          outsole for city miles. Built for the daily run and everything after.
        </p>

        <div className="option-row">
          <span className="option-label">Quantity</span>
          <div className="stepper" role="group" aria-label="Quantity">
            <button
              className="step-btn"
              type="button"
              aria-label="Decrease quantity"
              disabled={qty <= 1 || busy || Boolean(order)}
              onClick={() => setQty(qty - 1)}
            >
              <MinusIcon size={16} />
            </button>
            <span className="step-value" aria-live="polite">
              {qty}
            </span>
            <button
              className="step-btn"
              type="button"
              aria-label="Increase quantity"
              disabled={qty >= 3 || busy || Boolean(order)}
              onClick={() => setQty(qty + 1)}
            >
              <PlusIcon size={16} />
            </button>
          </div>
        </div>

        <ul className="detail-list">
          <li>
            <TruckIcon size={18} />
            <span>2–3 day delivery</span>
          </li>
          <li>
            <ReturnIcon size={18} />
            <span>30-day returns</span>
          </li>
          <li>
            <LockIcon size={18} />
            <span>Secure checkout</span>
          </li>
        </ul>
        </div>
        </div>
      </div>

      <div className="buy-bar">
        {order ? (
          <div className="order-success" role="status">
            <span className="success-badge">
              <CheckIcon size={16} />
            </span>
            <div className="success-copy">
              <p className="success-title">Order confirmed</p>
              <p className="success-number">{order.orderNumber}</p>
              <p className="success-meta">
                {money(order.amountCents)} · draft {shortId(order.draftId)}
              </p>
            </div>
            <div className="success-actions">
              <button
                className="btn-text"
                type="button"
                onClick={startNewIntent}
              >
                Order again
              </button>
              <button
                className="btn-text muted"
                type="button"
                onClick={dismissConfirmation}
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="buy-meta">
              <span className="buy-total">{money(total)}</span>
              <span className="buy-note">
                {stats.stock > 0
                  ? `${stats.stock} in stock`
                  : "Out of stock"}
              </span>
            </div>
            <button
              className="btn-buy"
              type="button"
              disabled={busy || stats.stock <= 0}
              onClick={() => void submitOrder()}
            >
              {busy && <span className="spinner" aria-hidden />}
              {busy
                ? "Placing order…"
                : draftId
                  ? "Complete order"
                  : "Buy now"}
            </button>
          </>
        )}
      </div>
    </article>
  );
}
