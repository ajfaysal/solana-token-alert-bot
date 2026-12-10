/**
 * CLI for the Solana Token Alert Bot.
 *
 *   npm run bot -- list                                  list the watchlist
 *   npm run bot -- add <mint|ticker> [--price-up 5 --price-down 5 --change-24h 10 --liquidity-below 100000]
 *   npm run bot -- remove <symbol|mint>
 *   npm run bot -- once                                  one check pass now
 *   npm run bot -- watch [seconds]                       check forever (default 300s)
 *   npm run bot -- test                                   send one test alert
 *
 * Without TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID in .env the bot runs in
 * demo mode: alerts are printed and written to data/alerts.log.
 */
import { loadEnv } from "./lib/env";
import { loadWatchlist, saveWatchlist, readAlerts } from "./lib/store";
import { runCheck, fetchSnapshot } from "./lib/engine";
import { deliverAlert, isDemoMode } from "./lib/telegram";
import { resolveToken, makeRule } from "./lib/resolve";
import type { RuleType, WatchEntry } from "./lib/types";
import { ruleLabel } from "./lib/types";

loadEnv(process.cwd());

function usage(): void {
  console.log(`
Solana Token Alert Bot — CLI

  npm run bot -- list
  npm run bot -- add <mint|ticker> [--price-up 5 --price-down 5 --change-24h 10 --liquidity-below 100000]
  npm run bot -- remove <symbol|mint>
  npm run bot -- once
  npm run bot -- watch [seconds]     default 300
  npm run bot -- test
`);
}

function parseRuleFlags(args: string[]): import("./lib/types").AlertRule[] {
  const rules: import("./lib/types").AlertRule[] = [];
  const flagToType: Record<string, RuleType> = {
    "--price-up": "price-up",
    "--price-down": "price-down",
    "--change-24h": "change-24h",
    "--liquidity-below": "liquidity-below",
  };
  for (let i = 0; i < args.length; i++) {
    const type = flagToType[args[i]];
    if (!type) continue;
    const value = Number(args[i + 1]);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`Invalid value for ${args[i]}: "${args[i + 1]}" — must be a positive number.`);
    }
    rules.push(makeRule(type, value));
  }
  return rules;
}

