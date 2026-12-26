import { useEffect, useRef } from "react";
import { api } from "../shared/shared";

// Esta pantalla atiende las órdenes del control remoto e informa de lo que reproduce.
export function useRemoteScreen(screen: {
  play: (key: string) => void;
  close: () => void;
  loading: string;
  error: string;
}) {
  const live = useRef(screen);
  live.current = screen;
  useEffect(() => {
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let wait = 750;
      try {
        if (document.hidden && !document.querySelector(".player")) return;
        const response = await fetch("/remote-poll", { cache: "no-store" });
        const orders = response.ok ? await response.json() : null;
        if (!Array.isArray(orders)) {
          wait = 30000;
          return;
        }
        // Cualquier orden del control quita el protector de pantalla.
        if (orders.length) window.dispatchEvent(new Event("megu-wake"));
        for (const order of orders) {
          if (order.action === "play") live.current.play(order.key);
          else if (order.action === "close") {
            live.current.close();
            if (document.fullscreenElement)
              void document.exitFullscreen().catch(() => {});
          } else
            window.dispatchEvent(
              new CustomEvent("megu-remote", { detail: order }),
            );
        }
        const video = document.querySelector<HTMLVideoElement>(".player video");
        await api("remote-screen", {
          loading: live.current.loading || null,
          error: live.current.error,
          video: video
            ? {
                key: video.dataset.episode,
                pos: video.currentTime,
                duration: Number.isFinite(video.duration) ? video.duration : 0,
                paused: video.paused,
                volume: video.volume,
                muted: video.muted,
                skip: video.dataset.skip || null,
              }
            : null,
        });
      } catch {
        // MEGU puede estar reiniciándose.
      } finally {
        if (!stopped) timer = setTimeout(poll, wait);
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
}
