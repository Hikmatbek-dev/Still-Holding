import React from "react";
import { AMBER, CENTRE, LINE_Y, clamp, easeOut, mix, noise, ramp, spring } from "./style";
import { BEATS, CUT, JOIN, SNAP, TAP } from "./timing.js";
import { WORLD_PATH } from "./world";

const MAP_SCALE = 1.02;
const MAP_LEFT = CENTRE - 500 * MAP_SCALE;
const MAP_TOP = LINE_Y - 196 * MAP_SCALE;
const SPACING = 135;
const KHIVA = 8;

// West to east, so that the same chain can lie on the map and then straighten into a line.
const PLACES: [lon: number, lat: number][] = [
  [-118, 34], [-99, 19], [-77, -12], [-74, 41], [-47, -23], [-17, 15], [0, 51], [31, 30],
  [60.4, 41.4], // Khiva, where the chain begins
  [77, 28], [100, 14], [107, -6], [121, 15], [127, 37], [140, 36], [151, -34], [175, -37],
];

interface Point {
  x: number;
  y: number;
}

const mapPoint = ([lon, lat]: [number, number]): Point => ({
  x: MAP_LEFT + (lon + 180) * (1000 / 360) * MAP_SCALE,
  y: MAP_TOP + (84 - lat) * (1000 / 360) * MAP_SCALE,
});

/** Heartbeats leave the centre and run along the line both ways. */
function pulse(x: number, t: number): number {
  let y = 0;
  for (const beat of BEATS) {
    const age = t - beat;
    if (age < 0 || age > 1) continue;
    const u = (Math.abs(x - CENTRE) - age * 1500) / 38;
    y += (-62 * Math.exp(-u * u) + 34 * Math.exp(-((u + 1.7) ** 2)) + 12 * Math.exp(-((u - 1.8) ** 2))) * (1 - age);
  }
  return y;
}

const lastBeat = (t: number) => t - (BEATS.filter((beat) => beat <= t).at(-1) ?? -9);

