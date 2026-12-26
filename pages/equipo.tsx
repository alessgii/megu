// Los ajustes del mini PC, desde la TV. Solo salen cuando Megu es la consola.
import React, { useEffect, useRef, useState } from "react";
import {
  Bluetooth,
  Check,
  Gamepad2,
  LoaderCircle,
  Lock,
  RefreshCw,
  Usb,
  Wifi,
} from "lucide-react";
import type { Net, Pad, Screen, Stick } from "../server/ajustes-equipo";
import { Modal } from "../shared/modal";
import { api } from "../shared/shared";

type Info = {
  screen: Screen;
  heat?: number;
  memory: { free: number; size: number };
  version?: { commit: string; date: string };
  updated?: { ok: boolean; text: string };
};
const day = (date: string) =>
  new Date(date).toLocaleDateString("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const gb = (n: number) =>
  (n / 1e9).toLocaleString("es", { maximumFractionDigits: 1 }) + " GB";

// Una orden a la vez, con lo que está pasando y lo que salió mal a la vista.
function useOrder() {
  const [doing, set] = useState(""),
    [error, fail] = useState("");
  async function run<T>(text: string, order: () => Promise<T>) {
    set(text);
    fail("");
    try {
      return await order();
    } catch (e: any) {
      fail(e.message);
    } finally {
      set("");
    }
  }
  return { doing, error, run };
}
const Status = ({
  doing,
  error,
  done,
}: {
  doing: string;
  error: string;
  done?: string;
}) => (
  <p className={error ? "problem busy" : "busy"} role="status">
    {doing && <LoaderCircle className="spin" />} {doing || error || done}
  </p>
);

function WifiBox({ close }: { close: () => void }) {
  const [list, set] = useState<Net[]>([]),
    [chosen, choose] = useState<Net>(),
    [password, type] = useState(""),
    { doing, error, run } = useOrder();
  const look = (again: boolean) =>
    run("Buscando redes…", async () =>
      set(await api("consola/wifi", again ? { look: true } : undefined)),
    );
  useEffect(() => void look(false), []);
  const join = (n: Net) =>
    run("Conectando con " + n.ssid + "…", async () => {
      set(await api("consola/wifi", { ssid: n.ssid, password }));
      choose(undefined);
      type("");
    });
  return (
    <Modal label="Wi-Fi" close={chosen ? () => choose(undefined) : close}>
      <h2>{chosen ? chosen.ssid : "Wi-Fi"}</h2>
      {chosen ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void join(chosen);
          }}
        >
          <input
            type="password"
            aria-label="Clave del Wi-Fi"
            placeholder="Clave"
            autoFocus
            maxLength={63}
            value={password}
            onChange={(e) => type(e.target.value)}
          />
          <Status {...{ doing, error }} />
          <div className="row">
            <button className="primary" disabled={!!doing || !password}>
              Conectar
            </button>
            <button type="button" onClick={() => choose(undefined)}>
              Volver
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="pick">
            {list.map((n) => (
              <button
                key={n.ssid}
                aria-pressed={n.on}
                disabled={!!doing || n.hard}
                onClick={() => {
                  if (n.on) return;
                  if (n.locked) choose(n);
                  else void join(n);
                }}
              >
                <span className="net">
                  <Wifi style={{ opacity: 0.35 + n.signal / 150 }} /> {n.ssid}
                </span>
                <small>
                  {n.on
                    ? "Conectado"
                    : n.hard
                      ? "Pide usuario"
                      : n.signal + " %"}
                </small>
                {n.on ? <Check /> : n.locked && <Lock />}
              </button>
            ))}
          </div>
          <Status {...{ doing, error }} />
          <div className="row">
            <button
              className="secondary"
              disabled={!!doing}
              onClick={() => void look(true)}
            >
              <RefreshCw /> Buscar otra vez
            </button>
            <button onClick={close}>Cerrar</button>
          </div>
        </>
      )}
    </Modal>
  );
}

