/**
 * Live price / liquidity client.
 *
 * - CoinGecko public API (no key required): coin lookup by id, by Solana
 *   contract (mint) address, and search by ticker/name.
 * - GeckoTerminal public API (no key required): on-chain pools + liquidity
 *   for a Solana mint.
 *
 * No prices are ever invented: a failed or missing field comes back as
 * null / throws, it is never replaced with a guess.
 */

export class PriceError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PriceError";
    this.status = status;
  }
}

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const GECKOTERMINAL_BASE = "https://api.geckoterminal.com/api/v2";

async function fetchJson(url: string, source: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new PriceError(
      `${source} is unreachable (${err instanceof Error ? err.message : "network error"}). Check your connection and try again.`,
      0,
    );
  }
  if (res.status === 429) {
    const retryAfter = res.headers.get("retry-after");
    throw new PriceError(
      `CoinGecko rate limit reached (HTTP 429). The free public API allows only a few calls per minute — wait ${retryAfter ?? "60"}s and try again.`,
      429,
    );
  }
  if (!res.ok) {
    throw new PriceError(`${source} returned HTTP ${res.status}.`, res.status);
  }
  return res.json() as Promise<unknown>;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export interface CoinQuote {
  id: string;
  symbol: string;
  name: string;
  mint: string | null;
  priceUsd: number | null;
  change24hPct: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
}

export interface OnchainQuote {
  symbol: string | null;
  name: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  topPoolDex: string | null;
}

export interface SearchResult {
  id: string;
  name: string;
  symbol: string;
  marketCapRank: number | null;
}

/** Search coins by name / ticker. Best matches first. */
export async function searchToken(query: string): Promise<SearchResult[]> {
  const url = `${COINGECKO_BASE}/search?query=${encodeURIComponent(query)}`;
  const data = (await fetchJson(url, "CoinGecko")) as {
    coins?: Array<Record<string, unknown>>;
  };
  return (data.coins ?? [])
    .map((c) => ({
      id: String(c.id ?? ""),
      name: String(c.name ?? ""),
      symbol: String(c.symbol ?? ""),
      marketCapRank: num(c.market_cap_rank),
    }))
    .filter((c) => c.id !== "");
}

function parseCoin(data: Record<string, unknown>): CoinQuote {
  const md = (data.market_data ?? {}) as Record<string, unknown>;
  const currentPrice = md.current_price as Record<string, unknown> | undefined;
  const marketCap = md.market_cap as Record<string, unknown> | undefined;
  const totalVolume = md.total_volume as Record<string, unknown> | undefined;
  const platforms = (data.platforms ?? {}) as Record<string, unknown>;
  const mint =
    typeof platforms.solana === "string" && platforms.solana.length > 0
      ? platforms.solana
      : null;
  return {
    id: str(data.id) ?? "",
    symbol: str(data.symbol) ?? "",
    name: str(data.name) ?? "",
    mint,
    priceUsd: num(currentPrice?.usd),
    change24hPct: num(md.price_change_percentage_24h),
    marketCapUsd: num(marketCap?.usd),
    volume24hUsd: num(totalVolume?.usd),
  };
}

/** Fetch a coin by CoinGecko id (e.g. "solana", "bonk"). */
export async function getCoinById(id: string): Promise<CoinQuote> {
  const url =
    `${COINGECKO_BASE}/coins/${encodeURIComponent(id)}` +
    `?localization=false&tickers=false&market_data=true` +
    `&community_data=false&developer_data=false&sparkline=false`;
  const data = (await fetchJson(url, "CoinGecko")) as Record<string, unknown>;
  return parseCoin(data);
}

/** Fetch a Solana token by mint address via CoinGecko's contract endpoint. */
export async function getCoinByMint(mint: string): Promise<CoinQuote> {
  const url =
    `${COINGECKO_BASE}/coins/solana/contract/${encodeURIComponent(mint)}` +
    `?localization=false&tickers=false&market_data=true` +
    `&community_data=false&developer_data=false&sparkline=false`;
  const data = (await fetchJson(url, "CoinGecko")) as Record<string, unknown>;
  return parseCoin(data);
}

/** On-chain pools / liquidity for a Solana mint via GeckoTerminal. */
export async function getOnchainByMint(mint: string): Promise<OnchainQuote> {
  const url =
    `${GECKOTERMINAL_BASE}/networks/solana/tokens/${encodeURIComponent(mint)}` +
    `?include=top_pools`;
  const data = (await fetchJson(url, "GeckoTerminal")) as {
    data?: { attributes?: Record<string, unknown> };
    included?: Array<{
      type?: string;
      attributes?: Record<string, unknown>;
      relationships?: { dex?: { data?: { id?: string } } };
    }>;
  };
  const attrs = data.data?.attributes ?? {};
  const pools = (data.included ?? []).filter((i) => i.type === "pool");
  const topPool = pools
    .map((p) => ({
      liquidity: num(p.attributes?.reserve_in_usd) ?? 0,
      dex: p.relationships?.dex?.data?.id ?? null,
    }))
    .sort((a, b) => b.liquidity - a.liquidity)[0];
  const totalReserve = num(attrs.total_reserve_in_usd);
  const pooled = pools.reduce(
    (sum, p) => sum + (num(p.attributes?.reserve_in_usd) ?? 0),
    0,
  );
  const volumeUsd = attrs.volume_usd as { h24?: unknown } | undefined;
  return {
    symbol: str(attrs.symbol),
    name: str(attrs.name),
    priceUsd: num(attrs.price_usd),
    liquidityUsd: totalReserve ?? (pooled > 0 ? pooled : null),
    volume24hUsd: num(volumeUsd?.h24),
    topPoolDex: topPool?.dex ? String(topPool.dex) : null,
  };
}

/** A mint address looks like base58, 32–44 chars. */
export function looksLikeMint(input: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input.trim());
}

export function coinPageUrl(id: string): string {
  return `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;
}

export function geckoTerminalTokenUrl(mint: string): string {
  return `https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}`;
}
