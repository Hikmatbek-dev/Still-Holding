import type { ChainSummary } from "../../shared/types";
import { localPath } from "../../shared/routes";
import type { PageProps } from "./App";

const heldFor = (chain: ChainSummary, now: number) => (chain.brokenAt ?? now) - chain.startedAt;

export function ChainsPage({ boot, t }: PageProps) {
  const text = t.m.chains;
  const { chains, generatedAt } = boot.stats!;
  const best = chains.reduce<ChainSummary | null>(
    (a, b) => (a && heldFor(a, generatedAt) >= heldFor(b, generatedAt) ? a : b),
    null,
  );
  if (!best) return <><h1>{text.title}</h1><p>{text.empty}</p></>;
  return (
    <>
      <h1>{text.title}</h1>
      <section class="highlight">
        <h2>{text.record}</h2>
        <p class="figure">{t.duration(heldFor(best, generatedAt))}</p>
        <p>{text.number} #{best.number} · {t.count(t.m.home.hands, best.handsCount)}</p>
      </section>
      <div class="table" tabIndex={0} role="region" aria-label={text.title}>
        <table>
          <thead>
            <tr><th scope="col">{text.number}</th><th scope="col">{text.duration}</th><th scope="col" class="num">{text.hands}</th><th scope="col" class="num">{text.countries}</th><th scope="col">{text.last}</th></tr>
          </thead>
          <tbody>
            {chains.map((chain) => (
              <tr>
                <th scope="row">#{chain.number}</th>
                <td>{t.duration(heldFor(chain, generatedAt))}{chain.brokenAt === null && <span class="live"> {text.live}</span>}</td>
                <td class="num">{t.n(chain.handsCount)}</td>
                <td class="num">{t.n(chain.countriesCount)}</td>
                <td>{chain.lastCountry && t.place(chain.lastCountry)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function CountriesPage({ boot, t }: PageProps) {
  const text = t.m.countries;
  const { countries } = boot.stats!;
  if (countries.length === 0) return <><h1>{text.title}</h1><p>{text.empty}</p></>;
  return (
    <>
      <h1>{text.title}</h1>
      <div class="table" tabIndex={0} role="region" aria-label={text.title}>
        <table>
          <thead>
            <tr><th scope="col">{text.country}</th><th scope="col" class="num">{text.today}</th><th scope="col" class="num">{text.total}</th><th scope="col" class="num">{text.saves}</th></tr>
          </thead>
          <tbody>
            {countries.map((row) => (
              <tr>
                <th scope="row">{t.place(row.country)}</th>
                <td class="num">{t.n(row.today)}</td>
                <td class="num">{t.n(row.total)}</td>
                <td class="num">{t.n(row.saves)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="note">{text.note}</p>
    </>
  );
}

const Sections = ({ sections }: { sections: { title: string; body: string[] }[] }) => (
  <>
    {sections.map((section) => (
      <section>
        <h2>{section.title}</h2>
        {section.body.map((paragraph) => <p>{paragraph}</p>)}
      </section>
    ))}
  </>
);

export const Questions = ({ title, items }: { title: string; items: { q: string; a: string }[] }) => (
  <section class="questions">
    <h2>{title}</h2>
    {items.map(({ q, a }) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}
  </section>
);

export function AboutPage({ boot, t }: PageProps) {
  const { about } = t.m;
  return (
    <article>
      <h1>{about.title}</h1>
      <Sections sections={about.sections} />
      <Questions {...about.questions} />
      <section>
        <h2>{about.embed}</h2>
        <p>{about.embedNote}</p>
        <pre tabIndex={0}>{`<iframe src="https://${boot.domain}/embed" width="320" height="150" style="border:0" title="Still Holding"></iframe>`}</pre>
      </section>
      {boot.contactEmail && (
        <p><a href={`mailto:${boot.contactEmail}`}>{t.fill(about.contact, { email: boot.contactEmail })}</a></p>
      )}
    </article>
  );
}

export const PrivacyPage = ({ t }: PageProps) => (
  <article>
    <h1>{t.m.privacy.title}</h1>
    <Sections sections={t.m.privacy.sections} />
  </article>
);

export function HandPage({ boot, t }: PageProps) {
  const hand = boot.hand!;
  const text = t.m.hand;
  return (
    <div class="hand-page">
      <h1>{t.fill(text.title, { position: t.n(hand.position) })}</h1>
      <p>{t.fill(text.from, { who: t.who(hand), chain: hand.chain, time: t.dateTime(hand.at) })}</p>
      <Badges hand={hand} t={t} />
      <a class="button" href={`${localPath("/", t.lang)}?from=${hand.id}`}>{text.cta}</a>
    </div>
  );
}

export function Badges({ hand, t }: { hand: { isFirst: boolean; isSaver: boolean; chain: number }; t: PageProps["t"] }) {
  if (!hand.isFirst && !hand.isSaver) return null;
  return (
    <p class="badges">
      {hand.isFirst && <span>{t.fill(t.m.hold.first, { number: hand.chain })}</span>}
      {hand.isSaver && <span>{t.m.hold.saver}</span>}
    </p>
  );
}

export function NotFoundPage({ t }: PageProps) {
  const text = t.m.notFound;
  return (
    <div class="hand-page lost">
      <h1>{text.title}</h1>
      <p>{text.body}</p>
      <a class="button" href={localPath("/", t.lang)}>{text.back}</a>
    </div>
  );
}
