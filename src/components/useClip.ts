import { useEffect, useState } from 'react';

import { getTimelineFrames, getVideoInfo, VideoInfo } from '../api';

export type ClipState =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; info: VideoInfo; frames: string[] };

/** Reads a clip's info and a strip of timeline frames, once per uri. */
export function useClip(uri: string, frameCount = 10): ClipState {
  const [state, setState] = useState<ClipState>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    (async () => {
      try {
        const info = await getVideoInfo(uri);
        const frames = await getTimelineFrames(uri, frameCount, info.durationMs);
        if (alive) setState({ status: 'ready', info, frames });
      } catch (e) {
        if (alive) setState({ status: 'error', error: e instanceof Error ? e : new Error(String(e)) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [uri, frameCount]);

  return state;
}
