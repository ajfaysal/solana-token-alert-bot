import { NextResponse } from "next/server";
import { readAlerts } from "@/lib/store";

export const dynamic = "force-dynamic";

/** GET /api/alerts — recent alert events, newest first. */
export async function GET() {
  return NextResponse.json({ alerts: readAlerts(50) });
}
