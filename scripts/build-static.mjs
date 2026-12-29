// The site before the chain starts, as plain files for Vercel: countdown, map and texts in
// every language. vercel.json picks the language. No chain, so nothing here can take a hand.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const OUT = "dist/static";
const PAGES = { home: "/", "new-year-2027": "/new-year-2027", about: "/about", privacy: "/privacy", chains: "/chains", countries: "/countries", embed: "/embed", admin: "/admin" };
const production = readFileSync("wrangler.toml", "utf8").split("[env.production.vars]")[1].split("\n[")[0];
const setting = (name) => production.match(new RegExp(`^${name} = "(.*)"`, "m"))[1];

const launchAt = Date.parse(setting("LAUNCH_AT"));
const chain = {
  state: async () => ({ serverNow: Date.now(), launchAt, status: "waiting", chain: null, lastHand: null, record: null, dangerMs: 600_000 }),
  recent: async () => [],
  stats: async () => ({ generatedAt: Date.now(), totalHands: 0, chains: [], countries: [] }),
};
const template = readFileSync("dist/client/index.html", "utf8");
const env = {
  ENVIRONMENT: "dev", // no edge caches here
  STATIC: true,
  DOMAIN: setting("DOMAIN"),
  TURNSTILE_SITE_KEY: "",
  CONTACT_EMAIL: setting("CONTACT_EMAIL"),
  CHAIN: { idFromName: () => "", get: () => chain },
  STATS: { put: async () => undefined },
  ASSETS: { fetch: async () => ({ text: async () => template }) },
};

rmSync(OUT, { recursive: true, force: true });
cpSync("dist/client", OUT, { recursive: true });
for (const unused of ["index.html", "_headers"]) rmSync(`${OUT}/${unused}`);
mkdirSync(`${OUT}/og`);
cpSync("vercel/og-live.png", `${OUT}/og/live.png`);

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: "custom", logLevel: "error" });
const { llms, renderPage, robots, sitemap } = await vite.ssrLoadModule("/@fs" + process.cwd() + "/src/worker/pages.tsx");
const render = async (path, lang) => {
  const url = new URL(path, `https://${env.DOMAIN}`);
  return (await renderPage(new Request(url, { headers: { cookie: `lang=${lang}` } }), env, { waitUntil: () => undefined }, url)).text();
};
for (const file of readdirSync("locales")) {
  const lang = file.replace(".json", "");
  mkdirSync(`${OUT}/_pages/${lang}`, { recursive: true });
  for (const [name, path] of Object.entries(PAGES)) writeFileSync(`${OUT}/_pages/${lang}/${name}.html`, await render(path, lang));
  // api/index.js puts the address in, so that the language links keep it.
  writeFileSync(`${OUT}/_pages/${lang}/404.html`, await render("/__PATH__", lang));
}
writeFileSync(`${OUT}/robots.txt`, await robots(env).text());
writeFileSync(`${OUT}/llms.txt`, await llms(env).text());
writeFileSync(`${OUT}/sitemap.xml`, await sitemap(env).text());
await vite.close();
