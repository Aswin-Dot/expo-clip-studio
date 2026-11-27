import { describe, expect, it } from 'vitest';
import {
  formatMs, initialRange, moveEnd, moveStart, msToPx, needsTrim, pxToMs, rebaseCover, shiftRange,
} from '../range';

const L = { durationMs: 78_000, minMs: 3_000, maxMs: 60_000 };

describe('initialRange / needsTrim', () => {
  it('opens a long clip on the first maxMs', () => {
    expect(initialRange(L)).toEqual({ startMs: 0, endMs: 60_000 });
    expect(needsTrim(L)).toBe(true);
  });
  it('keeps a short clip whole', () => {
    expect(initialRange({ durationMs: 12_000 })).toEqual({ startMs: 0, endMs: 12_000 });
    expect(needsTrim({ durationMs: 12_000, maxMs: 60_000 })).toBe(false);
  });
  it('survives a clip shorter than the minimum', () => {
    expect(initialRange({ durationMs: 500, minMs: 3000 })).toEqual({ startMs: 0, endMs: 500 });
  });
});

describe('handles', () => {
  const r = { startMs: 10_000, endMs: 40_000 };
  it('start stops at the minimum length and never pushes the end', () => {
    expect(moveStart(r, 39_000, L)).toEqual({ startMs: 37_000, endMs: 40_000 });
  });
  it('start stops where the window would exceed maxMs', () => {
    const wide = { startMs: 20_000, endMs: 75_000 };
    expect(moveStart(wide, 0, L).startMs).toBe(15_000);
  });
  it('end clamps to the clip and to maxMs', () => {
    expect(moveEnd(r, 200_000, L).endMs).toBe(70_000);
    expect(moveEnd({ startMs: 30_000, endMs: 40_000 }, 200_000, L).endMs).toBe(78_000);
    expect(moveEnd(r, 0, L).endMs).toBe(13_000);
  });
  it('shift keeps length and stays inside the clip', () => {
    expect(shiftRange(r, 100_000, L)).toEqual({ startMs: 48_000, endMs: 78_000 });
    expect(shiftRange(r, -100_000, L)).toEqual({ startMs: 0, endMs: 30_000 });
  });
});

describe('px <-> ms', () => {
  it('round-trips and clamps', () => {
    expect(pxToMs(150, 300, 60_000)).toBe(30_000);
    expect(msToPx(30_000, 300, 60_000)).toBe(150);
    expect(pxToMs(-20, 300, 60_000)).toBe(0);
    expect(pxToMs(10, 0, 60_000)).toBe(0);
  });
});

describe('rebaseCover', () => {
  it('keeps the same absolute frame when it is still inside the window', () => {
    expect(rebaseCover(5_000, { startMs: 10_000, endMs: 40_000 }, { startMs: 12_000, endMs: 40_000 })).toBe(3_000);
  });
  it('clamps into the new window', () => {
    expect(rebaseCover(1_000, { startMs: 10_000, endMs: 40_000 }, { startMs: 20_000, endMs: 40_000 })).toBe(0);
    expect(rebaseCover(29_000, { startMs: 10_000, endMs: 40_000 }, { startMs: 0, endMs: 30_000 })).toBe(30_000);
  });
});

it('formats durations', () => {
  expect(formatMs(7_200)).toBe('0:07');
  expect(formatMs(65_000)).toBe('1:05');
  expect(formatMs(-5)).toBe('0:00');
});
