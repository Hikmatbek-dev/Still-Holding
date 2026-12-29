import { useRef } from "preact/hooks";
import type { ChainStatus } from "../../shared/types";

const HANDS = 12;

/**
 * The chain across the whole screen. Its light is the time that is left.
 * `lastHand` changes when somebody joins: then a new hand rises into the line.
 */
export function Chain({ status, share = 0, lastHand }: { status: ChainStatus; share?: number; lastHand?: number }) {
  const first = useRef(lastHand);
  const lit = status === "active" || status === "paused" ? share : 0;
  const half = (from: number) => (
    <div class="half">
      {Array.from({ length: HANDS / 2 }, (_, i) => (
        <b key={i} class={(from + i + 0.5) / HANDS < lit ? "lit" : ""} style={{ "--i": from + i }} />
      ))}
    </div>
  );
  return (
    <div class={`chain ${status}`} aria-hidden="true">
      {half(0)}
      {half(HANDS / 2)}
      {lit > 0 && (
        <div class="lit-wire" style={{ clipPath: `inset(-1rem ${((1 - lit) * 100).toFixed(2)}% -1rem 0)` }}>
          {status === "active" && <svg class="beat" viewBox="0 0 90 64"><path d="M0 32H24l5-7 5 7h5l7-27 9 50 7-28 4 5H90" /></svg>}
        </div>
      )}
      {lastHand !== first.current && <i key={lastHand} class="arrival" />}
    </div>
  );
}
