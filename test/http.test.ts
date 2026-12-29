import { env, runInDurableObject, SELF } from "cloudflare:test";
import { expect, it } from "vitest";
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
  for (const path of ["/chains", "/countries", "/about", "/privacy", "/sitemap.xml", "/robots.txt"]) {
    expect((await SELF.fetch(url(path))).status, path).toBe(200);
  }
  for (const path of ["/nope", "/h/999999", "/h/x"]) expect((await SELF.fetch(url(path))).status, path).toBe(404);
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
