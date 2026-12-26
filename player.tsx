import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Infinity as Endless,
  ListVideo,
  LoaderCircle,
  Maximize,
  Minimize,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  SkipForward,
  Star,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useApp } from "./app";
import { Cover } from "./cover";
import { Menu, type Action } from "./episodes";
import { aired, complete, display, episodeMeta, episodes } from "./series";
import { language } from "./settings";
import { api, clock, empty, picture, time, title, type Online } from "./shared";

type Track = {
  index: number;
  codec_type: string;
  tags?: { language: string; title: string };
};
type Skip = {
  type: "op" | "ed" | "recap";
  start: number;
  end: number;
  length: number;
};
const names = { op: "opening", ed: "ending", recap: "resumen" };
const store = (k: string, v?: string) => {
  try {
    if (v !== undefined) localStorage.setItem(k, v);
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
// Entre varias mediciones del mismo tramo, la hecha con un vídeo de duración más parecida.
function fit(rows: Skip[], duration: number) {
  const best = new Map<string, Skip & { exact: boolean }>();
  for (const s of rows) {
    const off = Math.abs(s.length - duration);
    if (off > 30 || s.start >= duration - 3) continue;
    const old = best.get(s.type);
    if (!old || off < Math.abs(old.length - duration))
      best.set(s.type, {
        ...s,
        end: Math.min(s.end, duration),
        exact: off <= 6,
      });
  }
  return [...best.values()];
}

export type Stage = { next?: string; go: () => Promise<string | undefined> };
export function Player({
  k,
  source,
  remote,
  loading,
  close,
  next: advance,
  prepare,
  refresh,
  from,
  recover,
  stage,
}: {
  k: string;
  source?: Online;
  remote: boolean;
  // Capítulo que se está abriendo mientras este sigue en pantalla.
  loading: string;
  close: () => void;
  next: (key: string) => Promise<string | undefined>;
  refresh: () => void;
  from?: number;
  // Cambia a otra fuente; responde si lo ha conseguido.
  recover: (from: number) => Promise<boolean>;
  prepare: (key: string) => void;
  // Lo que la guía puede pedirle: qué capítulo va después y pasar a él.
  stage: React.RefObject<Stage | undefined>;
}) {
  const app = useApp(),
    { d, items, online, post, msg } = app;
  const box = useRef<HTMLElement>(null),
    ref = useRef<HTMLVideoElement>(null),
    // Al cerrar, React ya soltó la referencia y falta guardar el último avance.
    tape = useRef<HTMLVideoElement>(null);
  const [idle, rest] = useState(false),
    [tracks, setTracks] = useState<Track[]>([]),
    [audio, switchTo] = useState(-1),
    [sub, showSub] = useState<number>(),
    [failed, fail] = useState(!!source?.external),
    [paused, setPaused] = useState(true),
    [waiting, wait] = useState(true),
    [at, setAt] = useState(0),
    [duration, setDuration] = useState(0),
    [buffered, buffer] = useState(0),
    [volume, setVolume] = useState(() => Number(store("megu-volume") ?? 1)),
    [muted, mute] = useState(false),
    [speed, setSpeed] = useState(d.p.prefs.speed),
    [full, setFull] = useState(!!document.fullscreenElement),
    [panel, togglePanel] = useState(false),
    [rows, setRows] = useState<Skip[]>([]),
    [credits, keepCredits] = useState(false),
    [over, finish] = useState(false),
    // Por qué no se pudo pasar al siguiente.
    [stuck, block] = useState(""),
    [note, tell] = useState<{ text: string; undo?: number }>();
  const id = +k.split(":")[0],
    media = items[id],
    name = media ? title(media) : "Vídeo",
    heading = media && episodeMeta(media, +k.split(":")[2])?.title,
    code = display(items, k);
  const playable = (key?: string) => {
    if (!key) return false;
    const [i, , ep] = key.split(":").map(Number);
    return (
      d.files.includes(key) ||
      (online && !!items[i] && aired(items[i], ep) === true)
    );
  };
  const sequence = useMemo(
    () => (media ? episodes(items, media, d.files) : []),
    [items, k, d.files.length],
  );
  const queued = d.queue.keys.filter((x) => x !== k),
    after = sequence[sequence.indexOf(k) + 1],
    next = queued.find(playable) || (playable(after) ? after : undefined),
    endless = d.queue.marathon,
    automatic = endless || d.p.prefs.auto,
    skipping = endless ? "auto" : d.p.prefs.skip || "button";
  const segments = useMemo(() => fit(rows, duration), [rows, duration]);

  // Lo que leen los controladores registrados una sola vez.
  const live = useRef({ next, automatic, advance, close, panel, loading });
  live.current = { next, automatic, advance, close, panel, loading };
  const owner = useRef(d.owner),
    // Abrir unos segundos un capítulo ya visto no debe quitarle la marca.
    again = useRef(!!d.p.watch[k]?.seen),
    pos = useRef(
      from ??
        (d.p.watch[k]?.seen || complete(d.p.watch[k]?.pos, d.durations[k])
          ? 0
          : d.p.watch[k]?.pos || 0),
    ),
    spent = useRef(0),
    skipped = useRef(new Set<string>()),
    leaving = useRef(false);

  function fullscreen() {
    if (
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    )
      void document.documentElement.requestFullscreen().catch(() => {});
  }
  function toggleFullscreen() {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    else fullscreen();
  }
  const toggle = () => {
    const v = ref.current!;
    if (v.paused) void v.play().catch(() => fail(!v.readyState));
    else v.pause();
  };
  const seek = (to: number) => {
    const v = ref.current!;
    if (!Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration - 0.3, to));
    setAt(v.currentTime);
  };
  const loud = (to: number) => {
    const v = ref.current!;
    v.muted = false;
    v.volume = Math.max(0, Math.min(1, Math.round(to * 100) / 100));
  };
  async function save(seen?: boolean, closing = false) {
    const v = tape.current;
    if (!v?.readyState || leaving.current) return;
    if (again.current && v.currentTime < 60 && !v.ended && !seen) return;
    const seconds = spent.current;
    spent.current = 0;
    pos.current = v.currentTime;
    if (seen) leaving.current = true;
    try {
      await api(
        "watch",
        {
          profile: owner.current,
          keys: [k],
          value: {
            pos: v.currentTime,
            seen: seen || v.ended || complete(v.currentTime, v.duration),
            seconds,
          },
        },
        closing,
      );
    } catch {
      // El tiempo no se pierde: se suma al siguiente guardado.
      spent.current += seconds;
    }
  }
  async function forward(key = live.current.next) {
    if (!key) return "No hay más capítulos";
    const v = ref.current!;
    // Pasar al siguiente durante el ending cuenta como visto.
    const credits = segments.find((s) => s.type === "ed");
    void save(!!credits && v.currentTime >= credits.start - 1);
    return go(key);
  }
  async function go(key: string) {
    block("");
    const why = await live.current.advance(key);
    if (why) block(why);
    return why;
  }
  stage.current = { next, go: () => forward() };
  // Si el siguiente no se pudo abrir, este sigue guardando su avance.
  useEffect(() => {
    if (!loading) leaving.current = false;
  }, [loading]);
  const skip = segments.find((s) => at >= s.start && at < s.end - 1);
  // Si después del ending queda escena, se salta a ella en vez de cambiar de capítulo.
  const ending = segments.find((s) => s.type === "ed"),
    scene = !!ending && duration - ending.end > 15,
    offerFrom = !duration
      ? Infinity
      : ending && !scene
        ? ending.start
        : duration - 20,
    // Sin un ending que saltarse se espera al final de verdad.
    whole = !ending || scene;
  const offering =
    !!next && !over && !credits && at >= offerFrom && duration > 60;
  const label =
    skip && !(skip.type === "ed" && !scene && next)
      ? "Saltar " + names[skip.type]
      : "";
  const hop = () => skip && seek(skip.end);
  const actions = useRef({ hop, forward, label, toggle, seek, loud });
  actions.current = { hop, forward, label, toggle, seek, loud };

  useEffect(() => {
    if (skipping !== "auto" || !skip || !label || !skip.exact) return;
    // Solo una vez por tramo: volver atrás permite verlo.
    if (skipped.current.has(skip.type)) return;
    skipped.current.add(skip.type);
    tell({ text: names[skip.type] + " omitido", undo: skip.start });
    seek(skip.end);
  }, [skip?.type, label, skipping]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => tell(undefined), 5000);
    return () => clearTimeout(t);
  }, [note]);
  const [ticks, count] = useState(10),
    left = whole
      ? Math.max(1, Math.ceil((duration - at) / (speed || 1)))
      : ticks;
  const counting = offering && automatic && !paused && !loading;
  useEffect(() => {
    if (offering && next) prepare(next);
    count(endless ? 5 : 10);
  }, [offering, next]);
  useEffect(() => {
    if (!counting || whole) return;
    if (ticks <= 0) {
      forward();
      return;
    }
    const t = setTimeout(() => count(ticks - 1), 1000);
    return () => clearTimeout(t);
  }, [counting, ticks, whole]);

  // Temporizador para dormir.
  const asleep = useRef(false);
  useEffect(() => {
    const until = d.sleep?.at;
    if (!until) return;
    // Ya había vencido antes de abrir este vídeo: no era para él.
    if (until <= Date.now()) {
      void post("sleep", { value: "off" });
      return;
    }
    const t = setTimeout(() => {
      asleep.current = true;
      ref.current?.pause();
      void post("sleep", { value: "off" });
      msg("Se acabó el temporizador. Buenas noches.");
      // Se estaba abriendo el siguiente: tampoco debe sonar.
      if (live.current.loading) live.current.close();
    }, until - Date.now());
    return () => clearTimeout(t);
  }, [d.sleep?.at]);
  const sleepy = useRef(false);
  sleepy.current = !!d.sleep?.episode;

  useEffect(() => {
    if (remote) fullscreen();
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  // Los controles se ocultan a los tres segundos, salvo en pausa o con un menú abierto.
  useEffect(() => {
    const e = box.current!;
    let timer = 0;
    const hide = () => {
      if (
        ref.current?.paused !== false ||
        e.querySelector(
          "[aria-expanded=true], .drawer, .playbar :focus-visible",
        )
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
  useEffect(() => {
    void api("skips", { key: k })
      .then((r) => setRows(r.rows))
      .catch(() => {});
    if (source) return;
    api("tracks", { key: k })
      .then((t: Track[]) => {
        setTracks(t);
        const voices = t.filter((x) => x.codec_type === "audio"),
          wanted = voices.find((x) => x.tags?.language === d.p.prefs.audio);
        if (wanted && wanted !== voices[0]) switchTo(wanted.index);
        showSub(
          t.find(
            (x) =>
              x.codec_type === "subtitle" && x.tags?.language === d.p.prefs.sub,
          )?.index ?? -1,
        );
      })
      .catch((e) => msg(e.message));
  }, []);
  useEffect(() => {
    const list = ref.current!.textTracks,
      shown = tracks.filter((t) => t.codec_type === "subtitle");
    for (let i = 0; i < list.length; i++)
      list[i].mode = shown[i]?.index === sub ? "showing" : "disabled";
  }, [sub, tracks, audio]);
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
    move(ref.current!.textTracks);
    tell({
      text: late.current
        ? "Subtítulos " +
          Math.abs(late.current).toLocaleString("es") +
          (late.current > 0 ? " s más tarde" : " s antes")
        : "Subtítulos en su sitio",
    });
  };
  useEffect(() => {
    ref.current!.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    const v = (tape.current = ref.current!);
    v.volume = Math.max(0, Math.min(1, volume));
    let last = performance.now(),
      from = v.currentTime;
    // El tiempo se mide con lo que avanza el vídeo: no depende de que la pestaña esté a la
    // vista ni cuenta esperas, saltos o el equipo suspendido.
    const tick = () => {
      const now = performance.now(),
        moved = (v.currentTime - from) / (v.playbackRate || 1);
      if (moved > 0)
        spent.current += Math.min((now - last) / 1000, moved + 0.05);
      last = now;
      from = v.currentTime;
      setAt(v.currentTime);
      let end = 0;
      for (let i = 0; i < v.buffered.length; i++)
        if (v.buffered.start(i) <= v.currentTime + 1) end = v.buffered.end(i);
      buffer(end);
    };
    const on: [string, () => void][] = [
      ["timeupdate", tick],
      ["play", () => ((asleep.current = false), setPaused(false))],
      [
        "pause",
        () => {
          setPaused(true);
          void save();
        },
      ],
      ["waiting", () => wait(true)],
      [
        "seeking",
        () => {
          leaving.current = false;
          finish(false);
        },
      ],
      ["playing", () => wait(false)],
      ["canplay", () => wait(false)],
      [
        "volumechange",
        () => {
          setVolume(v.volume);
          mute(v.muted);
          store("megu-volume", String(v.volume));
        },
      ],
      [
        "ended",
        () => {
          void save(true);
          if (sleepy.current) {
            void post("sleep", { value: "off" });
            finish(true);
            return;
          }
          if (live.current.next && live.current.automatic)
            void go(live.current.next).then((why) => why && finish(true));
          else finish(true);
        },
      ],
    ];
    for (const [type, run] of on) v.addEventListener(type, run);
    const timer = setInterval(() => !v.paused && save(), 4000);
    const leave = () => void save(false, true);
    function key(e: KeyboardEvent) {
      const target = e.target as Element,
        a = actions.current;
      // Lo que un mando traduce a teclas es para el menú que tenga delante.
      if (e.target === window) return;
      if (e.defaultPrevented || target.closest("[role=menu]")) return;
      if (target.matches("select") || e.ctrlKey || e.altKey || e.metaKey)
        return;
      if (
        target.matches("button:focus-visible") &&
        (e.code === "Space" || e.key === "Enter")
      )
        return;
      const run: Record<string, () => void> = {
        " ": a.toggle,
        k: a.toggle,
        ArrowRight: () => a.seek(v.currentTime + 10),
        ArrowLeft: () => a.seek(v.currentTime - 10),
        ArrowUp: () => a.loud(v.volume + 0.05),
        ArrowDown: () => a.loud(v.volume - 0.05),
        f: toggleFullscreen,
        m: () => (v.muted = !v.muted),
        n: () => a.forward(),
        // Sin tiempos conocidos avanza lo que dura un opening.
        s: () => (a.label ? a.hop() : a.seek(v.currentTime + 85)),
        // Primero se cierra lo que haya encima del vídeo.
        Escape: () =>
          live.current.panel ? togglePanel(false) : live.current.close(),
      };
      const action = run[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!action) return;
      e.preventDefault();
      action();
    }
    function remoteControl(event: Event) {
      const { action, value } = (
          event as CustomEvent<{ action: string; value: number }>
        ).detail,
        a = actions.current;
      const run: Record<string, () => void> = {
        fullscreen: toggleFullscreen,
        seek: () => a.seek(v.duration * value),
        volume: () => a.loud(value),
        toggle: a.toggle,
        back: () => a.seek(v.currentTime - 10),
        forward: () => a.seek(v.currentTime + 10),
        up: () => a.loud(v.volume + 0.1),
        down: () => a.loud(v.volume - 0.1),
        mute: () => (v.muted = !v.muted),
        skip: () => (a.label ? a.hop() : a.seek(v.currentTime + 85)),
        next: () => a.forward(),
      };
      run[action]?.();
    }
    window.addEventListener("megu-remote", remoteControl);
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", leave);
    return () => {
      // La ficha debe conocer este avance si se vuelve a abrir enseguida.
      void save().then(refresh);
      for (const [type, run] of on) v.removeEventListener(type, run);
      clearInterval(timer);
      window.removeEventListener("megu-remote", remoteControl);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", leave);
    };
  }, []);
  const breaking = useRef(false);
  async function broken(text = "") {
    if (breaking.current) return;
    breaking.current = true;
    if (source && online) {
      const v = tape.current;
      wait(true);
      if (await recover(v?.readyState ? v.currentTime : pos.current)) return;
    }
    breaking.current = false;
    wait(false);
    fail(true);
    if (text) msg(text);
  }
  useEffect(() => {
    if (!source || source.local || source.external) return;
    const v = ref.current!;
    let stop = false,
      dispose = () => {};
    const error = (text: string) => {
      if (!stop) void broken(text);
    };
    if (!source.hls || v.canPlayType("application/vnd.apple.mpegurl"))
      v.src = source.path;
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
            maxBufferLength: 60,
            fragLoadingMaxRetry: 3,
            manifestLoadingMaxRetry: 1,
            levelLoadingMaxRetry: 2,
          });
          dispose = () => h.destroy();
          h.on(Hls.Events.ERROR, (_, e) => {
            if (e.fatal || [401, 403, 429].includes(e.response?.code || 0)) {
              h.stopLoad();
              error("La fuente dejó de responder");
            }
          });
          h.loadSource(source.path);
          h.attachMedia(v);
        })
        .catch(() => error("No se pudo iniciar el vídeo"));
    return () => {
      stop = true;
      dispose();
    };
  }, []);

  async function external() {
    ref.current?.pause();
    await save();
    if (await post("mpv", { key: k, stream: source?.path })) close();
  }
  const voices = tracks.filter((t) => t.codec_type === "audio"),
    subs = tracks.filter((t) => t.codec_type === "subtitle");
  const called = (t: Track, i: number) =>
    language(t.tags?.language) || t.tags?.title || "Pista " + (i + 1);
  const change = (index: number) => {
    pos.current = ref.current!.currentTime;
    again.current = false;
    fail(false);
    wait(true);
    switchTo(index);
  };
  const options: Action[] = [
    ...(voices.length > 1
      ? [
          { label: "Audio" },
          ...voices.map((t, i) => ({
            label: called(t, i),
            checked: audio === t.index || (audio < 0 && !i),
            run: () => change(i ? t.index : -1),
          })),
        ]
      : []),
    ...(subs.length
      ? [
          { label: "Subtítulos" },
          {
            label: "Desactivados",
            checked: sub === -1,
            run: () => showSub(-1),
          },
          ...subs.map((t, i) => ({
            label: called(t, i),
            checked: sub === t.index,
            run: () => showSub(t.index),
          })),
          ...(sub !== undefined && sub >= 0
            ? [
                { label: "Medio segundo antes", run: () => shift(-0.5) },
                { label: "Medio segundo después", run: () => shift(0.5) },
                ...(offset
                  ? [{ label: "En su sitio", run: () => shift(0) }]
                  : []),
              ]
            : []),
        ]
      : []),
    { label: "Velocidad" },
    ...[0.75, 1, 1.25, 1.5, 2].map((n) => ({
      label: n === 1 ? "Normal" : n.toLocaleString("es") + "×",
      checked: speed === n,
      run: () => setSpeed(n),
    })),
    { label: "Dormir" },
    ...(
      [
        ["Al acabar el capítulo", "episode"],
        ["En 30 minutos", 30],
        ["En 60 minutos", 60],
        ["Desactivado", "off"],
      ] as const
    ).map(([label, value]) => ({
      label,
      checked:
        value === "off" ? !d.sleep : value === "episode" && !!d.sleep?.episode,
      run: () => post("sleep", { value }),
    })),
    { label: "Otras opciones" },
    ...(d.kiosk ? [] : [{ label: "Abrir en MPV", run: external }]),
  ];
  const upcoming = queued.length
    ? queued
    : sequence.slice(sequence.indexOf(k) + 1);
  const sequel = media?.relations.edges.find(
    (e) => e.relationType === "SEQUEL" && items[e.node.id],
  )?.node.id;
  const rating = d.p.flags[id]?.rating || 0;
  const nextMedia = next ? items[+next.split(":")[0]] : undefined;
  return (
    <aside
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={"Reproductor · " + name + " · " + code}
      className={
        (idle && !failed && !over ? "player idle" : "player") +
        (d.p.prefs.subBox === false ? " bare" : "")
      }
      style={
        { "--sub": (d.p.prefs.subSize || 100) / 100 } as React.CSSProperties
      }
    >
      <video
        data-episode={k}
        data-skip={label || undefined}
        ref={ref}
        autoPlay
        onClick={toggle}
        onDoubleClick={toggleFullscreen}
        onError={() => void broken()}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          v.currentTime = pos.current;
          v.playbackRate = speed;
          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
          if (asleep.current) v.pause();
          else void v.play().catch(() => setPaused(true));
        }}
        onDurationChange={(e) => {
          const n = e.currentTarget.duration;
          if (Number.isFinite(n)) setDuration(n);
        }}
        src={
          source
            ? undefined
            : audio < 0
              ? "/play/" + k
              : "/audio/" + k + "/" + audio
        }
      >
        {subs.map((t) => (
          <track
            key={t.index}
            kind="subtitles"
            label={called(t, 0)}
            srcLang={t.tags?.language || "und"}
            src={"/sub/" + k + "/" + t.index}
            onLoad={(e) => {
              moved.current.delete(e.currentTarget.track);
              move(ref.current!.textTracks);
            }}
          />
        ))}
      </video>
      {(waiting || loading) && !failed && !over && (
        <div className="spinner" role="status">
          <LoaderCircle />
          {loading && <strong>Abriendo {display(items, loading)}…</strong>}
        </div>
      )}
      <div className="playbar">
        <button aria-label="Volver" title="Volver (Esc)" onClick={close}>
          <ArrowLeft />
        </button>
        <div>
          <strong>{name}</strong>
          <small>
            {code}
            {heading && " · " + heading}
          </small>
        </div>
        {endless && (
          <em className="mode">
            <Endless /> Maratón
            {queued.length ? " · quedan " + queued.length : " · el último"}
          </em>
        )}
        {d.sleep && (
          <em className="mode">
            <Moon /> {d.sleep.at ? clock(d.sleep.at) : "Al acabar el capítulo"}
          </em>
        )}
      </div>
      <div className="deck">
        <div className="seek">
          <input
            type="range"
            aria-label="Posición"
            aria-valuetext={time(at) + " de " + time(duration)}
            min={0}
            max={duration || 1}
            step={0.1}
            value={at}
            tabIndex={-1}
            onChange={(e) => seek(+e.target.value)}
          />
          <div aria-hidden="true">
            <i
              className="ready"
              style={{ width: (buffered / (duration || 1)) * 100 + "%" }}
            />
            {segments.map((s) => (
              <i
                key={s.type}
                className="part"
                title={names[s.type]}
                style={{
                  left: (s.start / duration) * 100 + "%",
                  width: ((s.end - s.start) / duration) * 100 + "%",
                }}
              />
            ))}
            <i
              className="now"
              style={{ width: (at / (duration || 1)) * 100 + "%" }}
            />
          </div>
        </div>
        <div className="keys">
          <button
            aria-label={paused ? "Reproducir" : "Pausar"}
            title={(paused ? "Reproducir" : "Pausar") + " (Espacio)"}
            onClick={toggle}
          >
            {paused ? (
              <Play fill="currentColor" />
            ) : (
              <Pause fill="currentColor" />
            )}
          </button>
          <button
            aria-label="Retroceder 10 segundos"
            title="Retroceder 10 s (←)"
            onClick={() => seek(at - 10)}
          >
            <RotateCcw />
          </button>
          <button
            aria-label="Avanzar 10 segundos"
            title="Avanzar 10 s (→)"
            onClick={() => seek(at + 10)}
          >
            <RotateCw />
          </button>
          {next && (
            <button
              aria-label="Siguiente"
              title={"Siguiente: " + display(items, next) + " (N)"}
              onClick={() => forward()}
            >
              <SkipForward fill="currentColor" />
            </button>
          )}
          <button
            aria-label={muted ? "Activar sonido" : "Silenciar"}
            title="Silenciar (M)"
            onClick={() => (ref.current!.muted = !muted)}
          >
            {muted || !volume ? <VolumeX /> : <Volume2 />}
          </button>
          <input
            className="volume"
            type="range"
            aria-label="Volumen"
            min={0}
            max={1}
            step={0.01}
            tabIndex={-1}
            value={muted ? 0 : volume}
            onChange={(e) => loud(+e.target.value)}
          />
          <span className="clock">
            {time(at)} <small>/ {time(duration)}</small>
          </span>
          <span />
          {!!upcoming.length && (
            <button
              aria-label="A continuación"
              title="A continuación"
              aria-pressed={panel}
              onClick={() => togglePanel(!panel)}
            >
              <ListVideo />
            </button>
          )}
          <Menu
            label="Opciones de reproducción"
            icon={<Settings2 />}
            actions={options}
          />
          {document.fullscreenEnabled && (
            <button
              aria-label="Pantalla completa"
              title="Pantalla completa (F)"
              onClick={toggleFullscreen}
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          )}
        </div>
      </div>
      {!failed && !over && !panel && (
        <div className="offers">
          {note && (
            <div className="note" role="status">
              {note.text[0].toUpperCase() + note.text.slice(1)}
              {note.undo !== undefined && (
                <button
                  onClick={() => {
                    seek(note.undo!);
                    tell(undefined);
                  }}
                >
                  Verlo
                </button>
              )}
            </div>
          )}
          {label && skipping !== "off" && (
            <button className="jump" onClick={hop}>
              {label} <SkipForward />
            </button>
          )}
          {offering && nextMedia && !loading && (
            <div className="upnext">
              <img
                alt=""
                src={"/thumb/" + next}
                onError={(e) => {
                  const plain = picture(nextMedia, true);
                  if (!e.currentTarget.src.endsWith(plain))
                    e.currentTarget.src = plain;
                }}
              />
              <div>
                <small>
                  {counting ? "Sigue en " + left + " s" : "A continuación"}
                </small>
                <strong>
                  {nextMedia.id === id ? "" : title(nextMedia) + " · "}
                  {display(items, next!)}
                </strong>
                <div>
                  <button className="primary" onClick={() => forward()}>
                    <Play fill="currentColor" /> Ver ya
                  </button>
                  <button onClick={() => keepCredits(true)}>
                    Ver créditos
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      {panel && (
        <div className="drawer" role="region" aria-label="A continuación">
          <div className="row">
            <h2>{queued.length ? "En la cola" : "A continuación"}</h2>
            <span />
            {!!queued.length && (
              <button onClick={() => post("playlist", { action: "clear" })}>
                Vaciar
              </button>
            )}
            <button aria-label="Cerrar" onClick={() => togglePanel(false)}>
              <X />
            </button>
          </div>
          {upcoming.slice(0, 60).map((x) => {
            const a = items[+x.split(":")[0]];
            return (
              <div className="queued" key={x}>
                <button
                  disabled={!playable(x)}
                  onClick={() => {
                    togglePanel(false);
                    forward(x);
                  }}
                >
                  {a && <Cover id={a.id} wide={!!a.bannerImage} />}
                  <div>
                    <strong>{display(items, x)}</strong>
                    <small>
                      {a && a.id !== id
                        ? title(a)
                        : (a && episodeMeta(a, +x.split(":")[2])?.title) ||
                          (d.files.includes(x) ? "Descargado" : "En línea")}
                    </small>
                  </div>
                </button>
                {!!queued.length && (
                  <button
                    aria-label={"Quitar " + display(items, x)}
                    onClick={() =>
                      post("playlist", { action: "remove", key: x })
                    }
                  >
                    <X />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {failed && (
        <div className="failure" role="alert">
          <h2>No se pudo reproducir aquí</h2>
          <p>
            {source && !online
              ? "Se perdió la conexión. Vuelve a intentarlo cuando regrese."
              : d.kiosk
                ? source
                  ? "Los servidores disponibles no funcionan en esta pantalla."
                  : "El formato de este archivo no se puede ver aquí."
                : source?.external
                  ? "Los servidores disponibles solo funcionan en MPV."
                  : "MPV abre más formatos que el navegador."}
          </p>
          <div className="row">
            {!d.kiosk && (
              <button className="primary" onClick={external}>
                Abrir en MPV
              </button>
            )}
            {source && (
              <button onClick={() => advance(k)}>Probar otra vez</button>
            )}
            {d.kiosk && <button onClick={close}>Salir</button>}
          </div>
        </div>
      )}
      {over && !failed && !loading && (
        <div className="finale">
          {media && <Cover id={id} />}
          <div>
            <small>{next ? "Capítulo terminado" : "Hasta aquí llega"}</small>
            <h2>{name}</h2>
            {next && stuck && (
              <p className="problem" role="alert">
                No se pudo abrir {display(items, next)}: {stuck}
              </p>
            )}
            {!next && media && (
              <div className="stars" role="group" aria-label="Tu calificación">
                {Array.from({ length: 10 }, (_, i) => (
                  <button
                    key={i}
                    aria-label={i + 1 + " de 10"}
                    aria-pressed={rating === i + 1}
                    onClick={() =>
                      app.flag(id, { rating: rating === i + 1 ? 0 : i + 1 })
                    }
                  >
                    <Star fill={i < rating ? "currentColor" : "none"} />
                  </button>
                ))}
              </div>
            )}
            <div className="row">
              {next ? (
                <button className="primary" onClick={() => forward()}>
                  <Play fill="currentColor" />{" "}
                  {stuck ? "Reintentar" : display(items, next)}
                </button>
              ) : (
                sequel && (
                  <button
                    className="primary"
                    onClick={() => {
                      close();
                      setTimeout(() => app.open(sequel), 50);
                    }}
                  >
                    Seguir con {title(items[sequel])}
                  </button>
                )
              )}
              {!next &&
                (d.p.flags[id] || empty).status !== "Terminado" &&
                media?.status === "FINISHED" && (
                  <button
                    onClick={() =>
                      app.flag(id, { status: "Terminado", list: true })
                    }
                  >
                    Marcar como terminado
                  </button>
                )}
              <button
                onClick={() => {
                  seek(0);
                  void ref.current!.play().catch(() => {});
                }}
              >
                Verlo otra vez
              </button>
              <button onClick={close}>Salir</button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
