# 🔔 Solana Token Alert Bot

Watch any Solana token and get a **Telegram alert** the moment its price moves, its 24h change crosses your threshold, or its liquidity drops. Live prices from the **public CoinGecko API** (no key required) and on-chain liquidity from **GeckoTerminal**.

Built by [MD Faysal Howlader](https://github.com/ajfaysal) (`ajfaysal`) — Solana / Web3 developer.

## What it does

- **Add any Solana token** by mint address or ticker (`SOL`, `BONK`, `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`…).
- **Four alert rules per token:**
  - 📈 **Price up X%** — vs the price when the token was added (baseline re-arms after firing)
  - 📉 **Price down X%** — same, downward
  - ⚡ **24h change beyond ±X%** — fires on big daily moves in either direction
  - 💧 **Liquidity below $X** — fires when pooled liquidity falls under your floor
- **Telegram alerts** via the Bot API — or **demo mode** when no bot token is set: alerts print to the console and append to `data/alerts.log`, so the whole thing is testable without Telegram.
- **Two ways to use it:** a CLI bot (`npm run bot:once` / `npm run bot:watch`) and a Next.js web dashboard to add tokens, see live prices, press "Check now", and read recent alerts.
- **Local JSON storage** — the watchlist lives in `data/watchlist.json`, every alert in `data/alerts.log`. No database server, no accounts.

## Demo

> Tested end-to-end on 2026-12-10 with real live data — see [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) for the full log.

```
Checking 3 token(s) — DEMO MODE (no Telegram token configured; alerts will be logged, not sent)…
[demo alert] SOL: ⚡ SOL moved UP 2.03% in 24h (now $60.85, 24h change 2.03%). Rule: 24h change beyond ±1%.
  SOL: $60.85 24h 2.03% liq n/a (CoinGecko) — 1 alert(s)
[demo alert] BONK: 💧 BONK liquidity dropped below $2,000,000 (now $1,307,399). Rule: liquidity below $2,000,000.
  BONK: $0.00000191 24h 1.24% liq $1,307,399 (CoinGecko + GeckoTerminal) — 1 alert(s)
  POPCAT: $0.0250 24h 0.74% liq $4,133,753 (CoinGecko + GeckoTerminal)

Done: 3 checked, 2 alert(s) fired, 0 error(s).
```

Two alerts fired on real data in that run: a **24h-change alert for SOL** (+2.03% vs a ±1% rule) and a **liquidity alert for BONK** ($1,307,399 under a $2,000,000 floor). A 2-minute walkthrough is in [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

## Tech stack

| Layer | Choice |
|---|---|
| Language / runtime | TypeScript, Node.js 20+ |
| Web UI | Next.js 14 (App Router), React 18, Tailwind CSS |
| Price data | CoinGecko public API (`/coins`, `/coins/solana/contract/:mint`, `/search`) — no key required |
| Liquidity data | GeckoTerminal public API (`/networks/solana/tokens/:mint`) — no key required |
| Alerts | Telegram Bot API (`sendMessage`); demo mode logs to console + `data/alerts.log` |
| Storage | Local JSON files (`data/watchlist.json`, `data/alerts.log`) — no DB server |

## How to run

```bash
git clone https://github.com/ajfaysal/solana-token-alert-bot.git
cd solana-token-alert-bot
npm install
cp .env.example .env        # optional — leave the Telegram fields blank for demo mode
```

### 1. CLI bot (recommended for real alerting)

```bash
# See what's watched
npm run bot -- list

# Add tokens with rules (mint address or ticker)
npm run bot -- add SOL --change-24h 5 --price-up 5 --price-down 5
npm run bot -- add DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 --change-24h 10 --liquidity-below 1000000
npm run bot -- add POPCAT --change-24h 10

# One check pass right now
npm run bot:once

# Or watch forever (default: every 300s, minimum 30s)
npm run bot:watch
npm run bot:watch 120        # every 2 minutes

# Remove a token, send a test alert, see recent alerts
npm run bot -- remove BONK
npm run bot -- test
npm run bot -- alerts
```

The project ships with a seeded watchlist (`data/watchlist.example.json` — SOL, BONK, POPCAT). To start from it:

```bash
cp data/watchlist.example.json data/watchlist.json
npm run bot:once
```

### 2. Web dashboard

```bash
npm run dev        # http://localhost:3000
# or: npm run build && npm run start
```

Add a token with the form (mint or ticker + rule checkboxes), press **▶ Check now** to run a live pass, and watch the **Recent alerts** feed. The dashboard talks to the same watchlist file as the CLI, so both stay in sync.

## Setting up the Telegram bot

1. Open Telegram and talk to **[@BotFather](https://t.me/BotFather)** — send `/newbot`, follow the prompts, and copy the bot token it gives you.
2. Start a chat with your new bot (send it any message, e.g. `/start`).
3. Find your chat id: message **[@userinfobot](https://t.me/userinfobot)** on Telegram — it replies with your numeric id.
4. Put both values in `.env` (never commit this file):

```env
TELEGRAM_BOT_TOKEN=<your-bot-token-from-BotFather>
TELEGRAM_CHAT_ID=<your-chat-id>
```

5. Test it: `npm run bot -- test` — you should get a 🧪 test message in Telegram. If the token/chat id are missing or blank, the bot runs in demo mode and tells you so on every check.

> **Note:** a bot can only message a chat that has started a conversation with it first — if alerts never arrive, step 2 is the usual cause.

## Alert rules

| Rule | Fires when | Example |
|---|---|---|
| Price up X% | Price rises X% above the baseline (price at add time) | `--price-up 5` |
| Price down X% | Price falls X% below the baseline | `--price-down 5` |
| 24h change ±X% | Absolute 24h change reaches X% (either direction) | `--change-24h 10` |
| Liquidity below $X | GeckoTerminal pooled liquidity drops under $X | `--liquidity-below 1000000` |

Details:

- **Baseline & re-arming:** price up/down compare against the price when the token was added (set on the first check). When a price rule fires, the baseline resets to the current price, so the same move can't fire again on the next check.
- **Cooldown:** each rule waits **60 minutes** before it may fire again, so a volatile token doesn't spam your chat.
- **Missing data never invents a number:** if CoinGecko has no price or GeckoTerminal has no liquidity for a token, the value is recorded as `n/a` and the affected rule simply doesn't fire that pass. Errors are recorded on the entry and shown in the dashboard.
- **Rate limits:** the checker waits 1.2s between tokens to stay under the free CoinGecko limit.

## Project structure

```
solana-token-alert-bot/
├── app/                  # Next.js dashboard (page + /api/watchlist, /api/check, /api/alerts)
├── bot.ts                # CLI entry: add / remove / list / once / watch / test / alerts
├── lib/
│   ├── engine.ts         # check engine: fetch → evaluate rules → deliver alerts → save
│   ├── prices.ts         # CoinGecko + GeckoTerminal clients (no key required)
│   ├── resolve.ts        # mint/ticker → token identity (shared by CLI + web UI)
│   ├── rules.ts          # rule evaluation, price formatting
│   ├── store.ts          # JSON storage: data/watchlist.json, data/alerts.log
│   ├── telegram.ts       # Telegram delivery + demo mode
│   ├── env.ts            # tiny .env loader for the CLI
│   └── types.ts          # shared types
├── data/
│   ├── watchlist.example.json   # seeded watchlist: SOL, BONK, POPCAT
│   └── watchlist.json           # your live watchlist (gitignored)
├── docs/
│   └── TEST_RESULTS.md   # end-to-end test log with real live numbers
├── DEMO_SCRIPT.md        # ~2 minute demo walkthrough
└── .env.example          # blank Telegram credentials template
```

## Known limitations

- **Demo mode by default:** without a Telegram token, alerts are only logged — that is intentional, so the project is testable without any setup.
- **Free API limits:** CoinGecko's public API allows only a few calls per minute without a key. The bot spaces calls 1.2s apart; a very large watchlist (50+ tokens) will take minutes per pass. An optional `COINGECKO_API_KEY` raises the limit.
- **Polling, not streaming:** checks run on a schedule (default 5 min), so alerts can lag a fast move by up to one interval. There is no websocket/push feed.
- **Long-tail tokens:** tokens CoinGecko hasn't indexed are resolved through GeckoTerminal only — they get price + liquidity but no 24h change, so `change-24h` rules can't fire for them.
- **Single-user, single-machine:** the watchlist is a local JSON file. There is no multi-user auth, no hosted backend, and Telegram delivery needs the machine to be online (run `npm run bot:watch` in a terminal, tmux, or a small VPS).
- **Not financial advice:** prices come from third-party APIs and can be delayed or wrong; verify before trading.

## License

MIT — see `LICENSE` (or treat as MIT if the file is not present yet).