function PadsBox({ close }: { close: () => void }) {
  const [list, set] = useState<Pad[]>([]),
    [asked, ask] = useState<Pad>(),
    { doing, error, run } = useOrder(),
    busy = useRef(false);
  busy.current = !!doing;
  useEffect(() => {
    let stop = false;
    const read = () =>
      busy.current ||
      void api("consola/mandos")
        .then((l) => !stop && set(l))
        .catch(() => {});
    void api("consola/mandos", { action: "buscar" }).catch(() => {});
    read();
    const t = setInterval(read, 3000),
      // La búsqueda dura un minuto: mientras esté abierto, sigue.
      again = setInterval(
        () => void api("consola/mandos", { action: "buscar" }).catch(() => {}),
        61000,
      );
    return () => {
      stop = true;
      clearInterval(t);
      clearInterval(again);
    };
  }, []);
  const order = (p: Pad, action: "unir" | "quitar") =>
    run(
      action === "unir"
        ? "Conectando " + p.name + "…"
        : "Quitando " + p.name + "…",
      async () => {
        set(await api("consola/mandos", { action, mac: p.mac }));
        ask(undefined);
      },
    );
  return (
    <Modal
      label="Mandos Bluetooth"
      close={asked ? () => ask(undefined) : close}
    >
      {asked ? (
        <>
          <h2>¿Quitar {asked.name}?</h2>
          <p>Para volver a usarlo habrá que vincularlo otra vez.</p>
          <Status {...{ doing, error }} />
          <div className="row">
            <button
              className="secondary"
              autoFocus
              onClick={() => ask(undefined)}
            >
              Cancelar
            </button>
            <button
              className="primary"
              disabled={!!doing}
              onClick={() => void order(asked, "quitar")}
            >
              Quitar
            </button>
          </div>
        </>
      ) : (
        <>
          <h2>Mandos Bluetooth</h2>
          <p>
            Pon el mando en modo de vincular: suele ser mantener su botón de
            conexión hasta que la luz parpadee deprisa. Aparecerá aquí.
          </p>
          <div className="pick">
            {list.map((p) => (
              <button
                key={p.mac}
                aria-pressed={p.on}
                disabled={!!doing}
                onClick={() => (p.on ? ask(p) : void order(p, "unir"))}
              >
                <span className="net">
                  <Gamepad2 /> {p.name}
                </span>
                <small>
                  {p.on ? "Conectado" : p.paired ? "Conocido" : "Nuevo"}
                </small>
              </button>
            ))}
          </div>
          <Status
            doing={doing || (list.length ? "" : "Buscando…")}
            error={error}
          />
          <button className="secondary" onClick={close}>
            Cerrar
          </button>
        </>
      )}
    </Modal>
  );
}

