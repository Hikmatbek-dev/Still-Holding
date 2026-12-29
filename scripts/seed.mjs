// Fills a local dev server with made-up hands: node scripts/seed.mjs [count]
import { randomUUID } from "node:crypto";

const base = process.env.BASE ?? "http://localhost:8787";
const count = Number(process.argv[2] ?? 60);
const countries = ["UZ", "JP", "BR", "US", "DE", "IN", "NG", "KZ", "PE", "FR", "TR", "ID", "MX", "EG", "AU", "KE", "GB", "RU", "CA", "NZ"];
for (let i = 0; i < count; i++) {
  const res = await fetch(`${base}/api/hold`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-dev-ip": `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${i % 255}`,
      "x-dev-country": countries[(i * 7 + ((Math.random() * 3) | 0)) % countries.length],
    },
    body: JSON.stringify({ turnstileToken: "dev", deviceId: randomUUID(), initial: "AKMЖSDL"[i % 7], start: true }),
  });
  if (!res.ok) console.log(res.status, await res.text());
}
