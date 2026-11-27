import Native from './ClipStudioModule';
import { FilterId, nativeMatrix } from './core/filters';
import { TrimRange } from './core/range';

export type VideoInfo = { durationMs: number; width: number; height: number; fileSize: number | null };

/** Duration, display size (rotation applied) and file size of a local video. */
export function getVideoInfo(uri: string): Promise<VideoInfo> {
  return Native.getInfo(uri);
}

/**
 * Evenly spaced frames for a timeline strip. Returns local file URIs in order.
 * Frames are decoded at the nearest keyframe, which is what you want for a strip.
 */
export async function getTimelineFrames(uri: string, count: number, durationMs: number, maxSize = 160): Promise<string[]> {
  if (count <= 0 || durationMs <= 0) return [];
  const step = durationMs / count;
  const times = Array.from({ length: count }, (_, i) => Math.round(step * i + step / 2));
  return Native.getFrames(uri, times, maxSize);
}

/** One exact frame, optionally filtered. Used for the cover and for filter previews. */
export function getFrame(
  uri: string,
  timeMs: number,
  options: { maxSize?: number; filter?: FilterId; quality?: number } = {},
): Promise<string> {
  return Native.getFrame(uri, {
    timeMs,
    maxSize: options.maxSize ?? 1080,
    colorMatrix: nativeMatrix(options.filter),
    quality: options.quality ?? 0.85,
  });
}

export type ExportResult = {
  /** The trimmed (and filtered) video, a file in the app's cache directory. */
  uri: string;
  /** JPEG of the chosen cover frame, with the same filter applied. */
  coverUri: string;
  range: TrimRange;
  /** Cover offset into the EXPORTED clip, in ms. */
  coverMs: number;
  filter: FilterId;
};

export type ExportOptions = {
  range: TrimRange;
  /** Offset into the trimmed clip. Defaults to the first frame. */
  coverMs?: number;
  filter?: FilterId;
  precise?: boolean;
  coverMaxSize?: number;
};

/**
 * Cut the range, apply the filter, and render the cover frame. The source file is never
 * modified. A clip with no filter and `precise: false` is cut without re-encoding.
 */
export async function exportClip(uri: string, options: ExportOptions): Promise<ExportResult> {
  const filter = options.filter ?? 'none';
  const colorMatrix = nativeMatrix(filter);
  const { startMs, endMs } = options.range;
  const coverMs = Math.min(Math.max(0, options.coverMs ?? 0), endMs - startMs);
  const [out, coverUri] = await Promise.all([
    Native.exportClip(uri, { startMs, endMs, colorMatrix, precise: options.precise ?? false }),
    Native.getFrame(uri, { timeMs: startMs + coverMs, maxSize: options.coverMaxSize ?? 1080, colorMatrix, quality: 0.9 }),
  ]);
  return { uri: out, coverUri, range: { startMs, endMs }, coverMs, filter };
}
