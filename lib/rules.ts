/**
 * Alert rule evaluation.
 *
 * Rules compare a fresh snapshot against the entry's stored baseline
 * (price-up / price-down), against the live 24h change (change-24h), or
 * against live liquidity (liquidity-below). A rule that fired stays quiet
 * for its cooldown (default 60 min) so a chat is not spammed.
 */
import type { AlertRule, TokenSnapshot, WatchEntry } from "./types";
import { ruleLabel } from "./types";

export interface TriggeredRule {
  rule: AlertRule;
  message: string;
}

/** Format a USD price with sensible precision for tiny meme-coin prices. */
export function formatPrice(price: number | null): string {
  if (price === null) return "n/a";
  if (price >= 1000) return `$${price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(8)}`;
}

export function formatUsd(value: number | null): string {
  if (value === null) return "n/a";
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function cooldownOver(rule: AlertRule, now: Date): boolean {
  if (!rule.lastTriggeredAt) return true;
  const last = new Date(rule.lastTriggeredAt).getTime();
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= rule.cooldownMinutes * 60_000;
}

export function evaluateRules(
  entry: WatchEntry,
  snapshot: TokenSnapshot,
  now = new Date(),
): TriggeredRule[] {
  const fired: TriggeredRule[] = [];
  const price = snapshot.priceUsd;
  const baseline = entry.baselinePriceUsd;

  for (const rule of entry.rules) {
    if (!rule.enabled) continue;
    if (!cooldownOver(rule, now)) continue;

    let message: string | null = null;

    if (rule.type === "price-up" || rule.type === "price-down") {
      if (price === null || baseline === null || baseline <= 0) continue;
      const changePct = ((price - baseline) / baseline) * 100;
      if (rule.type === "price-up" && changePct >= rule.threshold) {
        message =
          `📈 ${entry.symbol} is UP ${changePct.toFixed(2)}% vs baseline ` +
          `(${formatPrice(baseline)} → ${formatPrice(price)}). ` +
          `Rule: price up ${rule.threshold}%.`;
      } else if (rule.type === "price-down" && changePct <= -rule.threshold) {
        message =
          `📉 ${entry.symbol} is DOWN ${changePct.toFixed(2)}% vs baseline ` +
          `(${formatPrice(baseline)} → ${formatPrice(price)}). ` +
          `Rule: price down ${rule.threshold}%.`;
      }
    } else if (rule.type === "change-24h") {
      const change = snapshot.change24hPct;
      if (change === null) continue;
      if (Math.abs(change) >= rule.threshold) {
        const direction = change >= 0 ? "UP" : "DOWN";
        message =
          `⚡ ${entry.symbol} moved ${direction} ${Math.abs(change).toFixed(2)}% in 24h ` +
          `(now ${formatPrice(price)}, 24h change ${change.toFixed(2)}%). ` +
          `Rule: 24h change beyond ±${rule.threshold}%.`;
      }
    } else if (rule.type === "liquidity-below") {
      const liquidity = snapshot.liquidityUsd;
      if (liquidity === null) continue;
      if (liquidity < rule.threshold) {
        message =
          `💧 ${entry.symbol} liquidity dropped below $${rule.threshold.toLocaleString("en-US")} ` +
          `(now ${formatUsd(liquidity)}). Rule: liquidity below $${rule.threshold.toLocaleString("en-US")}.`;
      }
    }

    if (message) fired.push({ rule, message });
  }

  return fired;
}

export function ruleSummary(rule: AlertRule): string {
  return ruleLabel(rule);
}
