import type { ChainInfo, DeviceInfo, HoldResult, PublicHand, PublicState, RecentHand, Stats, Visitors } from "../shared/types";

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

/** Which hands to flag. Given conditions must all match. */
export interface FlagFilter {
  handIds?: number[];
  asn?: number;
  ipHash?: string;
  since?: number;
  until?: number;
}

export interface NetworkReport {
  asns: { asn: number; hands: number; devices: number }[];
  ips: { ipHash: string; asn: number | null; hands: number }[];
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
  /** Counts one device for today. */
  visit(country: string, now: number): Awaitable<void>;
  visitors(now: number): Awaitable<Visitors>;
  /** Freezes the deadline. */
  pause(now: number): Awaitable<void>;
  /** Moves the deadline by the length of the pause. */
  resume(now: number): Awaitable<void>;
  /** Returns false when Chain #1 has already started. */
  setLaunchAt(at: number, now: number): Awaitable<boolean>;
  /** Takes hands out of the public counts without deleting them. Returns how many. */
  flag(filter: FlagFilter): Awaitable<number>;
  /** The busiest networks of the last 24 hours. */
  networks(now: number): Awaitable<NetworkReport>;
  /** Forgets IP hashes, ASNs and salts older than 48 hours. Returns true when there is more to do. */
  cleanup(now: number): Awaitable<boolean>;
  /** Events since the last call, for notifications. */
  takeEvents(): Awaitable<ChainEvent[]>;
}
