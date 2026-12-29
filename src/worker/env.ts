import type { ChainDO } from "./chain-do";

export interface Env {
  ASSETS: Fetcher;
  STATS: KVNamespace;
  CHAIN: DurableObjectNamespace<ChainDO>;
  ENVIRONMENT: "dev" | "staging" | "production";
  /** Public host name, without a scheme. */
  DOMAIN: string;
  LAUNCH_AT: string;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET?: string;
  /** Shown on /about. */
  CONTACT_EMAIL?: string;
  /** Cloudflare Web Analytics token; no analytics without it. */
  ANALYTICS_TOKEN?: string;
  /** Web Push keys; without them the reminder buttons are hidden. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  TELEGRAM_WEBHOOK_URL?: string;
  // Optional tuning; defaults are in the code.
  CHAIN_WINDOW_MINUTES?: string;
  COOLDOWN_HOURS?: string;
  IP_DAILY_LIMIT?: string;
}
