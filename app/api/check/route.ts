import { NextResponse } from "next/server";
import { runCheck } from "@/lib/engine";
import { isDemoMode } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** POST /api/check — run one check pass over the whole watchlist now. */
export async function POST() {
  try {
    const result = await runCheck();
    return NextResponse.json({
      ...result,
      demoMode: isDemoMode(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Check failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
