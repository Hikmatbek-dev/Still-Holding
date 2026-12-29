import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { NetworkLimiter, parseLimits, subnetOf } from "../src/worker/network-limiter";
import { HOUR, LAUNCH, MINUTE, scenario, visitor } from "./helpers";

describe("pause", () => {
  it("freezes the deadline and gives back exactly the time that was left", () =>
    scenario(async (chain, clock) => {
      await chain.hold(visitor());
      clock.now += 45 * MINUTE;
      expect(await chain.pause()).toMatchObject({ status: "paused" });
      clock.now += 10 * HOUR;
      await chain.alarm();
      expect((await chain.state()).status).toBe("paused");
      expect(await chain.hold(visitor())).toEqual({ ok: false, error: "paused" });
      const { status, chain: info } = await chain.resume();
      expect(status).toBe("active");
      expect(info!.deadline - clock.now).toBe(15 * MINUTE);
    }));

  it("across the launch does not break Chain #1 on resume", () =>
    scenario(async (chain, clock) => {
      clock.now = LAUNCH - HOUR;
      expect((await chain.pause()).status).toBe("paused");
      clock.now = LAUNCH + 5 * HOUR;
      expect(await chain.resume()).toMatchObject({ status: "active", chain: { startedAt: clock.now } });
    }));
});

it("moves the launch, but only before it", () =>
  scenario(async (chain, clock) => {
    clock.now = LAUNCH - HOUR;
    expect(await chain.setLaunchAt(LAUNCH + HOUR)).toBe(true);
    clock.now = LAUNCH + 1;
    expect((await chain.state()).status).toBe("waiting");
    clock.now = LAUNCH + HOUR;
    expect((await chain.state()).status).toBe("active");
    expect(await chain.setLaunchAt(LAUNCH + 9 * HOUR)).toBe(false);
  }));

it("flags bots: out of the counts, not deleted, other numbers unchanged", () =>
  scenario(async (chain, _clock, ctx) => {
    await chain.hold(visitor({ country: "UZ" }));
    for (let i = 0; i < 3; i++) await chain.hold(visitor({ country: "FR", asn: 64666 }));
    expect(chain.networks().asns).toEqual([{ asn: 64666, hands: 3, devices: 3 }]);
    expect(await chain.flag({ asn: 64666 })).toEqual({ flagged: 3 });
    expect(await chain.flag({ asn: 64666 })).toEqual({ flagged: 0 });
    expect(await chain.state()).toMatchObject({ chain: { handsCount: 1, countriesCount: 1 }, lastHand: { country: "UZ" } });
    expect((await chain.stats()).countries).toEqual([{ country: "UZ", today: 1, total: 1, saves: 0 }]);
    expect(chain.recent()).toHaveLength(1);
    expect(chain.hand(2)).toBeNull();
    expect(ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM hands").one().n).toBe(4);
    expect(await chain.hold(visitor())).toMatchObject({ hand: { position: 5 }, holding: { country: "UZ" } });
  }));

describe("network limits", () => {
  it("limits a subnet, and data centres much earlier", () => {
    const limiter = new NetworkLimiter(parseLimits({ SUBNET_MINUTE_LIMIT: "3", DATACENTER_MINUTE_LIMIT: "2", DATACENTER_ASNS: "16509" }));
    const tries = (n: number, ip: (i: number) => string, asn: number, now = 0) =>
      Array.from({ length: n }, (_, i) => limiter.allow(ip(i), asn, now)).filter(Boolean).length;
    expect(tries(5, (i) => `192.0.2.${i}`, 1)).toBe(3);
    expect(tries(5, (i) => `10.0.${i}.1`, 16509)).toBe(2);
    expect(tries(5, (i) => `192.0.2.${i}`, 1, 60_000)).toBe(3);
  });

  it("groups addresses into networks", () => {
    expect(subnetOf("203.0.113.9")).toBe("203.0.113");
    expect(subnetOf("2001:db8::1")).toBe(subnetOf("2001:0db8:0000:ffff:1:2:3:4"));
    expect(subnetOf("2001:db8:1::1")).not.toBe(subnetOf("2001:db8:2::1"));
  });
});

it("keeps the admin API behind the token", async () => {
  const call = (path: string, token?: string, init: RequestInit = {}) =>
    SELF.fetch(`http://localhost:8787/api/admin/${path}`, { ...init, headers: token ? { authorization: `Bearer ${token}` } : {} } as RequestInit<RequestInitCfProperties>);
  expect((await call("stats")).status).toBe(401);
  expect((await call("stats", "wrong-token-wrong-token-wrong")).status).toBe(401);
  const token = "test-admin-token-0123456789";
  expect((await call("stats", token)).status).toBe(200);
  expect((await call("flag", token, { method: "POST", body: '{"since":"2100-01-01T00:00:00Z"}' })).status).toBe(400);
});

describe("visitors", () => {
  it("counts devices by day and country", () =>
    scenario(async (chain, clock) => {
      chain.visit("UZ");
      clock.now += 3 * 24 * HOUR;
      chain.visit("UZ");
      chain.visit("DE");
      clock.now += 5 * 24 * HOUR;
      expect(chain.visitors().countries).toEqual([
        { country: "UZ", today: 0, week: 1, total: 2 },
        { country: "DE", today: 0, week: 1, total: 1 },
      ]);
    }));

  it("shows them only with the login and password", async () => {
    const post = (path: string, body: unknown, origin?: string) =>
      SELF.fetch(`http://localhost:8787${path}`, { method: "POST", body: JSON.stringify(body), headers: { "x-dev-country": "UZ", ...(origin && { origin }) } });
    const right = { login: "admin", password: "test-password-0123" };
    expect((await post("/api/visit", {})).status).toBe(200);
    for (const wrong of [{}, { ...right, login: "root" }, { ...right, password: "x" }, { ...right, password: null }]) {
      expect((await post("/api/visitors", wrong)).status).toBe(401);
    }
    expect((await post("/api/visitors", right, "https://evil.example")).status).toBe(403);
    const res = await post("/api/visitors", right);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ countries: [{ country: "UZ", today: 1, week: 1, total: 1 }] });
    const page = await (await SELF.fetch("http://localhost:8787/admin")).text();
    expect(page).toContain('content="noindex"');
  });
});
