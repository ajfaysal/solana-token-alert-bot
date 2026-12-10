/**
 * Telegram delivery + demo mode.
 *
 * When TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set, alerts are sent
 * through the Telegram Bot API. When they are not set, the bot runs in
 * demo mode: alerts are printed to the console and appended to
 * data/alerts.log, so the whole thing is testable without a token.
 * The token is never logged.
 */
import { appendAlert } from "./store";
import type { AlertEvent } from "./types";

export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

export function telegramConfigFromEnv(): TelegramConfig | null {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID ?? "").trim();
  if (!botToken || !chatId) return null;
  return { botToken, chatId };
}

export function isDemoMode(): boolean {
  return telegramConfigFromEnv() === null;
}

async function sendToTelegram(
  config: TelegramConfig,
  text: string,
): Promise<void> {
  const res = await fetch(
    `https://api.telegram.org/bot${config.botToken}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Telegram API returned HTTP ${res.status}${body ? `: ${body.slice(0, 200)}` : ""}`,
    );
  }
}

/**
 * Deliver one alert. Always records it in data/alerts.log; sends it to
 * Telegram when configured, otherwise logs it as a demo alert.
 */
export async function deliverAlert(
  event: Omit<AlertEvent, "id" | "at" | "deliveredVia">,
): Promise<AlertEvent> {
  const config = telegramConfigFromEnv();
  const full: AlertEvent = {
    ...event,
    id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
    deliveredVia: config ? "telegram" : "demo",
  };

  if (config) {
    const text =
      `🚨 <b>Solana Token Alert — ${full.symbol}</b>\n\n` +
      `${full.message}\n\n` +
      `<i>${full.at}</i>`;
    await sendToTelegram(config, text);
    console.log(`[telegram] sent alert for ${full.symbol}: ${full.message}`);
  } else {
    console.log(`[demo alert] ${full.symbol}: ${full.message}`);
    console.log(
      `  (demo mode — set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env to send this to Telegram)`,
    );
  }

  appendAlert(full);
  return full;
}
