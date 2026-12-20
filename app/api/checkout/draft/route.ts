import { NextResponse } from "next/server";
import { mintDraft } from "@/lib/draft";
import { emitEvent, shortId } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await mintDraft(body?.cart ?? []);

  if (!result.ok) {
    await emitEvent({
      side: "api",
      level: "error",
      msg: `mint draft failed: ${result.error} → ${result.status}`,
    });
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }

  const view = result.view;
  await emitEvent({
    side: "api",
    level: view.reusedRecent ? "warn" : "info",
    msg: view.reusedRecent
      ? `recent order for same cart → reusing completed draft ${shortId(view.draftId)} (${view.order?.orderNumber})`
      : `draft ${shortId(view.draftId)} minted, expires in ${Math.round((new Date(view.expiresAt).getTime() - Date.now()) / 1000)}s`,
    draftId: view.draftId,
  });

  return NextResponse.json(view, { status: view.reusedRecent ? 200 : 201 });
}
