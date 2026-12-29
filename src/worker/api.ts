import { parseInitial } from "../shared/rules";
import type { HoldErrorCode, HoldResult, PublicState } from "../shared/types";
import type { Env } from "./env";
import { clientOf, isOwnOrigin, parseDeviceId, parseHandId, readJson } from "./request";
import { verifyTurnstile } from "./turnstile";

const ERROR_STATUS: Record<HoldErrorCode, number> = {
  bad_request: 400,
  bot_check_failed: 403,
  chain_broken: 409,
  not_started: 409,
  paused: 409,
  too_soon: 429,
  rate_limited: 429,
};

export const chainOf = (env: Env) => env.CHAIN.get(env.CHAIN.idFromName("chain"));

export function json(data: unknown, status = 200, cacheControl = "no-store"): Response {
  return Response.json(data, { status, headers: { "cache-control": cacheControl } });
}

const fail = (error: HoldErrorCode) => json({ ok: false, error }, ERROR_STATUS[error]);

// The DOM types, needed by the UI, hide the Workers-only default cache.
const edgeCache = () => (caches as unknown as { default: Cache }).default;

const STATE_TTL = 2_000;
let memo: { at: number; state: PublicState } | null = null;

/**
 * The live state, shared for two seconds inside the isolate and the data
 * centre, so that readers never put load on the Durable Object.
 */
export async function getState(env: Env, ctx: ExecutionContext): Promise<PublicState> {
  const load = () => chainOf(env).state() as Promise<PublicState>;
  if (env.ENVIRONMENT === "dev") return load();
  if (memo && Date.now() - memo.at < STATE_TTL) return memo.state;
  const key = `https://${env.DOMAIN}/__cache/state`;
  const hit = await edgeCache().match(key);
  const state = hit ? await hit.json<PublicState>() : await load();
  if (!hit) ctx.waitUntil(edgeCache().put(key, json(state, 200, `public, s-maxage=${STATE_TTL / 1000}`)));
  memo = { at: Date.now(), state };
  return state;
}

async function hold(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const deviceId = parseDeviceId(body?.deviceId);
  const initial = parseInitial(body?.initial);
  if (!body || !deviceId || initial === undefined) return fail("bad_request");
  const client = clientOf(request, env);
  if (!(await verifyTurnstile(env, body.turnstileToken, client.ip))) return fail("bot_check_failed");
  const result = (await chainOf(env).hold({
    ...client,
    deviceId,
    initial,
    fromHandId: parseHandId(body.from),
    start: body.start === true,
  })) as HoldResult;
  if (result.ok) memo = null;
  return json(result, result.ok ? 200 : ERROR_STATUS[result.error]);
}

export async function handleApi(request: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  if (request.method === "GET") {
    if (path === "/api/health") return json({ ok: true, environment: env.ENVIRONMENT });
    if (path === "/api/state") return json(await getState(env, ctx), 200, "public, max-age=2");
    const handId = path.match(/^\/api\/hand\/(\d+)$/)?.[1];
    if (handId) {
      const id = parseHandId(handId);
      const hand = id && (await chainOf(env).hand(id));
      return hand ? json(hand, 200, "public, max-age=300") : json({ error: "not_found" }, 404);
    }
  }
  if (request.method === "POST") {
    if (!isOwnOrigin(request, env)) return json({ error: "forbidden" }, 403);
    if (path === "/api/hold") return hold(request, env);
  }
  return json({ error: "not_found" }, 404);
}
