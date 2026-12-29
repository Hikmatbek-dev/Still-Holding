import React from "react";
import { AbsoluteFill, Audio, Composition, Sequence, Still, registerRoot, staticFile, useCurrentFrame } from "remotion";
import { Chain } from "./Chain";
import { EndCard, HoldButton, Scenes } from "./Scenes";
import { DURATION, FPS, TAP, VOICE_AT } from "./timing.js";

const Reel: React.FC = () => (
  <>
    <Scenes t={useCurrentFrame() / FPS} />
    <Audio src={staticFile("bed.wav")} />
    <Sequence from={Math.round(VOICE_AT * FPS)}><Audio src={staticFile("voice.wav")} /></Sequence>
  </>
);

/** The end card as a square. */
const Cover: React.FC = () => {
  const t = DURATION - 0.4;
  return (
    <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
      <div style={{ position: "absolute", width: 1080, height: 1920, transformOrigin: "540px 930px", transform: "translateY(-390px) scale(0.86)" }}>
        <Chain t={t} />
        <EndCard t={t} />
      </div>
    </AbsoluteFill>
  );
};

/** Three seconds of the button being pressed. */
const Tap: React.FC = () => {
  const t = TAP - 1 + useCurrentFrame() / FPS;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <Chain t={Math.min(t, 7.36)} />
      <HoldButton t={t} leaves={false} />
    </AbsoluteFill>
  );
};

registerRoot(() => (
  <>
    <Composition id="Reel" component={Reel} width={1080} height={1920} fps={FPS} durationInFrames={DURATION * FPS} />
    <Composition id="Tap" component={Tap} width={1080} height={1920} fps={FPS} durationInFrames={3 * FPS} />
    <Still id="Cover" component={Cover} width={1080} height={1080} />
  </>
));
