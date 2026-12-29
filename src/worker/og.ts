import { initWasm, Resvg } from "@resvg/resvg-wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import { MY_HAND, THEIR_HAND } from "../shared/hands";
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
  clasped: boolean;
}

export const handCard = (hand: PublicHand): Card => ({
  title: `I'm hand #${number.format(hand.position)}.`,
  lines: [`Humanity has been holding for ${roughDuration(hand.at - hand.chainStartedAt)}.`, "Don't let go."],
  clasped: true,
});

export function liveCard({ chain, status, serverNow }: PublicState): Card {
  if (!chain) return { title: "Still Holding", lines: ["The first chain of 2027 is about to start.", "Be one of the first hands."], clasped: false };
  const hands = `${number.format(chain.handsCount)} hand${chain.handsCount === 1 ? "" : "s"}`;
  if (status === "broken") {
    return {
      title: `Chain #${chain.number} broke.`,
      lines: [`It held for ${roughDuration(chain.brokenAt! - chain.startedAt)} and ${hands}.`, "Start the next one."],
      clasped: false,
    };
  }
  return {
    title: `Still holding: ${roughDuration(serverNow - chain.startedAt)}`,
    lines: [`${hands} from ${number.format(chain.countriesCount)} ${chain.countriesCount === 1 ? "country" : "countries"}.`, "Don't let go."],
    clasped: true,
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
  const gap = card.clasped ? 6 : -32;
  const scale = w / 320;
  const handsY = story ? 1130 : 335;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="#0f1613"/>
<g font-family="Inter">
<text x="${margin}" y="${top}" font-size="${titleSize}" font-weight="700" letter-spacing="-3" fill="#e8efe9">${escapeXml(card.title)}</text>
${card.lines.map((line, i) => `<text x="${margin}" y="${top + 86 + i * lineSize * 1.45}" font-size="${lineSize}" fill="${i === 0 ? "#a3b3aa" : "#f2b84b"}">${escapeXml(line)}</text>`).join("\n")}
<text x="${w - margin}" y="${story ? 1720 : 580}" text-anchor="end" font-size="${story ? 48 : 34}" font-weight="700" fill="#e8efe9">${escapeXml(domain)}</text>
</g>
<g transform="translate(0 ${handsY}) scale(${scale * (story ? 1 : 0.62)})" stroke="#0f1613" stroke-width="3" stroke-linejoin="round">
<path transform="translate(${gap} 0)" d="${THEIR_HAND}" fill="#a3b3aa"/>
<path transform="translate(${-gap} 0)" d="${MY_HAND}" fill="#f2b84b"/>
${story ? "" : '<rect x="370" y="33.5" width="200" height="29" fill="#f2b84b" stroke="none"/>'}
</g>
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
