/*
 * Trimmed videos: a video block, or a video in an image box, can keep only part of its video (`start` / `end`, in seconds,
 * set in /admin). The page plays that part and loops it. Works for uploaded videos and for the
 * site's copies of Google Drive videos (both are ordinary files to the browser).
 */
import { useEffect, type RefObject } from 'react';

export type Trim = { start?: number; end?: number };

/** The src with a #t= media fragment, so loading starts at (and the first frame shows) the trim start. */
export function trimmedSrc(src: string, { start }: Trim): string {
  return start && start > 0 ? `${src}#t=${start.toFixed(2)}` : src;
}

/** Keep `ref`'s playback inside [start, end): jump back to start at the end, and after a native loop.
 *  `element`: anything that changes when the ref points at a different <video> (e.g. its src). */
export function useTrim(ref: RefObject<HTMLVideoElement | null>, { start, end }: Trim, element?: unknown) {
  useEffect(() => {
    const v = ref.current;
    const s = start && start > 0 ? start : 0;
    const e = end && end > s ? end : 0;
    if (!v || (!s && !e)) return;

    const toStart = () => {
      v.currentTime = s;
      if (v.paused && v.autoplay) v.play().catch(() => undefined);
    };
    const check = () => {
      if (e && v.currentTime >= e) toStart();
      else if (s && v.currentTime < s - 0.3) toStart(); // looped back to 0 on its own
    };
    // Finer than timeupdate (~4×/s) where the browser offers it, so the cut lands close to `end`.
    let frame = 0;
    const rvfc = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback;
    const onFrame = () => {
      check();
      frame = rvfc!.call(v, onFrame);
    };
    if (rvfc) frame = rvfc.call(v, onFrame);
    v.addEventListener('timeupdate', check);
    v.addEventListener('ended', toStart);
    if (v.readyState >= 1) check();
    else v.addEventListener('loadedmetadata', check, { once: true });
    return () => {
      v.removeEventListener('timeupdate', check);
      v.removeEventListener('ended', toStart);
      v.removeEventListener('loadedmetadata', check);
      const cancel = (v as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void }).cancelVideoFrameCallback;
      if (frame && cancel) cancel.call(v, frame);
    };
  }, [ref, start, end, element]);
}
