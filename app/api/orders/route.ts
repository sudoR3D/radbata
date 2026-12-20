import { NextResponse } from "next/server";
import { placeOrder } from "@/lib/orders";
import { sleep } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const draftId = body?.draftId;

  if (typeof draftId !== "string" || !draftId) {
    return NextResponse.json({ error: "draft_id_required" }, { status: 400 });
  }

  const delay = Math.min(Math.max(Number(body?.delay) || 0, 0), 10_000);
  if (delay > 0) await sleep(delay);

  const requestId = crypto.randomUUID().slice(0, 8);
  const result = await placeOrder(draftId, requestId);
  return NextResponse.json(result.body, { status: result.httpStatus });
}
