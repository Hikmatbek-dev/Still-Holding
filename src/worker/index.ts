import type { Env } from "./env";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") return Response.json({ ok: true, environment: env.ENVIRONMENT });
    if (url.pathname === "/") return env.ASSETS.fetch(new URL("/index.html", url));
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
