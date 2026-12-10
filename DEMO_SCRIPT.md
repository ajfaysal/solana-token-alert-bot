# Demo Script — Solana Token Alert Bot (~2 minutes)

Audience: anyone who trades Solana tokens and wants to know the moment something moves. No Telegram setup needed for the demo — it runs in demo mode.

## 0:00–0:15 — The problem (show the dashboard)

> "If you hold Solana meme coins, price moves happen while you're not looking. This bot watches any Solana token and pings you on Telegram when it moves — or logs the alert here when no Telegram token is set."

Open `http://localhost:3000`. The dashboard shows the watchlist: SOL, BONK, POPCAT, each with live price, 24h change, liquidity, and its rules.

## 0:15–0:45 — Add a token live

> "Adding a token takes one line — a ticker or a mint address, plus the rules you care about."

In a terminal:

```bash
npm run bot -- add DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 --change-24h 10 --liquidity-below 1000000
```

Point out: it resolves the mint through CoinGecko, and the new row appears in the dashboard with its rules. Or add it through the web form instead — same result.

## 0:45–1:20 — Run a check, watch an alert fire

> "Now the check. It pulls live prices from CoinGecko and liquidity from GeckoTerminal — no API key, no invented numbers."

```bash
npm run bot:once
```

For a guaranteed on-camera trigger, set a tight rule first (as in the test log): SOL with a ±1% 24h-change rule fired on real data — `⚡ SOL moved UP 2.03% in 24h` — and BONK with a $2,000,000 liquidity floor fired at $1,307,399. Show the alert lines in the terminal and the same events in the dashboard's **Recent alerts** feed and in `data/alerts.log`.

## 1:20–1:45 — Telegram (the payoff)

> "In demo mode those alerts are logged. With a bot token, the exact same alert lands in your Telegram."

Show `.env.example` — two blank lines, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. Explain the 2-minute setup: @BotFather → `/newbot`, start a chat with the bot, get your id from @userinfobot. Then `npm run bot -- test` sends a 🧪 test message to prove delivery works.

## 1:45–2:00 — Keep it running + close

> "For real alerting, leave it watching:"

```bash
npm run bot:watch        # checks every 5 minutes, forever
```

Close: "Four rule types, any Solana token by mint or ticker, local JSON storage, no database, no key required to start. The full test log with real prices is in `docs/TEST_RESULTS.md`."
