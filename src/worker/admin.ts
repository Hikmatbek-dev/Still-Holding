import { chainOf, json } from "./api";
import type { Env } from "./env";
import { readJson } from "./request";
import type { FlagFilter } from "./store";

/** Compares without telling, by the time it takes, how much was right. */
export async function isSame(given: unknown, secret: string | undefined, minLength: number): Promise<boolean> {
  if (!secret || secret.length < minLength || typeof given !== "string") return false;
  const digest = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const [a, b] = await Promise.all([digest(given), digest(secret)]);
  // Missing from the DOM types, which the UI needs in the same project.
  return (crypto.subtle as unknown as { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean }).timingSafeEqual(a, b);
}

const isAdmin = (request: Request, env: Env) =>
  isSame(request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1], env.ADMIN_TOKEN, 24);

const isTime = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));

function parseFilter(body: Record<string, unknown> | null): FlagFilter | null {
  if (!body) return null;
  const { handIds, asn, ipHash, since, until } = body;
  const filter: FlagFilter = {};
  if (Array.isArray(handIds) && handIds.length > 0 && handIds.length <= 1000 && handIds.every(Number.isSafeInteger)) filter.handIds = handIds as number[];
  if (Number.isSafeInteger(asn)) filter.asn = asn as number;
  if (typeof ipHash === "string" && /^[0-9a-f]{64}$/.test(ipHash)) filter.ipHash = ipHash;
  // A time range alone would flag innocent people, so it only narrows the other filters.
  if (Object.keys(filter).length === 0) return null;
  if (isTime(since)) filter.since = Date.parse(since);
  if (isTime(until)) filter.until = Date.parse(until);
  return filter;
}

/** Owner's controls. See DEPLOY.md for examples. */
export async function handleAdmin(request: Request, env: Env, path: string): Promise<Response> {
  if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
  const chain = chainOf(env);
  switch (`${request.method} ${path}`) {
    case "GET /api/admin/stats":
      return json(await chain.adminStats());
    case "GET /api/admin/networks":
      return json(await chain.networks());
    case "POST /api/admin/pause":
      return json(await chain.pause());
    case "POST /api/admin/resume":
      return json(await chain.resume());
    case "POST /api/admin/launch": {
      const at = (await readJson(request))?.at;
      if (!isTime(at)) return json({ error: "bad_request", hint: '{"at":"2026-12-31T10:00:00Z"}' }, 400);
      return (await chain.setLaunchAt(Date.parse(at))) ? json({ ok: true }) : json({ error: "already_started" }, 409);
    }
    case "POST /api/admin/flag": {
      const filter = parseFilter(await readJson(request));
      return filter ? json(await chain.flag(filter)) : json({ error: "bad_request", hint: "handIds, asn or ipHash is required" }, 400);
    }
  }
  return json({ error: "not_found" }, 404);
}