export const Chain: React.FC<{ t: number }> = ({ t }) => {
  // The first frame is the last frame's line, pulling together into one hand.
  const opening = 1 - easeOut(t, 0, 0.5);
  const onMap = ramp(t, CUT.map - 0.3, CUT.map + 0.15);
  const straight = t < CUT.map - 0.3 ? 1 : ramp(t, CUT.button - 0.25, CUT.button + 0.35);
  const tapped = spring(t, TAP + 0.18, 8);
  const torn = t >= SNAP ? spring(t, SNAP, 7) * (1 - easeOut(t, JOIN - 0.2, JOIN + 0.06)) : 0;
  const joined = spring(t, JOIN - 0.2, 9);

  const points = PLACES.map((place, i): Point => {
    const map = mapPoint(place);
    const left = i <= KHIVA;
    const x = CENTRE + (i - KHIVA) * SPACING - (left ? SPACING * (tapped + joined) : 0) + (left ? -1 : 1) * 62 * torn;
    if (t < CUT.map - 0.3) return { x: CENTRE + (i - KHIVA) * SPACING * opening, y: LINE_Y };
    if (i === KHIVA && t < CUT.map + 0.2) return { x: mix(CENTRE, map.x, onMap), y: mix(LINE_Y, map.y, onMap) };
    return { x: mix(map.x, x, straight), y: mix(map.y, LINE_Y, straight) };
  });

  // Hands that join later stand between Khiva and its eastern neighbour, newest on the right.
  type Hand = Point & { shown: number; size: number };
  const base = points.map((p, i): Hand => {
    const distance = Math.abs(i - KHIVA);
    const shown = t < CUT.map ? (i === KHIVA ? 1 : clamp(opening * 3)) : ramp(t, CUT.map + 0.1 + distance * 0.13, CUT.map + 0.25 + distance * 0.13);
    return { ...p, shown, size: 1 };
  });
  const newcomers: Hand[] = [];
  if (t >= TAP + 0.1) {
    const rise = easeOut(t, TAP + 0.1, TAP + 0.5);
    newcomers.push({ x: CENTRE - SPACING * joined - 62 * torn, y: mix(1110, LINE_Y, rise), shown: 1, size: 1 + 0.9 * (1 - ramp(t, TAP + 0.5, TAP + 1.1)) });
  }
  if (t >= CUT.join - 0.1) {
    const rise = easeOut(t, CUT.join - 0.1, JOIN);
    newcomers.push({ x: CENTRE, y: mix(1330, LINE_Y, rise), shown: ramp(t, CUT.join - 0.1, CUT.join + 0.1), size: 1 + 1.2 * (1 - ramp(t, JOIN + 0.3, JOIN + 1.3)) });
  }
  const hands = [...base.slice(0, KHIVA + 1), ...newcomers, ...base.slice(KHIVA + 1)];
  const seam = KHIVA + 1; // where the right-hand part begins, counted without the newcomers

  const swing = (x: number) => (torn > 0 ? torn * 95 * Math.exp(-Math.abs(x - CENTRE) / 130) * (1 + 0.25 * Math.sin((t - SNAP) * 14) * Math.exp(-(t - SNAP) * 3)) : 0);
  const lift = (p: Point): number => p.y + pulse(p.x, t) * straight * ramp(t, 0.6, 0.9) * (torn > 0 ? 1 - torn : 1) + swing(p.x);

  const isLoose = (i: number) => {
    // Newcomers hang on to the line only once they have arrived.
    if (t < TAP + 0.42 && newcomers.length === 1) return i === KHIVA + 1;
    return t < JOIN && newcomers.length === 2 && i === KHIVA + 2;
  };
  const linked = hands.map((hand, i) => ({ hand, i })).filter(({ i }) => !isLoose(i));
  const links = linked.slice(1).flatMap(({ hand: b, i }, n) => {
    const a = linked[n]!.hand;
    const crossesGap = t >= SNAP && t < JOIN && i === hands.length - (PLACES.length - seam);
    if (crossesGap) return [];
    const steps = 26;
    const arc = Math.min(46, Math.hypot(b.x - a.x, b.y - a.y) / 6) * (1 - straight);
    const path = Array.from({ length: steps + 1 }, (_, s) => {
      const k = s / steps;
      const x = mix(a.x, b.x, k);
      return `${x.toFixed(1)} ${(lift({ x, y: mix(a.y, b.y, k) }) - arc * 4 * k * (1 - k)).toFixed(1)}`;
    });
    return [{ d: `M${path.join("L")}`, opacity: Math.min(a.shown, b.shown), key: i }];
  });

  const danger = ramp(t, 7.9, 8.3) * (t < SNAP ? 1 : 0);
  const flicker = 1 - danger * 0.65 * noise(Math.floor(t * 20)) * (noise(Math.floor(t * 20) + 50) > 0.35 ? 1 : 0);
  const strong = ramp(t, JOIN - 0.05, JOIN + 0.1) * (1 - 0.6 * ramp(t, 12.6, 14));
  const glow = 0.75 + 0.45 * Math.exp(-lastBeat(t) * 5) + 0.6 * strong;
  const dim = 1 - 0.45 * torn;
  const alone = 1 + 1.4 * (1 - ramp(t, CUT.map - 0.3, CUT.map + 0.3));

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{ position: "absolute", overflow: "visible" }}>
      <defs>
        <radialGradient id="glow">
          <stop offset="0" stopColor={AMBER} stopOpacity={0.75} />
          <stop offset="0.35" stopColor={AMBER} stopOpacity={0.22} />
          <stop offset="1" stopColor={AMBER} stopOpacity={0} />
        </radialGradient>
      </defs>
      <path
        d={WORLD_PATH}
        transform={`translate(${MAP_LEFT} ${MAP_TOP}) scale(${MAP_SCALE})`}
        fill="#121212" stroke="#7d7d7d" strokeWidth={1.2}
        opacity={ramp(t, CUT.map - 0.15, CUT.map + 0.25) * (1 - ramp(t, CUT.button - 0.3, CUT.button))}
      />
      <g opacity={flicker * dim}>
        {links.map(({ d, opacity, key }) => (
          <g key={key} fill="none" stroke={AMBER} strokeLinecap="round" opacity={opacity}>
            <path d={d} strokeWidth={26} opacity={0.07 * glow} />
            <path d={d} strokeWidth={13} opacity={0.14 * glow} />
            <path d={d} strokeWidth={4 + 2 * strong} />
          </g>
        ))}
      </g>
      <g opacity={dim}>
        {hands.map((hand, i) => {
          const y = isLoose(i) ? hand.y : lift(hand);
          const size = hand.size * (i === KHIVA && t < CUT.map + 0.3 ? alone : 1) * (0.62 + 0.38 * straight);
          return (
            <g key={i} opacity={hand.shown}>
              <circle cx={hand.x} cy={y} r={62 * size * glow} fill="url(#glow)" />
              <circle cx={hand.x} cy={y} r={13 * size} fill={AMBER} />
              <circle cx={hand.x} cy={y} r={6 * size} fill="#FFF1D9" />
            </g>
          );
        })}
      </g>
    </svg>
  );
};
