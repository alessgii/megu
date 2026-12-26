import React, { useEffect, useState } from "react";
import type { Profile } from "./model";

type Post = (op: string, body: unknown) => Promise<boolean>;
type Config = { root: string; limit: number };
export type Disk = {
  available: boolean;
  size: number;
  free: number;
  videos: number;
  files: number;
};
const size = (n: number) =>
  n >= 1e9
    ? (n / 1e9).toLocaleString("es", { maximumFractionDigits: 1 }) + " GB"
    : (n / 1e6).toLocaleString("es", { maximumFractionDigits: 0 }) + " MB";
const languages: Record<string, string> = {
  jpn: "Japonés",
  spa: "Español",
  eng: "Inglés",
  por: "Portugués",
  fra: "Francés",
  deu: "Alemán",
  ita: "Italiano",
  kor: "Coreano",
  zho: "Chino",
};
const short: Record<string, string> = {
  ja: "jpn",
  es: "spa",
  en: "eng",
  pt: "por",
  fr: "fra",
  fre: "fra",
  de: "deu",
  ger: "deu",
  it: "ita",
  ko: "kor",
  zh: "zho",
  chi: "zho",
};
export function language(code = "") {
  const base = code.toLowerCase().split("-")[0];
  return languages[short[base] || base] || (base === "und" ? "" : code);
}

function Setting({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="setting">
      <div>
        <strong>{label}</strong>
        {help && <small>{help}</small>}
      </div>
      {children}
    </label>
  );
}

