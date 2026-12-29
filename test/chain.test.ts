import { describe, expect, it } from "vitest";
import type { HoldSuccess } from "../src/shared/types";
import { HOUR, LAUNCH, MINUTE, scenario, visitor } from "./helpers";

const joined = (result: unknown) => {
  expect(result).toMatchObject({ ok: true });
  return result as HoldSuccess;
};

describe("launch", () => {
  it("waits, then starts Chain #1 exactly at LAUNCH_AT", () =>
    scenario(async (chain, clock) => {
      clock.now = LAUNCH - 1;
      expect(await chain.state()).toMatchObject({ status: "waiting", chain: null, launchAt: LAUNCH });
      expect(await chain.hold(visitor())).toEqual({ ok: false, error: "not_started" });
      clock.now = LAUNCH + 5_000;
      expect((await chain.state()).chain).toMatchObject({ number: 1, startedAt: LAUNCH, deadline: LAUNCH + HOUR });
      expect(joined(await chain.hold(visitor())).hand).toMatchObject({ position: 1, isFirst: true });
    }));
});

describe("deadline", () => {
  it("moves 60 minutes past every new hand", () =>
    scenario(async (chain, clock) => {
      clock.now += 40 * MINUTE;
      await chain.hold(visitor());
      expect((await chain.state()).chain?.deadline).toBe(clock.now + HOUR);
    }));

  it("accepts a hand at the deadline and refuses it 1 ms later", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      clock.now += HOUR;
      joined(await chain.hold(visitor()));
      const deadline = clock.now + HOUR;
      clock.now = deadline + 1;
      expect(await chain.hold(visitor())).toMatchObject({
        ok: false, error: "chain_broken", chain: { number: 1, brokenAt: deadline, handsCount: 2 },
      });
    }));

  it("records the deadline as the break time even when the alarm is late", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      const deadline = clock.now + HOUR;
      clock.now = deadline + 17 * MINUTE;
      await chain.alarm();
      expect(chain.store.state(clock.now).chain).toMatchObject({ status: "broken", brokenAt: deadline });
    }));

  it("records the break on any request when the alarm never came", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      const deadline = clock.now + HOUR;
      clock.now = deadline + 3 * HOUR;
      expect(await chain.state()).toMatchObject({ status: "broken", chain: { brokenAt: deadline } });
    }));

  it("does nothing when an alarm set for an old deadline fires, and sets the next one", () =>
    scenario(async (chain, clock, ctx) => {
      await chain.hold(visitor());
      clock.now += 50 * MINUTE;
      await chain.hold(visitor());
      const deadline = clock.now + HOUR;
      clock.now += 10 * MINUTE + 1;
      await ctx.storage.deleteAlarm();
      await chain.alarm();
      expect((await chain.state()).status).toBe("active");
      expect(await ctx.storage.getAlarm()).toBeLessThanOrEqual(deadline + 1);
    }));
});

describe("new chain", () => {
  it("starts only on request, with the first-hand badge and nobody to hold", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      clock.now += HOUR + 1;
      const person = visitor();
      expect(await chain.hold(person)).toMatchObject({ error: "chain_broken" });
      const result = joined(await chain.hold({ ...person, start: true }));
      expect(result.hand).toMatchObject({ chain: 2, position: 1, isFirst: true, isSaver: false });
      expect(result.holding).toBeNull();
      // Somebody who pressed "start" a moment later simply joins.
      expect(joined(await chain.hold(visitor({ start: true }))).hand).toMatchObject({ chain: 2, position: 2, isFirst: false });
    }));

  it("keeps the longest chain as the record", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      clock.now += 30 * MINUTE;
      await chain.hold(visitor());
      clock.now += HOUR + 1;
      await chain.hold(visitor({ start: true }));
      clock.now += HOUR + 1;
      expect((await chain.state()).record).toEqual({ number: 1, durationMs: 90 * MINUTE, handsCount: 2 });
    }));
});

