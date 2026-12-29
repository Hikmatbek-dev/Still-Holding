import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { HoldResult, PublicState } from "../shared/types";
import { getState, postHold } from "./client";

// Plain UI of M1. It shows that the rules work; M2 replaces it.
const clock = (ms: number) => new Date(Math.max(0, ms)).toISOString().slice(11, 19);

function App() {
  const [state, setState] = useState<PublicState>();
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<HoldResult>();
  const [, tick] = useState(0);

  const refresh = async () => {
    const next = await getState();
    setOffset(next.serverNow - Date.now());
    setState(next);
  };
  useEffect(() => {
    void refresh();
    const timers = [setInterval(refresh, 10_000), setInterval(() => tick((n) => n + 1), 1000)];
    return () => timers.forEach(clearInterval);
  }, []);

  if (!state) return null;
  const now = Date.now() + offset;
  const { chain } = state;
  const hold = async () => {
    setResult(await postHold({ turnstileToken: "dev", start: state.status === "broken" }));
    await refresh();
  };
  return (
    <main>
      <h1>Still Holding</h1>
      <p>Status: {state.status}</p>
      {chain && <p>Chain #{chain.number}: {chain.handsCount} hands, {chain.countriesCount} countries</p>}
      {state.status === "active" && <p>Breaks in {clock(chain!.deadline - now)}</p>}
      <button onClick={hold}>{state.status === "broken" ? `Start Chain #${chain!.number + 1}` : "Hold on"}</button>
      {result && <pre>{JSON.stringify(result, null, 2)}</pre>}
    </main>
  );
}

render(<App />, document.getElementById("app")!);
