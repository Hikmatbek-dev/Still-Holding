// Only while the site is plain files (see scripts/build-static.mjs): answers every address that
// does not exist, in the visitor's language. "npm run connect" sends all addresses to the Worker instead.
const LANGUAGES = ["en", "ru", "uz"];

export default async function handler(req, res) {
  const { searchParams } = new URL(req.url, "https://localhost");
  const path = searchParams.get("path") ?? "/api";
  res.setHeader("cache-control", "no-store");
  res.statusCode = 404;
  if (/^\/(api|ws)(\/|$)/.test(path)) {
    res.setHeader("content-type", "application/json");
    return res.end('{"error":"not_found"}');
  }
  const wanted = [
    searchParams.get("lang"),
    req.headers.cookie?.match(/(?:^|; )lang=(\w+)/)?.[1],
    ...(req.headers["accept-language"] ?? "").split(",").map((part) => part.trim().slice(0, 2).toLowerCase()),
  ];
  const lang = wanted.find((code) => LANGUAGES.includes(code)) ?? "en";
  const page = await fetch(`https://${req.headers.host}/_pages/${lang}/404.html`);
  // The address goes into HTML and JSON, so nothing that means something there may stay.
  const address = encodeURI(path).replace(/["'<>&\\$]/g, encodeURIComponent).replace(/'/g, "%27");
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.end((await page.text()).replaceAll("/__PATH__", address));
}
