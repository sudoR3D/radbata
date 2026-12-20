import { NextResponse } from "next/server";
import { cancelDraft } from "@/lib/draft";
import { emitEvent, shortId } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function PATCH(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const result = await cancelDraft(id);
  await emitEvent({
    side: "api",
    level: result.ok ? "info" : "error",
    msg: `${result.message} (draft ${shortId(id)})`,
    draftId: id,
  });
  return NextResponse.json(
    { ok: result.ok, message: result.message },
    { status: result.status },
  );
}
