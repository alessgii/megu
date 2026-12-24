import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Maximize, SkipForward } from "lucide-react";
import { Menu } from "./episodes";
import { complete, display, episodeMeta, episodes } from "./series";
import { language } from "./settings";
import { api, title, type Online, type Props, type State } from "./shared";

type Track = {
  index: number;
  codec_type: string;
  tags?: { language: string; title: string };
};
export function Player({
  remoteDisplay,
  k,
  online,
  advance,
  canStream,
  d,
  post,
  play,
  msg,
}: Props & {
  remoteDisplay: boolean;
  online?: Online;
  advance: (k: string) => void;
  canStream: (k: string) => boolean;
  k: string;
  d: State;
  play: (s: string) => void;
}) {
  function fullscreen() {
    if (
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    )
      void document.documentElement.requestFullscreen().catch(() => {});
  }
  useEffect(() => {
    if (remoteDisplay) fullscreen();
  }, [remoteDisplay]);
  function toggleFullscreen() {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    else fullscreen();
  }
  const box = useRef<HTMLElement>(null),
    [idle, rest] = useState(false);
  // La barra se oculta a los tres segundos, salvo en pausa o con el menú abierto.
  useEffect(() => {
    const e = box.current!;
    let timer = 0;
    const hide = () => {
      if (
        ref.current?.paused !== false ||
        e.querySelector("[aria-expanded=true]")
      )
        timer = window.setTimeout(hide, 1000);
      else rest(true);
    };
    const wake = () => {
      rest(false);
      clearTimeout(timer);
      timer = window.setTimeout(hide, 3000);
    };
    wake();
    e.addEventListener("pointermove", wake);
    e.addEventListener("pointerdown", wake);
    e.addEventListener("pause", wake, true);
    window.addEventListener("keydown", wake);
    return () => {
      clearTimeout(timer);
      e.removeEventListener("pointermove", wake);
      e.removeEventListener("pointerdown", wake);
      e.removeEventListener("pause", wake, true);
      window.removeEventListener("keydown", wake);
    };
  }, []);
  const ref = useRef<HTMLVideoElement>(null),
    p = d.p.prefs,
    [tracks, set] = useState<Track[]>([]),
    [audio, switchTo] = useState(-1),
    [failed, fail] = useState(false);
  const sequence = episodes(d.items, d.items[+k.split(":")[0]], d.files),
    next = sequence[sequence.indexOf(k) + 1];
  const owner = useRef(d.owner);
  // Abrir unos segundos un capítulo ya visto no debe quitarle la marca.
  const again = useRef(!!d.p.watch[k]?.seen);
  const pos = useRef(
    d.p.watch[k]?.seen || complete(d.p.watch[k]?.pos, d.durations[k])
      ? 0
      : d.p.watch[k]?.pos || 0,
  );
  useEffect(() => {
    if (online) return;
    api("tracks", { key: k })
      .then((t: Track[]) => {
        set(t);
        const a = t.filter((x) => x.codec_type === "audio");
        const preferred = a.find((x) => x.tags?.language === p.audio);
        if (preferred && preferred !== a[0]) switchTo(preferred.index);
      })
      .catch((e) => msg(e.message));
  }, []);
  useEffect(() => {
    const v = ref.current!;
    let seconds = 0,
      last = performance.now(),
      ended = false;
    function save() {
      if (!v.readyState || ended) return;
      if (again.current && v.currentTime < 60 && !v.ended) return;
      const seen = v.ended || complete(v.currentTime, v.duration);
      ended = v.ended;
      pos.current = v.currentTime;
      void post("watch", {
        profile: owner.current,
        keys: [k],
        value: { pos: v.currentTime, seen, seconds },
      });
      seconds = 0;
    }
    function tick() {
      const now = performance.now();
      if (!v.paused) seconds += Math.min(1, (now - last) / 1000);
      last = now;
    }
    function key(e: KeyboardEvent) {
      const target = e.target as Element;
      if (e.defaultPrevented || target.closest("[role=menu]")) return;
      if (target.matches("select") || e.ctrlKey || e.altKey || e.metaKey)
        return;
      if (target.matches("button:focus-visible") && e.code === "Space") return;
      if (e.key.startsWith("Arrow")) e.preventDefault();
      if (e.code === "Space") {
        e.preventDefault();
        if (v.paused) void v.play().catch(() => fail(true));
        else v.pause();
      }
      if (e.key === "ArrowRight") v.currentTime += 10;
      if (e.key === "ArrowLeft") v.currentTime -= 10;
      if (e.key === "f") toggleFullscreen();
      if (e.key === "Escape") play("");
    }
    const timer = setInterval(save, 4000),
      clock = setInterval(tick, 500);
    v.onpause = save;
    v.onended = () => {
      save();
      void (async () => {
        const queued = await api("remote-ended", {}).catch(() => ({
          handled: false,
        }));
        if (
          !queued.handled &&
          v.isConnected &&
          p.auto &&
          (d.files.includes(next) || canStream(next))
        )
          advance(next);
      })();
    };
    function remoteControl(event: Event) {
      const { action, value } = (
        event as CustomEvent<{ action: string; value: number }>
      ).detail;
      if (action === "fullscreen") fullscreen();
      if (action === "seek" && Number.isFinite(v.duration))
        v.currentTime = v.duration * value;
      if (action === "volume") v.volume = value;
      if (action === "toggle") {
        if (v.paused) void v.play().catch(() => fail(true));
        else v.pause();
      }
      if (action === "back") v.currentTime = Math.max(0, v.currentTime - 10);
      if (action === "forward" && Number.isFinite(v.duration))
        v.currentTime = Math.min(v.duration, v.currentTime + 10);
      if (action === "up") v.volume = Math.min(1, v.volume + 0.1);
      if (action === "down") v.volume = Math.max(0, v.volume - 0.1);
      if (action === "next" && (d.files.includes(next) || canStream(next)))
        advance(next);
    }
    window.addEventListener("megu-remote", remoteControl);
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", save);
    return () => {
      save();
      clearInterval(timer);
      clearInterval(clock);
      window.removeEventListener("megu-remote", remoteControl);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", save);
    };
  }, [audio]);
  useEffect(() => {
    if (!online || online.local) return;
    const v = ref.current!;
    let stop = false,
      dispose = () => {};
    const error = (text: string) => {
      if (!stop) {
        fail(true);
        msg(text);
      }
    };
    if (!online.hls || v.canPlayType("application/vnd.apple.mpegurl"))
      v.src = online.path;
    else
      void import("hls.js")
        .then(({ default: Hls }) => {
          if (stop) return;
          if (!Hls.isSupported()) {
            error("HLS no compatible. Abre en MPV.");
            return;
          }
          const h = new Hls({
            enableWorker: false,
            maxBufferLength: 25,
            fragLoadingMaxRetry: 3,
            manifestLoadingMaxRetry: 1,
            levelLoadingMaxRetry: 2,
          });
          dispose = () => h.destroy();
          h.on(Hls.Events.ERROR, (_, e) => {
            if (e.fatal || [401, 403, 429].includes(e.response?.code || 0)) {
              h.stopLoad();
              error(
                "Error de reproducción HLS · " +
                  (e.response?.code || e.details),
              );
            }
          });
          h.loadSource(online.path);
          h.attachMedia(v);
        })
        .catch(() => error("No se pudo iniciar HLS"));
    return () => {
      stop = true;
      dispose();
    };
  }, []);

  const media = d.items[+k.split(":")[0]],
    name = media ? title(media) : "Vídeo",
    heading = media && episodeMeta(media, +k.split(":")[2])?.title,
    hasNext = d.files.includes(next) || canStream(next);
  async function external() {
    const v = ref.current;
    v?.pause();
    if (v?.readyState)
      await post("watch", {
        profile: owner.current,
        keys: [k],
        value: {
          pos: v.currentTime,
          seen: complete(v.currentTime, v.duration),
          seconds: 0,
        },
      });
    if (await post("mpv", { key: k, stream: online?.path })) play("");
  }
  return (
    <aside
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={"Reproductor · " + name + " · " + display(d.items, k)}
      className={idle && !failed ? "player idle" : "player"}
    >
      <div className="playbar">
        <button aria-label="Volver" title="Volver" onClick={() => play("")}>
          <ArrowLeft />
        </button>
        <div>
          <strong>{name}</strong>
          <small>
            {display(d.items, k)}
            {heading && " · " + heading}
          </small>
        </div>
        {hasNext && (
          <button
            aria-label="Siguiente"
            title={"Siguiente: " + display(d.items, next)}
            onClick={() => advance(next)}
          >
            <SkipForward />
            <b>{display(d.items, next)}</b>
          </button>
        )}
        {document.fullscreenEnabled && (
          <button
            aria-label="Pantalla completa"
            title="Pantalla completa (F)"
            onClick={toggleFullscreen}
          >
            <Maximize />
          </button>
        )}
        <Menu
          label="Opciones de reproducción"
          actions={[
            ...(online
              ? []
              : [
                  { index: -1, label: "Audio original" },
                  ...tracks
                    .filter((t) => t.codec_type === "audio")
                    .map((t, i) => ({
                      index: t.index,
                      label:
                        "Audio: " +
                        (language(t.tags?.language) ||
                          t.tags?.title ||
                          "pista " + (i + 1)),
                    })),
                ].map((t) => ({
                  label: (t.index === audio ? "✓ " : "") + t.label,
                  run: () => {
                    pos.current = ref.current!.currentTime;
                    fail(false);
                    switchTo(t.index);
                  },
                }))),
            { label: "Abrir en MPV", run: external },
          ]}
        />
      </div>
      {failed && (
        <div className="failure" role="alert">
          <h2>No se pudo reproducir aquí</h2>
          <p>MPV abre más formatos que el navegador.</p>
          <button className="primary" onClick={external}>
            Abrir en MPV
          </button>
        </div>
      )}
      <video
        data-episode={k}
        ref={ref}
        controls
        controlsList="nofullscreen"
        autoPlay
        onError={() => fail(true)}
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = pos.current;
          e.currentTarget.playbackRate = p.speed;
        }}
        src={
          online
            ? undefined
            : audio < 0
              ? "/play/" + k
              : "/audio/" + k + "/" + audio
        }
      >
        {tracks
          .filter((t) => t.codec_type === "subtitle")
          .map((t) => (
            <track
              key={t.index}
              kind="subtitles"
              label={
                t.tags?.title ||
                language(t.tags?.language) ||
                "Pista " + t.index
              }
              srcLang={t.tags?.language || "und"}
              default={t.tags?.language === p.sub}
              src={"/sub/" + k + "/" + t.index}
            />
          ))}
      </video>
    </aside>
  );
}
