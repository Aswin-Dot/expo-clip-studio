import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { exportClip, ExportResult, getFrame } from '../api';
import { FilterId } from '../core/filters';
import { initialRange, needsTrim, RangeLimits, rebaseCover, TrimRange } from '../core/range';
import { CoverPicker } from './CoverPicker';
import { FilterPicker } from './FilterPicker';
import { RangePlayer } from './RangePlayer';
import { ClipStudioTheme, darkTheme } from './theme';
import { TrimTimeline } from './TrimTimeline';
import { useClip } from './useClip';

export type ClipEditorProps = {
  uri: string;
  /** Shortest clip allowed. Default 1 s. */
  minDurationMs?: number;
  /** Longest clip allowed. A longer video opens trimmed to this. Default: no limit. */
  maxDurationMs?: number;
  /** Which tabs to show, in order. */
  tools?: ('trim' | 'cover' | 'filter')[];
  /** Cut on exact frames (re-encodes). Default false. */
  precise?: boolean;
  doneLabel?: string;
  theme?: ClipStudioTheme;
  onDone: (result: ExportResult) => void;
  onCancel?: () => void;
  onError?: (error: Error) => void;
};

type Tool = 'trim' | 'cover' | 'filter';
const TOOL_LABEL: Record<Tool, string> = { trim: 'Trim', cover: 'Cover', filter: 'Filter' };

/**
 * A full-screen editor: trim the clip, pick a cover frame, choose a filter, then export.
 * Drop it into a modal or a screen; it only needs a local video URI.
 */
export function ClipEditor({
  uri,
  minDurationMs = 1000,
  maxDurationMs,
  tools = ['trim', 'cover', 'filter'],
  precise,
  doneLabel = 'Done',
  theme = darkTheme,
  onDone,
  onCancel,
  onError,
}: ClipEditorProps) {
  const clip = useClip(uri);
  const [tool, setTool] = useState<Tool>(tools[0] ?? 'trim');
  const [range, setRange] = useState<TrimRange | null>(null);
  const [dragging, setDragging] = useState(false);
  const [coverMs, setCoverMs] = useState(0);
  const [filter, setFilter] = useState<FilterId>('none');
  const [still, setStill] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const limits: RangeLimits | null =
    clip.status === 'ready' ? { durationMs: clip.info.durationMs, minMs: minDurationMs, maxMs: maxDurationMs } : null;

  useEffect(() => {
    if (limits && !range) setRange(initialRange(limits));
  }, [limits, range]);

  // The filter tab shows a filtered still, since the live player is unfiltered.
  useEffect(() => {
    if (tool !== 'filter' || !range) return;
    let alive = true;
    getFrame(uri, range.startMs + coverMs, { maxSize: 900, filter }).then((u) => alive && setStill(u)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [tool, uri, range, coverMs, filter]);

  const onTrim = useCallback(
    (next: TrimRange) => {
      setRange((prev) => {
        if (prev) setCoverMs((c) => rebaseCover(c, prev, next));
        return next;
      });
      setDragging(true);
    },
    [],
  );

  const done = async () => {
    if (!range) return;
    setExporting(true);
    try {
      onDone(await exportClip(uri, { range, coverMs, filter, precise }));
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      onError?.(err);
    } finally {
      setExporting(false);
    }
  };

  if (clip.status === 'error') {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: theme.background }]}>
        <Text style={{ color: theme.text }}>Couldn't open this video.</Text>
        <Text style={{ color: theme.muted, marginTop: 6, fontSize: 12 }}>{clip.error.message}</Text>
      </View>
    );
  }

  if (clip.status === 'loading' || !range || !limits) {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.text} />
      </View>
    );
  }

  const blocked = needsTrim(limits) && range.endMs - range.startMs > (maxDurationMs ?? Infinity);

  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={onCancel} hitSlop={12} accessibilityRole="button">
          <Text style={[styles.headerBtn, { color: theme.muted }]}>Cancel</Text>
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>{TOOL_LABEL[tool]}</Text>
        <Pressable onPress={done} disabled={exporting || blocked} hitSlop={12} accessibilityRole="button">
          {exporting ? (
            <ActivityIndicator color={theme.accent} />
          ) : (
            <Text style={[styles.headerBtn, { color: blocked ? theme.muted : theme.accent, fontWeight: '600' }]}>{doneLabel}</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.stage}>
        {tool === 'filter' && still ? (
          <Image source={{ uri: still }} style={styles.media} resizeMode="contain" />
        ) : tool === 'cover' ? null : (
          <RangePlayer uri={uri} range={range} paused={dragging} style={styles.media} />
        )}
        {tool === 'cover' && (
          <CoverPicker
            uri={uri}
            frames={clip.frames}
            durationMs={limits.durationMs}
            range={range}
            coverMs={coverMs}
            onChange={setCoverMs}
            filter={filter}
            theme={theme}
          />
        )}
      </View>

      <View style={styles.tools}>
        {tool === 'trim' && (
          <TrimTimeline
            frames={clip.frames}
            range={range}
            limits={limits}
            onChange={onTrim}
            onChangeEnd={() => setDragging(false)}
            theme={theme}
          />
        )}
        {tool === 'filter' && (
          <FilterPicker uri={uri} frameMs={range.startMs + coverMs} value={filter} onChange={setFilter} theme={theme} />
        )}
      </View>

      {tools.length > 1 && (
        <View style={[styles.tabs, { borderColor: theme.surface }]}>
          {tools.map((t) => (
            <Pressable key={t} onPress={() => setTool(t)} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: t === tool }}>
              <Text style={[styles.tabLabel, { color: t === tool ? theme.text : theme.muted }]}>{TOOL_LABEL[t]}</Text>
              {t === tool && <View style={[styles.tabBar, { backgroundColor: theme.accent }]} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 },
  headerBtn: { fontSize: 16 },
  title: { fontSize: 16, fontWeight: '600' },
  stage: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  media: { flex: 1, borderRadius: 12 },
  tools: { paddingHorizontal: 20, paddingVertical: 18, minHeight: 120, justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 8 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  tabLabel: { fontSize: 14, fontWeight: '500' },
  tabBar: { height: 2, width: 28, borderRadius: 1, marginTop: 6 },
});
