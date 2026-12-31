// Connects the site to the Worker:
//   npm run connect -- <subdomain>.workers.dev [Turnstile site key] [VAPID public key]
// Writes wrangler.toml and turns vercel.json from plain files into a door to the Worker. Nothing here is secret.
import { readFileSync, writeFileSync } from "node:fs";

const [subdomain = "", siteKey = "", vapid = ""] = process.argv.slice(2);
const name = subdomain.replace(/^https?:\/\//, "").replace(/\.workers\.dev\/?$/, "").split(".").at(-1);
if (!/^[a-z0-9-]+$/.test(name) || (siteKey && !/^0x[\w-]{10,}$/.test(siteKey)) || (vapid && !/^B[\w-]{86}$/.test(vapid))) {
  console.error("Usage: npm run connect -- <subdomain>.workers.dev [Turnstile site key, 0x...] [VAPID public key, B...]");
  process.exit(1);
}
const origin = `https://still-holding.${name}.workers.dev`;

const HEAD = "[env.production.vars]";
const [before, after] = readFileSync("wrangler.toml", "utf8").split(HEAD);
const set = (text, key, value) => text.replace(new RegExp(`^${key} = ".*"`, "m"), `${key} = "${value}"`);
let vars = set(set(after, "API_ORIGIN", origin), "TURNSTILE_SITE_KEY", siteKey);
if (vapid) vars = set(vars, "VAPID_PUBLIC_KEY", vapid);
writeFileSync("wrangler.toml", before + HEAD + vars);

const vercel = {
  $schema: "https://openapi.vercel.sh/vercel.json",
  framework: null,
  installCommand: "",
  buildCommand: "",
  outputDirectory: "vercel",
  rewrites: [{ source: "/:path*", destination: `${origin}/:path*` }],
};
writeFileSync("vercel.json", JSON.stringify(vercel, null, 2) + "\n");
console.log(`Connected to ${origin}. Deploy the Worker first, then push vercel.json.`);
