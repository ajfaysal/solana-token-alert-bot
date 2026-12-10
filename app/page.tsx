"use client";

import { useCallback, useEffect, useState } from "react";
import type { AlertEvent, RuleType, WatchEntry } from "@/lib/types";

interface WatchlistResponse {
  entries: WatchEntry[];
  demoMode: boolean;
}

interface CheckResponse {
  checkedAt: string;
  checked: number;
  alerts: number;
  errors: Array<{ symbol: string; error: string }>;
  entries: WatchEntry[];
  demoMode: boolean;
  error?: string;
}

function formatPrice(price: number | null): string {
  if (price === null) return "—";
  if (price >= 1000) return `$${price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(8)}`;
}

function formatUsd(value: number | null): string {
  if (value === null) return "—";
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function ruleText(rule: WatchEntry["rules"][number]): string {
  switch (rule.type) {
    case "price-up":
      return `Price up ${rule.threshold}%`;
    case "price-down":
      return `Price down ${rule.threshold}%`;
    case "change-24h":
      return `24h change ±${rule.threshold}%`;
    case "liquidity-below":
      return `Liquidity < $${rule.threshold.toLocaleString("en-US")}`;
  }
}

const RULE_TYPES: Array<{ type: RuleType; label: string; unit: string; placeholder: string }> = [
  { type: "price-up", label: "Price up (%)", unit: "%", placeholder: "5" },
  { type: "price-down", label: "Price down (%)", unit: "%", placeholder: "5" },
  { type: "change-24h", label: "24h change (±%)", unit: "%", placeholder: "10" },
  { type: "liquidity-below", label: "Liquidity below ($)", unit: "$", placeholder: "100000" },
];

export default function Home() {
  const [entries, setEntries] = useState<WatchEntry[]>([]);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [demoMode, setDemoMode] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [input, setInput] = useState("");
  const [ruleValues, setRuleValues] = useState<Record<RuleType, string>>({
    "price-up": "5",
    "price-down": "5",
    "change-24h": "10",
    "liquidity-below": "",
  });
  const [enabledRules, setEnabledRules] = useState<Record<RuleType, boolean>>({
    "price-up": false,
    "price-down": false,
    "change-24h": true,
    "liquidity-below": false,
  });

  const refresh = useCallback(async () => {
    try {
      const [w, a] = await Promise.all([
        fetch("/api/watchlist").then((r) => r.json() as Promise<WatchlistResponse>),
        fetch("/api/alerts").then((r) => r.json() as Promise<{ alerts: AlertEvent[] }>),
      ]);
      setEntries(w.entries);
      setDemoMode(w.demoMode);
      setAlerts(a.alerts);
    } catch {
      setNotice({ kind: "err", text: "Could not load the watchlist. Is the server running?" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    setNotice(null);
    const rules = RULE_TYPES.filter((r) => enabledRules[r.type])
      .map((r) => ({ type: r.type, threshold: Number(ruleValues[r.type]) }))
      .filter((r) => Number.isFinite(r.threshold) && r.threshold > 0);
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, rules }),
      });
      const data = (await res.json()) as { entry?: WatchEntry; error?: string };
      if (!res.ok) {
        setNotice({ kind: "err", text: data.error ?? "Could not add that token." });
        return;
      }
      setNotice({
        kind: "ok",
        text: `${data.entry?.symbol ?? "Token"} added to the watchlist. Run a check to fetch its live price.`,
      });
      setInput("");
      await refresh();
    } catch {
      setNotice({ kind: "err", text: "Could not reach the server." });
    } finally {
      setAdding(false);
    }
  }

  async function handleCheck() {
    setChecking(true);
    setNotice(null);
    try {
      const res = await fetch("/api/check", { method: "POST" });
      const data = (await res.json()) as CheckResponse;
      if (!res.ok) {
        setNotice({ kind: "err", text: data.error ?? "Check failed." });
        return;
      }
      setEntries(data.entries);
      setDemoMode(data.demoMode);
      setNotice({
        kind: "ok",
        text: `Checked ${data.checked} token(s): ${data.alerts} alert(s) fired${data.errors.length > 0 ? `, ${data.errors.length} error(s)` : ""}.`,
      });
      await refresh();
    } catch {
      setNotice({ kind: "err", text: "Could not reach the server." });
    } finally {
      setChecking(false);
    }
  }

  async function handleRemove(id: string, symbol: string) {
    if (!window.confirm(`Remove ${symbol} from the watchlist?`)) return;
    await fetch(`/api/watchlist?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {demoMode === true && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <span className="font-semibold">Demo mode:</span> no Telegram bot token is
          configured, so alerts are logged to the console and{" "}
          <code className="font-mono">data/alerts.log</code> instead of being sent to
          Telegram. Add <code className="font-mono">TELEGRAM_BOT_TOKEN</code> and{" "}
          <code className="font-mono">TELEGRAM_CHAT_ID</code> to{" "}
          <code className="font-mono">.env</code> to receive real Telegram alerts.
        </div>
      )}
      {demoMode === false && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-emerald-200">
          <span className="font-semibold">Telegram connected:</span> alerts will be sent
          to your configured Telegram chat.
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.kind === "ok"
              ? "border-accent/40 bg-accent/10 text-emerald-200"
              : "border-red-500/40 bg-red-500/10 text-red-200"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Add token */}
      <section className="rounded-2xl border border-ink-700/60 bg-ink-900 p-5">
        <h2 className="text-lg font-bold text-white">Watch a token</h2>
        <p className="mt-1 text-sm text-slate-400">
          Paste a Solana mint address or a ticker (SOL, BONK…). Prices come live from
          CoinGecko; liquidity comes from GeckoTerminal pools.
        </p>
        <form onSubmit={handleAdd} className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Mint address or ticker — e.g. DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 or BONK"
              className="min-w-0 flex-1 rounded-lg border border-ink-600 bg-ink-800 px-3 py-2 font-mono text-sm text-white placeholder:text-slate-500 focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={adding || input.trim() === ""}
              className="rounded-lg bg-accent px-5 py-2 text-sm font-bold text-ink-950 transition hover:bg-accent-dim disabled:opacity-50"
            >
              {adding ? "Adding…" : "Add token"}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {RULE_TYPES.map((r) => (
              <label
                key={r.type}
                className={`flex flex-col gap-1 rounded-lg border p-3 text-sm ${
                  enabledRules[r.type]
                    ? "border-accent/50 bg-ink-800"
                    : "border-ink-700 bg-ink-800/50 text-slate-400"
                }`}
              >
                <span className="flex items-center gap-2 font-medium text-slate-200">
                  <input
                    type="checkbox"
                    checked={enabledRules[r.type]}
                    onChange={(e) =>
                      setEnabledRules((prev) => ({ ...prev, [r.type]: e.target.checked }))
                    }
                    className="accent-emerald-400"
                  />
                  {r.label}
                </span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={ruleValues[r.type]}
                  disabled={!enabledRules[r.type]}
                  onChange={(e) =>
                    setRuleValues((prev) => ({ ...prev, [r.type]: e.target.value }))
                  }
                  placeholder={r.placeholder}
                  className="rounded-md border border-ink-600 bg-ink-900 px-2 py-1 font-mono text-sm text-white placeholder:text-slate-600 focus:border-accent focus:outline-none disabled:opacity-40"
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Tip: enable “24h change” with a small threshold (e.g. 1%) to see an alert fire
            on the next check. Price up/down compare against the price when the token was
            added, and re-arm after firing. Each rule waits 60 minutes before firing again.
          </p>
        </form>
      </section>

      {/* Watchlist */}
      <section className="rounded-2xl border border-ink-700/60 bg-ink-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-white">
            Watchlist {entries.length > 0 && <span className="text-slate-400">({entries.length})</span>}
          </h2>
          <button
            onClick={handleCheck}
            disabled={checking || entries.length === 0}
            className="rounded-lg border border-accent bg-accent/10 px-4 py-2 text-sm font-semibold text-accent transition hover:bg-accent/20 disabled:opacity-50"
          >
            {checking ? "Checking…" : "▶ Check now"}
          </button>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-slate-400">Loading…</p>
        ) : entries.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">
            Nothing watched yet. Add SOL, BONK or any Solana mint above — or run the CLI:{" "}
            <code className="font-mono text-slate-300">npm run bot -- add SOL</code>
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-ink-700 text-xs uppercase tracking-wide text-slate-400">
                  <th className="py-2 pr-3">Token</th>
                  <th className="py-2 pr-3">Price</th>
                  <th className="py-2 pr-3">24h</th>
                  <th className="py-2 pr-3">Liquidity</th>
                  <th className="py-2 pr-3">Rules</th>
                  <th className="py-2 pr-3">Last checked</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-b border-ink-700/50 align-top">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-white">{e.symbol}</p>
                      <p className="text-xs text-slate-400">{e.name}</p>
                      {e.mint && (
                        <p className="font-mono text-[11px] text-slate-500">
                          {e.mint.slice(0, 8)}…{e.mint.slice(-6)}
                        </p>
                      )}
                      {e.lastError && (
                        <p className="mt-1 text-xs text-red-300">Error: {e.lastError}</p>
                      )}
                    </td>
                    <td className="py-3 pr-3 font-mono text-slate-200">
                      {formatPrice(e.lastPriceUsd)}
                      {e.baselinePriceUsd !== null && (
                        <span className="block text-[11px] text-slate-500">
                          baseline {formatPrice(e.baselinePriceUsd)}
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-3 pr-3 font-mono ${
                        e.lastChange24hPct === null
                          ? "text-slate-400"
                          : e.lastChange24hPct >= 0
                            ? "text-emerald-400"
                            : "text-red-400"
                      }`}
                    >
                      {e.lastChange24hPct === null
                        ? "—"
                        : `${e.lastChange24hPct >= 0 ? "+" : ""}${e.lastChange24hPct.toFixed(2)}%`}
                    </td>
                    <td className="py-3 pr-3 font-mono text-slate-200">
                      {formatUsd(e.lastLiquidityUsd)}
                    </td>
                    <td className="py-3 pr-3">
                      <ul className="flex flex-col gap-1">
                        {e.rules.map((r) => (
                          <li
                            key={r.id}
                            className="rounded-full bg-ink-800 px-2 py-0.5 text-xs text-slate-300"
                          >
                            {ruleText(r)}
                            {r.lastTriggeredAt && (
                              <span className="text-amber-300"> · fired</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-400">
                      {e.lastCheckedAt
                        ? new Date(e.lastCheckedAt).toLocaleString()
                        : "never"}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => handleRemove(e.id, e.symbol)}
                        className="rounded-md border border-ink-600 px-2 py-1 text-xs text-slate-300 transition hover:border-red-400 hover:text-red-300"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent alerts */}
      <section className="rounded-2xl border border-ink-700/60 bg-ink-900 p-5">
        <h2 className="text-lg font-bold text-white">Recent alerts</h2>
        {alerts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">
            No alerts yet. Alerts appear here (and in Telegram, when configured) as soon
            as a rule triggers.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {alerts.map((a) => (
              <li
                key={a.id}
                className="rounded-lg border border-ink-700 bg-ink-800 px-3 py-2 text-sm"
              >
                <p className="text-slate-200">{a.message}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {new Date(a.at).toLocaleString()} · {a.symbol} · {a.ruleType}{" "}
                  {a.threshold} · via {a.deliveredVia}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* How it works */}
      <section className="rounded-2xl border border-ink-700/60 bg-ink-900 p-5 text-sm text-slate-400">
        <h2 className="text-base font-bold text-white">How it works</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Add a token by mint address or ticker, with one or more alert rules.</li>
          <li>
            Run the checker — <code className="font-mono text-slate-300">npm run bot:once</code>{" "}
            for one pass, <code className="font-mono text-slate-300">npm run bot:watch</code>{" "}
            to check every 5 minutes, or press “Check now” above.
          </li>
          <li>
            On every pass the bot fetches live prices from CoinGecko and liquidity from
            GeckoTerminal, evaluates your rules, and sends a Telegram message (or logs a
            demo alert when no bot token is set).
          </li>
          <li>
            The watchlist lives in <code className="font-mono text-slate-300">data/watchlist.json</code>;
            every alert is appended to{" "}
            <code className="font-mono text-slate-300">data/alerts.log</code>.
          </li>
        </ol>
      </section>
    </div>
  );
}
