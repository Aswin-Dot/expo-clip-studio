/**
 * Colour filters, defined once and sent to native code as a 3x3 matrix.
 *
 * Both platforms apply the same numbers: iOS through Core Image's CIColorMatrix and
 * Android through Media3's RgbMatrix (export) and android.graphics.ColorMatrix (stills),
 * so a filter looks the same in the picker, on the cover and in the exported video.
 *
 * Matrices are row-major: [r'] = [m0 m1 m2][r]
 *                         [g'] = [m3 m4 m5][g]
 *                         [b'] = [m6 m7 m8][b]
 */

export type ColorMatrix3 = readonly [number, number, number, number, number, number, number, number, number];

export type FilterId = 'none' | 'mono' | 'sepia' | 'warm' | 'cool' | 'vivid' | 'fade';

export type Filter = { id: FilterId; label: string; matrix: ColorMatrix3 };

const IDENTITY: ColorMatrix3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Rec. 709 luma weights. */
const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;

/** Saturation matrix: s = 0 is greyscale, 1 is unchanged, > 1 boosts colour. */
export function saturation(s: number): ColorMatrix3 {
  const i = 1 - s;
  return [
    LR * i + s, LG * i, LB * i,
    LR * i, LG * i + s, LB * i,
    LR * i, LG * i, LB * i + s,
  ];
}

/** Multiply two 3x3 row-major matrices: returns a ∘ b (b applied first). */
export function multiply(a: ColorMatrix3, b: ColorMatrix3): ColorMatrix3 {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
    }
  }
  return out as unknown as ColorMatrix3;
}

const scale = (r: number, g: number, b: number): ColorMatrix3 => [r, 0, 0, 0, g, 0, 0, 0, b];

export const FILTERS: readonly Filter[] = [
  { id: 'none', label: 'Original', matrix: IDENTITY },
  { id: 'mono', label: 'Mono', matrix: saturation(0) },
  {
    id: 'sepia',
    label: 'Sepia',
    matrix: [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131],
  },
  { id: 'warm', label: 'Warm', matrix: multiply(scale(1.08, 1.0, 0.86), saturation(1.08)) },
  { id: 'cool', label: 'Cool', matrix: multiply(scale(0.9, 1.0, 1.1), saturation(0.95)) },
  { id: 'vivid', label: 'Vivid', matrix: saturation(1.35) },
  { id: 'fade', label: 'Fade', matrix: multiply(scale(0.92, 0.92, 0.92), saturation(0.7)) },
];

export function getFilter(id: FilterId | undefined): Filter {
  return FILTERS.find((f) => f.id === id) ?? FILTERS[0];
}

export const isIdentity = (m: ColorMatrix3) => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-6);

/** What native receives: null for "no filter", so native can skip re-encoding work. */
export function nativeMatrix(id: FilterId | undefined): number[] | null {
  const m = getFilter(id).matrix;
  return isIdentity(m) ? null : [...m];
}
