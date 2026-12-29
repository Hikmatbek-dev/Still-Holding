import type en from "../../locales/en.json";
import type { RecentHand } from "./types";

export type Messages = typeof en;

type Vars = Record<string, string | number>;

/**
 * Text helpers of one language. Country names come from the server, because
 * browsers do not know them in every language. The same code runs on the server and in the browser.
 */
export function makeI18n(lang: string, messages: Messages, regions: Record<string, string>) {
  const number = new Intl.NumberFormat(messages.lang.numbers);
  const plural = new Intl.PluralRules(lang);
  const dateTime = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

  const fill = (text: string, vars: Vars = {}) => text.replace(/\{(\w+)\}/g, (all, key: string) => String(vars[key] ?? all));

  const clock = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const two = (n: number) => String(n).padStart(2, "0");
    return { days: Math.floor(s / 86400), time: `${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` };
  };

  const country = (code: string) => regions[code] ?? (code === "XX" ? messages.somewhere : code);

  /** "🇯🇵 Japan" */
  const place = (code: string) => (code === "XX" ? country(code) : `${flag(code)} ${country(code)}`);

  return {
    lang,
    m: messages,
    fill,
    n: (value: number) => number.format(value),
    count: (forms: { other: string }, value: number) =>
      fill((forms as Record<string, string>)[plural.select(value)] ?? forms.other, { n: number.format(value) }),
    /** "3d 04:12:55" */
    duration: (ms: number) => {
      const { days, time } = clock(ms);
      return days > 0 ? `${fill(messages.days, { n: number.format(days) })} ${time}` : time;
    },
    /** "04:12" under an hour, "19:42:10" above. */
    countdown: (ms: number) => {
      const { days, time } = clock(ms);
      if (days > 0) return `${fill(messages.days, { n: number.format(days) })} ${time}`;
      return time.startsWith("00:") ? time.slice(3) : time;
    },
    ago: (ms: number) => {
      const minutes = Math.floor(ms / 60_000);
      return minutes < 1 ? messages.ago.now : fill(messages.ago.minutes, { n: minutes });
    },
    dateTime: (ms: number) => {
      const text = dateTime.format(ms);
      // Some browsers lack month names for smaller languages and print "2027 M01 1".
      return /M\d\d/.test(text) ? new Date(ms).toISOString().slice(0, 16).replace("T", " ") : text;
    },
    country,
    place,
    /** "K. (🇯🇵 Japan)" or just the country. */
    who: (hand: { initial: string | null; country: string }) =>
      hand.initial ? `${hand.initial}. (${place(hand.country)})` : place(hand.country),
  };
}

export type I18n = ReturnType<typeof makeI18n>;

export const flag = (code: string) => String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));

export const appendHands = (known: RecentHand[], added: RecentHand[]) => {
  const last = known.at(-1)?.id ?? 0;
  return [...known, ...added.filter((h) => h.id > last)].slice(-200);
};
