import type { Messages } from "./i18n";
import type { PublicHand, PublicState, RecentHand, Stats } from "./types";

export type Page = "home" | "newYear" | "chains" | "countries" | "about" | "privacy" | "hand" | "embed" | "admin" | "notFound";

/** Everything a page needs. The server renders with it and sends it along for the browser to take over. */
export interface Boot {
  page: Page;
  path: string;
  lang: string;
  languages: { code: string; name: string }[];
  messages: Messages;
  /** Country names by code. */
  regions: Record<string, string>;
  domain: string;
  /** Where the browser reaches the chain; empty when it is the site itself. */
  apiOrigin: string;
  /** A countdown page without a chain behind it: nothing to connect to, and the device's clock counts. */
  static?: boolean;
  turnstileSiteKey: string;
  vapidPublicKey: string;
  contactEmail: string;
  state?: PublicState;
  recent?: RecentHand[];
  stats?: Stats;
  hand?: PublicHand;
}
