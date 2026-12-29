/** Two hands that reach for each other and clasp when somebody joins. */
export const Hands = ({ clasped }: { clasped: boolean }) => (
  <svg class={clasped ? "hands clasped" : "hands"} viewBox="0 0 320 96" aria-hidden="true">
    <g class="theirs">
      <path d="M-60 32H92c10 0 16-10 28-10h26c9 0 9 12 0 12h-16 34c10 0 10 13 0 13h-4c9 0 9 12 0 12h-6c8 0 8 11 0 11h-34c-14 0-20-6-30-6H-60z" />
    </g>
    <g class="mine">
      <path d="M380 32H228c-10 0-16-10-28-10h-26c-9 0-9 12 0 12h16-34c-10 0-10 13 0 13h4c-9 0-9 12 0 12h6c-8 0-8 11 0 11h34c14 0 20-6 30-6h150z" />
    </g>
  </svg>
);
