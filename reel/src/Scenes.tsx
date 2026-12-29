import React from "react";
import { AbsoluteFill } from "remotion";
import { Chain } from "./Chain";
import { Headline, Spoken } from "./Text";
import { AMBER, FONT, QUIET, RED, WHITE, clamp, easeOut, mix, noise, ramp, spring } from "./style";
import { CUT, JOIN, LINES, SNAP, TAP } from "./timing.js";

const centred = (y: number, height: number): React.CSSProperties => ({
  position: "absolute", left: 0, width: 1080, top: y - height / 2, height,
  display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT,
});

/** Everybody alive: a real number, not a claim about visitors. */
const People: React.FC<{ t: number }> = ({ t }) => {
  if (t < CUT.map + 0.05 || t > CUT.button) return null;
  const digits = ramp(t, CUT.map + 0.1, 3.05);
  const count = Math.round(8e9 ** digits);
  return (
    <div style={{ ...centred(1200, 240), flexDirection: "column", opacity: ramp(t, CUT.map + 0.05, CUT.map + 0.25) * (1 - ramp(t, CUT.button - 0.2, CUT.button)) }}>
      <div style={{ fontWeight: 800, fontSize: 118, letterSpacing: "-0.04em", fontVariantNumeric: "tabular-nums", color: WHITE }}>{count.toLocaleString("en")}</div>
      <div style={{ fontWeight: 500, fontSize: 48, color: QUIET }}>{count === 1 ? "person" : "people"}</div>
    </div>
  );
};

export const HoldButton: React.FC<{ t: number; leaves?: boolean }> = ({ t, leaves = true }) => {
  if (t < CUT.button - 0.05 || (leaves && t > CUT.timer + 0.1)) return null;
  const enter = spring(t, CUT.button, 8);
  const exit = leaves ? ramp(t, CUT.timer - 0.15, CUT.timer + 0.08) : 0;
  const press = ramp(t, TAP - 0.09, TAP) * (1 - ramp(t, TAP + 0.08, TAP + 0.3));
  const ripple = clamp((t - TAP) / 0.75);
  const finger = easeOut(t, TAP - 0.6, TAP - 0.05);
  const fingerGone = ramp(t, TAP + 0.2, TAP + 0.45);
  return (
    <div style={{ ...centred(1210, 420), opacity: (1 - exit) * ramp(t, CUT.button - 0.05, CUT.button + 0.1), transform: `scale(${mix(0.8, 1, enter) * (1 - 0.06 * press)})` }}>
      {t >= TAP && (
        <div style={{ position: "absolute", width: 640 + 330 * ripple, height: 200 + 330 * ripple, borderRadius: 999, border: `${6 * (1 - ripple)}px solid ${AMBER}`, opacity: 1 - ripple }} />
      )}
      <div style={{ width: 640, height: 200, borderRadius: 100, background: AMBER, color: "#000", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 92, letterSpacing: "-0.035em", boxShadow: `0 0 ${50 + 60 * press}px ${AMBER}44` }}>
        Hold on
      </div>
      <div style={{ position: "absolute", width: 116, height: 116, borderRadius: 58, background: "#ffffffb0", border: "4px solid #fff", opacity: finger * (1 - fingerGone), transform: `translate(${mix(330, 232, finger)}px, ${mix(290, 66, finger)}px) scale(${mix(1.35, 1, finger) - 0.16 * press})` }} />
    </div>
  );
};

const secondsLeft = (t: number): number => {
  if (t >= JOIN) return t < JOIN + 1 ? 3600 : 3599;
  if (t >= CUT.join) return Math.max(1, 4 - Math.floor((t - CUT.join) / 0.2));
  if (t < 8) return mix(3600, 599, ramp(t, 6.65, 8));
  return 599 * (1 - clamp((t - 8) / (SNAP - 8)));
};

const Timer: React.FC<{ t: number }> = ({ t }) => {
  const torn = t >= SNAP && t < CUT.join;
  if (t < CUT.timer || t > CUT.end + 0.1) return null;
  const left = secondsLeft(t);
  const danger = left < 600;
  const shake = danger && !torn ? 5 + 7 * ramp(t, 8, SNAP) : 0;
  const frame = Math.round(t * 30);
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  const pop = t >= JOIN ? 1 + 0.14 * Math.exp(-(t - JOIN) * 7) : 1;
  const opacity = torn
    ? 1 - 0.72 * ramp(t, SNAP + 0.05, SNAP + 0.35)
    : ramp(t, CUT.timer, CUT.timer + 0.2) * (1 - ramp(t, CUT.end - 0.15, CUT.end + 0.1));
  return (
    <div style={{ ...centred(1210, 340), opacity, transform: `translate(${(noise(frame) - 0.5) * 2 * shake}px, ${(noise(frame + 99) - 0.5) * 2 * shake}px) scale(${pop})` }}>
      <div style={{ fontWeight: 800, fontSize: 288, letterSpacing: "-0.05em", fontVariantNumeric: "tabular-nums", color: danger ? RED : AMBER }}>
        {two(left / 60)}:{two(left % 60)}
      </div>
    </div>
  );
};

export const EndCard: React.FC<{ t: number }> = ({ t }) => {
  if (t < CUT.end) return null;
  return (
    <>
      <div style={{ ...centred(560, 460), flexDirection: "column", fontWeight: 800, fontSize: 214, lineHeight: 0.98, letterSpacing: "-0.055em" }}>
        {LINES.end.map((word) => <div key={word.text}><Spoken words={[word]} t={t} /></div>)}
      </div>
      <div style={{ ...centred(1010, 90), fontWeight: 700, fontSize: 64, letterSpacing: "-0.03em" }}><div><Spoken words={LINES.date} t={t} /></div></div>
      <div style={{ ...centred(1150, 160), fontWeight: 800, fontSize: 128, letterSpacing: "0.015em", fontVariantLigatures: "none" }}><div><Spoken words={LINES.domain} t={t} settled={AMBER} gap="0" /></div></div>
      <div style={{ ...centred(1440, 60), fontWeight: 500, fontSize: 40, color: QUIET, opacity: ramp(t, 14.6, 15.2) }}>Made in Khiva, Uzbekistan</div>
    </>
  );
};

export const Scenes: React.FC<{ t: number }> = ({ t }) => (
  <AbsoluteFill style={{ background: "#000" }}>
    <Chain t={t} />
    <People t={t} />
    <HoldButton t={t} />
    <Timer t={t} />
    <Headline words={LINES.one} t={t} until={CUT.map + 0.02} size={150} />
    <Headline words={LINES.all} t={t} until={CUT.button - 0.05} size={132} />
    <Headline words={LINES.day} t={t} until={CUT.timer} size={132} width={860} />
    <Headline words={LINES.wait} t={t} until={CUT.breaks} />
    <Headline words={LINES.breaks} t={t} until={CUT.join} size={170} />
    <Headline words={LINES.dont} t={t} until={CUT.end} size={170} />
    <EndCard t={t} />
  </AbsoluteFill>
);
