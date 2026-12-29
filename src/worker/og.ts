import { initWasm, Resvg } from "@resvg/resvg-wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import type { PublicHand, PublicState } from "../shared/types";
import { edgeCache, getHand, getState } from "./api";
import type { Env } from "./env";
import bold from "./fonts/inter-700.ttf";
import regular from "./fonts/inter-400.ttf";
import { parseHandId } from "./request";

const number = new Intl.NumberFormat("en");

/** "3 days", "5 hours", "12 minutes": the largest unit is enough for a picture. */
export function roughDuration(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const [value, unit] =
    minutes >= 1440 ? [Math.floor(minutes / 1440), "day"] : minutes >= 60 ? [Math.floor(minutes / 60), "hour"] : [minutes, "minute"];
  return `${number.format(value)} ${unit}${value === 1 ? "" : "s"}`;
}

interface Card {
  title: string;
  lines: string[];
  whole: boolean;
}

export const handCard = (hand: PublicHand): Card => ({
  title: `I'm hand #${number.format(hand.position)}.`,
  lines: [`Humanity has been holding for ${roughDuration(hand.at - hand.chainStartedAt)}.`, "Don't let go."],
  whole: true,
});

export function liveCard({ chain, status, serverNow }: PublicState): Card {
  if (!chain) return { title: "Still Holding", lines: ["The first chain of 2027 is about to start.", "Be one of the first hands."], whole: false };
  const hands = `${number.format(chain.handsCount)} hand${chain.handsCount === 1 ? "" : "s"}`;
  if (status === "broken") {
    return {
      title: `Chain #${chain.number} broke.`,
      lines: [`It held for ${roughDuration(chain.brokenAt! - chain.startedAt)} and ${hands}.`, "Start the next one."],
      whole: false,
    };
  }
  return {
    title: `Still holding: ${roughDuration(serverNow - chain.startedAt)}`,
    lines: [`${hands} from ${number.format(chain.countriesCount)} ${chain.countriesCount === 1 ? "country" : "countries"}.`, "Don't let go."],
    whole: true,
  };
}

const escapeXml = (text: string) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

export function cardSvg(card: Card, domain: string, story: boolean): string {
  const [w, h] = story ? [1080, 1920] : [1200, 630];
  const margin = story ? 90 : 72;
  // Inter Bold averages about 0.6 em per character: long titles shrink to fit.
  const titleSize = Math.min(story ? 132 : 112, (w - 2 * margin) / (card.title.length * 0.6));
  const lineSize = story ? 44 : 42;
  const top = story ? 640 : 170;
  const y = story ? 1240 : 430;
  const step = w / 8;
  // An unbroken line of hands, this one the brightest; or two ends and an empty place between them.
  const dot = (x: number, r: number, light: number) =>
    `<circle cx="${x}" cy="${y}" r="${r * 5}" fill="url(#glow)" opacity="${light}"/><circle cx="${x}" cy="${y}" r="${r}" fill="#ffb547"/><circle cx="${x}" cy="${y}" r="${r * 0.45}" fill="#fff1d9"/>`;
  const line = (from: number, to: number) => `<path d="M${from} ${y}H${to}" stroke="#ffb547" stroke-width="6"/>`;
  const middle = w / 2;
  const chain = [
    ...(card.whole ? [line(0, w)] : [line(0, middle - step), line(middle + step, w)]),
    ...[0, 1, 2, 3, 5, 6, 7, 8].map((i) => dot(i * step, 13, 0.6)),
    card.whole ? dot(middle, 30, 1) : `<circle cx="${middle}" cy="${y}" r="22" fill="none" stroke="#a8a8a8" stroke-width="5"/>`,
  ].join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="#000"/>
<defs><radialGradient id="glow"><stop offset="0" stop-color="#ffb547" stop-opacity="0.7"/><stop offset="0.4" stop-color="#ffb547" stop-opacity="0.2"/><stop offset="1" stop-color="#ffb547" stop-opacity="0"/></radialGradient></defs>
<g font-family="Inter">
<text x="${margin}" y="${top}" font-size="${titleSize}" font-weight="700" letter-spacing="-4" fill="#fff">${escapeXml(card.title)}</text>
${card.lines.map((line, i) => `<text x="${margin}" y="${top + 86 + i * lineSize * 1.45}" font-size="${lineSize}" fill="${i === 0 ? "#a8a8a8" : "#ffb547"}">${escapeXml(line)}</text>`).join("\n")}
<text x="${w - margin}" y="${story ? 1720 : 580}" text-anchor="end" font-size="${story ? 48 : 34}" font-weight="700" fill="#fff">${escapeXml(domain)}</text>
</g>
${chain}
</svg>`;
}

let ready: Promise<void> | null = null;

export async function renderPng(svg: string): Promise<Uint8Array<ArrayBuffer>> {
  await (ready ??= initWasm(resvgWasm));
  const image = new Resvg(svg, {
    font: { fontBuffers: [new Uint8Array(bold), new Uint8Array(regular)], defaultFontFamily: "Inter" },
  }).render();
  try {
    return image.asPng() as Uint8Array<ArrayBuffer>;
  } finally {
    image.free();
  }
}

/** /og/live.png, /og/h/:id.png and /og/h/:id-story.png. Pictures are cached: drawing one costs CPU time. */
export async function handleOg(env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  const match = path.match(/^\/og\/(?:live|h\/(\d+)(-story)?)\.png$/);
  if (!match) return new Response("Not found", { status: 404 });
  const useCache = env.ENVIRONMENT !== "dev";
  const key = `https://${env.DOMAIN}${path}`;
  const hit = useCache && (await edgeCache().match(key));
  if (hit) return new Response(hit.body, hit);

  let card: Card;
  if (match[1]) {
    const id = parseHandId(match[1]);
    const hand = id && (await getHand(env, id));
    if (!hand) return new Response("Not found", { status: 404 });
    card = handCard(hand);
  } else {
    card = liveCard(await getState(env, ctx));
  }
  const png = await renderPng(cardSvg(card, env.DOMAIN, match[2] !== undefined));
  const response = new Response(png, {
    headers: { "content-type": "image/png", "cache-control": `public, max-age=${match[1] ? 86400 : 60}` },
  });
  if (useCache) ctx.waitUntil(edgeCache().put(key, response.clone()));
  return response;
}