async function cmdAdd(input: string, flagArgs: string[]): Promise<void> {
  if (!input) {
    console.error("Usage: npm run bot -- add <mint|ticker> [rule flags]");
    process.exitCode = 1;
    return;
  }
  const rules = parseRuleFlags(flagArgs);
  const resolved = await resolveToken(input);
  const entries = loadWatchlist();
  const duplicate = entries.find(
    (e) =>
      (resolved.mint && e.mint === resolved.mint) ||
      (resolved.coingeckoId && e.coingeckoId === resolved.coingeckoId),
  );
  if (duplicate) {
    console.error(
      `${resolved.symbol} is already on the watchlist (id ${duplicate.id}). Remove it first to change its rules.`,
    );
    process.exitCode = 1;
    return;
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
  console.log(`Added ${entry.symbol} (${entry.name}) to the watchlist.`);
  if (entry.mint) console.log(`  mint: ${entry.mint}`);
  if (entry.coingeckoId) console.log(`  CoinGecko: ${entry.coingeckoId}`);
  console.log(`  rules:`);
  for (const rule of entry.rules) console.log(`    - ${ruleLabel(rule)}`);
  console.log(`Run "npm run bot:once" to check it now.`);
}

function cmdList(): void {
  const entries = loadWatchlist();
  if (entries.length === 0) {
    console.log("Watchlist is empty. Add a token with: npm run bot -- add <mint|ticker>");
    return;
  }
  for (const e of entries) {
    console.log(`\n${e.symbol} — ${e.name} (id ${e.id})`);
    if (e.mint) console.log(`  mint: ${e.mint}`);
    console.log(
      `  last: ${e.lastPriceUsd === null ? "never checked" : `$${e.lastPriceUsd} (24h ${e.lastChange24hPct === null ? "n/a" : `${e.lastChange24hPct.toFixed(2)}%`}, liq ${e.lastLiquidityUsd === null ? "n/a" : `$${e.lastLiquidityUsd.toLocaleString("en-US")}`})`}`,
    );
    if (e.lastError) console.log(`  last error: ${e.lastError}`);
    for (const rule of e.rules) {
      console.log(
        `  rule: ${ruleLabel(rule)}${rule.enabled ? "" : " (disabled)"}${rule.lastTriggeredAt ? ` — last fired ${rule.lastTriggeredAt}` : ""}`,
      );
    }
  }
}

function cmdRemove(query: string): void {
  if (!query) {
    console.error("Usage: npm run bot -- remove <symbol|mint>");
    process.exitCode = 1;
    return;
  }
  const entries = loadWatchlist();
  const q = query.toLowerCase();
  const kept = entries.filter(
    (e) => e.symbol.toLowerCase() !== q && e.mint !== query && e.id !== query,
  );
  if (kept.length === entries.length) {
    console.error(`Nothing on the watchlist matches "${query}".`);
    process.exitCode = 1;
    return;
  }
  saveWatchlist(kept);
  console.log(`Removed ${entries.length - kept.length} entr${entries.length - kept.length === 1 ? "y" : "ies"} matching "${query}".`);
}

async function cmdOnce(): Promise<void> {
  const entries = loadWatchlist();
  if (entries.length === 0) {
    console.log(
      "Watchlist is empty — nothing to check.\nAdd a token first: npm run bot -- add <mint|ticker>",
    );
    return;
  }
  console.log(
    `Checking ${entries.length} token(s) — ${isDemoMode() ? "DEMO MODE (no Telegram token configured; alerts will be logged, not sent)" : "Telegram alerts enabled"}…`,
  );
  const result = await runCheck();
  console.log(
    `\nDone: ${result.checked} checked, ${result.alerts} alert(s) fired, ${result.errors.length} error(s).`,
  );
  if (result.errors.length > 0) {
    for (const e of result.errors) console.log(`  error: ${e.symbol} — ${e.error}`);
  }
}

async function cmdWatch(secondsArg: string | undefined): Promise<void> {
  const seconds = secondsArg ? Number(secondsArg) : 300;
  if (!Number.isFinite(seconds) || seconds < 30) {
    console.error("Watch interval must be at least 30 seconds.");
    process.exitCode = 1;
    return;
  }
  console.log(
    `Watching every ${seconds}s — press Ctrl+C to stop. ${isDemoMode() ? "(demo mode: alerts logged, not sent to Telegram)" : "(Telegram alerts enabled)"}`,
  );
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      await cmdOnce();
    } catch (err) {
      console.error("Check failed:", err instanceof Error ? err.message : err);
    }
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }
}

async function cmdTest(): Promise<void> {
  const entries = loadWatchlist();
  const entry = entries[0];
  if (!entry) {
    console.error("Watchlist is empty — add a token first so the test alert has a token to name.");
    process.exitCode = 1;
    return;
  }
  const snapshot = await fetchSnapshot(entry);
  await deliverAlert({
    tokenId: entry.id,
    symbol: entry.symbol,
    name: entry.name,
    ruleType: "change-24h",
    threshold: 0,
    message: `🧪 Test alert for ${entry.symbol}: price ${snapshot.priceUsd === null ? "n/a" : `$${snapshot.priceUsd}`}, 24h change ${snapshot.change24hPct === null ? "n/a" : `${snapshot.change24hPct.toFixed(2)}%`}. If you see this, alerts work.`,
    priceUsd: snapshot.priceUsd,
    change24hPct: snapshot.change24hPct,
    liquidityUsd: snapshot.liquidityUsd,
  });
  console.log("Test alert delivered (see above for demo mode or Telegram).");
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  try {
    switch (command) {
      case "add":
        await cmdAdd(rest[0], rest.slice(1));
        break;
      case "remove":
        cmdRemove(rest[0]);
        break;
      case "list":
        cmdList();
        break;
      case "once":
        await cmdOnce();
        break;
      case "watch":
        await cmdWatch(rest[0]);
        break;
      case "test":
        await cmdTest();
        break;
      case "alerts": {
        const alerts = readAlerts(20);
        if (alerts.length === 0) {
          console.log("No alerts logged yet.");
        } else {
          for (const a of alerts) {
            console.log(`[${a.at}] ${a.symbol} (${a.ruleType} ${a.threshold}) via ${a.deliveredVia}: ${a.message}`);
          }
        }
        break;
      }
      default:
        usage();
        if (command) process.exitCode = 1;
    }
  } catch (err) {
    console.error("Error:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

void main();
