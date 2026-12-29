export type ChainStatus = "waiting" | "active" | "broken" | "paused";

export interface ChainInfo {
  number: number;
  startedAt: number;
  brokenAt: number | null;
  handsCount: number;
  countriesCount: number;
  deadline: number;
  status: Exclude<ChainStatus, "waiting">;
}

export interface LastHand {
  id: number;
  position: number;
  country: string;
  initial: string | null;
  at: number;
}

export interface PublicState {
  serverNow: number;
  launchAt: number;
  status: ChainStatus;
  chain: ChainInfo | null;
  lastHand: LastHand | null;
  /** Longest chain that has already broken. */
  record: { number: number; durationMs: number; handsCount: number } | null;
  dangerMs: number;
}

export interface PublicHand {
  id: number;
  position: number;
  chain: number;
  country: string;
  initial: string | null;
  at: number;
  isFirst: boolean;
  isSaver: boolean;
}

export type HoldErrorCode =
  | "too_soon"
  | "chain_broken"
  | "bot_check_failed"
  | "rate_limited"
  | "paused"
  | "not_started"
  | "bad_request";

export interface HoldSuccess {
  ok: true;
  hand: PublicHand;
  holding: { initial: string | null; country: string } | null;
  streak: number;
  nextAllowedAt: number;
}

export interface HoldFailure {
  ok: false;
  error: HoldErrorCode;
  nextAllowedAt?: number;
  chain?: ChainInfo;
}

export type HoldResult = HoldSuccess | HoldFailure;
