import { hydrate, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Boot } from "../../src/shared/boot";
import type { Messages } from "../../src/shared/i18n";
import { locales } from "../../src/shared/locales.gen";
import type { PublicState } from "../../src/shared/types";
import { App } from "../../src/web/components/App";

const LAUNCH = Date.parse("2026-12-31T10:00:00Z");
/** The visitor's clock is an hour and a half wrong. */
const DEVICE_ERROR = 90 * 60_000;

class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;
  constructor() {
    FakeSocket.last = this;
  }
  send() {}
  close() {}
}

const waiting = (serverNow: number): PublicState => ({
  serverNow, launchAt: LAUNCH, status: "waiting", chain: null, lastHand: null, record: null, dangerMs: 600_000,
});
const started = (serverNow: number): PublicState => ({
  ...waiting(serverNow),
  status: "active",
  chain: { number: 1, startedAt: LAUNCH, brokenAt: null, handsCount: 0, countriesCount: 0, deadline: LAUNCH + 3_600_000, status: "active" },
});
const boot = (more: Partial<Boot> = {}): Boot => ({
  page: "home", path: "/", lang: "en", languages: [], messages: locales.en as Messages, regions: {}, domain: "still.cdctf.uz",
  apiOrigin: "", turnstileSiteKey: "", vapidPublicKey: "", contactEmail: "", state: waiting(LAUNCH - 5_000), recent: [], ...more,
});
const root = () => document.getElementById("app")!;
const show = (b: Boot) => act(() => hydrate(<App boot={b} />, root()));
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const figure = () => root().querySelector("time")!.textContent;
const button = () => root().querySelector("button.hold");

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  vi.useFakeTimers({ now: LAUNCH - 5_000 + DEVICE_ERROR });
  Object.defineProperty(performance, "timeOrigin", { value: Date.now() - performance.now(), configurable: true });
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  render(null, root());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("turns into the live chain at zero when the socket brings the start, by the server's clock", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await show(boot());
  await pass(2_000);
  expect(figure()).toBe("00:03");
  expect(button()).toBeNull();
  await pass(3_000);
  await act(() => FakeSocket.last.onmessage!({ data: JSON.stringify({ state: started(LAUNCH), hands: [] }) }));
  expect(button()!.textContent).toBe("Hold on");
  await pass(5_000);
  expect(fetch).not.toHaveBeenCalled();
});

it("asks for the start itself when the socket is silent", async () => {
  vi.stubGlobal("fetch", vi.fn(async (path: string) => Response.json(path === "/api/state" ? started(Date.now() - DEVICE_ERROR) : [])));
  await show(boot());
  await pass(4_000);
  expect(button()).toBeNull();
  await pass(6_000);
  expect(button()!.textContent).toBe("Hold on");
});

it("as a plain file takes the host's time and reloads once a chain answers", async () => {
  const reload = vi.spyOn(location, "reload").mockImplementation(() => undefined);
  let live = false;
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", {
    status: live ? 200 : 404, headers: { date: new Date(Date.now() - DEVICE_ERROR).toUTCString() },
  })));
  await show(boot({ static: true }));
  await pass(2_000);
  expect(figure()).toBe("00:03");
  await pass(30_000);
  expect(reload).not.toHaveBeenCalled();
  live = true;
  await pass(13_000);
  expect(reload).toHaveBeenCalled();
});
