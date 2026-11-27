import { describe, expect, it } from 'vitest';
import { FILTERS, getFilter, isIdentity, multiply, nativeMatrix, saturation } from '../filters';

const apply = (m: readonly number[], [r, g, b]: number[]) => [
  m[0] * r + m[1] * g + m[2] * b,
  m[3] * r + m[4] * g + m[5] * b,
  m[6] * r + m[7] * g + m[8] * b,
];

describe('filters', () => {
  it('every filter has a unique id and a 3x3 matrix', () => {
    expect(new Set(FILTERS.map((f) => f.id)).size).toBe(FILTERS.length);
    FILTERS.forEach((f) => expect(f.matrix).toHaveLength(9));
  });
  it('mono turns any colour grey', () => {
    const [r, g, b] = apply(getFilter('mono').matrix, [0.9, 0.2, 0.4]);
    expect(r).toBeCloseTo(g, 6);
    expect(g).toBeCloseTo(b, 6);
  });
  it('saturation(1) and the none filter are identity, so native skips re-encoding', () => {
    expect(isIdentity(saturation(1))).toBe(true);
    expect(nativeMatrix('none')).toBeNull();
    expect(nativeMatrix(undefined)).toBeNull();
    expect(nativeMatrix('warm')).toHaveLength(9);
  });
  it('saturation keeps greys unchanged', () => {
    const out = apply(saturation(1.35), [0.5, 0.5, 0.5]);
    out.forEach((v) => expect(v).toBeCloseTo(0.5, 6));
  });
  it('multiply applies the right-hand matrix first', () => {
    const half = [0.5, 0, 0, 0, 1, 0, 0, 0, 1] as const;
    const swapRG = [0, 1, 0, 1, 0, 0, 0, 0, 1] as const;
    expect(apply(multiply(swapRG, half), [1, 0, 0])).toEqual([0, 0.5, 0]);
  });
  it('warm pushes red up and blue down on a neutral grey', () => {
    const [r, , b] = apply(getFilter('warm').matrix, [0.5, 0.5, 0.5]);
    expect(r).toBeGreaterThan(0.5);
    expect(b).toBeLessThan(0.5);
  });
  it('unknown ids fall back to the original', () => {
    expect(getFilter('nope' as never).id).toBe('none');
  });
});
