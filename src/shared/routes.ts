import type { Page } from "./boot";

/** Pages that search engines may show. */
export const ROUTES: Record<string, Page> = {
  "/": "home", "/new-year-2027": "newYear", "/chains": "chains", "/countries": "countries", "/about": "about", "/privacy": "privacy",
};
export const MAIN_LANGUAGE = "en";

/**
 * Every language has its own address: /about, /ru/about, /uz/about. The one without a prefix
 * is English for search engines and the visitor's own language for people.
 */
export const localPath = (path: string, lang: string) =>
  lang === MAIN_LANGUAGE || !Object.hasOwn(ROUTES, path) ? path : `/${lang}${path === "/" ? "" : path}`;
