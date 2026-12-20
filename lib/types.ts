export type CartItem = {
  productId: string;
  slug: string;
  name: string;
  qty: number;
  unitPriceCents: number;
};

export type CartSnapshot = {
  items: CartItem[];
  totalCents: number;
};

export type DraftStatus =
  | "open"
  | "processing"
  | "completed"
  | "cancelled"
  | "expired";

export type Order = {
  id: string;
  draftId: string;
  orderNumber: string;
  amountCents: number;
  createdAt: string;
};

export type DraftView = {
  draftId: string;
  status: DraftStatus;
  expiresAt: string;
  fingerprint: string;
  order?: Order;
  reusedRecent?: boolean;
};

export type LogSide = "web" | "api" | "db";
export type LogLevel = "info" | "warn" | "error";

export type LogEvent = {
  id?: number;
  ts: number;
  side: LogSide;
  level: LogLevel;
  msg: string;
  draftId?: string | null;
  requestId?: string | null;
};

export type ProductView = {
  id: string;
  slug: string;
  name: string;
  priceCents: number;
  stock: number;
};

export type Stats = {
  orders: number;
  drafts: number;
  stock: number;
  guard: boolean;
};

export type LogFilter = "all" | LogSide;
