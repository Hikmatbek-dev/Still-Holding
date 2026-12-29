import { roughDuration } from "./og";
import type { Env } from "./env";
import type { ChainEvent } from "./store";

const n = (value: number) => value.toLocaleString("en");

/** The text for the channel, or null for events nobody needs to hear about. */
export function describe(event: ChainEvent): string | null {
  switch (event.type) {
    case "started":
      return null;
    case "broken":
      return `Chain #${event.chain} broke after ${roughDuration(event.durationMs)} and ${n(event.hands)} hands.`;
    case "record":
      return `New record! Chain #${event.chain} has been holding for ${roughDuration(event.durationMs)}, longer than any chain before it.`;
    case "milestone":
      return `Chain #${event.chain} has reached ${n(event.hands)} hands.`;
  }
}

/** Sends JSON to a webhook that forwards it to the Telegram channel. No bot token is known here. */
export async function notifyTelegram(env: Env, events: ChainEvent[]): Promise<void> {
  if (!env.TELEGRAM_WEBHOOK_URL) return;
  for (const event of events) {
    const text = describe(event);
    if (text === null) continue;
    const { type, ...details } = event;
    try {
      const res = await fetch(env.TELEGRAM_WEBHOOK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: type, ...details, text, url: `https://${env.DOMAIN}/` }),
        signal: AbortSignal.timeout(10_000),
      });
      await res.body?.cancel();
      if (!res.ok) console.error("telegram webhook", res.status);
    } catch (error) {
      console.error("telegram webhook", (error as Error).name);
    }
  }
}
