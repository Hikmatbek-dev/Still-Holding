import type { ChainInfo, DeviceInfo, HoldResult, PublicHand, PublicState, RecentHand, Stats } from "../shared/types";

export interface HoldCommand {
  now: number;
  deviceHash: string;
  /** Hashes of the same IP under today's and yesterday's salt; the first one is stored. */
  ipHashes: [string, string];
  asn: number | null;
  country: string;
  initial: string | null;
  fromHandId: number | null;
  /** The visitor has seen that the chain broke and wants to start the next one. */
  start: boolean;
}

export type ChainEvent =
  | { type: "started"; chain: number }
  | { type: "broken"; chain: number; durationMs: number; hands: number; lastCountry: string | null }
  | { type: "record"; chain: number; durationMs: number; hands: number }
  | { type: "milestone"; chain: number; hands: number };

export type PushKind = "launch" | "danger" | "broken";

export interface PushSubscriptionInput {
  deviceHash: string;
  endpoint: string;
  keysJson: string;
  lang: string;
  kind: "launch" | "danger";
}

export interface PushBatch {
  kind: PushKind;
  chain: ChainInfo;
  subs: { id: number; endpoint: string; keysJson: string; lang: string }[];
}

type Awaitable<T> = T | Promise<T>;

/**
 * Storage of the chain. Every method is one atomic operation, so that another
 * backend (for example Redis with Lua plus PostgreSQL) can implement each of
 * them in its own way without changing the callers.
 */
export interface ChainStore {
  /** Starts Chain #1 at launch and records a break whose deadline has passed. */
  settle(now: number): Awaitable<void>;
  hold(cmd: HoldCommand): Awaitable<HoldResult>;
  state(now: number): Awaitable<PublicState>;
  hand(id: number): Awaitable<PublicHand | null>;
  device(deviceHash: string): Awaitable<DeviceInfo>;
  subscribe(sub: PushSubscriptionInput, now: number): Awaitable<void>;
  unsubscribe(endpoint: string): Awaitable<void>;
  /** The next people to notify, already marked as notified; null when nobody is left. */
  takePushBatch(now: number, limit: number): Awaitable<PushBatch | null>;
  /** The latest hands, oldest first. */
  recent(limit: number): Awaitable<RecentHand[]>;
  stats(now: number): Awaitable<Stats>;
  /** Forgets IP hashes, ASNs and salts older than 48 hours. Returns true when there is more to do. */
  cleanup(now: number): Awaitable<boolean>;
  /** Events since the last call, for notifications. */
  takeEvents(): Awaitable<ChainEvent[]>;
}
