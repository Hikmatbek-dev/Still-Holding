import { handleApi } from "./api";
import type { Env } from "./env";

export { ChainDO } from "./chain-do";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      const response = await handleApi(request, env, ctx, url.pathname);
      response.headers.set("access-control-allow-origin", `https://${env.DOMAIN}`);
      response.headers.set("vary", "origin");
      return response;
    }
    if (url.pathname === "/") return env.ASSETS.fetch(new URL("/index.html", url));
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
