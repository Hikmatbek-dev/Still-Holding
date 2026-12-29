import { useLive } from "../live";
import type { PageProps } from "./App";

/** A small live counter for other sites. It polls instead of opening a socket. */
export function Embed({ boot, t }: PageProps) {
  const { state, now } = useLive(boot.state!, [], { useSocket: false, isStatic: boot.static });
  const { chain, status } = state;
  const { home } = t.m;
  const [label, figure] = !chain
    ? [home.waitingTitle, t.countdown(state.launchAt - now)]
    : status === "broken"
      ? [t.fill(home.broken, { number: chain.number }), t.duration(chain.brokenAt! - chain.startedAt)]
      : [home.holdingFor, t.duration(now - chain.startedAt)];
  return (
    <a class="embed" href={`https://${boot.domain}/`} target="_blank" rel="noopener">
      <span class="lead">{label}</span>
      <strong>{figure}</strong>
      <span>{chain ? `${t.count(home.hands, chain.handsCount)} · ${t.count(home.countries, chain.countriesCount)}` : boot.domain}</span>
    </a>
  );
}
