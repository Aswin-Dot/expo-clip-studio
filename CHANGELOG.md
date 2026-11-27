# Changelog

## 0.1.0

First release.

- Native module for iOS (AVFoundation, Core Image) and Android (Media3 Transformer).
- `getVideoInfo`, `getTimelineFrames`, `getFrame`, `exportClip`.
- Seven colour filters defined once in TypeScript and applied identically on both platforms.
- Verified on an iOS 26 simulator and an Android 16 emulator: trimmed length, passthrough cuts, and filter colours within decoder noise of each other.
- `ClipEditor` screen with `TrimTimeline`, `CoverPicker`, `FilterPicker` and `RangePlayer`.
