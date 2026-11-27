import { ClipEditor, ExportResult, formatMs } from 'expo-clip-studio';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

export default function App() {
  const [source, setSource] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
    if (!res.canceled) {
      setResult(null);
      setSource(res.assets[0].uri);
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <Text style={styles.h1}>Clip Studio</Text>
        <Text style={styles.sub}>Trim, cover and filter a video, on device.</Text>

        {result ? <Result result={result} /> : <View style={styles.empty} />}

        <Pressable style={styles.btn} onPress={pick}>
          <Text style={styles.btnText}>{result ? 'Edit another video' : 'Pick a video'}</Text>
        </Pressable>

        <Modal visible={!!source} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setSource(null)}>
          <SafeAreaView style={styles.root}>
            {source && (
              <ClipEditor
                uri={source}
                minDurationMs={3000}
                maxDurationMs={60000}
                onCancel={() => setSource(null)}
                onDone={(r) => {
                  setResult(r);
                  setSource(null);
                }}
                onError={(e) => alert(e.message)}
              />
            )}
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Result({ result }: { result: ExportResult }) {
  const player = useVideoPlayer(result.uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <View style={styles.result}>
      <View style={styles.row}>
        <View style={styles.card}>
          <Text style={styles.label}>Video</Text>
          <VideoView player={player} style={styles.media} contentFit="cover" nativeControls={false} />
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>Cover</Text>
          <Image source={{ uri: result.coverUri }} style={styles.media} />
        </View>
      </View>
      <Text style={styles.meta}>
        {formatMs(result.range.startMs)}–{formatMs(result.range.endMs)} · cover at {formatMs(result.coverMs)} · filter: {result.filter}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0d0d0f' },
  h1: { color: '#f4f4f5', fontSize: 28, fontWeight: '700', marginTop: 24, marginHorizontal: 24 },
  sub: { color: '#9b9ba3', fontSize: 14, marginTop: 6, marginHorizontal: 24 },
  empty: { flex: 1 },
  result: { flex: 1, paddingHorizontal: 24, paddingTop: 24 },
  row: { flexDirection: 'row', gap: 12 },
  card: { flex: 1 },
  label: { color: '#9b9ba3', fontSize: 12, marginBottom: 8 },
  media: { width: '100%', aspectRatio: 9 / 16, borderRadius: 12, backgroundColor: '#1b1b1f' },
  meta: { color: '#9b9ba3', fontSize: 12, marginTop: 14 },
  btn: { margin: 24, backgroundColor: '#14b8a6', borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  btnText: { color: '#0d0d0f', fontSize: 16, fontWeight: '600' },
});
