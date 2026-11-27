import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, LayoutChangeEvent, PanResponder, StyleSheet, Text, View } from 'react-native';

import { getFrame } from '../api';
import { FilterId } from '../core/filters';
import { formatMs, msToPx, pxToMs, TrimRange } from '../core/range';
import { FrameStrip } from './FrameStrip';
import { ClipStudioTheme, darkTheme } from './theme';

export type CoverPickerProps = {
  uri: string;
  frames: string[];
  durationMs: number;
  range: TrimRange;
  /** Offset into the trimmed clip. */
  coverMs: number;
  onChange: (coverMs: number) => void;
  filter?: FilterId;
  height?: number;
  theme?: ClipStudioTheme;
};

const THUMB = 44;

/**
 * Drag along the trimmed part of the clip to pick the cover. The preview is the exact
 * frame, rendered natively with the current filter, so it matches the exported cover.
 */
export function CoverPicker({ uri, frames, durationMs, range, coverMs, onChange, filter, height = 56, theme = darkTheme }: CoverPickerProps) {
  const [width, setWidth] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const live = useRef({ width, range, coverMs });
  live.current = { width, range, coverMs };
  const grabMs = useRef(0);

  // Only show frames inside the trimmed window.
  const visible = useMemo(() => {
    if (!frames.length) return frames;
    const from = Math.floor((range.startMs / durationMs) * frames.length);
    const to = Math.ceil((range.endMs / durationMs) * frames.length);
    return frames.slice(from, Math.max(from + 1, to));
  }, [frames, range, durationMs]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const u = await getFrame(uri, range.startMs + coverMs, { maxSize: 720, filter });
        if (alive) setPreview(u);
      } finally {
        if (alive) setLoading(false);
      }
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [uri, range.startMs, coverMs, filter]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { width: w, range: r } = live.current;
          const ms = pxToMs(e.nativeEvent.locationX, w, r.endMs - r.startMs);
          grabMs.current = ms;
          onChange(ms);
        },
        onPanResponderMove: (_, g) => {
          const { width: w, range: r } = live.current;
          const len = r.endMs - r.startMs;
          const ms = Math.min(len, Math.max(0, grabMs.current + pxToMs(Math.abs(g.dx), w, len) * Math.sign(g.dx)));
          onChange(ms);
        },
      }),
    [onChange],
  );

  const len = range.endMs - range.startMs;
  const x = msToPx(coverMs, Math.max(0, width - THUMB), len);

  return (
    <View>
      <View style={styles.previewBox}>
        {preview ? <Image source={{ uri: preview }} style={styles.preview} resizeMode="contain" /> : null}
        {loading && <ActivityIndicator style={StyleSheet.absoluteFill} color={theme.text} />}
      </View>
      <View style={{ height, marginTop: 16 }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} {...pan.panHandlers}>
        <FrameStrip frames={visible} height={height} />
        <View pointerEvents="none" style={[styles.shade, { height }]} />
        {width > 0 && preview && (
          <View pointerEvents="none" style={[styles.thumb, { left: x, height: height + 12, borderColor: theme.handle }]}>
            <Image source={{ uri: preview }} style={styles.thumbImg} />
          </View>
        )}
      </View>
      <Text style={[styles.caption, { color: theme.muted }]}>Cover at {formatMs(coverMs)} · drag to choose the frame shown in the feed</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  previewBox: { aspectRatio: 9 / 16, maxHeight: 360, alignSelf: 'center', width: '60%', justifyContent: 'center' },
  preview: { width: '100%', height: '100%', borderRadius: 12 },
  shade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 6 },
  thumb: { position: 'absolute', top: -6, width: THUMB, borderWidth: 2, borderRadius: 6, overflow: 'hidden' },
  thumbImg: { width: '100%', height: '100%' },
  caption: { fontSize: 12, marginTop: 14, textAlign: 'center' },
});
