// Makes the sound bed (drone, heartbeat, click, snap) from nothing but arithmetic,
// ducked under the voice, and a louder copy of the voice. Needs ffmpeg.
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { BEATS, DURATION, JOIN, LINES, SNAP, TAP } from "../src/timing.js";

const RATE = 48000;
const length = DURATION * RATE;
const bed = new Float64Array(length);
const TAU = 2 * Math.PI;
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const c = clamp(x); return c * c * (3 - 2 * c); };

/** Adds a sound that starts at `at` seconds. */
const add = (at, seconds, sample) => {
  const start = Math.round(at * RATE);
  for (let i = 0; i < seconds * RATE && start + i < length; i++) bed[start + i] += sample(i / RATE);
};

// Lower the bed while somebody speaks.
const phrases = Object.values(LINES).map((words) => [words[0].from, words.at(-1).to]);
const duck = (t) => 1 - 0.55 * Math.max(...phrases.map(([a, b]) => smooth((t - a + 0.15) / 0.15) * smooth((b + 0.3 - t) / 0.3)));

// Drone: whole periods fit into the video, so that the loop has no click. Overtones make it audible on a phone.
const partials = [[55, 0.5], [55.5, 0.4], [82.5, 0.3], [110, 0.28], [165, 0.14], [220.5, 0.08], [330, 0.04]];
for (let i = 0; i < length; i++) {
  const t = i / RATE;
  const danger = smooth((t - 6.5) / 3.3) * (t < SNAP ? 1 : 0);
  // Cut dead at the snap: silence is the loudest moment. It returns with the new hand.
  const gate = t < SNAP ? 1 : smooth((t - SNAP - 0.9) / 0.9);
  let s = 0;
  for (const [hz, gain] of partials) s += gain * Math.sin(TAU * hz * t);
  s += danger * 0.35 * Math.sin(TAU * 116.5 * t); // a semitone rub while time runs out
  bed[i] += s * 0.085 * gate * duck(t) * (1 + 0.7 * danger);
}

const thump = (at, gain, hz) =>
  add(at, 0.3, (t) => gain * Math.exp(-t * 17) * smooth(t / 0.004) * (Math.sin(TAU * (hz * t + 3 * (1 - Math.exp(-t * 30)))) + 0.35 * Math.sin(TAU * 2.6 * hz * t) * Math.exp(-t * 25)));
for (const at of BEATS) {
  const near = at > 6.5 && at < SNAP ? 1.35 : 1;
  thump(at, 0.3 * near * duck(at), 58);
  thump(at + (near > 1 ? 0.13 : 0.2), 0.19 * near * duck(at), 50);
}

// Button: a small click down, a smaller one up.
for (const [at, gain] of [[TAP, 0.3], [TAP + 0.09, 0.14]]) add(at, 0.05, (t) => gain * Math.exp(-t * 190) * Math.sin(TAU * 1900 * t) + gain * 0.6 * Math.exp(-t * 90) * Math.sin(TAU * 420 * t));
// Snap: a string giving way. The noise is seeded, so every render is identical.
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
add(SNAP, 0.35, (t) => 0.3 * noise() * Math.exp(-t * 130) + 0.32 * Math.exp(-t * 20) * Math.sin(TAU * (520 * t - 500 * t * t)));
// Joining: two soft notes, a fifth apart.
for (const [delay, hz] of [[0, 440], [0.09, 660]]) add(JOIN + delay, 1.4, (t) => 0.075 * smooth(t / 0.01) * Math.exp(-t * 3.2) * (Math.sin(TAU * hz * t) + 0.25 * Math.sin(TAU * 2 * hz * t)));

const wav = Buffer.alloc(44 + length * 2);
wav.write("RIFF", 0); wav.writeUInt32LE(36 + length * 2, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(RATE, 24);
wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(length * 2, 40);
bed.forEach((s, i) => wav.writeInt16LE(Math.round(Math.tanh(s) * 32000), 44 + i * 2));
writeFileSync("public/bed.wav", wav);

// The whisper is much quieter than the rest: even it out, then raise everything to phone level.
execFileSync("ffmpeg", [
  "-loglevel", "error", "-y", "-i", "public/voiceover-original.mp3",
  "-af", "highpass=f=70,acompressor=threshold=-26dB:ratio=3:attack=8:release=160:makeup=3,loudnorm=I=-15:TP=-2:LRA=7,aresample=48000",
  "-c:a", "pcm_s16le", "public/voice.wav",
], { stdio: "inherit" });
