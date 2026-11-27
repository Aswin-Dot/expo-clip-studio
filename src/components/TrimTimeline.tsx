import { useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, PanResponder, StyleSheet, Text, View } from 'react-native';

import { formatMs, moveEnd, moveStart, msToPx, pxToMs, RangeLimits, rangeLength, shiftRange, TrimRange } from '../core/range';
import { FrameStrip } from './FrameStrip';
import { ClipStudioTheme, darkTheme } from './theme';

export type TrimTimelineProps = {
  frames: string[];
  range: TrimRange;
  limits: RangeLimits;
  onChange: (range: TrimRange) => void;
  /** Called once a drag ends, e.g. to seek the player. */
  onChangeEnd?: (range: TrimRange) => void;
  height?: number;
  theme?: ClipStudioTheme;
};

const HANDLE = 16;

/**
 * Two handles and a draggable window over a frame strip. Handles never cross, never
 * push each other, and stop at the min/max lengths in `limits`.
 */
export function TrimTimeline({ frames, range, limits, onChange, onChangeEnd, height = 56, theme = darkTheme }: TrimTimelineProps) {
  const [width, setWidth] = useState(0);
  const live = useRef({ range, width, limits });
  live.current = { range, width, limits };
  const startRef = useRef<TrimRange>(range);
  const lastRef = useRef<TrimRange>(range);

  const responder = (kind: 'start' | 'end' | 'window') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        startRef.current = live.current.range;
        lastRef.current = live.current.range;
      },
      onPanResponderMove: (_, g) => {
        const { width: w, limits: l } = live.current;
        const dMs = pxToMs(Math.abs(g.dx), w, l.durationMs) * Math.sign(g.dx);
        const base = startRef.current;
        const next =
          kind === 'start'
            ? moveStart(base, base.startMs + dMs, l)
            : kind === 'end'
              ? moveEnd(base, base.endMs + dMs, l)
              : shiftRange(base, dMs, l);
        lastRef.current = next;
        onChange(next);
      },
      onPanResponderRelease: () => onChangeEnd?.(lastRef.current),
      onPanResponderTerminate: () => onChangeEnd?.(lastRef.current),
    });

  // Handlers read the latest props through `live`, so they only need building once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const start = useMemo(() => responder('start'), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const end = useMemo(() => responder('end'), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const windowPan = useMemo(() => responder('window'), []);

  const left = msToPx(range.startMs, width, limits.durationMs);
  const right = msToPx(range.endMs, width, limits.durationMs);

  return (
    <View>
      <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <FrameStrip frames={frames} height={height} />
        {width > 0 && (
          <>
            <View pointerEvents="none" style={[styles.shade, { left: 0, width: left, height }]} />
            <View pointerEvents="none" style={[styles.shade, { left: right, width: Math.max(0, width - right), height }]} />
            <View
              style={[styles.window, { left, width: Math.max(0, right - left), height, borderColor: theme.handle }]}
              {...windowPan.panHandlers}
            />
            <View
              hitSlop={{ left: 14, right: 14, top: 10, bottom: 10 }}
              style={[styles.handle, { left: left - HANDLE / 2, height, backgroundColor: theme.handle }]}
              accessibilityLabel="Trim start"
              {...start.panHandlers}
            />
            <View
              hitSlop={{ left: 14, right: 14, top: 10, bottom: 10 }}
              style={[styles.handle, { left: right - HANDLE / 2, height, backgroundColor: theme.handle }]}
              accessibilityLabel="Trim end"
              {...end.panHandlers}
            />
          </>
        )}
      </View>
      <View style={styles.labels}>
        <Text style={[styles.label, { color: theme.muted }]}>{formatMs(range.startMs)}</Text>
        <Text style={[styles.label, { color: theme.text }]}>{formatMs(rangeLength(range))} selected</Text>
        <Text style={[styles.label, { color: theme.muted }]}>{formatMs(range.endMs)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shade: { position: 'absolute', top: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  window: { position: 'absolute', top: 0, borderTopWidth: 3, borderBottomWidth: 3 },
  handle: { position: 'absolute', top: 0, width: HANDLE, borderRadius: 4 },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  label: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
