# Test Results — Solana Token Alert Bot

All tests run locally on **2026-12-10** (times below in UTC; local time in Dhaka, Bangladesh is UTC+6, so 05:34 UTC = 11:34 +06). All prices and liquidity figures are real live data from the public CoinGecko API and GeckoTerminal — nothing fabricated. No Telegram token was configured, so every run was in **demo mode** (alerts printed to console and written to `data/alerts.log`, not sent to Telegram).

## 0. Build

| Command | Result |
|---|---|
| `npm install` | ✅ 104 packages installed |
| `npm run build` | ✅ Compiled successfully, 4 routes generated (`/`, `/api/alerts`, `/api/check`, `/api/watchlist`) |

## 1. Empty watchlist — nothing configured

Command: `ALERT_BOT_DATA_DIR=/tmp/alertbot-empty npm run bot:once`

```
Watchlist is empty — nothing to check.
Add a token first: npm run bot -- add <mint|ticker>
```

✅ Pass — exits cleanly with a helpful message instead of crashing or calling any API.

## 2. Invalid token inputs

### 2a. Invalid mint (system program address, no token exists)

Command: `npm run bot -- add 11111111111111111111111111111111`

```
Error: GeckoTerminal returned HTTP 404.
```

✅ Pass — rejected, nothing added to the watchlist.

### 2b. Unknown ticker

Command: `npm run bot -- add NOTATOKENXYZ123`

```
Error: No token found for "NOTATOKENXYZ123" on CoinGecko. Try a mint address instead.
```

✅ Pass — rejected with a clear message, nothing added.

## 3. Real tokens — add + first live check

Added with the CLI (05:34 UTC):

| Input | Resolved to | CoinGecko id |
|---|---|---|
| `SOL` (ticker) | Solana | `solana` |
| `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` (mint) | Bonk | `bonk` |
| `7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr` (mint) | Popcat | `popcat` |

**Check run 1 — 2026-12-10 05:34:12 UTC** (`npm run bot:once`, demo mode):

```
Checking 3 token(s) — DEMO MODE (no Telegram token configured; alerts will be logged, not sent)…
  SOL: $60.85 24h 2.03% liq n/a (CoinGecko)
  BONK: $0.00000191 24h 1.24% liq $1,307,399 (CoinGecko + GeckoTerminal)
  POPCAT: $0.0250 24h 0.74% liq $4,133,753 (CoinGecko + GeckoTerminal)

Done: 3 checked, 0 alert(s) fired, 0 error(s).
```

✅ Pass — 3 real tokens, real prices/liquidity, 0 errors. No alerts fired because the seeded thresholds (±10% 24h change, ±5% price) were not met. SOL liquidity was `n/a` in this run — see note in §6.

## 4. Alert rules actually triggering on live data

For the trigger test, thresholds were set just under the observed live values (recorded in §3): SOL's 24h-change rule lowered from ±10% to **±1%** (observed +2.03%), and a BONK liquidity-below rule added at **$2,000,000** (observed $1,307,399).

**Check run 2 — 2026-12-10 05:34:28 UTC:**

```
[demo alert] SOL: ⚡ SOL moved UP 2.03% in 24h (now $60.85, 24h change 2.03%). Rule: 24h change beyond ±1%.
  SOL: $60.85 24h 2.03% liq n/a (CoinGecko) — 1 alert(s)
[demo alert] BONK: 💧 BONK liquidity dropped below $2,000,000 (now $1,307,399). Rule: liquidity below $2,000,000.
  BONK: $0.00000191 24h 1.24% liq $1,307,399 (CoinGecko + GeckoTerminal) — 1 alert(s)
  POPCAT: $0.0250 24h 0.74% liq $4,133,753 (CoinGecko + GeckoTerminal)

Done: 3 checked, 2 alert(s) fired, 0 error(s).
```

✅ **Pass — 2 alerts fired on real live data, both logged to `data/alerts.log`:**

```json
{"symbol":"SOL","ruleType":"change-24h","threshold":1,"message":"⚡ SOL moved UP 2.03% in 24h (now $60.85, 24h change 2.03%). Rule: 24h change beyond ±1%.","priceUsd":60.85,"change24hPct":2.02815,"liquidityUsd":null,"deliveredVia":"demo","at":"2026-12-10T05:34:31.175Z"}
{"symbol":"BONK","ruleType":"liquidity-below","threshold":2000000,"message":"💧 BONK liquidity dropped below $2,000,000 (now $1,307,399). Rule: liquidity below $2,000,000.","priceUsd":0.00000191,"change24hPct":1.23554,"liquidityUsd":1307398.803716369,"deliveredVia":"demo","at":"2026-12-10T05:34:32.934Z"}
```

## 5. Web UI end-to-end

Started the production build (`PORT=3100 npm run start`) with the seeded watchlist (`data/watchlist.json`: SOL, BONK, POPCAT) and tested every route:

| Check | Result |
|---|---|
| `GET /` | ✅ 200, renders "Solana Token Alert Bot" dashboard |
| `GET /api/watchlist` | ✅ 200, 3 entries, `demoMode: true` |
| `POST /api/check` — 2026-12-10 05:34:51 UTC | ✅ 3 checked, 0 alerts, 0 errors (seed thresholds ±5% not met) |
| `GET /api/alerts` | ✅ 200, `[]` (no alerts fired in this pass, correct) |

Live numbers returned by `POST /api/check`:

| Token | Price | 24h change | Liquidity |
|---|---|---|---|
| SOL | $60.79 | +1.98% | $16,055,411,369 |
| BONK | $0.00000191 | +1.24% | $1,307,399 |
| POPCAT | $0.02500751 | +0.74% | $4,133,753 |

CLI `list` and `test` commands also verified:

```
[demo alert] SOL: 🧪 Test alert for SOL: price $60.79, 24h change 1.98%. If you see this, alerts work.
Test alert delivered (see above for demo mode or Telegram).
```

✅ Pass — dashboard, API routes, CLI `list`/`test` all work against live data.

## 6. Notes / quirks observed

- **SOL liquidity varies by call.** In CLI check runs 1–2, GeckoTerminal returned no reserve figure for wrapped SOL (`So11111111111111111111111111111111111111112`), so liquidity showed `n/a`. In the web check 20 seconds later it returned $16,055,411,369 (wSOL pools are enormous). The bot treats missing liquidity as "unknown" and never invents a number; liquidity-below rules simply don't fire when liquidity is unknown.
- **CoinGecko free rate limit:** the checker waits 1.2s between tokens, so a 3-token pass stays well under the public limit. No 429 was hit during any test.
- **Demo mode is the default:** with no `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` in `.env`, alerts are logged, never sent. Telegram delivery itself was not tested end-to-end (no bot token was created for this test); the send path is a single `POST https://api.telegram.org/bot<token>/sendMessage` call in `lib/telegram.ts`.