export function SettingsPage({
  config,
  p,
  scanning,
  report,
  load,
  post,
  msg,
}: {
  config: Config;
  p: Profile;
  scanning: boolean;
  report: string;
  load: () => Promise<Disk>;
  post: Post;
  msg: (s: string) => void;
}) {
  const [root, set] = useState(config.root),
    [disk, show] = useState<Disk>();
  useEffect(() => {
    let stop = false;
    load()
      .then((x) => stop || show(x))
      .catch((e) => stop || msg(e.message));
    return () => {
      stop = true;
    };
  }, [config.root, scanning]);
  const prefs = p.prefs,
    prefer = (change: Partial<Profile["prefs"]>) =>
      post("prefs", { ...prefs, ...change });
  const used = disk ? disk.size - disk.free : 0;
  const choices = (value: string) => [...new Set(["jpn", "spa", "eng", value])];
  return (
    <div className="settings">
      <section className="panel">
        <h2>Biblioteca</h2>
        <form
          className="folder"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await post("config", { ...config, root: root.trim() }))
              msg("Carpeta guardada. Escanéala para ver sus vídeos.");
          }}
        >
          <label htmlFor="root">
            <strong>Carpeta de vídeos</strong>
            <small>Aquí se buscan tus vídeos y se guardan las descargas.</small>
          </label>
          <div>
            <input
              id="root"
              spellCheck={false}
              value={root}
              onChange={(e) => set(e.target.value)}
            />
            <button
              className={root.trim() === config.root ? "secondary" : "primary"}
              disabled={!root.trim() || root.trim() === config.root}
            >
              Guardar
            </button>
          </div>
        </form>
        {disk && !disk.available && (
          <p className="problem">
            No se encuentra la carpeta. Si está en un disco externo, comprueba
            que esté conectado.
          </p>
        )}
        {disk?.available && (
          <div className="space">
            <div
              className="gauge"
              role="img"
              aria-label={size(disk.free) + " libres de " + size(disk.size)}
            >
              <i style={{ width: (disk.videos / disk.size) * 100 + "%" }} />
              <b
                style={{
                  width:
                    (Math.max(0, used - disk.videos) / disk.size) * 100 + "%",
                }}
              />
            </div>
            <small className="legend">
              <i /> Tus vídeos: {size(disk.videos)}
              <b /> Otros: {size(Math.max(0, used - disk.videos))}
              <em>
                {size(disk.free)} libres de {size(disk.size)}
              </em>
            </small>
          </div>
        )}
        <div className="setting">
          <div>
            <strong>Buscar vídeos nuevos</strong>
            <small role="status">
              {scanning
                ? "Escaneando…"
                : report ||
                  (disk ? disk.files + " episodios en la biblioteca" : "")}
            </small>
          </div>
          <button
            className="secondary"
            disabled={scanning}
            onClick={() => post("scan", {})}
          >
            Escanear
          </button>
        </div>
      </section>
      <section className="panel">
        <h2>Descargas</h2>
        <Setting
          label="Descargas a la vez"
          help="Las demás esperan en la cola."
        >
          <select
            value={config.limit}
            onChange={(e) =>
              post("config", { ...config, limit: +e.target.value })
            }
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Setting>
      </section>
      <section className="panel">
        <h2>Reproducción</h2>
        <small>Solo para el perfil {p.name}. Se guarda al cambiarlo.</small>
        <Setting label="Audio preferido">
          <select
            value={prefs.audio}
            onChange={(e) => prefer({ audio: e.target.value })}
          >
            {choices(prefs.audio).map((l) => (
              <option key={l} value={l}>
                {language(l) || l}
              </option>
            ))}
          </select>
        </Setting>
        <Setting label="Subtítulos preferidos">
          <select
            value={prefs.sub}
            onChange={(e) => prefer({ sub: e.target.value })}
          >
            {choices(prefs.sub).map((l) => (
              <option key={l} value={l}>
                {language(l) || l}
              </option>
            ))}
          </select>
        </Setting>
        <Setting label="Tamaño de los subtítulos">
          <select
            value={prefs.subSize ?? 100}
            onChange={(e) => prefer({ subSize: +e.target.value })}
          >
            {[
              [75, "Pequeño"],
              [100, "Normal"],
              [130, "Grande"],
              [170, "Muy grande"],
            ].map(([n, text]) => (
              <option key={n} value={n}>
                {text}
              </option>
            ))}
          </select>
        </Setting>
        <Setting
          label="Fondo de los subtítulos"
          help="Sin él, las letras llevan un borde negro."
        >
          <input
            type="checkbox"
            role="switch"
            checked={prefs.subBox ?? true}
            onChange={() => prefer({ subBox: !(prefs.subBox ?? true) })}
          />
        </Setting>
        <Setting label="Velocidad">
          <select
            value={prefs.speed}
            onChange={(e) => prefer({ speed: +e.target.value })}
          >
            {[...new Set([0.5, 0.75, 1, 1.25, 1.5, 2, prefs.speed])]
              .sort((a, b) => a - b)
              .map((s) => (
                <option value={s} key={s}>
                  {s === 1 ? "Normal" : s.toLocaleString("es") + "×"}
                </option>
              ))}
          </select>
        </Setting>
        <Setting
          label="Openings, endings y resúmenes"
          help="Con tiempos de AniSkip. En maratón se saltan siempre."
        >
          <select
            value={prefs.skip || "button"}
            onChange={(e) =>
              prefer({ skip: e.target.value as Profile["prefs"]["skip"] })
            }
          >
            <option value="button">Mostrar un botón</option>
            <option value="auto">Saltar solos</option>
            <option value="off">No saltar</option>
          </select>
        </Setting>
        <Setting
          label="Seguir con el siguiente episodio"
          help="Al terminar uno, empieza el que sigue."
        >
          <input
            type="checkbox"
            role="switch"
            checked={prefs.auto}
            onChange={() => prefer({ auto: !prefs.auto })}
          />
        </Setting>
      </section>
      <section className="panel">
        <h2>Protector de pantalla</h2>
        <Setting
          label="Aparece tras"
          help="Solo cuando no se está reproduciendo nada."
        >
          <select
            value={prefs.saver ?? 3}
            onChange={(e) => prefer({ saver: +e.target.value })}
          >
            {[...new Set([1, 3, 5, 10, 20, prefs.saver || 3])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1 minuto" : n + " minutos"}
                </option>
              ))}
            <option value={0}>Nunca</option>
          </select>
        </Setting>
        <Setting
          label="Fondo"
          help="Imágenes de lo que has visto y alguna sugerencia."
        >
          <select
            value={prefs.blur || "strong"}
            onChange={(e) =>
              prefer({ blur: e.target.value as Profile["prefs"]["blur"] })
            }
          >
            <option value="strong">Muy difuminado</option>
            <option value="soft">Poco difuminado</option>
            <option value="none">Nítido</option>
          </select>
        </Setting>
        <button onClick={() => window.dispatchEvent(new Event("megu-saver"))}>
          Probar ahora
        </button>
      </section>
      <section className="panel">
        <h2>Teclas del reproductor</h2>
        <dl className="shortcuts">
          {[
            ["Espacio", "Pausar o seguir"],
            ["← →", "10 segundos"],
            ["↑ ↓", "Volumen"],
            ["S", "Saltar opening o avanzar 85 s"],
            ["N", "Siguiente capítulo"],
            ["F", "Pantalla completa"],
            ["M", "Silenciar"],
            ["Esc", "Salir"],
          ].map(([k, text]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
