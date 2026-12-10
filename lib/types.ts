/**
 * Shared types for the Solana Token Alert Bot.
 *
 * A watch entry is one token on the watchlist. It can be identified by a
 * CoinGecko id (e.g. "solana", "bonk") or by a Solana mint address — or
 * both, when the mint was resolved through CoinGecko.
 */

export type RuleType = "price-up" | "price-down" | "change-24h" | "liquidity-below";

export interface AlertRule {
  id: string;
  type: RuleType;
  /** Meaning depends on type: % for price-up / price-down / change-24h, USD for liquidity-below. */
  threshold: number;
  enabled: boolean;
  /** Minutes to wait before the same rule may fire again. Default 60. */
  cooldownMinutes: number;
  lastTriggeredAt: string | null;
}

export interface WatchEntry {
  id: string;
  symbol: string;
  name: string;
  /** CoinGecko id, e.g. "solana". Null when the token is only known by mint. */
  coingeckoId: string | null;
  /** Solana mint address. Null when the token was added by ticker only. */
  mint: string | null;
  addedAt: string;
  /** Price the price-up / price-down rules compare against. Set on first check, re-armed when a rule fires. */
  baselinePriceUsd: number | null;
  lastPriceUsd: number | null;
  lastChange24hPct: number | null;
  lastLiquidityUsd: number | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  rules: AlertRule[];
}

export interface TokenSnapshot {
  symbol: string;
  name: string;
  priceUsd: number | null;
  change24hPct: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  source: string;
}

export interface AlertEvent {
  id: string;
  at: string;
  tokenId: string;
  symbol: string;
  name: string;
  ruleType: RuleType;
  threshold: number;
  message: string;
  /** Price / liquidity values at the moment the alert fired. */
  priceUsd: number | null;
  change24hPct: number | null;
  liquidityUsd: number | null;
  /** "telegram" when actually sent, "demo" when logged because no token is configured. */
  deliveredVia: "telegram" | "demo";
}

export interface WatchlistFile {
  version: 1;
  entries: WatchEntry[];
}

export function ruleLabel(rule: AlertRule): string {
  switch (rule.type) {
    case "price-up":
      return `Price up ${rule.threshold}% vs baseline`;
    case "price-down":
      return `Price down ${rule.threshold}% vs baseline`;
    case "change-24h":
      return `24h change beyond ±${rule.threshold}%`;
    case "liquidity-below":
      return `Liquidity below $${rule.threshold.toLocaleString("en-US")}`;
  }
}
