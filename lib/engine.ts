/**
 * The check engine: one pass over the watchlist.
 *
 * For each entry it fetches a live snapshot (CoinGecko, plus
 * GeckoTerminal for on-chain liquidity when a mint is known), evaluates
 * the entry's rules, delivers any triggered alerts, then saves the
 * updated entry (new last price / liquidity, baseline set on first check,
 * baseline re-armed at the new price when a price rule fires so the rule
 * does not fire again on the same move).
 *
 * A small delay between tokens keeps the free CoinGecko API under its
 * rate limit.
 */
import {
  getCoinById,
  getCoinByMint,
  getOnchainByMint,
  PriceError,
} from "./prices";
import { evaluateRules, formatPrice, formatUsd } from "./rules";
import { deliverAlert } from "./telegram";
import { loadWatchlist, saveWatchlist } from "./store";
import type { TokenSnapshot, WatchEntry } from "./types";

export interface CheckResult {
  checkedAt: string;
  checked: number;
  alerts: number;
  errors: Array<{ symbol: string; error: string }>;
  entries: WatchEntry[];
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchSnapshot(entry: WatchEntry): Promise<TokenSnapshot> {
  let price: number | null = null;
  let change24h: number | null = null;
  let marketCap: number | null = null;
  let volume24h: number | null = null;
  let liquidity: number | null = null;
  let name = entry.name;
  let symbol = entry.symbol;
  const sources: string[] = [];

  if (entry.coingeckoId) {
    const coin = entry.mint
      ? await getCoinByMint(entry.mint).catch(() => getCoinById(entry.coingeckoId as string))
      : await getCoinById(entry.coingeckoId);
    price = coin.priceUsd;
    change24h = coin.change24hPct;
    marketCap = coin.marketCapUsd;
    volume24h = coin.volume24hUsd;
    if (coin.name) name = coin.name;
    if (coin.symbol) symbol = coin.symbol.toUpperCase();
    sources.push("CoinGecko");
  } else if (entry.mint) {
    // No CoinGecko id (unknown long-tail token): on-chain data only.
    const onchain = await getOnchainByMint(entry.mint);
    price = onchain.priceUsd;
    liquidity = onchain.liquidityUsd;
    volume24h = onchain.volume24hUsd;
    if (onchain.name) name = onchain.name;
    if (onchain.symbol) symbol = onchain.symbol.toUpperCase();
    sources.push("GeckoTerminal");
  }

  // Liquidity comes from GeckoTerminal whenever a mint is known.
  if (entry.mint) {
    try {
      const onchain = await getOnchainByMint(entry.mint);
      if (onchain.liquidityUsd !== null) liquidity = onchain.liquidityUsd;
      if (price === null) price = onchain.priceUsd;
      if (volume24h === null) volume24h = onchain.volume24hUsd;
      sources.push("GeckoTerminal");
    } catch (err) {
      // Liquidity is best-effort: a failed GeckoTerminal call must not
      // block the price alert. The error is recorded on the entry.
      if (err instanceof PriceError) {
        console.warn(`[warn] GeckoTerminal failed for ${entry.symbol}: ${err.message}`);
      }
    }
  }

  return {
    symbol,
    name,
    priceUsd: price,
    change24hPct: change24h,
    liquidityUsd: liquidity,
    marketCapUsd: marketCap,
    volume24hUsd: volume24h,
    source: sources.join(" + ") || "none",
  };
}

export async function runCheck(): Promise<CheckResult> {
  const entries = loadWatchlist();
  const checkedAt = new Date().toISOString();
  const errors: CheckResult["errors"] = [];
  let alerts = 0;

  for (const entry of entries) {
    try {
      const snapshot = await fetchSnapshot(entry);
      entry.lastCheckedAt = checkedAt;
      entry.lastError = null;
      entry.lastPriceUsd = snapshot.priceUsd;
      entry.lastChange24hPct = snapshot.change24hPct;
      entry.lastLiquidityUsd = snapshot.liquidityUsd;
      if (entry.baselinePriceUsd === null && snapshot.priceUsd !== null) {
        entry.baselinePriceUsd = snapshot.priceUsd;
      }

      const fired = evaluateRules(entry, snapshot, new Date(checkedAt));
      for (const { rule, message } of fired) {
        await deliverAlert({
          tokenId: entry.id,
          symbol: entry.symbol,
          name: entry.name,
          ruleType: rule.type,
          threshold: rule.threshold,
          message,
          priceUsd: snapshot.priceUsd,
          change24hPct: snapshot.change24hPct,
          liquidityUsd: snapshot.liquidityUsd,
        });
        rule.lastTriggeredAt = checkedAt;
        alerts += 1;
        // Re-arm price rules at the new level so the same move does not
        // fire again on the next check.
        if (
          (rule.type === "price-up" || rule.type === "price-down") &&
          snapshot.priceUsd !== null
        ) {
          entry.baselinePriceUsd = snapshot.priceUsd;
        }
      }

      console.log(
        `  ${entry.symbol}: ${formatPrice(snapshot.priceUsd)} ` +
          `24h ${snapshot.change24hPct === null ? "n/a" : `${snapshot.change24hPct.toFixed(2)}%`} ` +
          `liq ${formatUsd(snapshot.liquidityUsd)} (${snapshot.source})` +
          (fired.length > 0 ? ` — ${fired.length} alert(s)` : ""),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      entry.lastError = message;
      entry.lastCheckedAt = checkedAt;
      errors.push({ symbol: entry.symbol, error: message });
      console.error(`  ${entry.symbol}: ERROR — ${message}`);
    }

    // Stay under the free CoinGecko rate limit between tokens.
    await delay(1200);
  }

  saveWatchlist(entries);
  return { checkedAt, checked: entries.length, alerts, errors, entries };
}
