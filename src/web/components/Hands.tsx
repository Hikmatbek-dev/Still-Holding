import { MY_HAND, THEIR_HAND } from "../../shared/hands";

/** Two hands that reach for each other and clasp when somebody joins. */
export const Hands = ({ clasped }: { clasped: boolean }) => (
  <svg class={clasped ? "hands clasped" : "hands"} viewBox="0 0 320 96" aria-hidden="true">
    <g class="theirs"><path d={THEIR_HAND} /></g>
    <g class="mine"><path d={MY_HAND} /></g>
  </svg>
);