describe("badges and counts", () => {
  it("gives the saver badge only below 5 minutes", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      clock.now += 55 * MINUTE;
      expect(joined(await chain.hold(visitor())).hand.isSaver).toBe(false);
      clock.now += 55 * MINUTE + 1;
      expect(joined(await chain.hold(visitor())).hand.isSaver).toBe(true);
    }));

  it("says whose hand you hold and counts countries once, unknown ones never", () =>
    scenario(async (chain) => {
      await chain.hold(visitor({ country: "JP", initial: "K" }));
      expect(joined(await chain.hold(visitor({ country: "BR" }))).holding).toEqual({ initial: "K", country: "JP" });
      await chain.hold(visitor({ country: "JP" }));
      await chain.hold(visitor({ country: "XX" }));
      expect((await chain.state()).chain).toMatchObject({ handsCount: 4, countriesCount: 2 });
    }));
});

describe("concurrency", () => {
  it("numbers 100 simultaneous hands without gaps or repeats", () =>
    scenario(async (chain) => {
      const results = await Promise.all(Array.from({ length: 100 }, () => chain.hold(visitor())));
      const positions = results.map((r) => joined(r).hand.position).sort((a, b) => a - b);
      expect(positions).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
      expect((await chain.state()).chain?.handsCount).toBe(100);
    }));

  it("lets one device in once, however many requests it sends at the same time", () =>
    scenario(async (chain) => {
      const person = visitor();
      const results = await Promise.all(Array.from({ length: 20 }, () => chain.hold(person)));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
    }));

  it("starts a single new chain when many people press at once", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      clock.now += HOUR + 1;
      const results = await Promise.all(Array.from({ length: 10 }, () => chain.hold(visitor({ start: true }))));
      expect(results.filter((r) => joined(r).hand.isFirst)).toHaveLength(1);
      expect((await chain.state()).chain).toMatchObject({ number: 2, handsCount: 10 });
    }));
});

describe("limits", () => {
  /** Keeps the chain alive while time passes. */
  const pass = async (chain: Parameters<Parameters<typeof scenario>[0]>[0], clock: { now: number }, ms: number) => {
    const end = clock.now + ms;
    while (end - clock.now > 50 * MINUTE) {
      clock.now += 50 * MINUTE;
      await chain.hold(visitor());
    }
    clock.now = end;
  };

  it("lets a device back after 20 hours and counts days in a row", () =>
    scenario(async (chain, clock) => {
      const person = visitor();
      const first = joined(await chain.hold(person));
      expect(first.nextAllowedAt).toBe(clock.now + 20 * HOUR);
      await pass(chain, clock, 20 * HOUR - 1);
      expect(await chain.hold(person)).toEqual({ ok: false, error: "too_soon", nextAllowedAt: first.nextAllowedAt });
      clock.now += 1;
      expect(joined(await chain.hold(person)).streak).toBe(2);
      await pass(chain, clock, 49 * HOUR);
      expect(joined(await chain.hold(person)).streak).toBe(1);
    }));

  it("allows 50 hands per IP in 24 hours, across midnight too", () =>
    scenario(async (chain, clock) => {
      await pass(chain, clock, 23 * HOUR);
      const ip = "203.0.113.7";
      for (let i = 0; i < 50; i++) {
        if (i === 25) clock.now += MINUTE; // stay below the limit per minute
        joined(await chain.hold(visitor({ ip })));
      }
      expect(await chain.hold(visitor({ ip }))).toEqual({ ok: false, error: "rate_limited" });
      await pass(chain, clock, 23 * HOUR);
      expect(await chain.hold(visitor({ ip }))).toMatchObject({ error: "rate_limited" });
      await chain.hold(visitor());
      await pass(chain, clock, HOUR);
      joined(await chain.hold(visitor({ ip })));
    }));
});

describe("privacy", () => {
  it("never stores a raw IP or device id, and forgets IP hashes within 48 hours", () =>
    scenario(async (chain, clock, ctx) => {
      const person = visitor({ ip: "198.51.100.23", asn: 64500 });
      await chain.hold(person);
      const row = ctx.storage.sql.exec("SELECT * FROM hands").one();
      expect(row.ip_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(row)).not.toContain(person.ip);
      expect(JSON.stringify(row)).not.toContain(person.deviceId);
      clock.now += 48 * HOUR;
      chain.store.cleanup(clock.now);
      expect(ctx.storage.sql.exec("SELECT ip_hash, asn FROM hands").one()).toEqual({ ip_hash: null, asn: null });
      expect(ctx.storage.sql.exec("SELECT * FROM salts").toArray()).toEqual([]);
    }));
});
