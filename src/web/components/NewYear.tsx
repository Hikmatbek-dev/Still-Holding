import { useEffect, useState } from "preact/hooks";
import midnights from "../../shared/midnights.json";
import { localPath } from "../../shared/routes";
import type { PageProps } from "./App";
import { Questions } from "./pages";

/** Minutes ahead of UTC in the city that each language names in newYear.local. */
const CITY_OFFSET: Record<string, number> = { en: -300, ru: 180, uz: 300 };
/** The first moment of 2027 at UTC. */
const NEW_YEAR = Date.UTC(2027, 0, 1);
const MINUTE = 60_000;

function zone(minutes: number): string {
  const rest = Math.abs(minutes) % 60;
  return `UTC${minutes < 0 ? "−" : "+"}${Math.floor(Math.abs(minutes) / 60)}${rest ? `:${rest}` : ""}`;
}

/** The order in which the countries enter 2027. */
export function NewYearPage({ boot, t }: PageProps) {
  const text = t.m.newYear;
  // The server knows neither the visitor's clock nor their time zone.
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = new Date(2027, 0, 1).getTime() - now;
  const at = (offset: number, seenFrom: number) => {
    const time = new Date(NEW_YEAR + (seenFrom - offset) * MINUTE);
    return `${time.getTime() < NEW_YEAR ? text.before : text.after}, ${time.toISOString().slice(11, 16)}`;
  };
  return (
    <article>
      <h1>{text.title}</h1>
      <div class="intro">{text.lead.map((line) => <p key={line}>{t.fill(line, { count: midnights.length })}</p>)}</div>
      <p class="highlight">
        {now > 0 && left <= 0 ? text.here : <>{text.yours}<span class="figure">{now ? t.duration(left) : "–"}</span></>}
      </p>
      <h2>{text.order}</h2>
      <div class="table" tabIndex={0} role="region" aria-label={text.order}>
        <table class="midnights">
          <thead><tr><th scope="col">{text.utc}</th><th scope="col">{text.local}</th><th scope="col">{text.zone}</th><th scope="col">{text.places}</th></tr></thead>
          <tbody>
            {(midnights as [number, string[]][]).map(([offset, countries]) => (
              <tr key={offset} class={now >= NEW_YEAR - offset * MINUTE ? "arrived" : undefined}>
                <td data-label={text.utc}>{at(offset, 0)}</td><td data-label={text.local}>{at(offset, CITY_OFFSET[t.lang] ?? 0)}</td><td>{zone(offset)}</td>
                <td>{countries.map((code) => t.country(code)).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="note">{text.note}</p>
      <p class="chain-link">{text.chain} <a href={localPath("/", boot.lang)}>{text.go}</a></p>
      <Questions {...text.questions} />
    </article>
  );
}
