import { useEffect, useRef, useState } from "preact/hooks";
import { appendHands } from "../shared/i18n";
import type { LiveMessage, PublicState, RecentHand } from "../shared/types";
import { getApiOrigin, getRecent, getState } from "./client";

const POLL_MS = 10_000;
/** The server starts the chain. This is how long after zero the page asks by itself, spread so that not everyone asks at once. */
const START_GRACE_MS = 1_500;

/**
 * Before the Worker is connected the page is a plain file. It takes the time from the host's
 * answers, and loads itself anew as soon as a chain answers. A page left open must not miss the start.
 */
function watchForChain(launchAt: number, setOffset: (ms: number) => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const ask = async (first: boolean) => {
    const res = await fetch("/api/state", { cache: "no-store" }).catch(() => null);
    const date = Date.parse(res?.headers.get("date") ?? "");
    if (date) setOffset(date - Date.now());
    if (res?.ok && !first) return location.reload();
    const serverNow = date || Date.now();
    const pause = Math.min(300_000, Math.max(POLL_MS, launchAt - serverNow));
    timer = setTimeout(ask, pause * (1 + Math.random() / 5), false);
  };
  void ask(true);
  return () => clearTimeout(timer);
}

/**
 * The live chain: WebSocket first, polling every 10 seconds while it is down.
 * `now` follows the server's clock; the device's clock only measures time passed.
 */
export function useLive(initial: PublicState, initialHands: RecentHand[], { useSocket = true, isStatic = false } = {}) {
  const [state, setState] = useState(initial);
  const [hands, setHands] = useState(initialHands);
  const [now, setNow] = useState(initial.serverNow);
  const [online, setOnline] = useState(true);
  const offset = useRef(0);
  const latest = useRef(initial);

  const apply = (next: PublicState) => {
    offset.current = next.serverNow - Date.now();
    latest.current = next;
    setState(next);
    setNow(next.serverNow);
  };
  const refresh = async () => {
    const [next, recent] = await Promise.all([getState(), useSocket ? getRecent() : []]);
    apply(next);
    setHands((known) => appendHands(known, recent));
    setOnline(true);
  };

  useEffect(() => {
    offset.current = isStatic ? 0 : initial.serverNow - performance.timeOrigin - performance.now();
    setNow(Date.now() + offset.current);
    let askAt = initial.launchAt + START_GRACE_MS * (1 + Math.random());
    const ticker = setInterval(() => {
      const serverNow = Date.now() + offset.current;
      setNow(serverNow);
      // Normally the socket has already brought the start.
      if (isStatic || latest.current.status !== "waiting" || serverNow < askAt) return;
      askAt = serverNow + 5_000;
      refresh().catch(() => setOnline(false));
    }, 1000);
    if (isStatic) {
      const stop = watchForChain(initial.launchAt, (ms) => (offset.current = ms));
      return () => {
        clearInterval(ticker);
        stop();
      };
    }
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(`${(getApiOrigin() || location.origin).replace("http", "ws")}/ws`);
      socket.onopen = () => {
        attempts = 0;
        setOnline(true);
      };
      socket.onmessage = (event) => {
        if (event.data === "pong") return;
        const message = JSON.parse(event.data as string) as LiveMessage;
        apply(message.state);
        setHands((known) => appendHands(known, message.hands));
      };
      socket.onclose = () => {
        socket = null;
        if (closed) return;
        // Random, growing pauses: a server restart must not bring everyone back in the same second.
        retry = setTimeout(connect, Math.min(60_000, 2_000 * 2 ** attempts++) * (0.5 + Math.random()));
      };
    };
    if (useSocket) connect();

    const poll = setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send("ping");
      } else if (!document.hidden) {
        refresh().catch(() => setOnline(false));
      }
    }, POLL_MS);

    return () => {
      closed = true;
      clearInterval(ticker);
      clearInterval(poll);
      clearTimeout(retry);
      socket?.close();
    };
  }, []);

  return { state, hands, now, online, refresh };
}
