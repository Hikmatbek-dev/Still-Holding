# Still Holding: Instagram Reel

22 seconds, 1080x1920, 30 fps, H.264. Built with Remotion; needs Node.js 22 and ffmpeg.

```bash
npm ci
```

```bash
npm run render
```

writes to `out/`:

| File | What |
|---|---|
| `still-holding-reel.mp4` | the Reel |
| `still-holding-cover.png` | 1080x1080 cover |
| `still-holding-tap.gif` | 3-second silent button tap for stories |

`npm run audio` and then `npm run studio` opens a live preview.

If Remotion cannot download its own browser, point it to an installed
chrome-headless-shell with the `REEL_BROWSER` environment variable.

## How it fits together

- `src/timing.js`: every word, cut and heartbeat. The voiceover is the master
  clock; with a new recording, replace `public/voiceover-original.mp3` and
  change only this file.
- `src/Chain.tsx`: the line and the hands, in all scenes.
- `src/Scenes.tsx`: counter, button, timer, end card.
- `src/Text.tsx`: headlines that double as captions, word by word.
- `scripts/audio.mjs`: makes the drone, heartbeat, click and snap from code
  (no samples, so no licences), and evens out the voice.

## Licences

- Inter: SIL Open Font License.
- Map: Natural Earth, public domain.
- Remotion: free for individuals and companies of up to 3 people; larger
  companies need a [company licence](https://www.remotion.dev/license).
