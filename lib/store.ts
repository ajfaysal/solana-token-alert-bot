/**
 * Local JSON storage for the watchlist and the alert log.
 *
 * No database server: everything lives in <project>/data/ (or in the
 * directory named by ALERT_BOT_DATA_DIR, which the end-to-end tests use
 * so they never touch the real watchlist).
 *   data/watchlist.json  — the watchlist + rules
 *   data/alerts.log      — one JSON alert event per line, newest last
 */
import * as fs from "fs";
import * as path from "path";
import type { AlertEvent, WatchEntry, WatchlistFile } from "./types";

export function dataDir(): string {
  const override = process.env.ALERT_BOT_DATA_DIR;
  if (override && override.trim() !== "") return path.resolve(override);
  return path.join(process.cwd(), "data");
}

function watchlistPath(): string {
  return path.join(dataDir(), "watchlist.json");
}

function alertsLogPath(): string {
  return path.join(dataDir(), "alerts.log");
}

export function ensureDataDir(): void {
  fs.mkdirSync(dataDir(), { recursive: true });
}

export function loadWatchlist(): WatchEntry[] {
  ensureDataDir();
  const file = watchlistPath();
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as WatchlistFile;
    if (!parsed || !Array.isArray(parsed.entries)) return [];
    return parsed.entries;
  } catch {
    return [];
  }
}

export function saveWatchlist(entries: WatchEntry[]): void {
  ensureDataDir();
  const file: WatchlistFile = { version: 1, entries };
  fs.writeFileSync(watchlistPath(), JSON.stringify(file, null, 2) + "\n", "utf8");
}

export function appendAlert(event: AlertEvent): void {
  ensureDataDir();
  fs.appendFileSync(alertsLogPath(), JSON.stringify(event) + "\n", "utf8");
}

/** Newest first, up to `limit` events. Returns [] when nothing was logged yet. */
export function readAlerts(limit = 100): AlertEvent[] {
  const file = alertsLogPath();
  if (!fs.existsSync(file)) return [];
  const lines = fs
    .readFileSync(file, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const events: AlertEvent[] = [];
  for (const line of lines) {
    try {
      events.push(JSON.parse(line) as AlertEvent);
    } catch {
      // Skip a corrupt line rather than losing the whole log.
    }
  }
  return events.slice(-limit).reverse();
}
