import { useEffect, useRef, useState } from "preact/hooks";
import type { HoldFailure, HoldSuccess } from "../../shared/types";
import { getMe, postHold, savedHold, saveHold } from "../client";
import { useLive } from "../live";
import { getToken, loadTurnstile } from "../turnstile";
import { localPath } from "../../shared/routes";
import type { PageProps } from "./App";
import { Chain } from "./Chain";
import { Badges } from "./pages";
import { Remind } from "./Remind";
import { Share } from "./Share";
import { WorldMap } from "./WorldMap";

type Failure = HoldFailure | { ok: false; error: "network" };

export function Home({ boot, t }: PageProps) {
  const { state, hands, now, online, refresh } = useLive(boot.state!, boot.recent!, { isStatic: boot.static });
  const [mine, setMine] = useState<HoldSuccess | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const initial = useRef<HTMLInputElement>(null);
  const challenge = useRef<HTMLDivElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const { m } = t;

  const [invited, setInvited] = useState(0);

  useEffect(() => {
    const saved = savedHold();
    setMine(saved);
    if (saved) getMe().then((me) => setInvited(me.invited)).catch(() => undefined);
  }, []);

  const { chain, status } = state;
  // The server decides that a chain is broken; the screen only stops at zero.
  const left = chain ? Math.max(0, chain.deadline - now) : 0;
  const danger = status === "active" && left <= state.dangerMs;
  const waiting = mine !== null && mine.nextAllowedAt > now;

  const hold = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const token = await getToken(boot.turnstileSiteKey, challenge.current!).catch(() => "");
      const result = await postHold({
        turnstileToken: token,
        initial: initial.current?.value.trim() || undefined,
        from: new URLSearchParams(location.search).get("from") ?? undefined,
        start: status === "broken",
      });
      if (result.ok) {
        saveHold(result);
        setMine(result);
        navigator.vibrate?.(40);
      } else {
        setFailure(result);
      }
      await refresh().catch(() => undefined);
    } catch {
      setFailure({ ok: false, error: "network" });
    }
    setBusy(false);
    outcome.current?.focus();
  };

  // Most people arrive knowing nothing. While they wait the explanation comes first, later the button does.
  const intro = (
    <section class="intro">
      {m.home.intro.map((text) => <p key={text}>{text}</p>)}
      <p><a href={localPath("/about", boot.lang)}>{m.home.more}</a></p>
    </section>
  );

  return (
    <div class={danger ? "home danger" : "home"}>
      {status === "waiting" && (
        <section class="status">
          <h1><span class="lead">{m.home.waitingTitle}</span><time class="figure">{t.countdown(state.launchAt - now)}</time></h1>
          <p>{m.home.waitingNote} <a href={localPath("/new-year-2027", boot.lang)}>{m.newYear.order}</a></p>
        </section>
      )}


      {chain && status !== "broken" && (
        <section class="status">
          <h1><span class="lead">{m.home.holdingFor}</span><time class="figure">{t.duration(now - chain.startedAt)}</time></h1>
          <p class="counts">{t.count(m.home.hands, chain.handsCount)} · {t.count(m.home.countries, chain.countriesCount)}</p>
          {state.record && now - chain.startedAt > state.record.durationMs && <p class="note">{m.home.recordNow}</p>}
        </section>
      )}

      {chain && status === "broken" && (
        <section class="status">
          <h1><span class="figure words">{t.fill(m.home.broken, { number: chain.number })}</span></h1>
          <p>
            {t.fill(m.home.brokenDetail, {
              time: t.dateTime(chain.brokenAt!),
              duration: t.duration(chain.brokenAt! - chain.startedAt),
              hands: t.count(m.home.hands, chain.handsCount),
            })}{" "}
            {state.lastHand ? t.fill(m.home.brokenLast, { place: t.place(state.lastHand.country) }) : m.home.brokenEmpty}
          </p>
        </section>
      )}

      <Chain status={status} share={status === "paused" ? 1 : Math.min(1, left / (state.dangerMs * 6))} lastHand={state.lastHand?.id} />

      {status === "active" && (
        <section class="deadline">
          <p>{m.home.deadline}</p>
          <time>{t.countdown(left)}</time>
          <p class="deadline-note" role="status">{danger ? m.home.danger : m.home.calm}</p>
        </section>
      )}
      {status === "waiting" && <Remind boot={boot} t={t} kind="launch" />}
      {status === "waiting" && intro}
      {status === "paused" && (
        <section class="deadline" role="status"><p><strong>{m.home.paused}</strong></p><p>{m.home.pausedNote}</p></section>
      )}

      {status !== "waiting" && (
        <section class="act">
          <button
            type="button"
            class="button hold"
            disabled={busy || waiting || status === "paused"}
            onClick={hold}
            onPointerEnter={() => void loadTurnstile(boot.turnstileSiteKey)?.catch(() => undefined)}
            onFocus={() => void loadTurnstile(boot.turnstileSiteKey)?.catch(() => undefined)}
          >
            {busy ? m.hold.busy : status === "broken" ? t.fill(m.hold.start, { number: chain!.number + 1 }) : m.hold.button}
          </button>
          <div ref={challenge} />
          <div ref={outcome} tabIndex={-1} aria-live="polite" class="outcome">
            {failure && <p class="failure">{explain(failure, t, now)}</p>}
            {mine && waiting && (
              <div class="mine-card">
                <p class="you">{t.fill(m.hold.you, { position: t.n(mine.hand.position) })}</p>
                <Badges hand={mine.hand} t={t} />
                {mine.holding && <p>{t.fill(m.hold.holding, { who: t.who(mine.holding) })}</p>}
                <p>{m.hold.tomorrow} {mine.streak > 1 && <strong>{t.fill(m.hold.streak, { n: t.n(mine.streak) })}</strong>}</p>
                {invited > 0 && <p>{t.count(m.share.invited, invited)}</p>}
                <Share hand={mine.hand} t={t} />
                <Remind boot={boot} t={t} kind="danger" />
              </div>
            )}
          </div>
          {mine && <p class="note">{waiting ? t.fill(m.hold.next, { time: t.countdown(mine.nextAllowedAt - now) }) : m.hold.ready}</p>}
          {!waiting && status !== "paused" && (
            <label class="initial">
              <span>{m.hold.initial}</span>
              <input ref={initial} maxLength={1} size={1} autocomplete="off" autocapitalize="characters" pattern="[A-Za-zЀ-ӿ]" aria-describedby="initial-hint" />
              <small id="initial-hint">{m.hold.initialHint}</small>
            </label>
          )}
        </section>
      )}

      <section class="world">
        {chain && status !== "broken" && (
          <p>
            {state.lastHand
              ? t.fill(m.home.lastHand, { ago: t.ago(now - state.lastHand.at), place: t.place(state.lastHand.country) })
              : m.home.noHands}
          </p>
        )}
        <WorldMap hands={hands} t={t} />
        {state.record && <p class="note">{t.fill(m.home.record, { number: state.record.number, duration: t.duration(state.record.durationMs) })}</p>}
        {!online && <p class="note" role="status">{m.home.offline}</p>}
      </section>
      {status !== "waiting" && intro}
    </div>
  );
}

function explain(failure: Failure, t: PageProps["t"], now: number): string {
  const text = t.m.error[failure.error];
  if (failure.error === "network") return text;
  return t.fill(text, {
    ...(failure.nextAllowedAt && { time: t.countdown(failure.nextAllowedAt - now) }),
    ...(failure.chain && { number: failure.chain.number, time: t.dateTime(failure.chain.brokenAt!) }),
  });
}
