import type { ChainDO } from "./chain-do";

export interface Env {
  ASSETS: Fetcher;
  STATS: KVNamespace;
  CHAIN: DurableObjectNamespace<ChainDO>;
  ENVIRONMENT: "dev" | "staging" | "production";
  /** Public host name, without a scheme. */
  DOMAIN: string;
  /** This Worker's own address, with a scheme, when another host (Vercel) serves the pages at DOMAIN. */
  API_ORIGIN?: string;
  LAUNCH_AT: string;
  /** Set only by scripts/build-static.mjs. */
  STATIC?: boolean;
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
  /** At least 24 characters; without it the admin API is off. */
  ADMIN_TOKEN?: string;
  /** For /admin, which only shows visitors. At least 16 characters; the login is "admin". */
  ADMIN_PASSWORD?: string;
  /** Staging only: lets the load test pretend to come from many places. */
  LOAD_TEST_KEY?: string;
  /** Requests a minute from one IP to one data centre. */
  API_LIMITER?: RateLimit;
  // Optional tuning; defaults are in the code.
  CHAIN_WINDOW_MINUTES?: string;
  COOLDOWN_HOURS?: string;
  IP_DAILY_LIMIT?: string;
  SUBNET_MINUTE_LIMIT?: string;
  ASN_MINUTE_LIMIT?: string;
  DATACENTER_MINUTE_LIMIT?: string;
  DATACENTER_ASNS?: string;
}
