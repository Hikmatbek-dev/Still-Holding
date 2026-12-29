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
  one: line(["One", 0, 0.56], ["chain.", 0.57, 1.1]),
  all: line(["For", 1.56, 1.8], ["all", 1.97, 2.24], ["of", 2.25, 2.35], ["humanity.", 2.36, 3.0]),
  day: line(["Once", 3.95, 4.26], ["a", 4.27, 4.32], ["day,", 4.33, 4.78], ["you", 4.97, 5.09], ["hold", 5.1, 5.56], ["on.", 5.57, 5.9]),
  wait: line(["If", 6.48, 6.6], ["no", 6.61, 6.88], ["one", 6.89, 7.09], ["joins", 7.1, 7.46], ["for", 7.47, 7.57], ["60", 7.58, 8.04], ["minutes…", 8.05, 8.97]),
  breaks: line(["…it", 9.69, 9.76], ["breaks.", 9.77, 10.36]),
  dont: line(["Don’t", 11.0, 11.25], ["let", 11.26, 11.43], ["go.", 11.44, 11.9]),
  end: line(["STILL", 13.24, 13.69], ["HOLDING", 13.7, 14.32]),
  date: line(["The", 14.78, 14.85], ["first", 14.86, 15.28], ["chain", 15.29, 15.6], ["starts", 15.61, 15.97], ["Dec", 15.98, 16.45], ["31", 16.46, 17.15]),
  domain: line(["still", 17.44, 17.86], [".", 17.87, 18.09], ["c", 18.1, 18.33], ["d", 18.34, 18.42], ["c", 18.43, 18.57], ["t", 18.58, 18.77], ["f", 18.78, 19.02], [".", 19.03, 19.3], ["u", 19.31, 19.52], ["z", 19.53, 19.87]),
};

/** Where the picture changes, always just before the line that it belongs to. */
export const CUT = { map: 1.7, button: 3.9, timer: 6.6, breaks: 9.9, join: 11.15, end: 13.4 };

/** The finger lands on the button as the voice says "hold". */
export const TAP = 5.44;
/** The line snaps on the word "breaks". */
export const SNAP = 10.08;
/** The new hand arrives on the word "go". */
export const JOIN = 11.75;

/** Heartbeats, for the ear and the eye. They speed up towards the break and stop at it. */
export const BEATS = [
  0.05, 1.05, 2.05, 3.05, 4.05, 5.05, 6.05, 7.05, 7.8, 8.45, 9.0, 9.42, 9.75,
  JOIN, 12.6, 13.55, 14.4, 15.4, 16.4, 17.4, 18.4, 19.4, 20.4, 21.4,
];
