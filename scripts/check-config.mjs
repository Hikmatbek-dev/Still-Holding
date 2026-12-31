// Stops a production deploy that would refuse every hand or show the wrong address.
import { readFileSync } from "node:fs";

const section = readFileSync("wrangler.toml", "utf8").split("[env.production.vars]")[1].split("\n[")[0];
const value = (name) => section.match(new RegExp(`^${name} = "(.*)"`, "m"))?.[1] ?? "";
const api = value("API_ORIGIN");
const vercel = JSON.parse(readFileSync("vercel.json", "utf8")).rewrites[0].destination;
const problems = [
  api !== "" && vercel !== `${api}/:path*` && "vercel.json does not lead to API_ORIGIN; run npm run connect",
  /example\.com$/.test(value("DOMAIN")) && "DOMAIN is still example.com",
  value("TURNSTILE_SITE_KEY").startsWith("1x") && "TURNSTILE_SITE_KEY is a test key",
  Number.isNaN(Date.parse(value("LAUNCH_AT"))) && "LAUNCH_AT is not a date",
].filter(Boolean);
for (const name of ["API_ORIGIN", "TURNSTILE_SITE_KEY", "VAPID_PUBLIC_KEY", "CONTACT_EMAIL"]) if (!value(name)) console.warn(`Note: ${name} is empty`);
if (problems.length > 0) {
  console.error(`wrangler.toml, [env.production.vars]:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
