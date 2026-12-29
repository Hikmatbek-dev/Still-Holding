import type { Boot } from "../../shared/boot";
import { makeI18n, type I18n } from "../../shared/i18n";
import { Admin } from "./Admin";
import { Embed } from "./Embed";
import { Home } from "./Home";
import { localPath } from "../../shared/routes";
import { MadeSign } from "./MadeSign";
import { NewYearPage } from "./NewYear";
import { AboutPage, ChainsPage, CountriesPage, HandPage, NotFoundPage, PrivacyPage } from "./pages";

const PAGES = {
  home: Home,
  newYear: NewYearPage,
  chains: ChainsPage,
  countries: CountriesPage,
  about: AboutPage,
  privacy: PrivacyPage,
  hand: HandPage,
  notFound: NotFoundPage,
  embed: Embed,
  admin: Admin,
};

export interface PageProps {
  boot: Boot;
  t: I18n;
}

export function App({ boot }: { boot: Boot }) {
  const t = makeI18n(boot.lang, boot.messages, boot.regions);
  const { nav } = t.m;
  const Page = PAGES[boot.page];
  if (boot.page === "embed") return <Page boot={boot} t={t} />;
  const link = (href: string, label: string) => (
    <a href={localPath(href, boot.lang)} aria-current={boot.path === href ? "page" : undefined}>{label}</a>
  );
  return (
    <>
      <header>
        <a class="wordmark" href={localPath("/", boot.lang)} aria-label="Still Holding">
          <svg viewBox="0 0 42 15" aria-hidden="true"><path d="M4 6.5h34v2H4z" /><circle cx="4" cy="7.5" r="4" /><circle cx="21" cy="7.5" r="7" /><circle cx="38" cy="7.5" r="4" /></svg>
          Still Holding
        </a>
        <nav>
          {link("/chains", nav.chains)}
          {link("/countries", nav.countries)}
          {link("/about", nav.about)}
        </nav>
      </header>
      <main><Page boot={boot} t={t} /></main>
      <footer>
        <nav class="languages" aria-label={nav.language}>
          {boot.languages.map(({ code, name }) => (
            <a href={localPath(boot.path, code) === boot.path ? `${boot.path}?lang=${code}` : localPath(boot.path, code)} lang={code} hreflang={code} aria-current={code === boot.lang ? "true" : undefined}>{name}</a>
          ))}
        </nav>
        <p>
          {link("/new-year-2027", nav.newYear)}
          {link("/privacy", nav.privacy)}
          <MadeSign text={nav.madeBy} />
        </p>
      </footer>
    </>
  );
}
