import { NextResponse } from "next/server";
import { loadWatchlist, saveWatchlist } from "@/lib/store";
import { resolveToken, makeRule } from "@/lib/resolve";
import { isDemoMode } from "@/lib/telegram";
import { ruleLabel } from "@/lib/types";
import type { RuleType, WatchEntry } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ entries: loadWatchlist(), demoMode: isDemoMode() });
}

interface AddBody {
  input?: string;
  rules?: Array<{ type: RuleType; threshold: number }>;
}

const VALID_RULES: RuleType[] = ["price-up", "price-down", "change-24h", "liquidity-below"];

export async function POST(req: Request) {
  let body: AddBody;
  try {
    body = (await req.json()) as AddBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const input = (body.input ?? "").trim();
  if (!input) {
    return NextResponse.json({ error: "Enter a mint address or a ticker." }, { status: 400 });
  }

  const requestedRules = Array.isArray(body.rules) ? body.rules : [];
  const rules = requestedRules
    .filter(
      (r) =>
        r &&
        VALID_RULES.includes(r.type) &&
        typeof r.threshold === "number" &&
        Number.isFinite(r.threshold) &&
        r.threshold > 0,
    )
    .map((r) => makeRule(r.type, r.threshold));

  let resolved;
  try {
    resolved = await resolveToken(input);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not resolve that token.";
    const status = message.includes("rate limit") ? 502 : 404;
    return NextResponse.json({ error: message }, { status });
  }

  const entries = loadWatchlist();
  const duplicate = entries.find(
    (e) =>
      (resolved.mint && e.mint === resolved.mint) ||
      (resolved.coingeckoId && e.coingeckoId === resolved.coingeckoId),
  );
  if (duplicate) {
    return NextResponse.json(
      { error: `${resolved.symbol} is already on the watchlist.` },
      { status: 409 },
    );
  }

  const entry: WatchEntry = {
    id: `watch-${Date.now()}`,
    symbol: resolved.symbol,
    name: resolved.name,
    coingeckoId: resolved.coingeckoId,
    mint: resolved.mint,
    addedAt: new Date().toISOString(),
    baselinePriceUsd: null,
    lastPriceUsd: null,
    lastChange24hPct: null,
    lastLiquidityUsd: null,
    lastCheckedAt: null,
    lastError: null,
    rules: rules.length > 0 ? rules : [makeRule("change-24h", 10)],
  };
  entries.push(entry);
  saveWatchlist(entries);
  return NextResponse.json(
    { entry, rules: entry.rules.map((r) => ruleLabel(r)) },
    { status: 201 },
  );
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing ?id= parameter." }, { status: 400 });
  }
  const entries = loadWatchlist();
  const kept = entries.filter((e) => e.id !== id);
  if (kept.length === entries.length) {
    return NextResponse.json({ error: "No watchlist entry with that id." }, { status: 404 });
  }
  saveWatchlist(kept);
  return NextResponse.json({ removed: entries.length - kept.length });
}
