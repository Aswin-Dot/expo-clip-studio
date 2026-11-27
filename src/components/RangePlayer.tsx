import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef } from 'react';
import { StyleProp, ViewStyle } from 'react-native';

import { TrimRange } from '../core/range';

export type RangePlayerProps = {
  uri: string;
  range: TrimRange;
  /** Pause while the user is dragging a handle. */
  paused?: boolean;
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Plays only the trimmed window and loops it, so the preview matches the export. */
export function RangePlayer({ uri, range, paused, muted = true, style }: RangePlayerProps) {
  const player = useVideoPlayer(uri, (p) => {
    p.muted = muted;
    p.loop = false;
    p.timeUpdateEventInterval = 0.1;
  });
  const rangeRef = useRef(range);
  rangeRef.current = range;

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  // Jump to the window whenever it changes.
  useEffect(() => {
    player.currentTime = range.startMs / 1000;
  }, [player, range.startMs, range.endMs]);

  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [player, paused]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    const { startMs, endMs } = rangeRef.current;
    if (currentTime * 1000 >= endMs || currentTime * 1000 < startMs - 250) {
      player.currentTime = startMs / 1000;
    }
  });

  useEventListener(player, 'playToEnd', () => {
    player.currentTime = rangeRef.current.startMs / 1000;
    player.play();
  });

  return <VideoView player={player} style={style} contentFit="contain" nativeControls={false} />;
}
