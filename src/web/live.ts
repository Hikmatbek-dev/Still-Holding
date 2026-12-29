import { useEffect, useRef, useState } from "preact/hooks";
import { appendHands } from "../shared/i18n";
import type { LiveMessage, PublicState, RecentHand } from "../shared/types";
import { getApiOrigin, getRecent, getState } from "./client";

const POLL_MS = 10_000;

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

  const apply = (next: PublicState) => {
    offset.current = next.serverNow - Date.now();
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
    const ticker = setInterval(() => setNow(Date.now() + offset.current), 1000);
    if (isStatic) return () => clearInterval(ticker);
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
