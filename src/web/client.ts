import type { DeviceInfo, HoldResult, HoldSuccess, PublicState, RecentHand, Visitors } from "../shared/types";

/**
 * With Vercel in front, the browser talks to the Worker directly: sockets work,
 * and the Worker sees the visitor's address and country, not Vercel's.
 */
let apiOrigin = "";
export const setApiOrigin = (origin: string) => void (apiOrigin = origin);
export const getApiOrigin = () => apiOrigin;

/** A random id, the only thing that tells one device from another. */
export function deviceId(): string {
  let id = localStorage.getItem("sh_id") ?? document.cookie.match(/(?:^|; )sh_id=([^;]+)/)?.[1];
  id ??= crypto.randomUUID();
  localStorage.setItem("sh_id", id);
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `sh_id=${id}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  return id;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(apiOrigin + path);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export const getState = () => get<PublicState>("/api/state");
export const getRecent = () => get<RecentHand[]>("/api/recent");

export const post = (path: string, body: Record<string, unknown>) =>
  fetch(apiOrigin + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deviceId: deviceId(), ...body }),
  });

export const postHold = async (body: Record<string, unknown>): Promise<HoldResult> => (await post("/api/hold", body)).json();

export const getMe = async (): Promise<DeviceInfo> => (await post("/api/me", {})).json();

/** Tells the server once a day that a device from this country came by. Nothing about the device is sent. */
export function countVisit(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem("sh_day") === today) return;
  fetch(`${apiOrigin}/api/visit`, { method: "POST" })
    .then((res) => res.ok && localStorage.setItem("sh_day", today))
    .catch(() => undefined);
}

/** Null when the login or password is wrong. */
export async function getVisitors(login: string, password: string): Promise<Visitors | null> {
  const res = await fetch(`${apiOrigin}/api/visitors`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login, password }),
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** This device's last hand, so that a returning visitor sees it again. */
export function savedHold(): HoldSuccess | null {
  try {
    return JSON.parse(localStorage.getItem("sh_hold") ?? "null");
  } catch {
    return null;
  }
}

export const saveHold = (hold: HoldSuccess) => localStorage.setItem("sh_hold", JSON.stringify(hold));
