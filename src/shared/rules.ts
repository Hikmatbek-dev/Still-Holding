/** The rules of the chain as pure functions: no clock, no database. */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export interface Rules {
  windowMs: number;
  dangerMs: number;
  saverMs: number;
  cooldownMs: number;
  /** Generous, because mobile operators put thousands of people behind one address. */
  ipDailyLimit: number;
}

export function makeRules(opts: { windowMinutes?: number; cooldownHours?: number; ipDailyLimit?: number } = {}): Rules {
  const windowMs = (opts.windowMinutes ?? 60) * MINUTE;
  return {
    windowMs,
    // 10 and 5 minutes of a 60 minute window; they shrink with it on a sped-up staging.
    dangerMs: windowMs / 6,
    saverMs: windowMs / 12,
    cooldownMs: (opts.cooldownHours ?? 20) * HOUR,
    ipDailyLimit: opts.ipDailyLimit ?? 50,
  };
}

/** A hand at exactly the deadline still counts; one millisecond later does not. */
export const isPastDeadline = (now: number, deadline: number) => now > deadline;

export const isSave = (now: number, deadline: number, rules: Rules) =>
  !isPastDeadline(now, deadline) && deadline - now < rules.saverMs;

export const nextAllowedAt = (lastHoldAt: number, rules: Rules) => lastHoldAt + rules.cooldownMs;

/** Days in a row: the streak survives as long as two hands are at most 48 hours apart. */
export function nextStreak(streak: number, lastHoldAt: number | null, now: number): number {
  return lastHoldAt !== null && now - lastHoldAt <= 48 * HOUR ? streak + 1 : 1;
}

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** One Latin or Cyrillic letter, nothing else, so there is nothing to moderate. */
export function parseInitial(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^(?=\p{L})[A-Za-z\u0400-\u04FF]$/u.test(value)) return undefined;
  return value.toUpperCase();
}
