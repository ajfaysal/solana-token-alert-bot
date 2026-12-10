/**
 * Resolve a user's input (mint address or ticker/name) into a watch entry
 * identity, using the live CoinGecko + GeckoTerminal APIs. Shared by the
 * CLI (bot.ts) and the web UI (app/api/watchlist).
 */
import {
  getCoinById,
  getCoinByMint,
  getOnchainByMint,
  looksLikeMint,
  searchToken,
  PriceError,
} from "./prices";
import type { AlertRule, RuleType } from "./types";

export interface ResolvedToken {
  coingeckoId: string | null;
  mint: string | null;
  symbol: string;
  name: string;
}

export function newRuleId(): string {
  return `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function makeRule(type: RuleType, threshold: number): AlertRule {
  return {
    id: newRuleId(),
    type,
    threshold,
    enabled: true,
    cooldownMinutes: 60,
    lastTriggeredAt: null,
  };
}

export async function resolveToken(input: string): Promise<ResolvedToken> {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a mint address or a ticker (e.g. SOL, BONK).");

  if (looksLikeMint(trimmed)) {
    // Mint address: prefer CoinGecko's contract endpoint, fall back to
    // GeckoTerminal-only (long-tail tokens CoinGecko hasn't indexed).
    try {
      const coin = await getCoinByMint(trimmed);
      return {
        coingeckoId: coin.id || null,
        mint: trimmed,
        symbol: coin.symbol ? coin.symbol.toUpperCase() : trimmed.slice(0, 6),
        name: coin.name || trimmed.slice(0, 12),
      };
    } catch (err) {
      if (err instanceof PriceError && err.status === 404) {
        const onchain = await getOnchainByMint(trimmed);
        if (!onchain.symbol && !onchain.name) {
          throw new Error(
            `No token found for mint ${trimmed} on CoinGecko or GeckoTerminal. Check the address and try again.`,
          );
        }
        return {
          coingeckoId: null,
          mint: trimmed,
          symbol: (onchain.symbol ?? trimmed.slice(0, 6)).toUpperCase(),
          name: onchain.name ?? trimmed.slice(0, 12),
        };
      }
      throw err;
    }
  }

  // Ticker / name: search CoinGecko, take the best match.
  const results = await searchToken(trimmed);
  if (results.length === 0) {
    throw new Error(`No token found for "${trimmed}" on CoinGecko. Try a mint address instead.`);
  }
  const best = results[0];
  const coin = await getCoinById(best.id);
  return {
    coingeckoId: coin.id,
    mint: coin.mint,
    symbol: coin.symbol.toUpperCase(),
    name: coin.name,
  };
}
