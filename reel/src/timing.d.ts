export interface Word {
  text: string;
  from: number;
  to: number;
}
export const FPS: number;
export const DURATION: number;
export const VOICE_AT: number;
export const LINES: Record<"one" | "all" | "day" | "wait" | "breaks" | "dont" | "end" | "date" | "domain", Word[]>;
export const CUT: Record<"map" | "button" | "timer" | "breaks" | "join" | "end", number>;
export const TAP: number;
export const SNAP: number;
export const JOIN: number;
export const BEATS: number[];
