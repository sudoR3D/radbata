import type { Order } from "./types";

export function orderToView(row: {
  id: string;
  draftId: string;
  orderNumber: string;
  amountCents: number;
  createdAt: Date;
}): Order {
  return {
    id: row.id,
    draftId: row.draftId,
    orderNumber: row.orderNumber,
    amountCents: row.amountCents,
    createdAt: row.createdAt.toISOString(),
  };
}

export function shortIdSafe(id: string | null | undefined): string {
  return id ? `${id.slice(0, 8)}…` : "—";
}
