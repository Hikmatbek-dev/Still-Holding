import { env, runInDurableObject, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { ChainDO } from "../src/worker/chain-do";
import type { LiveMessage } from "../src/shared/types";
import { LAUNCH, newDevice } from "./helpers";

const url = (path: string) => `http://localhost:8787${path}`;
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  SELF.fetch(url(path), { method: "POST", body: JSON.stringify(body), headers: { "x-dev-country": "UZ", ...headers } });

const launch = () =>
  runInDurableObject(env.CHAIN.get(env.CHAIN.idFromName("chain")), (chain: ChainDO) => {
    chain.clock = () => LAUNCH;
  });

it("serves the page", async () => {
  const res = await SELF.fetch(url("/"));
  expect(res.status).toBe(200);
  expect(await res.text()).toContain('id="app"');
});

it("joins through the API and shows the hand", async () => {
  await launch();
  const res = await post("/api/hold", { turnstileToken: "dev", deviceId: newDevice(), initial: "k" }, { "x-dev-ip": "192.0.2.1" });
  expect(res.status).toBe(200);
  const { hand } = await res.json<{ hand: { id: number } }>();
  expect(await (await SELF.fetch(url(`/api/hand/${hand.id}`))).json()).toMatchObject({ initial: "K", country: "UZ", chain: 1 });
  expect(await (await SELF.fetch(url("/api/state"))).json()).toMatchObject({ status: "active", lastHand: { id: hand.id } });
});

it("refuses a missing bot check, bad input and other sites", async () => {
  await launch();
  const good = { turnstileToken: "dev", deviceId: newDevice() };
  expect((await post("/api/hold", { ...good, turnstileToken: "x" })).status).toBe(403);
  expect((await post("/api/hold", { ...good, deviceId: "me" })).status).toBe(400);
  expect((await post("/api/hold", { ...good, initial: "Bob" })).status).toBe(400);
  expect((await post("/api/hold", good, { origin: "https://evil.example" })).status).toBe(403);
});

it("renders the page on the server in the visitor's language", async () => {
  await launch();
  const uz = await SELF.fetch(url("/"), { headers: { "accept-language": "fr, uz-UZ;q=0.8, en;q=0.5" } });
  const html = await uz.text();
  expect(html).toContain('<html lang="uz">');
  expect(html).toContain("Insoniyat qoʻl ushlashib turibdi");
  expect(html).toContain('hreflang="ru"');
  expect(await (await SELF.fetch(url("/?lang=ru"), { headers: { "accept-language": "uz" } })).text()).toContain('<html lang="ru">');
  expect((await SELF.fetch(url("/?lang=constructor"))).status).toBe(200);
});

it("serves every page, and 404 for unknown ones", async () => {
  await launch();
  for (const path of ["/chains", "/countries", "/about", "/privacy", "/new-year-2027", "/ru", "/uz/about", "/sitemap.xml", "/robots.txt", "/llms.txt"]) {
    expect((await SELF.fetch(url(path))).status, path).toBe(200);
  }
  for (const path of ["/nope", "/h/999999", "/h/x", "/ru/nope", "/en/about", "/uz/embed"]) expect((await SELF.fetch(url(path))).status, path).toBe(404);
});

it("pushes new hands over the WebSocket, at most one message a second", async () => {
  await launch();
  const res = await SELF.fetch(url("/ws"), { headers: { upgrade: "websocket" } });
  const socket = res.webSocket!;
  const messages: LiveMessage[] = [];
  socket.addEventListener("message", (event) => void messages.push(JSON.parse(event.data as string)));
  socket.accept();
  const hold = (n: number) =>
    post("/api/hold", { turnstileToken: "dev", deviceId: newDevice() }, { "x-dev-ip": `192.0.2.${100 + n}`, "x-dev-country": "JP" });
  await hold(0);
  await new Promise((r) => setTimeout(r, 200));
  await Promise.all([1, 2, 3, 4].map(hold));
  await new Promise((r) => setTimeout(r, 1300));
  socket.close();
  expect(messages.length).toBe(3); // on connect, after the first hand, after the burst
  expect(messages.at(-1)!.hands).toHaveLength(4);
  expect((await SELF.fetch(url("/ws"), { headers: { upgrade: "websocket", origin: "https://evil.example" } })).status).toBe(403);
});

it("shows a shared hand's own picture in link previews", async () => {
  await launch();
  const res = await post("/api/hold", { turnstileToken: "dev", deviceId: newDevice() }, { "x-dev-ip": "192.0.2.50" });
  const { hand } = await res.json<{ hand: { id: number } }>();
  for (const path of [`/h/${hand.id}`, `/?from=${hand.id}`]) {
    expect(await (await SELF.fetch(url(path))).text()).toContain(`/og/h/${hand.id}.png`);
  }
  expect((await SELF.fetch(url(`/og/h/${hand.id}.png`))).headers.get("content-type")).toBe("image/png");
  expect((await SELF.fetch(url("/og/h/999999.png"))).status).toBe(404);
});

it("lets other sites frame only the widget", async () => {
  await launch();
  expect((await SELF.fetch(url("/embed"))).headers.get("content-security-policy")).toContain("frame-ancestors *");
  expect((await SELF.fetch(url("/"))).headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
});

it("refuses push subscriptions that point somewhere else", async () => {
  const body = { deviceId: newDevice(), kind: "danger", endpoint: "https://internal.example/x", keys: { p256dh: "x", auth: "y" } };
  expect((await post("/api/push/subscribe", body)).status).toBe(400);
});

describe("pages on another host", () => {
  const url = "https://api.example/api/hold";
  it("answers the browser's preflight for our own site only", async () => {
    const res = await SELF.fetch(url, { method: "OPTIONS", headers: { origin: "https://evil.example" } });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(`https://${env.DOMAIN}`);
    expect(res.headers.get("access-control-allow-headers")).toBe("content-type");
  });
  it("lets the page read a refusal", async () => {
    const res = await SELF.fetch(url, { method: "POST", headers: { origin: `https://${env.DOMAIN}` }, body: "{}" });
    expect(res.status).toBe(400);
    expect(res.headers.get("access-control-allow-origin")).toBe(`https://${env.DOMAIN}`);
  });
  it("keeps the admin API closed to browsers", async () => {
    const res = await SELF.fetch("https://api.example/api/admin/stats");
    expect(res.headers.has("access-control-allow-origin")).toBe(false);
  });
});

describe("what search engines read", () => {
  const page = async (path: string) => (await SELF.fetch(url(path))).text();
  const data = (html: string) =>
    [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].flatMap((m) => (JSON.parse(m[1]!) as { "@graph": Record<string, unknown>[] })["@graph"]);
  it("explains the idea on the first page and answers questions on /about", async () => {
    expect(await page("/?lang=en")).toContain("one live chain for all of humanity");
    const about = await page("/about?lang=en");
    const faq = data(about).find((fact) => fact["@type"] === "FAQPage");
    expect(faq!["@type"]).toBe("FAQPage");
    for (const { name } of faq!.mainEntity as { name: string }[]) expect(about).toContain(`<h3>${name}</h3>`);
  });
  it("gives every language an address of its own", async () => {
    const canonical = async (path: string, headers = {}) =>
      (await (await SELF.fetch(url(path), { headers })).text()).match(/<html lang="(\w+)">[^]*rel="canonical" href="https?:\/\/[^/]*([^"]*)"/)!.slice(1);
    expect(await canonical("/uz/about")).toEqual(["uz", "/uz/about"]);
    expect(await canonical("/about")).toEqual(["en", "/about"]);
    expect(await canonical("/about", { "accept-language": "ru" })).toEqual(["ru", "/ru/about"]);
    expect(await canonical("/?lang=uz")).toEqual(["uz", "/uz"]);
    const html = await page("/uz/about");
    expect(html).toContain('hreflang="en" href="https://localhost:8787/about"');
    expect(html).toContain('<a href="/uz/chains">');
    // Everything in the sitemap names itself as the canonical address.
    const listed = [...(await page("/sitemap.xml")).matchAll(/<loc>https:\/\/[^/]*([^<]*)/g)].map((m) => m[1]!);
    expect(listed).toHaveLength(18);
    for (const path of listed) expect((await canonical(path))[1], path).toBe(path);
  });
  it("lists the midnights of 2027 from the first to the last", async () => {
    const html = await page("/uz/new-year-2027");
    const rows = [...html.matchAll(/<tr><td[^>]*>(.*?)<\/td><td[^>]*>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td>/g)].map((m) => m.slice(1));
    expect(rows).toHaveLength(37);
    expect(rows[0]).toEqual(["31-dek, 10:00", "31-dek, 15:00", "UTC+14", "Kiribati"]);
    expect(rows.find((row) => row[3]!.includes("Oʻzbekiston"))!.slice(0, 3)).toEqual(["31-dek, 19:00", "1-yan, 00:00", "UTC+5"]);
    expect(rows.at(-1)!.slice(0, 3)).toEqual(["1-yan, 11:00", "1-yan, 16:00", "UTC−11"]);
  });
  it("describes every page differently", async () => {
    const texts = await Promise.all(["/", "/about", "/chains", "/countries", "/privacy", "/new-year-2027"].map(async (p) => (await page(p)).match(/name="description" content="([^"]*)"/)![1]));
    expect(new Set(texts).size).toBe(texts.length);
  });
});

it("serves icons, a typed sitemap and a not-found page that keeps language and address", async () => {
  expect((await env.ASSETS.fetch(url("/favicon.ico"))).status).toBe(200);
  expect((await SELF.fetch(url("/sitemap.xml"))).headers.get("content-type")).toBe("application/xml; charset=utf-8");
  const lost = await SELF.fetch(url("/nope"), { headers: { cookie: "lang=uz" } });
  expect(lost.status).toBe(404);
  const html = await lost.text();
  expect(html).toContain('<html lang="uz">');
  expect(html).toContain('href="/nope?lang=ru"');
  expect(html).toContain('property="og:locale" content="uz_UZ"');
  expect(await (await SELF.fetch(url("/api/nope"))).json()).toEqual({ error: "not_found" });
});
