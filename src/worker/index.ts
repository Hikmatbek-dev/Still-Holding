import { handleAdmin } from "./admin";
import { chainOf, handleApi } from "./api";
import type { Env } from "./env";
import { handleOg } from "./og";
import { renderPage, robots, sitemap } from "./pages";
import { clientOf, isOwnOrigin } from "./request";

export { ChainDO } from "./chain-do";

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com https://static.cloudflareinsights.com",
  "frame-src https://challenges.cloudflare.com",
  "connect-src 'self' https://cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  // Requests that cost something: writes, new sockets and drawing pictures.
  if ((request.method === "POST" || pathname === "/ws" || pathname.startsWith("/og/")) && env.API_LIMITER) {
    const { success } = await env.API_LIMITER.limit({ key: clientOf(request, env).ip });
    if (!success) return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  if (pathname.startsWith("/api/admin/")) return handleAdmin(request, env, pathname);
  if (pathname.startsWith("/api/")) {
    const response = await handleApi(request, env, ctx, pathname);
    response.headers.set("access-control-allow-origin", `https://${env.DOMAIN}`);
    return response;
  }
  if (pathname === "/ws") return isOwnOrigin(request, env) ? chainOf(env).fetch(request) : new Response("Forbidden", { status: 403 });
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  if (pathname === "/sitemap.xml") return sitemap(env);
  if (pathname === "/robots.txt") return robots(env);
  if (pathname.startsWith("/og/")) return handleOg(env, ctx, pathname);
  const page = await renderPage(request, env, ctx, url);
  page.headers.set("content-security-policy", `${CSP}; frame-ancestors ${pathname === "/embed" ? "*" : "'none'"}`);
  return page;
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const response = await route(request, env, ctx);
    if (response.status === 101) return response;
    response.headers.set("x-content-type-options", "nosniff");
    response.headers.set("referrer-policy", "strict-origin-when-cross-origin");
    return response;
  },
} satisfies ExportedHandler<Env>;
