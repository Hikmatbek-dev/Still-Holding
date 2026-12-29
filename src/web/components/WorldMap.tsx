import geo from "../../shared/geo.json";
import type { I18n } from "../../shared/i18n";
import type { RecentHand } from "../../shared/types";

/** Repeatable pseudo-random numbers from the hand's id, so a dot does not jump around. */
const noise = (seed: number) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/** A random place near the middle of the country. The real place is unknown to us. */
function pointOf(hand: RecentHand): [number, number] | null {
  const centre = (geo as unknown as Record<string, [number, number, number]>)[hand.country];
  if (!centre) return null;
  const angle = noise(hand.id) * 2 * Math.PI;
  const distance = Math.sqrt(noise(hand.id + 0.5)) * Math.max(3, centre[2]);
  return [Math.round(centre[0] + Math.cos(angle) * distance), Math.round(centre[1] + Math.sin(angle) * distance)];
}

export function WorldMap({ hands, t }: { hands: RecentHand[]; t: I18n }) {
  const points = hands.flatMap((hand) => {
    const point = pointOf(hand);
    return point ? [{ id: hand.id, x: point[0], y: point[1] }] : [];
  });
  const last = points.at(-1);
  return (
    <svg class="map" viewBox="0 0 1000 392" role="img" aria-label={t.m.home.map}>
      {points.slice(1).map((p, i) => {
        const from = points[i]!;
        const lift = Math.min(60, Math.hypot(p.x - from.x, p.y - from.y) / 5);
        return (
          <path
            key={p.id}
            class={p === last ? "link newest" : "link"}
            style={{ opacity: p === last ? 1 : 0.08 + 0.4 * ((i + 1) / points.length) ** 2 }}
            d={`M${from.x} ${from.y}Q${(from.x + p.x) / 2} ${(from.y + p.y) / 2 - lift} ${p.x} ${p.y}`}
          />
        );
      })}
      {points.map((p) => <circle key={p.id} class={p === last ? "newest" : ""} cx={p.x} cy={p.y} r={p === last ? 6 : 2.5} />)}
    </svg>
  );
}
