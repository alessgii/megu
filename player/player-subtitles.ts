import { useRef, useState, type RefObject } from "react";

export function useSubtitleDelay(
  id: number,
  video: RefObject<HTMLVideoElement | null>,
  tell: (note: { text: string }) => void,
) {
  // Un archivo con los subtítulos corridos suele traerlos igual en toda la serie.
  const slip = "megu-sub-" + id,
    [offset, delay] = useState(() => Number(sessionStorage.getItem(slip)) || 0),
    late = useRef(offset);
  // Lo ya movido en cada pista, para no moverlo dos veces.
  const moved = useRef(new WeakMap<TextTrack, number>());
  const move = (list: TextTrackList) => {
    for (const t of list) {
      const by = late.current - (moved.current.get(t) || 0);
      if (!t.cues?.length || !by) continue;
      for (const c of t.cues) {
        c.startTime += by;
        c.endTime += by;
      }
      moved.current.set(t, late.current);
    }
  };
  const shift = (by: number) => {
    late.current = by && Math.round((offset + by) * 100) / 100;
    delay(late.current);
    sessionStorage.setItem(slip, String(late.current));
    move(video.current!.textTracks);
    tell({
      text: late.current
        ? "Subtítulos " +
          Math.abs(late.current).toLocaleString("es") +
          (late.current > 0 ? " s más tarde" : " s antes")
        : "Subtítulos en su sitio",
    });
  };

  return {
    offset,
    shift,
    load(track: TextTrack) {
      moved.current.delete(track);
      move(video.current!.textTracks);
    },
  };
}
