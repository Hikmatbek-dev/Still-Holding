// k6 load test: 2 000 hands a minute and 20 000 open WebSockets.
//   k6 run load/load.js                                              local dev server
//   k6 run -e BASE=https://staging... -e LOAD_TEST_KEY=... load/load.js
// Smaller: -e HOLDS=600 -e SOCKETS=1000 -e SECONDS=30. Never run it against production.
import { check } from "k6";
import http from "k6/http";
import { Counter, Trend } from "k6/metrics";
import { WebSocket } from "k6/websockets";

const BASE = __ENV.BASE || "http://localhost:8787";
const HOLDS = Number(__ENV.HOLDS || 2000);
const SOCKETS = Number(__ENV.SOCKETS || 20000);
const SECONDS = Number(__ENV.SECONDS || 120);
const RAMP = Math.max(5, Math.ceil(SOCKETS / 500));
const COUNTRIES = ["UZ", "JP", "BR", "US", "DE", "IN", "NG", "KZ", "PE", "FR"];

const messages = new Counter("ws_messages");
const lag = new Trend("ws_lag_ms", true);
const dropped = new Counter("ws_dropped");

export const options = {
  scenarios: {
    sockets: {
      executor: "ramping-vus", exec: "listen", startVUs: 0, gracefulStop: "5s", gracefulRampDown: "0s",
      stages: [{ duration: `${RAMP}s`, target: SOCKETS }, { duration: `${SECONDS}s`, target: SOCKETS }],
    },
    holds: {
      executor: "constant-arrival-rate", exec: "hold", startTime: `${RAMP}s`, rate: HOLDS, timeUnit: "1m", duration: `${SECONDS}s`,
      preAllocatedVUs: 50, maxVUs: 500,
    },
  },
  thresholds: {
    "http_req_duration{scenario:holds}": ["p(95)<500"],
    checks: ["rate>0.99"],
    ws_dropped: ["count<10"],
  },
};

const byte = () => Math.floor(Math.random() * 254) + 1;
const origin = () => ({
  "x-load-test": __ENV.LOAD_TEST_KEY || "",
  "x-dev-ip": `${byte()}.${byte()}.${byte()}.${byte()}`,
  "x-dev-asn": String(100000 + byte()), // not a data centre
  "x-dev-country": COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)],
});
const uuid = () =>
  "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

export function hold() {
  const body = JSON.stringify({ deviceId: uuid(), turnstileToken: "dev", start: true });
  const res = http.post(`${BASE}/api/hold`, body, { headers: { "content-type": "application/json", ...origin() } });
  check(res, { joined: (r) => r.status === 200 });
}

export function listen() {
  const socket = new WebSocket(`${BASE.replace("http", "ws")}/ws`, null, { headers: origin() });
  let open = false;
  let leaving = false;
  socket.onopen = () => {
    open = true;
  };
  socket.onmessage = (event) => {
    if (event.data === "pong") return;
    messages.add(1);
    lag.add(Date.now() - JSON.parse(event.data).state.serverNow);
  };
  socket.onclose = () => {
    if (!open || !leaving) dropped.add(1);
  };
  setTimeout(() => {
    leaving = true;
    socket.close();
  }, (RAMP + SECONDS + 2) * 1000);
}
