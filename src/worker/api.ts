import { parseInitial } from "../shared/rules";
import type { DeviceInfo, HoldErrorCode, HoldResult, PublicHand, PublicState, RecentHand, Stats } from "../shared/types";
import { isSame } from "./admin";
import type { Env } from "./env";
import { clientOf, isOwnOrigin, parseDeviceId, parseHandId, readJson } from "./request";
import { isPushEndpoint, parseKeys } from "./webpush";
import { hasLanguage } from "./push-text";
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
export const edgeCache = () => (caches as unknown as { default: Cache }).default;

const memo = new Map<string, { at: number; data: unknown }>();

/**
 * Data shared for a few seconds inside the isolate and the data centre, so
 * that readers never put load on the Durable Object.
 */
async function shared<T>(env: Env, ctx: ExecutionContext, name: string, seconds: number, load: () => Promise<T>): Promise<T> {
  if (env.ENVIRONMENT === "dev") return load();
  const known = memo.get(name);
  if (known && Date.now() - known.at < seconds * 1000) return known.data as T;
  const key = `https://${env.DOMAIN}/__cache/${name}`;
  const hit = await edgeCache().match(key);
  const data = hit ? await hit.json<T>() : await load();
  if (!hit) ctx.waitUntil(edgeCache().put(key, json(data, 200, `public, s-maxage=${seconds}`)));
  memo.set(name, { at: Date.now(), data });
  return data;
}

export const getState = (env: Env, ctx: ExecutionContext) =>
  shared(env, ctx, "state", 2, () => chainOf(env).state() as Promise<PublicState>);

export const getRecent = (env: Env, ctx: ExecutionContext) =>
  shared(env, ctx, "recent", 10, () => chainOf(env).recent() as Promise<RecentHand[]>);

const STATS_SECONDS = 60;

/** Statistics go through KV, so the whole world computes them about once a minute. */
export const getStats = (env: Env, ctx: ExecutionContext) =>
  shared(env, ctx, "stats", 30, async () => {
    const cached = env.ENVIRONMENT === "dev" ? null : await env.STATS.get<Stats>("stats", "json");
    if (cached) return cached;
    const stats = (await chainOf(env).stats()) as Stats;
    ctx.waitUntil(env.STATS.put("stats", JSON.stringify(stats), { expirationTtl: STATS_SECONDS }));
    return stats;
  });

export const getHand = async (env: Env, id: number) => (await chainOf(env).hand(id)) as PublicHand | null;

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
  if (result.ok) memo.delete("state");
  return json(result, result.ok ? 200 : ERROR_STATUS[result.error]);
}

async function subscribe(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const deviceId = parseDeviceId(body?.deviceId);
  const keys = parseKeys(body?.keys);
  const kind = body?.kind;
  if (!body || !deviceId || !keys || !isPushEndpoint(body.endpoint) || (kind !== "launch" && kind !== "danger")) return fail("bad_request");
  const lang = typeof body.lang === "string" && hasLanguage(body.lang) ? body.lang : "en";
  await chainOf(env).subscribe({ deviceId, endpoint: body.endpoint, keys, lang, kind });
  return json({ ok: true });
}

async function unsubscribe(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!isPushEndpoint(body?.endpoint)) return fail("bad_request");
  await chainOf(env).unsubscribe(body!.endpoint as string);
  return json({ ok: true });
}

/** POST, so that the device id never ends up in a URL or a log. */
async function me(request: Request, env: Env): Promise<Response> {
  const deviceId = parseDeviceId((await readJson(request))?.deviceId);
  return deviceId ? json((await chainOf(env).device(deviceId)) as DeviceInfo) : fail("bad_request");
}

async function visitors(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const known = (await isSame(body?.password, env.ADMIN_PASSWORD, 16)) && body?.login === "admin";
  return known ? json(await chainOf(env).visitors()) : json({ error: "unauthorized" }, 401);
}

async function visit(request: Request, env: Env): Promise<Response> {
  await chainOf(env).visit(clientOf(request, env).country);
  return json({ ok: true });
}

export async function handleApi(request: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  if (request.method === "GET") {
    if (path === "/api/health") return json({ ok: true, environment: env.ENVIRONMENT });
    if (path === "/api/state") return json(await getState(env, ctx), 200, "public, max-age=2");
    if (path === "/api/recent") return json(await getRecent(env, ctx), 200, "public, max-age=10");
    if (path === "/api/stats") return json(await getStats(env, ctx), 200, "public, max-age=30");
    if (path === "/api/chains") return json((await getStats(env, ctx)).chains, 200, "public, max-age=30");
    if (path === "/api/countries") return json((await getStats(env, ctx)).countries, 200, "public, max-age=30");
    const handId = path.match(/^\/api\/hand\/(\d+)$/)?.[1];
    if (handId) {
      const id = parseHandId(handId);
      const hand = id && (await getHand(env, id));
      return hand ? json(hand, 200, "public, max-age=300") : json({ error: "not_found" }, 404);
    }
  }
  if (request.method === "POST") {
    if (!isOwnOrigin(request, env)) return json({ error: "forbidden" }, 403);
    if (path === "/api/hold") return hold(request, env);
    if (path === "/api/me") return me(request, env);
    if (path === "/api/visit") return visit(request, env);
    if (path === "/api/visitors") return visitors(request, env);
    if (path === "/api/push/subscribe") return subscribe(request, env);
    if (path === "/api/push/unsubscribe") return unsubscribe(request, env);
  }
  return json({ error: "not_found" }, 404);
}