function UsbBox({ close }: { close: () => void }) {
  const [sticks, set] = useState<Stick[]>(),
    [stick, choose] = useState<Stick>(),
    [inside, look] = useState<{
      copies: string[];
      update?: { commit: string; date: string };
    }>(),
    [ask, confirm] = useState<{ copy?: string }>(),
    [done, finish] = useState(""),
    { doing, error, run } = useOrder();
  const enter = (s: Stick) =>
    run("Leyendo la memoria…", async () => {
      look(await api("consola/usb", { id: s.id, action: "mirar" }));
      choose(s);
    });
  useEffect(() => {
    if (stick) return;
    let stop = false;
    const read = () =>
      void api("consola/usb")
        .then((l) => !stop && set(l))
        .catch(() => {});
    read();
    const t = setInterval(read, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [stick]);
  const order = (action: string, text: string, copy?: string) =>
    run(text, async () => {
      const r = await api("consola/usb", { id: stick!.id, action, copy });
      confirm(undefined);
      if (action === "actualizar")
        finish(
          (r.simulated
            ? "Modo de prueba: aquí se actualizaría."
            : "Actualizando. La pantalla se apagará un momento y Megu volverá solo.") +
            (r.games ? " Juegos nuevos: " + r.games + "." : ""),
        );
      else {
        finish(r.text + " Ya puedes quitar la memoria.");
        look(await api("consola/usb", { id: stick!.id, action: "mirar" }));
      }
    });
  const when = (name: string) =>
    day(name.slice(0, 10) + "T12:00") +
    ", " +
    name.slice(11, 16).replace(".", ":");
  return (
    <Modal label="Memoria USB" close={ask ? () => confirm(undefined) : close}>
      {ask ? (
        <>
          <h2>{ask.copy ? "¿Recuperar esta copia?" : "¿Actualizar Megu?"}</h2>
          <p>
            {ask.copy
              ? "Las partidas de los juegos vuelven a como estaban el " +
                when(ask.copy) +
                ". En tus listas y tu progreso se queda lo más reciente. Antes se guarda aparte lo de ahora."
              : "Tus datos y partidas no se tocan. Si la versión nueva no arranca, vuelve la de ahora."}
          </p>
          <Status {...{ doing, error }} />
          <div className="row">
            <button
              className="secondary"
              autoFocus
              onClick={() => confirm(undefined)}
            >
              Cancelar
            </button>
            <button
              className="primary"
              disabled={!!doing}
              onClick={() =>
                ask.copy
                  ? void order("recuperar", "Recuperando…", ask.copy)
                  : void order("actualizar", "Copiando la versión nueva…")
              }
            >
              {ask.copy ? "Recuperar" : "Actualizar"}
            </button>
          </div>
        </>
      ) : !stick ? (
        <>
          <h2>Memoria USB</h2>
          {sticks && !sticks.length && (
            <p>Conecta una memoria USB y aparecerá aquí.</p>
          )}
          <div className="pick">
            {sticks?.map((s) => (
              <button
                key={s.id}
                disabled={!!doing}
                onClick={() => void enter(s)}
              >
                <span className="net">
                  <Usb /> {s.name}
                </span>
              </button>
            ))}
          </div>
          <Status {...{ doing, error }} />
          <button className="secondary" onClick={close}>
            Cerrar
          </button>
        </>
      ) : (
        <>
          <h2>{stick.name}</h2>
          <div className="pick">
            <button
              autoFocus
              disabled={!!doing}
              onClick={() =>
                void order("guardar", "Guardando. No quites la memoria…")
              }
            >
              Guardar una copia de perfiles y partidas
            </button>
            {inside?.update && (
              <button disabled={!!doing} onClick={() => confirm({})}>
                Actualizar Megu
                <small>{day(inside.update.date)}</small>
              </button>
            )}
            {inside?.copies.slice(0, 8).map((c) => (
              <button
                key={c}
                disabled={!!doing}
                onClick={() => confirm({ copy: c })}
              >
                Recuperar la copia
                <small>{when(c)}</small>
              </button>
            ))}
          </div>
          <Status {...{ doing, error, done }} />
          <button className="secondary" disabled={!!doing} onClick={close}>
            Cerrar
          </button>
        </>
      )}
    </Modal>
  );
}

export function ConsolePanels() {
  const [info, set] = useState<Info>(),
    [open, show] = useState<"" | "wifi" | "pads" | "usb">(""),
    { doing, error, run } = useOrder();
  useEffect(() => {
    let stop = false;
    const read = () =>
      void api("consola")
        .then((i) => !stop && set(i))
        .catch(() => {});
    read();
    const t = setInterval(read, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);
  if (!info) return null;
  const change = (screen: Partial<Screen>) =>
    run("La pantalla se apaga un momento…", async () => {
      const next = { ...info.screen, ...screen };
      await api("consola/pantalla", next);
      set({ ...info, screen: next });
    });
  const row = (
    title: string,
    help: string,
    button: React.ReactNode,
    act: () => void,
  ) => (
    <div className="setting">
      <div>
        <strong>{title}</strong>
        <small>{help}</small>
      </div>
      <button className="secondary" onClick={act}>
        {button}
      </button>
    </div>
  );
  const close = () => show("");
  return (
    <section className="panel">
      <h2>Esta consola</h2>
      {row(
        "Wi-Fi",
        "Elegir la red de casa.",
        <>
          <Wifi /> Redes
        </>,
        () => show("wifi"),
      )}
      {row(
        "Mandos Bluetooth",
        "Vincular uno nuevo o quitarlo.",
        <>
          <Bluetooth /> Mandos
        </>,
        () => show("pads"),
      )}
      {row(
        "Memoria USB",
        "Guardar o recuperar perfiles y partidas, y actualizar Megu.",
        <>
          <Usb /> Abrir
        </>,
        () => show("usb"),
      )}
      <label className="setting">
        <div>
          <strong>Tamaño de todo</strong>
          <small>Más grande se lee mejor desde lejos.</small>
        </div>
        <select
          value={info.screen.scale}
          onChange={(e) =>
            void change({ scale: +e.target.value as Screen["scale"] })
          }
        >
          <option value={100}>Pequeño</option>
          <option value={125}>Normal</option>
          <option value={150}>Grande</option>
        </select>
      </label>
      <label className="setting">
        <div>
          <strong>Imagen</strong>
          <small>
            1080p va más fluida. La máxima de la TV se ve más nítida.
          </small>
        </div>
        <select
          value={info.screen.mode}
          onChange={(e) =>
            void change({ mode: e.target.value as Screen["mode"] })
          }
        >
          <option value="1080">1080p</option>
          <option value="tele">Máxima</option>
        </select>
      </label>
      {(doing || error) && <Status {...{ doing, error }} />}
      <div className="setting">
        <div>
          <strong>Estado</strong>
          <small className={(info.heat || 0) >= 85 ? "problem" : ""}>
            {[
              info.heat ? info.heat + " °C" : "",
              gb(info.memory.size - info.memory.free) +
                " de " +
                gb(info.memory.size) +
                " de memoria",
              info.version ? "Megu del " + day(info.version.date) : "",
            ]
              .filter(Boolean)
              .join(" · ")}
            {(info.heat || 0) >= 85 &&
              ". Está muy caliente: deja libres las rejillas."}
          </small>
          {info.updated && (
            <small className={info.updated.ok ? "fine" : "problem"}>
              {info.updated.text}
            </small>
          )}
        </div>
      </div>
      {open === "wifi" && <WifiBox close={close} />}
      {open === "pads" && <PadsBox close={close} />}
      {open === "usb" && <UsbBox close={close} />}
    </section>
  );
}
