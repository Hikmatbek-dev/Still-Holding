import { renderToString } from "preact-render-to-string";
import type { Boot, Page } from "../shared/boot";
import { makeI18n, type I18n, type Messages } from "../shared/i18n";
import { locales, regions } from "../shared/locales.gen";
import { localPath, MAIN_LANGUAGE, ROUTES } from "../shared/routes";
import { App } from "../web/components/App";
import { getHand, getRecent, getState, getStats } from "./api";
import type { Env } from "./env";
import { parseHandId } from "./request";

// Plural forms differ between languages; test/locales.test.ts checks everything else.
const all = locales as unknown as Record<string, Messages>;
const languages = Object.entries(all).map(([code, m]) => ({ code, name: m.lang.name }));

/** Reachable, but not part of the sitemap. */
const HIDDEN_ROUTES: Record<string, Page> = { "/embed": "embed", "/admin": "admin" };

/** "/ru/about" is "/about" in Russian. */
function splitLanguage(pathname: string): { path: string; prefix?: string } {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  const [, prefix, rest] = path.match(/^\/(\w+)(\/.*)?$/) ?? [];
  const known = prefix && prefix !== MAIN_LANGUAGE && Object.hasOwn(all, prefix) && Object.hasOwn(ROUTES, rest ?? "/");
  return known ? { path: rest ?? "/", prefix } : { path };
}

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
  const { meta } = t.m;
  if (!Object.hasOwn(ROUTES, boot.path)) return [];
  const root = `https://${boot.domain}/`;
  const publisher = { "@id": `${root}#organization` };
  const description = boot.page in meta.descriptions ? meta.descriptions[boot.page as keyof typeof meta.descriptions] : meta.description;
  const facts: object[] = [
    { "@type": "Organization", ...publisher, name: "Still Holding", url: root, logo: `${root}icons/icon-512.png` },
    { "@type": "WebSite", "@id": `${root}#website`, name: "Still Holding", url: root, description: meta.description, inLanguage: boot.languages.map(({ code }) => code), publisher },
    { "@type": "WebPage", "@id": url, url, name: titleOf(boot, t), description, inLanguage: boot.lang, isPartOf: { "@id": `${root}#website` }, primaryImageOfPage: image },
  ];
  if (boot.page !== "home") {
    const home = `https://${boot.domain}${localPath("/", boot.lang)}`;
    facts.push({
      "@type": "BreadcrumbList",
      itemListElement: [["Still Holding", home], [meta[boot.page as "about"], url]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
    });
  }
  const questions = boot.page === "about" ? t.m.about.questions : boot.page === "newYear" ? t.m.newYear.questions : null;
  if (questions) {
    facts.push({
      "@type": "FAQPage", url, inLanguage: boot.lang,
      mainEntity: questions.items.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    });
  }
  if (boot.state?.status === "waiting") {
    facts.push({
      "@type": "Event", name: meta.title, description: meta.description, image, url, organizer: { ...publisher, "@type": "Organization", name: "Still Holding", url: root },
      startDate: new Date(boot.state.launchAt).toISOString(),
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      location: { "@type": "VirtualLocation", url },
      isAccessibleForFree: true,
    });
  }
  return facts;
}

function headOf(boot: Boot, t: I18n, url: URL): string {
  const site = `https://${boot.domain}`;
  const address = site + localPath(boot.path, boot.lang);
  const title = escapeHtml(titleOf(boot, t));
  const { descriptions } = t.m.meta;
  const description = escapeHtml(boot.page in descriptions ? descriptions[boot.page as keyof typeof descriptions] : t.m.meta.description);
  // A shared invitation shows the hand of the person who sent it.
  const sharedHand = boot.hand?.id ?? parseHandId(url.searchParams.get("from"));
  const image = `https://${boot.domain}/og/${sharedHand ? `h/${sharedHand}` : "live"}.png`;
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    ...(!Object.hasOwn(ROUTES, boot.path)
      ? [`<meta name="robots" content="noindex">`]
      : [
          `<link rel="canonical" href="${address}">`,
          `<link rel="alternate" hreflang="x-default" href="${site}${boot.path}">`,
          ...languages.map(({ code }) => `<link rel="alternate" hreflang="${code}" href="${site}${localPath(boot.path, code)}">`),
        ]),
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Still Holding">`,
    `<meta property="og:locale" content="${t.m.lang.og}">`,
    ...languages.filter(({ code }) => code !== boot.lang).map(({ code }) => `<meta property="og:locale:alternate" content="${all[code]!.lang.og}">`),
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${address}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="Still Holding">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<script type="application/ld+json">${toScript({ "@context": "https://schema.org", "@graph": structuredData(boot, t, address, image) })}</script>`,
  ].join("\n    ");
}

let template: string | null = null;

export async function renderPage(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const { path, prefix } = splitLanguage(url.pathname);
  const lang = prefix ?? pickLanguage(request, url);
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
  if (boot.page !== "embed" && (prefix ?? url.searchParams.get("lang")) === lang) headers.append("set-cookie", `lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`);
  return new Response(html, { status: boot.page === "notFound" ? 404 : 200, headers });
}

export function sitemap(env: Env): Response {
  const site = `https://${env.DOMAIN}`;
  const urls = Object.keys(ROUTES).flatMap((path) => {
    const links = [["x-default", path], ...languages.map(({ code }) => [code, localPath(path, code)])]
      .map(([code, href]) => `<xhtml:link rel="alternate" hreflang="${code}" href="${site}${href}"/>`).join("");
    return languages.map(({ code }) => `<url><loc>${site}${localPath(path, code)}</loc>${links}</url>`);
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

/** A short description for AI assistants, https://llmstxt.org */
export function llms(env: Env): Response {
  const { meta, home, about, newYear } = all[MAIN_LANGUAGE]!;
  const page = (path: string, title: string, text: string) => `- [${title}](https://${env.DOMAIN}${path}): ${text}`;
  const body = [
    "# Still Holding", `> ${meta.description}`, home.intro.join(" "),
    "## Pages",
    [
      page("/", meta.title, meta.description),
      ...(["about", "newYear", "chains", "countries", "privacy"] as const).map((name) =>
        page(Object.keys(ROUTES).find((path) => ROUTES[path] === name)!, meta[name], meta.descriptions[name])),
    ].join("\n"),
    "## Rules", about.sections[1]!.body.map((rule) => `- ${rule}`).join("\n"),
    "## Questions", [...about.questions.items, ...newYear.questions.items].map(({ q, a }) => `### ${q}\n${a}`).join("\n\n"),
  ].join("\n\n");
  return new Response(body + "\n", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
