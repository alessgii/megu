import { useEffect, useRef } from "react";
import { api, type Online } from "./shared";

// Esta pantalla atiende las órdenes del control remoto e informa de lo que reproduce.
export function useRemoteScreen({
  show,
  close,
  msg,
}: {
  show: (key: string, source?: Online) => void;
  close: () => void;
  msg: (s: string) => void;
}) {
  const remotePlaying = useRef("");
  useEffect(() => {
    let stopped = false,
      failure = "",
      timer: ReturnType<typeof setTimeout>;
    // Se resuelve aparte: buscar una fuente tarda y la pantalla debe seguir atendiendo al control.
    async function start(key: string) {
      if (remotePlaying.current === key) return;
      remotePlaying.current = key;
      failure = "";
      const current = () => !stopped && remotePlaying.current === key;
      try {
        const local = await fetch("/play/" + key, { method: "HEAD" });
        let source: Online | undefined;
        if (!local.ok) {
          for (const provider of ["JKAnime", "AnimeAV1"]) {
            if (!current()) return;
            try {
              source = {
                ...(await api("stream", { key, provider })),
                provider,
              };
              break;
            } catch {}
          }
          if (!source)
            throw Error("No hay una fuente compatible para el capítulo");
        }
        if (!current()) return;
        show(key, source?.local ? undefined : source);
      } catch (e: any) {
        if (!current()) return;
        failure = e.message;
        msg(failure);
      } finally {
        if (remotePlaying.current === key) remotePlaying.current = "";
      }
    }
    async function poll() {
      let wait = 750;
      try {
        if (document.hidden) return;
        const response = await fetch("/remote-poll", { cache: "no-store" });
        const orders = response.ok ? await response.json() : null;
        if (!Array.isArray(orders)) {
          wait = 30000;
          return;
        }
        for (const order of orders) {
          if (order.action === "play") void start(order.key);
          else if (order.action === "close") {
            remotePlaying.current = "";
            close();
            if (document.fullscreenElement)
              void document.exitFullscreen().catch(() => {});
          } else
            window.dispatchEvent(
              new CustomEvent("megu-remote", { detail: order }),
            );
        }
        const video = document.querySelector<HTMLVideoElement>(".player video");
        await api("remote-screen", {
          loading: remotePlaying.current || null,
          error: failure,
          video: video
            ? {
                key: video.dataset.episode,
                pos: video.currentTime,
                duration: Number.isFinite(video.duration) ? video.duration : 0,
                paused: video.paused,
                volume: video.volume,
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
