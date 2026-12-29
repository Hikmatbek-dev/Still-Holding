import "@fontsource/inter/500.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import { continueRender, delayRender } from "remotion";

export const AMBER = "#FFB547";
export const RED = "#FF4D4D";
export const WHITE = "#FFFFFF";
export const QUIET = "#A8A8A8";
export const FONT = "Inter, sans-serif";

/** The chain runs through this height in every line-shaped scene, and in the first and last frame. */
export const LINE_Y = 860;
export const CENTRE = 540;

const waiting = delayRender("Loading Inter");
Promise.all([500, 700, 800].map((weight) => document.fonts.load(`${weight} 100px Inter`, "Still 0123"))).then(() => continueRender(waiting));

export const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 0 before `from`, 1 after `to`, smooth in between. */
export const ramp = (t: number, from: number, to: number) => {
  const c = clamp((t - from) / (to - from));
  return c * c * (3 - 2 * c);
};
/** Fast start, soft landing. */
export const easeOut = (t: number, from: number, to: number) => 1 - (1 - clamp((t - from) / (to - from))) ** 4;
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Overshoots a little and settles at 1. */
export const spring = (t: number, from: number, speed = 9) => {
  const x = t - from;
  return x <= 0 ? 0 : 1 - Math.exp(-x * speed) * Math.cos(x * speed * 1.5);
};
/** Repeatable flicker between 0 and 1. */
export const noise = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
