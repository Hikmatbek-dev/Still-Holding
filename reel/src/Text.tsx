import React from "react";
import { AMBER, FONT, WHITE, easeOut, ramp } from "./style";
import type { Word } from "./timing.js";

/** Words appear as they are spoken: amber while the voice is on them, white afterwards. */
export const Spoken: React.FC<{ words: Word[]; t: number; settled?: string; gap?: string }> = ({ words, t, settled = WHITE, gap = "0.26em" }) => (
  <>
    {words.map((word, i) => {
      const shown = easeOut(t, word.from - 0.06, word.from + 0.2);
      // A word stays lit until the next one starts, so that something is always lit.
      const next = words[i + 1]?.from ?? word.to + 0.25;
      return (
        <span
          key={i}
          style={{
            display: "inline-block",
            opacity: shown,
            transform: `translateY(${(1 - shown) * 34}px)`,
            color: t < next ? AMBER : settled,
            marginRight: i < words.length - 1 ? gap : 0,
          }}
        >
          {word.text}
        </span>
      );
    })}
  </>
);

export const Headline: React.FC<{ words: Word[]; t: number; until: number; size?: number; width?: number }> = ({ words, t, until, size = 124, width = 940 }) => {
  if (t < words[0]!.from - 0.1 || t > until) return null;
  const out = ramp(t, until - 0.16, until);
  return (
    <div
      style={{
        position: "absolute", top: 262, height: 380, left: (1080 - width) / 2, width,
        display: "flex", alignItems: "center", justifyContent: "center",
        opacity: 1 - out, transform: `translateY(${-26 * out}px)`,
      }}
    >
      <div style={{ font: `800 ${size}px/1.06 ${FONT}`, letterSpacing: "-0.04em", textAlign: "center", textWrap: "balance" }}>
        <Spoken words={words} t={t} />
      </div>
    </div>
  );
};
