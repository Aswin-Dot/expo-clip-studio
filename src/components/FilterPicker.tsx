import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getFrame } from '../api';
import { FILTERS, FilterId } from '../core/filters';
import { ClipStudioTheme, darkTheme } from './theme';

export type FilterPickerProps = {
  uri: string;
  /** Absolute time of the frame used for the previews. */
  frameMs: number;
  value: FilterId;
  onChange: (id: FilterId) => void;
  theme?: ClipStudioTheme;
};

/** One thumbnail per filter, each rendered natively from the same frame. */
export function FilterPicker({ uri, frameMs, value, onChange, theme = darkTheme }: FilterPickerProps) {
  const [thumbs, setThumbs] = useState<Partial<Record<FilterId, string>>>({});

  useEffect(() => {
    let alive = true;
    setThumbs({});
    FILTERS.forEach(async (f) => {
      try {
        const u = await getFrame(uri, frameMs, { maxSize: 240, filter: f.id, quality: 0.7 });
        if (alive) setThumbs((t) => ({ ...t, [f.id]: u }));
      } catch {
        // A missing preview just leaves an empty tile; the filter still exports.
      }
    });
    return () => {
      alive = false;
    };
  }, [uri, frameMs]);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {FILTERS.map((f) => {
        const on = f.id === value;
        return (
          <Pressable key={f.id} onPress={() => onChange(f.id)} accessibilityRole="button" accessibilityState={{ selected: on }} style={styles.item}>
            <View style={[styles.tile, { borderColor: on ? theme.accent : 'transparent', backgroundColor: theme.surface }]}>
              {thumbs[f.id] ? <Image source={{ uri: thumbs[f.id] }} style={styles.img} /> : null}
            </View>
            <Text style={[styles.label, { color: on ? theme.text : theme.muted }]}>{f.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 12, paddingHorizontal: 4 },
  item: { alignItems: 'center' },
  tile: { width: 68, height: 68, borderRadius: 12, borderWidth: 2, overflow: 'hidden' },
  img: { width: '100%', height: '100%' },
  label: { fontSize: 12, marginTop: 6 },
});
