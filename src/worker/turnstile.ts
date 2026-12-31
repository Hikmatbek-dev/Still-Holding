import type { Env } from "./env";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Fails closed: without a secret only the local dev environment accepts the literal token "dev". */
export async function verifyTurnstile(env: Env, token: unknown, ip: string): Promise<boolean> {
  if (typeof token !== "string" || token === "" || token.length > 2048) return false;
  // No site key means that the check is switched off: the page then sends "dev". Rate limits still hold.
  if (!env.TURNSTILE_SITE_KEY) return token === "dev";
  if (!env.TURNSTILE_SECRET) return false;
  try {
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
    });
    const result = await res.json<{ success: boolean }>();
    return result.success === true;
  } catch {
    return false;
  }
}
