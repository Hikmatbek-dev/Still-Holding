import { expect, it } from "vitest";
import { cardSvg, handCard, renderPng, roughDuration } from "../src/worker/og";

const HOUR = 3_600_000;
const card = handCard({
  id: 7, position: 48_212, chain: 1, chainStartedAt: 0, at: 76 * HOUR, country: "UZ", initial: "Ў", isFirst: false, isSaver: false,
});

it("names the hand and the time held", () => {
  expect(card).toMatchObject({ title: "I'm hand #48,212.", lines: ["Humanity has been holding for 3 days.", "Don't let go."] });
  expect([0, 61 * 60_000, 48 * HOUR].map(roughDuration)).toEqual(["1 minute", "1 hour", "2 days"]);
});

it.each([[false, 1200, 630], [true, 1080, 1920]])("draws a PNG (story: %s)", async (story, width, height) => {
  const png = await renderPng(cardSvg(card, "example.com", story));
  const view = new DataView(png.buffer, png.byteOffset);
  expect(view.getUint32(0)).toBe(0x89504e47);
  expect([view.getUint32(16), view.getUint32(20)]).toEqual([width, height]);
});
