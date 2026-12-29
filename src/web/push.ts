import { getApiOrigin, post } from "./client";

export type ReminderKind = "launch" | "danger";

const KEY = "sh_remind";
const kinds = () => (localStorage.getItem(KEY) ?? "").split(",").filter(Boolean);

export async function currentReminder(kind: ReminderKind): Promise<boolean> {
  const registration = await navigator.serviceWorker.getRegistration();
  return kinds().includes(kind) && Boolean(await registration?.pushManager.getSubscription());
}

/** Returns false when the visitor said no to notifications. */
export async function turnOn(kind: ReminderKind, vapidPublicKey: string, lang: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== "granted") return false;
  await navigator.serviceWorker.register(`/sw.js?api=${encodeURIComponent(getApiOrigin())}`);
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidPublicKey });
  const { endpoint, keys } = subscription.toJSON();
  const res = await post("/api/push/subscribe", { endpoint, keys, lang, kind });
  if (!res.ok) throw new Error(String(res.status));
  localStorage.setItem(KEY, [...new Set([...kinds(), kind])].join());
  return true;
}

export async function turnOff(): Promise<void> {
  localStorage.removeItem(KEY);
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await post("/api/push/unsubscribe", { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}
