/**
 * The voiceover is the master clock. All times are in seconds of the video;
 * the voice starts VOICE_AT seconds in. Word times were measured from the MP3.
 * With a new recording, change only this file.
 */
export const FPS = 30;
export const DURATION = 22;
export const VOICE_AT = 0.3;

const line = (...words) => words.map(([text, from, to]) => ({ text, from: from + VOICE_AT, to: to + VOICE_AT }));

export const LINES = {
  one: line(["One", 0, 0.5], ["chain.", 0.51, 1.08]),
  all: line(["For", 1.44, 1.8], ["all", 1.85, 2.15], ["of", 2.16, 2.27], ["humanity.", 2.28, 2.95]),
  day: line(["Once", 3.62, 4.27], ["a", 4.28, 4.32], ["day,", 4.33, 4.85], ["you", 4.89, 5.01], ["hold", 5.02, 5.47], ["on.", 5.48, 5.8]),
  wait: line(["If", 6.32, 6.52], ["no", 6.53, 6.8], ["one", 6.81, 7.02], ["joins", 7.03, 7.36], ["for", 7.37, 7.48], ["60", 7.49, 7.94], ["minutes…", 7.95, 8.8]),
  breaks: line(["…it", 9.53, 9.63], ["breaks.", 9.64, 10.21]),
  dont: line(["Don’t", 10.79, 11.05], ["let", 11.06, 11.27], ["go.", 11.28, 11.8]),
  end: line(["STILL", 13.09, 13.51], ["HOLDING", 13.52, 14.1]),
  date: line(["The", 14.56, 14.64], ["first", 14.65, 15.05], ["chain", 15.06, 15.36], ["starts", 15.37, 15.74], ["Dec", 15.75, 16.21], ["31", 16.22, 17.1]),
  domain: line(["still", 17.18, 17.63], [".", 17.64, 17.85], ["c", 17.86, 18.09], ["d", 18.1, 18.2], ["c", 18.21, 18.36], ["t", 18.37, 18.55], ["f", 18.56, 18.83], [".", 18.84, 19.07], ["u", 19.08, 19.31], ["z", 19.32, 19.7]),
};

/** Where the picture changes, always just before the line that it belongs to. */
export const CUT = { map: 1.6, button: 3.75, timer: 6.45, breaks: 9.75, join: 10.95, end: 13.2 };

/** The finger lands on the button as the voice says "hold". */
export const TAP = 5.36;
/** The line snaps on the word "breaks". */
export const SNAP = 9.94;
/** The new hand arrives on the word "go". */
export const JOIN = 11.58;

/** Heartbeats, for the ear and the eye. They speed up towards the break and stop at it. */
export const BEATS = [
  0.05, 1.05, 2.05, 3.05, 4.05, 5.05, 6.05, 6.95, 7.7, 8.35, 8.9, 9.3, 9.62,
  JOIN, 12.45, 13.4, 14.4, 15.4, 16.4, 17.4, 18.4, 19.4, 20.4, 21.4,
];
