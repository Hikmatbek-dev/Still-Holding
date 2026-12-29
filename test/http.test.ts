import { env, runInDurableObject, SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import type { ChainDO } from "../src/worker/chain-do";
import { LAUNCH, newDevice } from "./helpers";

const url = (path: string) => `http://localhost:8787${path}`;
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  SELF.fetch(url(path), { method: "POST", body: JSON.stringify(body), headers: { "x-dev-country": "UZ", ...headers } });

const launch = () =>
  runInDurableObject(env.CHAIN.get(env.CHAIN.idFromName("chain")), (chain: ChainDO) => {
    chain.clock = () => LAUNCH;
  });

it("serves the page", async () => {
  const res = await SELF.fetch(url("/"));
  expect(res.status).toBe(200);
  expect(await res.text()).toContain('id="app"');
});

it("joins through the API and shows the hand", async () => {
  await launch();
  const res = await post("/api/hold", { turnstileToken: "dev", deviceId: newDevice(), initial: "k" }, { "x-dev-ip": "192.0.2.1" });
  expect(res.status).toBe(200);
  const { hand } = await res.json<{ hand: { id: number } }>();
  expect(await (await SELF.fetch(url(`/api/hand/${hand.id}`))).json()).toMatchObject({ initial: "K", country: "UZ", chain: 1 });
  expect(await (await SELF.fetch(url("/api/state"))).json()).toMatchObject({ status: "active", lastHand: { id: hand.id } });
});

it("refuses a missing bot check, bad input and other sites", async () => {
  await launch();
  const good = { turnstileToken: "dev", deviceId: newDevice() };
  expect((await post("/api/hold", { ...good, turnstileToken: "x" })).status).toBe(403);
  expect((await post("/api/hold", { ...good, deviceId: "me" })).status).toBe(400);
  expect((await post("/api/hold", { ...good, initial: "Bob" })).status).toBe(400);
  expect((await post("/api/hold", good, { origin: "https://evil.example" })).status).toBe(403);
});
