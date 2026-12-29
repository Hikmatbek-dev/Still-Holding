import { env, runInDurableObject } from "cloudflare:test";
import type { ChainDO, HoldInput } from "../src/worker/chain-do";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const LAUNCH = Date.parse("2100-01-01T00:00:00Z");

let counter = 0;
export const newDevice = () => crypto.randomUUID();

/** A visitor nobody has seen before, from an IP nobody has used before. */
export const visitor = (over: Partial<HoldInput> = {}): HoldInput => ({
  deviceId: newDevice(),
  ip: `10.${(++counter >> 16) & 255}.${(counter >> 8) & 255}.${counter & 255}`,
  asn: null,
  country: "UZ",
  initial: null,
  fromHandId: null,
  start: false,
  ...over,
});

/** Runs a scenario inside a fresh ChainDO with a clock the test controls. */
export function scenario(run: (chain: ChainDO, clock: { now: number }, ctx: DurableObjectState) => Promise<void>, name = crypto.randomUUID()) {
  const stub = env.CHAIN.get(env.CHAIN.idFromName(name));
  return runInDurableObject(stub, async (chain: ChainDO, ctx) => {
    const clock = { now: LAUNCH };
    chain.clock = () => clock.now;
    await run(chain, clock, ctx);
  });
}
