"use client";

export type StorageMode = "local" | "session";

export type StoredDraft = {
  draftId: string;
  cartFingerprint: string;
  expiresAt: string;
  updatedAt: string;
};

const DRAFT_KEY = "radbata-checkout-draft";
const MODE_KEY = "radbata-storage-mode";

export function getStorageMode(): StorageMode {
  if (typeof window === "undefined") return "local";
  return window.localStorage.getItem(MODE_KEY) === "session"
    ? "session"
    : "local";
}

export function setStorageMode(mode: StorageMode): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(MODE_KEY, mode);
}

function store(): Storage {
  return getStorageMode() === "session"
    ? window.sessionStorage
    : window.localStorage;
}

export function readDraft(): StoredDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = store().getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as StoredDraft) : null;
  } catch {
    return null;
  }
}

export function writeDraft(draft: StoredDraft): void {
  if (typeof window === "undefined") return;
  store().setItem(DRAFT_KEY, JSON.stringify(draft));
}

export function clearDraft(): void {
  if (typeof window === "undefined") return;
  store().removeItem(DRAFT_KEY);
}
