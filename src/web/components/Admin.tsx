import { useEffect, useState } from "preact/hooks";
import geo from "../../shared/geo.json";
import type { Visitors } from "../../shared/types";
import { getVisitors } from "../client";
import type { PageProps } from "./App";

type Period = "today" | "week" | "total";
const PERIODS: Period[] = ["today", "week", "total"];
const KEY = "sh_admin";
const REFRESH_MS = 30_000;

/** The owner's page: how many devices came, and from where. */
export function Admin({ t }: PageProps) {
  const { admin } = t.m;
  // Kept until the tab is closed.
  const [entry, setEntry] = useState<{ login: string; password: string } | null>(null);
  const [data, setData] = useState<Visitors | null>(null);
  const [problem, setProblem] = useState<"wrong" | "offline" | null>(null);

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) setEntry(JSON.parse(saved));
  }, []);

  useEffect(() => {
    if (!entry) return;
    let left = false;
    const load = async () => {
      try {
        const next = await getVisitors(entry.login, entry.password);
        if (left) return;
        setProblem(next ? null : "wrong");
        setData(next);
        if (next) sessionStorage.setItem(KEY, JSON.stringify(entry));
        else setEntry(null);
      } catch {
        if (!left) setProblem("offline");
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      left = true;
      clearInterval(timer);
    };
  }, [entry]);

  const signIn = (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    setProblem(null);
    setEntry({ login: String(form.get("login")).trim(), password: String(form.get("password")).trim() });
  };
  const signOut = () => {
    sessionStorage.removeItem(KEY);
    setEntry(null);
    setData(null);
  };

  if (!data) {
    return (
      <form class="sign-in" method="post" onSubmit={signIn}>
        <h1>{admin.title}</h1>
        <label>{admin.login}<input name="login" required autocomplete="username" autocapitalize="none" /></label>
        <label>{admin.password}<input name="password" type="password" required autocomplete="current-password" /></label>
        {problem && <p class="failure" role="alert">{admin[problem]}</p>}
        <button class="button small">{admin.enter}</button>
      </form>
    );
  }

  const { countries } = data;
  const most = Math.max(1, ...countries.map((row) => row.total));
  return (
    <div class="admin">
      <h1>{admin.title}</h1>
      <dl class="sums">
        {PERIODS.map((period) => (
          <div key={period}><dt>{admin[period]}</dt><dd>{t.n(countries.reduce((sum, row) => sum + row[period], 0))}</dd></div>
        ))}
      </dl>
      <svg class="map" viewBox="0 0 1000 392" role="img" aria-label={admin.map}>
        {countries.map((row) => {
          const place = (geo as unknown as Record<string, number[]>)[row.country];
          // The area, not the width, grows with the number.
          return place && <circle key={row.country} cx={place[0]} cy={place[1]} r={5 + 23 * Math.sqrt(row.total / most)}><title>{`${t.place(row.country)}: ${t.n(row.total)}`}</title></circle>;
        })}
      </svg>
      {countries.length === 0 ? <p>{admin.empty}</p> : (
        <div class="table" tabIndex={0} role="region" aria-label={admin.title}>
          <table>
            <thead><tr><th scope="col">{admin.country}</th>{PERIODS.map((period) => <th key={period} scope="col" class="num">{admin[period]}</th>)}</tr></thead>
            <tbody>
              {countries.map((row) => (
                <tr key={row.country}><th scope="row">{t.place(row.country)}</th>{PERIODS.map((period) => <td key={period} class="num">{t.n(row[period])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {problem && <p class="failure" role="status">{admin.offline}</p>}
      <p class="note">{admin.note} <button type="button" class="plain" onClick={signOut}>{admin.exit}</button></p>
    </div>
  );
}
