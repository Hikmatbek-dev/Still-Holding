import type { Boot } from "../../shared/boot";
import { makeI18n, type I18n } from "../../shared/i18n";
import { Admin } from "./Admin";
import { Embed } from "./Embed";
import { Home } from "./Home";
import { MadeSign } from "./MadeSign";
import { AboutPage, ChainsPage, CountriesPage, HandPage, NotFoundPage, PrivacyPage } from "./pages";

const PAGES = {
  home: Home,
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
    <a href={href} aria-current={boot.path === href ? "page" : undefined}>{label}</a>
  );
  return (
    <>
      <header>
        <a class="wordmark" href="/" aria-label="Still Holding">Still Holding</a>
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
            <a href={`${boot.path}?lang=${code}`} lang={code} hreflang={code} aria-current={code === boot.lang ? "true" : undefined}>{name}</a>
          ))}
        </nav>
        <p>
          {link("/privacy", nav.privacy)}
          <MadeSign text={nav.madeBy} />
        </p>
      </footer>
    </>
  );
}
