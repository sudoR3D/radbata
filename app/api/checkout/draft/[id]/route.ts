import { NextResponse } from "next/server";
import { getDraftView } from "@/lib/draft";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const view = await getDraftView(id);

  if (!view) {
    return NextResponse.json({ error: "draft_not_found" }, { status: 404 });
  }
  if (view.status === "expired") {
    return NextResponse.json(
      { error: "draft_expired", draftId: view.draftId },
      { status: 410 },
    );
  }
  return NextResponse.json(view);
}
