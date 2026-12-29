import { expect, it } from "vitest";
import { makeI18n, type Messages } from "../src/shared/i18n";
import { locales } from "../src/shared/locales.gen";

const PLURALS = ["one", "few", "many", "other", "two", "zero"];

/** Every text's path and its {placeholders}, with plural forms folded together. */
function outline(value: unknown, path = ""): string[] {
  if (typeof value === "string") return [`${path} ${(value.match(/\{\w+\}/g) ?? []).sort().join()}`];
  const entries = Object.entries(value as object);
  if (entries.every(([key]) => PLURALS.includes(key))) return outline((value as { other: string }).other, path);
  return entries.flatMap(([key, child]) => outline(child, `${path}.${key}`));
}

it.each(Object.entries(locales))("%s has the same texts as English", (_, messages) => {
  expect(outline(messages).sort()).toEqual(outline(locales.en).sort());
});

it("formats durations and plurals", () => {
  const en = makeI18n("en", locales.en, {});
  expect(en.duration(((3 * 24 + 4) * 60 + 12) * 60_000 + 55_000)).toBe("3d 04:12:55");
  expect(en.countdown(59 * 60_000)).toBe("59:00");
  const ru = makeI18n("ru", locales.ru as unknown as Messages, {});
  expect([1, 3, 5, 21].map((n) => ru.count(ru.m.home.hands, n))).toEqual(["1 рука", "3 руки", "5 рук", "21 рука"]);
});
