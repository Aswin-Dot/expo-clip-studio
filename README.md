# expo-clip-studio

[![npm](https://img.shields.io/npm/v/expo-clip-studio)](https://www.npmjs.com/package/expo-clip-studio) [![license](https://img.shields.io/npm/l/expo-clip-studio)](LICENSE) ![platforms](https://img.shields.io/badge/platforms-iOS%20%7C%20Android-lightgrey)

Trim a video, pick its cover frame and add a colour filter, on iOS and Android, without FFmpeg.

A native Expo module plus a ready-made editor screen. Use the screen as is, or build your own UI on the functions underneath.

| | |
|---|---|
| **Trim** | Two handles over a frame strip. Handles never cross or push each other, and a clip longer than your limit opens already trimmed to fit. |
| **Cover** | Drag along the trimmed clip to choose the frame shown in your feed. You get it back as a JPEG. |
| **Filters** | Original, Mono, Sepia, Warm, Cool, Vivid and Fade. Defined once in TypeScript and applied with the same numbers on both platforms, so the picker, the cover and the exported video match. |
| **Export** | Cuts with the platform's own encoder (AVFoundation on iOS, Media3 Transformer on Android). A clip with no filter is cut without re-encoding. |

## Install

```sh
npx expo install expo-clip-studio expo-video
```

This is a native module, so it needs a [development build](https://docs.expo.dev/develop/development-builds/introduction/) (it does not run in Expo Go). `expo-video` is only needed for the editor screen and `RangePlayer`.

## Use the editor screen

```tsx
import { ClipEditor } from 'expo-clip-studio';

<ClipEditor
  uri={videoUri}              // a local file, e.g. from expo-image-picker
  minDurationMs={3_000}
  maxDurationMs={60_000}      // longer clips open trimmed to 60 s
  onCancel={close}
  onDone={({ uri, coverUri, range, coverMs, filter }) => {
    // uri:      the trimmed, filtered mp4 in the cache directory
    // coverUri: the cover frame as a JPEG, with the same filter
    upload(uri, coverUri);
  }}
/>
```

Props: `tools` (which tabs, in order: `['trim', 'cover', 'filter']`), `precise` (cut on exact frames, re-encodes), `doneLabel`, `theme`, `onError`.

The editor fills its parent and does not pad for the notch or home indicator, so put it inside a `SafeAreaView` (the example app does this in a full-screen `Modal`).

## Or build your own UI

```ts
import { exportClip, getFrame, getTimelineFrames, getVideoInfo } from 'expo-clip-studio';

const info = await getVideoInfo(uri);                 // { durationMs, width, height, fileSize }
const strip = await getTimelineFrames(uri, 10, info.durationMs);
const cover = await getFrame(uri, 4_200, { filter: 'warm', maxSize: 1080 });

const result = await exportClip(uri, {
  range: { startMs: 2_000, endMs: 32_000 },
  coverMs: 2_200,                                     // offset into the trimmed clip
  filter: 'warm',
});
```

The components are exported too: `TrimTimeline`, `CoverPicker`, `FilterPicker`, `RangePlayer` (plays and loops only the selected range) and the `useClip` hook.

The trim maths is plain TypeScript with no React Native imports, so you can reuse and test it anywhere: `initialRange`, `moveStart`, `moveEnd`, `shiftRange`, `needsTrim`, `rebaseCover`.

### Custom filters

A filter is a 3×3 colour matrix. Build your own with the helpers:

```ts
import { multiply, saturation } from 'expo-clip-studio';

const punchy = multiply([1.1, 0, 0, 0, 1, 0, 0, 0, 0.95], saturation(1.2));
```

## How it works

- **iOS**: `AVAssetImageGenerator` for frames, `CIColorMatrix` for filters, `AVAssetExportSession` with an `AVMutableVideoComposition` for export. Portrait videos keep their orientation.
- **Android**: `MediaMetadataRetriever` for frames, `ColorMatrix` for still filters, Media3 `Transformer` with an `RgbMatrix` effect for export, H.264 and AAC output.
- Output files go to the app's cache directory. Move them if you need to keep them.

## Requirements

- Expo SDK 53 or newer, development build
- iOS 16.4+, Android 7.0+ (API 24) — the same floor as Expo SDK 58

## Example app

```sh
cd example
npm install
npx expo run:ios        # or run:android
```

## Roadmap

- Export progress events and cancellation
- Live filtered preview while playing
- Crop and aspect-ratio presets
- Audio mute and volume

Contributions welcome. Open an issue first for anything large.

## License

MIT © [Aswin Raj](https://aswin-dot.github.io/portfolio/)
