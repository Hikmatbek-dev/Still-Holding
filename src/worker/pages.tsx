import { renderToString } from "preact-render-to-string";
import type { Boot, Page } from "../shared/boot";
import { makeI18n, type I18n, type Messages } from "../shared/i18n";
import { locales, regions } from "../shared/locales.gen";
import { App } from "../web/components/App";
import { getHand, getRecent, getState, getStats } from "./api";
import type { Env } from "./env";
import { parseHandId } from "./request";

// Plural forms differ between languages; test/locales.test.ts checks everything else.
const all = locales as unknown as Record<string, Messages>;
const languages = Object.entries(all).map(([code, m]) => ({ code, name: m.lang.name }));

const ROUTES: Record<string, Page> = {
  "/": "home", "/chains": "chains", "/countries": "countries", "/about": "about", "/privacy": "privacy",
};
/** Reachable, but not part of the sitemap. */
const HIDDEN_ROUTES: Record<string, Page> = { "/embed": "embed", "/admin": "admin" };

/** ?lang=, then the visitor's earlier choice, then the browser's languages, then English. */
export function pickLanguage(request: Request, url: URL): string {
  const chosen = url.searchParams.get("lang") ?? request.headers.get("cookie")?.match(/(?:^|; )lang=(\w+)/)?.[1];
  if (chosen && Object.hasOwn(all, chosen)) return chosen;
  const accepted = (request.headers.get("accept-language") ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", q] = part.trim().split(";q=");
      return { code: tag.toLowerCase().split("-")[0]!, q: q === undefined ? 1 : Number(q) };
    })
    .sort((a, b) => b.q - a.q);
  return accepted.find(({ code }) => Object.hasOwn(all, code))?.code ?? "en";
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function titleOf(boot: Boot, t: I18n): string {
  const { meta } = t.m;
  if (boot.page === "home" || boot.page === "embed") return meta.title;
  if (boot.page === "hand") return t.fill(meta.hand, { position: t.n(boot.hand!.position), chain: boot.hand!.chain }) + " · Still Holding";
  if (boot.page === "admin") return `${t.m.admin.title} · Still Holding`;
  return `${meta[boot.page]} · Still Holding`;
}

/** JSON that cannot close the script element around it. */
const toScript = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/** Facts for search engines. Only what the page itself says too. */
function structuredData(boot: Boot, t: I18n, url: string, image: string): object[] {
  const { meta, about } = t.m;
  if (boot.page === "about") {
    return [{
      "@type": "FAQPage", url, inLanguage: boot.lang,
      mainEntity: about.questions.items.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    }];
  }
  if (boot.page !== "home") return [];
  const site = { "@type": "WebSite", name: "Still Holding", url, description: meta.description, inLanguage: boot.languages.map(({ code }) => code) };
  if (boot.state?.status !== "waiting") return [site];
  return [site, {
    "@type": "Event", name: meta.title, description: meta.description, image, url,
    startDate: new Date(boot.state.launchAt).toISOString(),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    location: { "@type": "VirtualLocation", url },
    isAccessibleForFree: true,
  }];
}

function headOf(boot: Boot, t: I18n, url: URL): string {
  const base = `https://${boot.domain}${boot.path}`;
  const title = escapeHtml(titleOf(boot, t));
  const { descriptions } = t.m.meta;
  const description = escapeHtml(boot.page in descriptions ? descriptions[boot.page as keyof typeof descriptions] : t.m.meta.description);
  // The bare address picks a language by itself, so it is the x-default.
  const canonical = url.searchParams.has("lang") ? `${base}?lang=${boot.lang}` : base;
  // A shared invitation shows the hand of the person who sent it.
  const sharedHand = boot.hand?.id ?? parseHandId(url.searchParams.get("from"));
  const image = `https://${boot.domain}/og/${sharedHand ? `h/${sharedHand}` : "live"}.png`;
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    ...(boot.page === "notFound" || boot.page === "embed" || boot.page === "admin"
      ? [`<meta name="robots" content="noindex">`]
      : [
          `<link rel="canonical" href="${canonical}">`,
          `<link rel="alternate" hreflang="x-default" href="${base}">`,
          ...languages.map(({ code }) => `<link rel="alternate" hreflang="${code}" href="${base}?lang=${code}">`),
        ]),
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Still Holding">`,
    `<meta property="og:locale" content="${t.m.lang.og}">`,
    ...languages.filter(({ code }) => code !== boot.lang).map(({ code }) => `<meta property="og:locale:alternate" content="${all[code]!.lang.og}">`),
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${base}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    ...structuredData(boot, t, base, image).map((data) => `<script type="application/ld+json">${toScript({ "@context": "https://schema.org", ...data })}</script>`),
  ].join("\n    ");
}

