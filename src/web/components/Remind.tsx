import { useEffect, useState } from "preact/hooks";
import type { Boot } from "../../shared/boot";
import { currentReminder, turnOff, turnOn, type ReminderKind } from "../push";
import type { PageProps } from "./App";

type Status = "hidden" | "ios" | "off" | "busy" | "on" | "denied" | "failed";

/** One button for reminders. Nothing is asked for or stored until it is pressed. */
export function Remind({ boot, t, kind }: { boot: Boot; t: PageProps["t"]; kind: ReminderKind }) {
  const { remind } = t.m;
  const [status, setStatus] = useState<Status>("hidden");

  useEffect(() => {
    if (!boot.vapidPublicKey) return;
    if (!("PushManager" in window) || !("serviceWorker" in navigator)) {
      // iPhones allow push only for sites on the Home Screen.
      if (/iPhone|iPad/.test(navigator.userAgent)) setStatus("ios");
      return;
    }
    currentReminder(kind).then((on) => setStatus(on ? "on" : "off")).catch(() => setStatus("off"));
  }, []);

  const enable = async () => {
    setStatus("busy");
    try {
      setStatus((await turnOn(kind, boot.vapidPublicKey, boot.lang)) ? "on" : "denied");
    } catch {
      setStatus("failed");
    }
  };
  const disable = async () => {
    await turnOff().catch(() => undefined);
    setStatus("off");
  };

  if (status === "hidden") return null;
  if (status === "ios") return <p class="note">{remind.ios}</p>;
  if (status === "on") return <p class="note" role="status">{remind.on} <button type="button" class="plain" onClick={disable}>{remind.off}</button></p>;
  return (
    <div>
      <button type="button" class="button small quiet" disabled={status === "busy"} onClick={enable}>{remind[kind]}</button>
      {(status === "denied" || status === "failed") && <p class="note" role="status">{remind[status]}</p>}
    </div>
  );
}
