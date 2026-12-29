import { expect, it } from "vitest";
import { parseInitial } from "../src/shared/rules";

it("accepts one Latin or Cyrillic letter and nothing else", () => {
  expect(["k", "Ж", "ў", ""].map(parseInitial)).toEqual(["K", "Ж", "Ў", null]);
  for (const bad of ["ab", "1", "<", "漢", "🙂", "\u0483", 5]) expect(parseInitial(bad)).toBeUndefined();
});
