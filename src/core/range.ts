/**
 * Pure maths for a trim window. No React Native imports, so it runs in plain Node tests.
 *
 * A range is two offsets in milliseconds into the source clip. Every function here
 * returns a NEW range and never lets the window fall outside [0, durationMs], shrink
 * below minMs, or grow past maxMs.
 */

export type TrimRange = { startMs: number; endMs: number };

export type RangeLimits = {
  /** Length of the source clip. */
  durationMs: number;
  /** Shortest clip the user may keep. Defaults to 1 s. */
  minMs?: number;
  /** Longest clip the user may keep. Defaults to the whole clip. */
  maxMs?: number;
};

const DEFAULT_MIN_MS = 1000;

function limitsOf({ durationMs, minMs, maxMs }: RangeLimits) {
  const duration = Math.max(0, durationMs);
  const min = Math.min(Math.max(0, minMs ?? DEFAULT_MIN_MS), duration);
  const max = Math.max(min, Math.min(maxMs ?? duration, duration));
  return { duration, min, max };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * The window a new clip opens with: the whole clip when it fits, otherwise the first
 * `maxMs`. This is how a 78-second video opens straight in Trim with a 60-second limit.
 */
export function initialRange(limits: RangeLimits): TrimRange {
  const { duration, max } = limitsOf(limits);
  return { startMs: 0, endMs: Math.min(duration, max) };
}

/** True when the clip is longer than the limit, so the user has to trim before saving. */
export function needsTrim(limits: RangeLimits): boolean {
  const { duration, max } = limitsOf(limits);
  return duration > max;
}

/**
 * Move the start handle. It never pushes the end handle: it stops where the window
 * would get shorter than min, or longer than max.
 */
export function moveStart(range: TrimRange, startMs: number, limits: RangeLimits): TrimRange {
  const { min, max } = limitsOf(limits);
  const lo = Math.max(0, range.endMs - max);
  const hi = range.endMs - min;
  return { startMs: clamp(startMs, lo, Math.max(lo, hi)), endMs: range.endMs };
}

/** Move the end handle, with the same rules as moveStart. */
export function moveEnd(range: TrimRange, endMs: number, limits: RangeLimits): TrimRange {
  const { duration, min, max } = limitsOf(limits);
  const lo = range.startMs + min;
  const hi = Math.min(duration, range.startMs + max);
  return { startMs: range.startMs, endMs: clamp(endMs, Math.min(lo, hi), hi) };
}

/** Slide the whole window, keeping its length. */
export function shiftRange(range: TrimRange, deltaMs: number, limits: RangeLimits): TrimRange {
  const { duration } = limitsOf(limits);
  const length = range.endMs - range.startMs;
  const startMs = clamp(range.startMs + deltaMs, 0, Math.max(0, duration - length));
  return { startMs, endMs: startMs + length };
}

export const rangeLength = (r: TrimRange) => r.endMs - r.startMs;

/** Convert a pixel offset on a timeline of `widthPx` into milliseconds of the clip. */
export function pxToMs(px: number, widthPx: number, durationMs: number): number {
  if (widthPx <= 0) return 0;
  return clamp((px / widthPx) * durationMs, 0, durationMs);
}

/** Inverse of pxToMs. */
export function msToPx(ms: number, widthPx: number, durationMs: number): number {
  if (durationMs <= 0) return 0;
  return clamp((ms / durationMs) * widthPx, 0, widthPx);
}

/**
 * Keep a chosen cover frame inside a range. The cover is stored as an offset into the
 * TRIMMED clip, so when the range moves the absolute frame the user picked stays put
 * where it can, and is clamped into the new window where it cannot.
 */
export function rebaseCover(coverMs: number, from: TrimRange, to: TrimRange): number {
  const absolute = from.startMs + coverMs;
  return clamp(absolute, to.startMs, to.endMs) - to.startMs;
}

/** "0:07", "1:05", "12:30". */
export function formatMs(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
