import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChainDO } from "../src/worker/chain-do";
import { encrypt, fromBase64Url, isPushEndpoint, toBase64Url, vapidHeader } from "../src/worker/webpush";
import { HOUR, MINUTE, scenario, visitor } from "./helpers";

// The example of RFC 8291, section 5.
const keys = {
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};
const server = {
  publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
};

it("encrypts exactly like the example in RFC 8291", async () => {
  const body = await encrypt(keys, new TextEncoder().encode("When I grow up, I want to be a watermelon"), { ...server, salt: "DGv6ra1nlYgDCS1FRnbzlw" });
  expect(toBase64Url(body)).toBe(
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

it("signs VAPID tokens that the public key verifies", async () => {
  const header = await vapidHeader({ ...server, subject: "https://example.com" }, "https://fcm.googleapis.com/x/1", 0);
  const [, token, signature] = header.match(/^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=/)!;
  const key = await crypto.subtle.importKey("raw", fromBase64Url(server.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromBase64Url(signature!), new TextEncoder().encode(token))).toBe(true);
  expect(JSON.parse(new TextDecoder().decode(fromBase64Url(token!.split(".")[1]!)))).toMatchObject({ aud: "https://fcm.googleapis.com" });
});

it("accepts only real push services as endpoints", () => {
  expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
  for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://fcm.googleapis.com.evil.io/x", "https://fcm.googleapis.com:8443/x", 5]) {
    expect(isPushEndpoint(bad)).toBe(false);
  }
});

describe("reminders", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Turns push and the webhook on, and records what is sent where. */
  function setup(chain: ChainDO, status = 201) {
    const inner = chain as unknown as { env: Record<string, unknown> };
    inner.env = {
      ...inner.env, VAPID_PUBLIC_KEY: server.publicKey, VAPID_PRIVATE_KEY: server.privateKey, TELEGRAM_WEBHOOK_URL: "https://hook.example/x",
    };
    const pushed: string[] = [];
    const hooks: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.startsWith("https://hook.example")) hooks.push(JSON.parse(init.body as string));
      else pushed.push(url.split("/").at(-1)!);
      return new Response(null, { status: url.startsWith("https://hook") ? 200 : status });
    });
    const subscribe = (deviceId: string, name: string, kind: "launch" | "danger" = "danger") =>
      chain.subscribe({ deviceId, endpoint: `https://fcm.googleapis.com/${name}`, keys, lang: "uz", kind });
    /** Runs the alarm until every queued push is out. */
    const drain = async () => {
      do await chain.alarm();
      while (chain.store.hasPushJobs());
      return pushed.splice(0).sort();
    };
    return { subscribe, drain, hooks };
  }

  it("tells launch subscribers when Chain #1 starts", () =>
    scenario(async (chain, clock) => {
      const { subscribe, drain } = setup(chain);
      clock.now -= HOUR;
      await subscribe(visitor().deviceId, "a", "launch");
      await subscribe(visitor().deviceId, "b", "danger");
      expect(await drain()).toEqual([]);
      clock.now += HOUR;
      expect(await drain()).toEqual(["a"]);
    }));

  it("warns 10 minutes before the deadline: once a day, and only people who can join", () =>
    scenario(async (chain, clock) => {
      const { subscribe, drain } = setup(chain);
      const holder = visitor();
      await subscribe(holder.deviceId, "cooling-down");
      await subscribe(visitor().deviceId, "free");
      await chain.hold(holder);
      await drain();
      clock.now += 50 * MINUTE - 1;
      expect(await drain()).toEqual([]);
      clock.now += 1;
      expect(await drain()).toEqual(["free"]);
      expect(await drain()).toEqual([]);
      await chain.hold(visitor());
      clock.now += 50 * MINUTE;
      expect(await drain()).toEqual([]); // in danger again, but already warned today
    }));

  it("stops warning as soon as somebody saves the chain", () =>
    scenario(async (chain, clock) => {
      const { subscribe, drain } = setup(chain);
      await chain.hold(visitor());
      await drain();
      await subscribe(visitor().deviceId, "late");
      clock.now += 55 * MINUTE;
      chain.store.settle(clock.now);
      expect(chain.store.hasPushJobs()).toBe(true);
      await chain.hold(visitor());
      expect(await drain()).toEqual([]);
    }));

  it("tells about a break only those who held that chain, and tells the channel", () =>
    scenario(async (chain, clock) => {
      const { subscribe, drain, hooks } = setup(chain);
      const holder = visitor({ country: "PE" });
      await subscribe(holder.deviceId, "holder");
      await chain.hold(holder);
      await drain();
      clock.now += HOUR + 1;
      await chain.state();
      await subscribe(visitor().deviceId, "stranger");
      expect(await drain()).toEqual(["holder"]);
      expect(hooks).toMatchObject([{ event: "broken", chain: 1, hands: 1, lastCountry: "PE" }]);
    }));

  it("deletes a subscription the push service no longer knows, and one its owner cancels", () =>
    scenario(async (chain, clock, ctx) => {
      const { subscribe, drain } = setup(chain, 410);
      const count = () => ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM push_subs").one().n;
      await subscribe(visitor().deviceId, "gone");
      await chain.hold(visitor());
      clock.now += 50 * MINUTE;
      await drain();
      expect(count()).toBe(0);
      await subscribe(visitor().deviceId, "cancelled");
      chain.unsubscribe("https://fcm.googleapis.com/cancelled");
      expect(count()).toBe(0);
    }));

  it("announces a new record once", () =>
    scenario(async (chain, clock) => {
      const { drain, hooks } = setup(chain);
      await chain.hold(visitor());
      clock.now += HOUR + 1;
      await chain.hold(visitor({ start: true }));
      for (let i = 0; i < 3; i++) {
        clock.now += 40 * MINUTE;
        await chain.hold(visitor());
      }
      await drain();
      expect(hooks.filter((h) => h.event === "record")).toMatchObject([{ chain: 2, durationMs: 80 * MINUTE }]);
    }));
});

describe("invitations", () => {
  it("counts new people who came by a link, once, and never yourself", () =>
    scenario(async (chain, clock) => {
      const host = visitor();
      const first = await chain.hold(host);
      if (!first.ok) throw new Error();
      const guest = visitor({ fromHandId: first.hand.id });
      await chain.hold(guest);
      expect(await chain.device(host.deviceId)).toMatchObject({ invited: 1, streak: 1 });
      for (let t = 0; t < 21 * 60; t += 50) {
        clock.now += 50 * MINUTE;
        await chain.hold(visitor());
      }
      await chain.hold(guest);
      await chain.hold({ ...host, fromHandId: first.hand.id });
      expect(await chain.device(host.deviceId)).toMatchObject({ invited: 1, streak: 2 });
    }));
});
