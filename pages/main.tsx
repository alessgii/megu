import React, {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  LoaderCircle,
  MonitorPlay,
  Search,
  Settings,
  WifiOff,
  X,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/anton/latin.css";
import "../styles/style.css";
import { Context, type App as Shared } from "../shared/app";
import { useArrows } from "./arrows";
import type { Anime } from "../shared/catalog";
import { Detail } from "./details";
import { Downloads, pending } from "./downloads";
import { Calendar, Explore } from "./explore";
import { Home } from "./home";
import { Library, MyList, SearchPage } from "./lists";
import { Door, PadNews } from "../arcade/door";
import { outside, useOutside } from "../arcade/outside";
import { waitGuide, watchPads } from "../arcade/pads";
import { PowerAsk } from "../arcade/power";
import { Outside, say, tell, useShell } from "../arcade/shell";
import { Modal } from "../shared/modal";
import { Pairing } from "./pairing";
import { Player, type Stage } from "../player/player";
import { ProfilePage } from "./profile";
import { Recap } from "./recap";
import { navigate, useRoute, type Place } from "../shared/route";
import { useRemoteScreen } from "./screen";
import { display, leader, marathon, numbering, resume, viewed } from "../shared/series";
import { Saver } from "./saver";
import { SettingsPage } from "./settings";
import { Sofa } from "./sofa";
import {
  api,
  Down,
  empty,
  picture,
  title,
  type Intent,
  type Online,
  type State,
} from "../shared/shared";
import { Sources, Variants } from "./sources";

// Los juegos se cargan solo al entrar.
const arcade = () => import("../arcade/index");
const Arcade = lazy(arcade);

type News = Partial<State> & { token: string; cards?: State["items"] };
type Playing = {
  key: string;
  source?: Online;
  remote: boolean;
  turn: number;
  // Fuentes que ya fallaron con este capítulo y punto en el que se cortó.
  avoid: string[];
  from?: number;
};

function App() {
  const [d, set] = useState<State>(),
    { page, id, query, filter, game, rom, entry } = useRoute(),
    [extra, meet] = useState<Record<number, Anime>>({}),
    [error, msg] = useState(""),
    [down, fell] = useState(false),
    [playing, show] = useState<Playing>(),
    [opening, wait] = useState(""),
    [problem, report] = useState(""),
    // Lo que no se pudo abrir desde una página, con su motivo.
    [trouble, stumble] = useState<{
      key: string;
      why: string;
      provider: string;
    }>(),
    [intent, ask] = useState<Intent>(),
    [pairing, pair] = useState(false),
    // La guía, o qué hacer con el equipo.
    [asking, door] = useState<false | "guide" | "power">(false),
    [advanced, setAdvanced] = useState(false);
  const token = useRef(""),
    drawn = useRef(0);
  // Solo llega lo que ha cambiado, y sin cambios no se redibuja nada.
  const load = (): Promise<void> => {
    const since = token.current;
    return api("state?since=" + since)
      .then(({ token: next, cards, ...news }: News) => {
        fell(false);
        // Otra respuesta se adelantó: estos cambios son sobre algo que ya no está.
        if (since !== token.current) return load();
        // «Hoy» o «emitido» dependen de la hora: de vez en cuando se vuelve a mirar.
        if (next === since && Date.now() - drawn.current < 3e5) return;
        token.current = next;
        drawn.current = Date.now();
        set((old) => ({
          ...old!,
          ...news,
          items:
            news.items || (cards ? { ...old!.items, ...cards } : old!.items),
        }));
      })
      .catch((e) => (e instanceof Down ? fell(true) : msg(e.message)));
  };
  async function post(op: string, b: unknown) {
    try {
      await api(op, b);
      await load();
      return true;
    } catch (e: any) {
      if (e instanceof Down) fell(true);
      else msg(e.message);
      return false;
    }
  }
  // En el móvil el menú se desplaza: la sección actual siempre queda a la vista.
  useEffect(() => {
    const tab = document.querySelector<HTMLElement>("nav [aria-current]"),
      nav = tab?.parentElement;
    if (nav) nav.scrollLeft = tab.offsetLeft - nav.clientWidth / 2;
  }, [page, !d]);
  useEffect(() => {
    load();
    const t = setInterval(load, 2200);
    // El navegador se entera al instante; el servidor lo confirma.
    const network = () =>
      void api("network", {})
        .then(load)
        .catch(() => {});
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, []);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => msg(""), 6500);
    return () => clearTimeout(t);
  }, [error]);
  const items = useMemo(() => ({ ...extra, ...d?.items }), [extra, d?.items]);

  // Reproducción: si el capítulo no está en el equipo, busca una fuente.
  const attempt = useRef(0),
    ahead = useRef(new Map<string, { task: Promise<Online>; at: number }>());
  const now = useRef({ d, items, playing });
  now.current = { d, items, playing };
  async function find(
    key: string,
    first = "",
    avoid: string[] = [],
  ): Promise<Online> {
    let last: Error | undefined, spare: Online | undefined;
    for (const provider of new Set([first, "JKAnime", "AnimeAV1"])) {
      if (!provider) continue;
      try {
        const source: Online = {
          ...(await api("stream", {
            key,
            provider,
            avoid: avoid
              .filter((x) => x.startsWith(provider + "/"))
              .map((x) => x.slice(provider.length + 1)),
          })),
          provider,
        };
        if (!source.external) return source;
        spare ??= source;
      } catch (e: any) {
        last = e;
      }
    }
    if (spare) return spare;
    throw Error(
      /conexión|responde/.test(last?.message || "")
        ? last!.message
        : "No hay una fuente compatible para " +
            display(now.current.items, key),
    );
  }
  const prepare = (key: string) => {
    if (now.current.d!.files.includes(key) || early(key)) return;
    const task = find(key, now.current.playing?.source?.provider);
    task.catch(() => ahead.current.delete(key));
    ahead.current.set(key, { task, at: Date.now() });
  };
  // Las direcciones de los servidores caducan: lo preparado hace rato no sirve.
  const early = (key: string) => {
    const got = ahead.current.get(key);
    if (got && Date.now() - got.at < 10 * 6e4) return got.task;
    ahead.current.delete(key);
  };
  async function start(
    key: string,
    {
      provider = "",
      source,
      remote = false,
    }: {
      provider?: string;
      source?: Online;
      remote?: boolean;
    } = {},
    // Si no se abre, por qué.
  ): Promise<string | undefined> {
    const mine = ++attempt.current,
      { d } = now.current;
    report("");
    stumble(undefined);
    if (!d) return "Megu aún no está listo";
    // El reproductor ya lo cuenta en su pantalla; al control remoto le llega aparte.
    const failed = (why: string) => {
      report(why);
      if (now.current.playing || remote) msg(why);
      else stumble({ key, why, provider });
      return why;
    };
    const here = d.files.includes(key) || source?.local;
    // Lo que se estuviera buscando ya no hace falta.
    wait("");
    if (!here && !source) {
      if (!d.online) {
        return failed("Ese capítulo no está descargado y no hay conexión");
      }
      wait(key);
      const ready = early(key);
      ahead.current.delete(key);
      try {
        source = await (ready || find(key, provider)).catch((e) => {
          if (ready) return find(key, provider);
          throw e;
        });
      } catch (e: any) {
        if (mine === attempt.current) {
          wait("");
          failed(e.message);
        }
        return e.message || "No se pudo abrir";
      }
      if (mine !== attempt.current) return "Se ha abierto otra cosa";
      wait("");
    }
    void api("playlist", { action: "playing", key })
      .then(load)
      .catch(() => {});
    show((old) => ({
      key,
      source: here || source?.local ? undefined : source,
      remote: remote || !!old?.remote,
      turn: mine,
      avoid: [],
    }));
  }
  // Si una fuente falla se prueba con otro servidor desde el mismo punto.
  async function recover(from: number) {
    const old = now.current.playing;
    if (!old?.source || old.source.chosen || old.source.external) return false;
    const mine = ++attempt.current,
      avoid = [...old.avoid, old.source.provider + "/" + old.source.server];
    try {
      const source = await find(old.key, old.source.provider, avoid);
      if (mine === attempt.current)
        show({ ...old, source, turn: mine, avoid, from });
      return true;
    } catch {
      return mine !== attempt.current;
    }
  }
  function close() {
    attempt.current++;
    wait("");
    show(undefined);
    void load();
  }
  async function begin(id: number) {
    const { d, items } = now.current,
      a = items[id];
    if (!d || !a) return;
    const [first, ...rest] = marathon(
      items,
      a,
      d.p,
      d.files,
      d.durations,
      d.online,
    );
    if (!first) return msg("No hay capítulos disponibles para el maratón.");
    if (
      await post("playlist", {
        action: "set",
        keys: rest.slice(0, 500),
        marathon: true,
      })
    )
      await start(first);
  }
  useRemoteScreen({
    play: (key) => void start(key, { remote: true }),
    close,
    loading: opening,
    error: problem,
  });
  const ready = !!d;
  useLayoutEffect(() => {
    if (ready) entry.restore();
  }, [entry, ready]);
  const name = id ? items[id] && title(items[id]) : page;
  const watching = !!playing;
  useEffect(() => {
    document.title = name && name !== "Inicio" ? name + " · Megu" : "Megu";
  }, [name]);
  // Atrás cierra el reproductor antes de cambiar de página.
  useEffect(() => {
    if (!watching) return;
    history.pushState({ ...history.state, player: true }, "");
    const closed = () => {
      if (!history.state?.player) close();
    };
    window.addEventListener("popstate", closed);
    return () => {
      window.removeEventListener("popstate", closed);
      if (history.state?.player) history.back();
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, [watching]);
  // El botón guía pregunta si entrar al arcade desde cualquier parte. Un episodio espera en pausa.
  const halted = useRef<HTMLVideoElement>(undefined),
    // Se ha elegido otro episodio en la guía.
    chosen = useRef(false),
    stage = useRef<Stage>(undefined),
    [beats, beat] = useState(0),
    inside = page === "Arcade" && !id && !watching && !opening,
    kiosk = !!d?.kiosk;
  // En el arcade y en la pregunta para entrar, el mando ya tiene quien lo atienda.
  useArrows(!inside && !asking);
  useEffect(watchPads, []);
  useShell(!!d?.shell);
  const shellOutside = useOutside();
  // Qué hay en pantalla, para la guía de Shell. En el arcade lo cuenta él.
  const showing = playing
      ? items[+playing.key.split(":")[0]]
      : id
        ? items[id]
        : undefined,
    called = showing ? title(showing) : page,
    art = showing && picture(showing);
  useEffect(() => {
    if (inside) return;
    const ring = () => door((on) => !on && "guide"),
      // Sin apagar ni reiniciar, la pregunta de siempre ya dice lo mismo.
      hold = (e: Event) => {
        if (!kiosk) return;
        e.preventDefault();
        door("power");
      };
    waitGuide(kiosk);
    window.addEventListener("megu-guide", ring);
    window.addEventListener("megu-hold", hold);
    return () => {
      waitGuide(false);
      window.removeEventListener("megu-guide", ring);
      window.removeEventListener("megu-hold", hold);
    };
  }, [inside, kiosk]);
  // Antes de pintar: la guía se abre ya con el episodio detenido y por dónde va.
  useLayoutEffect(() => {
    if (!asking) return;
    void arcade();
    chosen.current = false;
    const v = document.querySelector("video");
    halted.current = v && !v.paused ? v : undefined;
    v?.pause();
    // Uno que aún estaba cargando arrancaría detrás de la guía.
    const early = (e: Event) => {
      if (chosen.current || !(e.target instanceof HTMLVideoElement)) return;
      halted.current = e.target;
      e.target.pause();
      beat((n) => n + 1);
    };
    document.addEventListener("play", early, true);
    // A pantalla completa solo se ve el reproductor.
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    return () => {
      document.removeEventListener("play", early, true);
      void halted.current?.play().catch(() => {});
      halted.current = undefined;
    };
  }, [!!asking]);
  // Al pausar, al saltar y al abrir la guía; no un aviso por segundo.
  useEffect(() => {
    if (!watching || !d?.shell) return;
    const heard = () => beat((n) => n + 1),
      all = ["pause", "seeked", "loadedmetadata"];
    for (const e of all) document.addEventListener(e, heard, true);
    return () => {
      for (const e of all) document.removeEventListener(e, heard, true);
    };
  }, [watching, !!d?.shell]);
  useLayoutEffect(() => {
    if (!d?.shell || inside) return;
    const v = playing && document.querySelector("video"),
      next = playing && stage.current?.next,
      { started } = viewed(d.p, d.durations),
      // Lo que ya está en pantalla no se repite.
      mine = showing && leader(items, showing);
    tell({
      app: "anime",
      titulo: called,
      ...(art && { imagen: art }),
      ...(playing && { detalle: display(items, playing.key).slice(0, 60) }),
      ...(v &&
        v.duration > 0 &&
        Number.isFinite(v.duration) && {
          posicion: Math.round(v.currentTime),
          duracion: Math.round(v.duration),
        }),
      acciones: [
        ...(halted.current ? [{ id: "pausa", texto: "Dejar en pausa" }] : []),
        ...(next
          ? [
              {
                id: "siguiente",
                texto: "Siguiente episodio",
                detalle: display(items, next).slice(0, 60),
              },
            ]
          : []),
      ],
      recientes: resume(items, d.p, d.files, d.durations, d.online)
        .filter((k) => leader(items, items[+k.split(":")[0]]) !== mine)
        .slice(0, 3)
        .map((k) => {
          const a = items[+k.split(":")[0]];
          return {
            id: "ver:" + k,
            texto: title(a).slice(0, 200),
            detalle: display(items, k).slice(0, 60),
            imagen: picture(a),
            ...(started(k) && {
              posicion: Math.round(d.p.watch[k].pos),
              duracion: d.durations[k] || (a.duration || 24) * 60,
            }),
          };
        }),
    });
  }, [ready, inside, called, art, playing?.turn, asking, beats]);
  // Lo que pide la guía. Un episodio elegido se reproduce: el que estaba detenido ya no vuelve.
  async function act(id: string) {
    if (id === "pausa") return void (halted.current = undefined);
    chosen.current = true;
    const error = await (id === "siguiente"
      ? stage.current?.go()
      : start(id.slice("ver:".length)));
    if (error) chosen.current = false;
    else halted.current = undefined;
    return error;
  }
  const files = useMemo(() => new Set(d?.files), [d?.files]);
  const done = useMemo(() => {
    const m = new Map<number, number>();
    if (d) {
      const { finished } = viewed(d.p, d.durations);
      for (const k of Object.keys(d.p.watch))
        if (finished(k)) {
          const id = +k.split(":")[0];
          m.set(id, (m.get(id) || 0) + 1);
        }
    }
    return m;
  }, [d?.p, d?.durations]);
  if (!d)
    return (
      <main className="boot" role="status">
        <LoaderCircle className="spin" />
        <p>{down ? "MEGU no responde. Vuelve a abrirlo." : "Abriendo MEGU…"}</p>
      </main>
    );
  const { p, jobs, online } = d;
  const { finished, started } = viewed(p, d.durations);
  const go = (s: string) => navigate({ page: s });
  async function enterArcade() {
    if (page !== "Arcade")
      try {
        // Cada torre de la animación es un anime tuyo; su altura, los capítulos vistos.
        (await arcade()).greet(
          [...done.values()].map((n) => Math.min(1, Math.sqrt(n / 100))),
        );
      } catch {}
    go("Arcade");
  }
  async function cross(place?: Place) {
    halted.current = undefined;
    door(false);
    if (watching || opening) {
      // El reproductor deja su sitio en el historial antes de entrar.
      const gone = new Promise((done) => {
        window.addEventListener("popstate", done, { once: true });
        setTimeout(done, 400);
      });
      close();
      await gone;
    }
    if (place) navigate(place);
    else void enterArcade();
  }
  const app: Shared = {
    d,
    items,
    online,
    done,
    finished,
    started,
    local: (k) => files.has(k),
    go,
    open: (i) => navigate({ id: i }),
    play: async (key, provider, source) =>
      void (await start(key, { provider, source })),
    marathon: (i) => void begin(i),
    post,
    flag: (i, change) =>
      post("flags", { id: i, value: { ...(p.flags[i] || empty), ...change } }),
    msg,
    meet: (media) =>
      meet((old) => ({
        ...old,
        ...Object.fromEntries(media.map((a) => [a.id, a])),
      })),
  };
  const busy =
    watching ||
    !!opening ||
    !!intent ||
    pairing ||
    advanced ||
    !!asking ||
    !!trouble;
  const active = jobs.filter(pending).length;
  return (
    <Context value={app}>
      <div inert={busy}>
        {/* Arcade ocupa toda la pantalla. */}
        <header inert={page === "Arcade" && !id}>
          <button
            className="brand"
            aria-label="megu"
            onClick={() => go("Inicio")}
          >
            <svg width="39" height="34" viewBox="0 0 40 34">
              <path
                fill="currentColor"
                d="M0 31 7 3h7l6 13 7-13h7l6 28H30l-3-13-7 14-7-14-3 13Z"
              />
            </svg>
            <span>megu</span>
          </button>
          <nav>
            {[
              "Inicio",
              "Explorar",
              "Biblioteca",
              "Mi lista",
              "Descargas",
              "Arcade",
            ].map((s) => (
              <button
                className={page === s && !id ? "active" : ""}
                aria-current={page === s && !id ? "page" : undefined}
                key={s}
                onPointerEnter={
                  s === "Arcade" ? () => void arcade() : undefined
                }
                onClick={() => (s === "Arcade" ? enterArcade() : go(s))}
              >
                {s}
                {s === "Descargas" && active > 0 && (
                  <b className="count" aria-hidden="true">
                    {active}
                  </b>
                )}
              </button>
            ))}
          </nav>
          <span />
          {!online && (
            <em className="offline" role="status">
              <WifiOff /> <b>Sin conexión</b>
            </em>
          )}
          <button
            aria-label="Buscar"
            title="Buscar"
            onClick={() => go("Buscar")}
          >
            <Search />
          </button>
          <button
            aria-label="Control remoto"
            title="Control remoto"
            onClick={() => pair(true)}
          >
            <MonitorPlay />
          </button>
          <button
            aria-label="Configuración"
            title="Configuración"
            onClick={() => go("Configuración")}
          >
            <Settings />
          </button>
          <button
            className="avatar"
            aria-label="Perfil"
            title="Perfil"
            onClick={() => go("Perfil")}
          >
            {p.name[0]}
          </button>
        </header>
        {id ? (
          <Detail
            key={id}
            id={id}
            ask={ask}
            advanced={() => setAdvanced(true)}
            reload={load}
          />
        ) : page === "Inicio" ? (
          <Home running={!busy} />
        ) : page === "Explorar" ? (
          <Explore />
        ) : page === "Calendario" ? (
          <Calendar />
        ) : page === "Resumen" ? (
          <Recap />
        ) : page === "Arcade" ? (
          <Suspense
            fallback={
              <main className="boot" role="status">
                <LoaderCircle className="spin" />
              </main>
            }
          >
            <Arcade game={game} rom={rom} active={!busy} />
          </Suspense>
        ) : page === "Buscar" ? (
          <SearchPage query={query} reload={load} />
        ) : page === "Biblioteca" ? (
          <Library />
        ) : page === "Mi lista" ? (
          <MyList filter={filter} />
        ) : (
          <main>
            <h1>{page}</h1>
            {page === "Descargas" && (
              <Downloads
                {...{ jobs, items, post, online }}
                open={app.open}
                explore={() => go("Explorar")}
              />
            )}
            {page === "Configuración" && (
              <SettingsPage
                {...{ p, post, msg }}
                config={d.config}
                kiosk={!!d.kiosk}
                scanning={d.scanning}
                report={d.report}
                load={() => api("disk")}
              />
            )}
            {page === "Perfil" && (
              <ProfilePage
                {...{ p, items, finished, post, msg, online }}
                open={app.open}
                recap={() => go("Resumen")}
                importList={async (body) => {
                  const r = await api("list", body);
                  await load();
                  return r;
                }}
                profiles={d.profiles}
                active={d.active}
              />
            )}
          </main>
        )}
      </div>
      {advanced && items[id] && (
        <Sources
          {...{ id, post, msg }}
          season={numbering(items[id]).season}
          download={-1}
          close={(ok: boolean) => {
            setAdvanced(false);
            if (ok) go("Descargas");
          }}
        />
      )}
      {intent && (
        <Variants
          intent={intent}
          close={() => ask(undefined)}
          choose={async (row) => {
            if (intent.mode === "stream") {
              const source = await api("stream", {
                key: intent.key,
                provider: intent.provider,
                server: row.server,
                quality: row.quality,
                kind: row.kind,
              });
              await start(intent.key, {
                source: {
                  ...source,
                  provider: intent.provider,
                  chosen: true,
                },
              });
            } else {
              const ok = await post("auto", {
                id,
                key: intent.season ? undefined : intent.key,
                provider: intent.provider,
                server: row.server,
                quality: row.quality,
              });
              if (ok && intent.season) go("Descargas");
            }
            ask(undefined);
          }}
        />
      )}
      {pairing && <Pairing close={() => pair(false)} />}
      {asking === "power" && (
        <PowerAsk
          to="Megu Arcade"
          stay={watching ? "Seguir viendo" : "Seguir en el anime"}
          go={() => void cross()}
          close={() => door(false)}
        />
      )}
      {asking === "guide" &&
        (shellOutside ? (
          <Outside
            enter={(place) => void cross(place)}
            close={() => door(false)}
            act={act}
          />
        ) : (
          <Door enter={() => void cross()} close={() => door(false)} />
        ))}
      {!shellOutside && <PadNews />}
      {opening && !playing && (
        <Modal label="Abriendo el capítulo" close={close}>
          <div className="opening">
            <LoaderCircle className="spin" />
            <h2>
              {items[+opening.split(":")[0]] &&
                title(items[+opening.split(":")[0]])}
            </h2>
            <p>Buscando una fuente para {display(items, opening)}…</p>
            <button onClick={close}>Cancelar</button>
          </div>
        </Modal>
      )}
      {trouble && !playing && !opening && (
        <Modal label="No se pudo abrir" close={() => stumble(undefined)}>
          <h2>No se pudo abrir</h2>
          <p>
            <strong>
              {items[+trouble.key.split(":")[0]] &&
                title(items[+trouble.key.split(":")[0]])}{" "}
              · {display(items, trouble.key)}
            </strong>
          </p>
          <p>
            {trouble.why.replace(/\.$/, "")}.
            {online &&
              " Los servidores fallan a ratos: suele bastar con esperar un poco."}
          </p>
          <div className="row">
            <button
              className="primary"
              onClick={() =>
                void start(trouble.key, { provider: trouble.provider })
              }
            >
              Reintentar
            </button>
            <button onClick={() => stumble(undefined)}>Cerrar</button>
          </div>
        </Modal>
      )}
      <Sofa />
      {playing && (
        <Player
          key={playing.key + playing.turn}
          k={playing.key}
          source={playing.source}
          remote={playing.remote}
          loading={opening}
          close={close}
          prepare={prepare}
          refresh={load}
          from={playing.from}
          recover={recover}
          next={(key) => {
            if (outside())
              void say({
                type: "aviso",
                next:
                  title(items[+key.split(":")[0]]) +
                  " · " +
                  display(items, key),
              });
            return start(key, { provider: playing.source?.provider });
          }}
          stage={stage}
        />
      )}
      {down && (
        <div className="toast fixed" role="alert">
          MEGU no responde. Si lo cerraste, vuelve a abrirlo: esta página se
          reconecta sola.
        </div>
      )}
      {error && !down && (
        <div className="toast" role="status">
          {error}
          <button aria-label="Cerrar aviso" onClick={() => msg("")}>
            <X />
          </button>
        </div>
      )}
      <Saver busy={!!opening} />
    </Context>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
