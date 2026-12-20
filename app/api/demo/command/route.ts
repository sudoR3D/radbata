import { NextResponse } from "next/server";
import {
  cancelDraft,
  expireDraft,
  getStats,
  resetDemo,
  setSetting,
  windowGuardEnabled,
} from "@/lib/draft";
import { emitEvent, shortId } from "@/lib/events";

export const dynamic = "force-dynamic";

/**
 * Judge-facing demo controls. Only registered when DEMO_ENABLED is not "false".
 * These mutate demo state on purpose; they are not part of the order path.
 */
export async function POST(req: Request) {
  if (process.env.DEMO_ENABLED === "false") {
    return NextResponse.json({ error: "demo_disabled" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const cmd: string = body?.cmd;
  const draftId: string | undefined = body?.draftId;

  switch (cmd) {
    case "expire-draft": {
      if (!draftId) {
        return NextResponse.json({ error: "draft_id_required" }, { status: 400 });
      }
      const result = await expireDraft(draftId);
      await emitEvent({
        side: "api",
        level: result.ok ? "warn" : "error",
        msg: `${result.message} (draft ${shortId(draftId)})`,
        draftId,
      });
      return NextResponse.json(
        { ok: result.ok, message: result.message, stats: await getStats() },
        { status: result.status },
      );
    }

    case "cancel-draft": {
      if (!draftId) {
        return NextResponse.json({ error: "draft_id_required" }, { status: 400 });
      }
      const result = await cancelDraft(draftId);
      await emitEvent({
        side: "api",
        level: result.ok ? "warn" : "error",
        msg: `${result.message} (draft ${shortId(draftId)})`,
        draftId,
      });
      return NextResponse.json(
        { ok: result.ok, message: result.message, stats: await getStats() },
        { status: result.status },
      );
    }

    case "reset-demo": {
      await resetDemo();
      await emitEvent({
        side: "api",
        level: "warn",
        msg: "demo reset: drafts/orders/events cleared, stock restored",
      });
      return NextResponse.json({
        ok: true,
        message: "demo reset",
        stats: await getStats(),
      });
    }

    case "toggle-window-guard": {
      const current = await windowGuardEnabled();
      await setSetting("windowGuard", current ? "off" : "on");
      const next = !current;
      await emitEvent({
        side: "api",
        level: "info",
        msg: `recent-purchase window guard ${next ? "enabled" : "disabled"}`,
      });
      return NextResponse.json({
        ok: true,
        message: `window guard ${next ? "on" : "off"}`,
        guard: next,
        stats: await getStats(),
      });
    }

    default:
      return NextResponse.json(
        { error: "unknown_command", cmd },
        { status: 400 },
      );
  }
}
