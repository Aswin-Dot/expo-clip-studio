import { requireNativeModule } from 'expo-modules-core';

export type NativeVideoInfo = {
  durationMs: number;
  /** Display size, with the rotation already applied. */
  width: number;
  height: number;
  /** Size of the file in bytes, when the platform can read it. */
  fileSize: number | null;
};

export type NativeFrameOptions = {
  timeMs: number;
  /** Longest edge of the returned image, in pixels. */
  maxSize?: number;
  /** 3x3 row-major colour matrix, or null for none. */
  colorMatrix?: number[] | null;
  /** JPEG quality, 0-1. */
  quality?: number;
};

export type NativeExportOptions = {
  startMs: number;
  endMs: number;
  colorMatrix?: number[] | null;
  /**
   * Cut on the exact frames instead of the nearest keyframes. Re-encodes the video,
   * so it is slower. Always true when a colour matrix is set.
   */
  precise?: boolean;
};

type ClipStudioNative = {
  getInfo(uri: string): Promise<NativeVideoInfo>;
  getFrame(uri: string, options: NativeFrameOptions): Promise<string>;
  getFrames(uri: string, timesMs: number[], maxSize: number): Promise<string[]>;
  exportClip(uri: string, options: NativeExportOptions): Promise<string>;
};

export default requireNativeModule<ClipStudioNative>('ClipStudio');
