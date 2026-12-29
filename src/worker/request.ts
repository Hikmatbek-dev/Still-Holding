import type { Env } from "./env";

export interface Client {
  ip: string;
  country: string;
  asn: number | null;
}

/** Only local development and a load test of staging may fake where they come from, with x-dev-* headers. */
const mayPretend = (request: Request, env: Env) =>
  env.ENVIRONMENT === "dev" ||
  (env.ENVIRONMENT === "staging" && Boolean(env.LOAD_TEST_KEY) && request.headers.get("x-load-test") === env.LOAD_TEST_KEY);

/** Where the request comes from. */
export function clientOf(request: Request, env: Env): Client {
  const cf = request.cf as Partial<IncomingRequestCfProperties> | undefined;
  const dev = mayPretend(request, env) ? request.headers : new Headers();
  const country = dev.get("x-dev-country") ?? cf?.country ?? "XX";
  return {
    ip: dev.get("x-dev-ip") ?? request.headers.get("cf-connecting-ip") ?? "0.0.0.0",
    // "T1" is Tor: a real hand, but not a country.
    country: /^[A-Z]{2}$/.test(country) ? country : "XX",
    asn: Number(dev.get("x-dev-asn") ?? cf?.asn) || null,
  };
}

/** Browsers send Origin with every POST; only our own pages may write. */
export function isOwnOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  return origin === `https://${env.DOMAIN}` || origin === new URL(request.url).origin;
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > 8192) return null;
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const parseDeviceId = (value: unknown) => (typeof value === "string" && UUID.test(value) ? value : null);

export function parseHandId(value: unknown): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
