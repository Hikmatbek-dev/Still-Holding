import { useEffect, useState } from "preact/hooks";
import type { PublicHand } from "../../shared/types";
import type { PageProps } from "./App";

export function Share({ hand, t }: { hand: PublicHand; t: PageProps["t"] }) {
  const { share } = t.m;
  const [native, setNative] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setNative(typeof navigator.share === "function"), []);

  const url = `${typeof location === "undefined" ? "" : location.origin}/h/${hand.id}`;
  const text = t.fill(share.text, { position: t.n(hand.position) });
  const q = new URLSearchParams({ url, text }).toString();
  const links = [
    ["X", `https://x.com/intent/post?${q}`],
    ["Telegram", `https://t.me/share/url?${q}`],
    ["WhatsApp", `https://wa.me/?${new URLSearchParams({ text: `${text} ${url}` })}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: url })}`],
  ];
  const onShare = () => {
    if (native) navigator.share({ text, url }).catch(() => undefined);
    else setOpen(!open);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  };
  return (
    <div class="share">
      <button type="button" class="button small" onClick={onShare} aria-expanded={native ? undefined : open}>{share.button}</button>
      {open && (
        <p class="share-links">
          <button type="button" class="plain" onClick={copy}>{copied ? share.copied : share.copy}</button>
          {links.map(([name, href]) => <a href={href} target="_blank" rel="noopener">{name}</a>)}
        </p>
      )}
      <a class="note" href={`/og/h/${hand.id}-story.png`} download={`still-holding-${hand.position}.png`}>{share.story}</a>
    </div>
  );
}
