import { makeI18n, type Messages } from "../shared/i18n";
import { locales } from "../shared/locales.gen";
import type { ChainInfo } from "../shared/types";
import type { PushKind } from "./store";

const all = locales as unknown as Record<string, Messages>;

export const hasLanguage = (code: string) => Object.hasOwn(all, code);

/** What the service worker shows. */
export function pushPayload(kind: PushKind, lang: string, chain: ChainInfo) {
  const messages = all[lang] ?? all.en!;
  const { m, fill, duration } = makeI18n(all[lang] ? lang : "en", messages, {});
  const { push } = m;
  const text = {
    launch: [push.launchTitle, push.launchBody],
    danger: [push.dangerTitle, fill(push.dangerBody, { minutes: 10 })],
    broken: [push.brokenTitle, fill(push.brokenBody, { number: chain.number, duration: duration((chain.brokenAt ?? chain.deadline) - chain.startedAt) })],
  }[kind] as [string, string];
  return { title: text[0], body: text[1], tag: kind, stop: push.stop };
}
