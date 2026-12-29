import type { HoldResult, PublicState } from "../shared/types";

/** A random id, the only thing that tells one device from another. */
export function deviceId(): string {
  let id = localStorage.getItem("sh_id") ?? document.cookie.match(/(?:^|; )sh_id=([^;]+)/)?.[1];
  id ??= crypto.randomUUID();
  localStorage.setItem("sh_id", id);
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `sh_id=${id}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  return id;
}

export const getState = () => fetch("/api/state").then((r) => r.json() as Promise<PublicState>);

export async function postHold(body: Record<string, unknown>): Promise<HoldResult> {
  const res = await fetch("/api/hold", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deviceId: deviceId(), ...body }),
  });
  return res.json();
}