let template: string | null = null;

export async function renderPage(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const lang = pickLanguage(request, url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;
  const boot: Boot = {
    page: ROUTES[path] ?? HIDDEN_ROUTES[path] ?? "notFound",
    path,
    lang,
    languages,
    messages: all[lang]!,
    regions: (regions as Record<string, Record<string, string>>)[lang]!,
    domain: env.DOMAIN,
    apiOrigin: env.API_ORIGIN ?? "",
    static: env.STATIC,
    turnstileSiteKey: env.TURNSTILE_SITE_KEY,
    vapidPublicKey: env.VAPID_PUBLIC_KEY ?? "",
    contactEmail: env.CONTACT_EMAIL ?? "",
  };
  const handId = parseHandId(path.match(/^\/h\/(\d+)$/)?.[1]);
  if (handId) {
    const hand = await getHand(env, handId);
    if (hand) Object.assign(boot, { page: "hand", hand } satisfies Partial<Boot>);
  }
  if (boot.page === "embed") boot.state = await getState(env, ctx);
  if (boot.page === "home") [boot.state, boot.recent] = await Promise.all([getState(env, ctx), getRecent(env, ctx)]);
  if (boot.page === "chains" || boot.page === "countries") boot.stats = await getStats(env, ctx);

  template ??= await (await env.ASSETS.fetch(new URL("/index.html", url))).text();
  const t = makeI18n(lang, boot.messages, boot.regions);
  const parts: Record<string, string> = {
    head: headOf(boot, t, url),
    app: renderToString(<App boot={boot} />),
    boot: `<script type="application/json" id="boot">${toScript(boot)}</script>` +
      (env.ANALYTICS_TOKEN
        ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${escapeHtml(env.ANALYTICS_TOKEN)}"}'></script>`
        : ""),
  };
  const html = template
    .replace('<html lang="en">', `<html lang="${lang}">`)
    .replace(/<!--(head|app|boot)-->/g, (_, name: string) => parts[name]!);

  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "private, no-cache",
    "content-language": lang,
    vary: "accept-language, cookie",
  });
  if (boot.page !== "embed" && url.searchParams.get("lang") === lang) headers.append("set-cookie", `lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`);
  return new Response(html, { status: boot.page === "notFound" ? 404 : 200, headers });
}

export function sitemap(env: Env): Response {
  const urls = Object.keys(ROUTES).flatMap((path) => {
    const base = `https://${env.DOMAIN}${path}`;
    const links = languages.map(({ code }) => `<xhtml:link rel="alternate" hreflang="${code}" href="${base}?lang=${code}"/>`).join("");
    return [base, ...languages.map(({ code }) => `${base}?lang=${code}`)].map((loc) => `<url><loc>${loc}</loc>${links}</url>`);
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join("")}</urlset>`,
    { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=86400" } },
  );
}

/** Staging must not appear in search results. */
export function robots(env: Env): Response {
  const body = env.ENVIRONMENT === "staging"
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: *\nDisallow: /api/\nSitemap: https://${env.DOMAIN}/sitemap.xml\n`;
  return new Response(body, { headers: { "content-type": "text/plain" } });
}
