import { Image, StyleSheet, View } from 'react-native';

/** A row of evenly sized frames, stretched to fill its parent. */
export function FrameStrip({ frames, height }: { frames: string[]; height: number }) {
  return (
    <View style={[styles.row, { height }]} pointerEvents="none">
      {frames.map((uri, i) => (
        <Image key={`${i}-${uri}`} source={{ uri }} style={styles.frame} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', overflow: 'hidden', borderRadius: 6 },
  frame: { flex: 1, height: '100%' },
});
