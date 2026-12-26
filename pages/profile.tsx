import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  ListPlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { Anime } from "../shared/catalog";
import type { Profile } from "../shared/model";
import { parseList, type Entry } from "../shared/list";
import { Cover } from "../shared/cover";
import { Modal } from "../shared/modal";
import { display } from "../shared/series";
import { minutes, span } from "../shared/shared";

type Post = (op: string, body: unknown) => Promise<boolean>;
const count = (n: number, one: string, many: string) =>
  n.toLocaleString("es") + " " + (n === 1 ? one : many);
function day(at: number) {
  const start = (n: number) => new Date(n).setHours(0, 0, 0, 0);
  const days = Math.round((start(Date.now()) - start(at)) / 864e5);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 7) return "hace " + days + " días";
  return new Date(at).toLocaleDateString("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function Name({
  label,
  value,
  button,
  close,
  save,
}: {
  label: string;
  value: string;
  button: string;
  close: () => void;
  save: (name: string) => Promise<boolean>;
}) {
  const [text, set] = useState(value);
  return (
    <Modal label={label} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save(text.trim())) close();
        }}
      >
        <h2>{label}</h2>
        <label>
          Nombre
          <input
            maxLength={40}
            value={text}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <div className="row choices">
          <button className="primary" disabled={!text.trim()}>
            {button}
          </button>
          <button type="button" onClick={close}>
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Restore({
  input,
  name,
  close,
  post,
  msg,
}: {
  input: any;
  name: string;
  close: () => void;
  post: Post;
  msg: (s: string) => void;
}) {
  const [mode, set] = useState("latest");
  const modes = [
    [
      "latest",
      "Combinar",
      "Si un episodio está en los dos, gana lo más reciente.",
    ],
    [
      "keep",
      "Solo añadir lo que falta",
      "No cambia nada de lo que ya tiene el perfil.",
    ],
    [
      "replace",
      "Sustituir",
      "Borra el progreso y las listas actuales del perfil.",
    ],
  ];
  return (
    <Modal label="Restaurar copia" close={close}>
      <h2>Restaurar copia</h2>
      <p>
        La copia es de «{input.name}», con{" "}
        {count(Object.keys(input.watch).length, "episodio", "episodios")}. Se
        restaura en «{name}».
      </p>
      {modes.map(([value, label, help]) => (
        <label className="option" key={value}>
          <input
            type="radio"
            name="mode"
            checked={mode === value}
            onChange={() => set(value)}
          />
          <div>
            <strong>{label}</strong>
            <small>{help}</small>
          </div>
        </label>
      ))}
      <div className="row choices">
        <button
          className={mode === "replace" ? "danger" : "primary"}
          onClick={async () => {
            if (await post("import", { mode, input })) {
              msg("Copia restaurada");
              close();
            }
          }}
        >
          {mode === "replace" ? "Sustituir perfil" : "Restaurar"}
        </button>
        <button onClick={close}>Cancelar</button>
      </div>
    </Modal>
  );
}

type Result = { added: number; marked: number; missing: string[] };
type ImportList = (body: {
  entries: Entry[];
  seen: boolean;
}) => Promise<Result>;
type Found = ReturnType<typeof parseList>;
function readList(text: string): Found {
  const xml = new DOMParser().parseFromString(text, "text/xml");
  const found = parseList(
    [...xml.querySelectorAll("anime")].map((a) =>
      Object.fromEntries(
        [...a.children].map((c) => [c.tagName, c.textContent || ""]),
      ),
    ),
  );
  if (!found.entries.length) throw Error();
  return found;
}
function AddList({
  list,
  name,
  close,
  run,
}: {
  list: Found;
  name: string;
  close: () => void;
  run: ImportList;
}) {
  const [seen, mark] = useState(true),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [result, finish] = useState<Result>();
  const { entries } = list,
    total = (test: (e: Entry) => boolean) => entries.filter(test).length;
  const missing = result ? [...result.missing, ...list.unknown] : [];
  if (result)
    return (
      <Modal label="Lista importada" close={close}>
        <h2>Lista importada</h2>
        <p>
          {count(result.added, "anime añadido", "animes añadidos")} y{" "}
          {count(
            result.marked,
            "episodio marcado como visto",
            "episodios marcados como vistos",
          )}
          . Lo que ya tenías sigue igual.
        </p>
        {!!missing.length && (
          <details>
            <summary>
              {count(missing.length, "anime", "animes")} sin añadir: no están en
              AniList o son para adultos
            </summary>
            <ul>
              {missing.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </details>
        )}
        <div className="row choices">
          <button className="primary" onClick={close}>
            Listo
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal label="Importar lista" close={() => !busy && close()}>
      <h2>Importar lista</h2>
      <p>
        {count(entries.length, "anime", "animes")} para añadir a «{name}». Solo
        se rellena lo que falta: tu progreso, estados y notas no cambian.
      </p>
      <dl className="counts">
        {(
          [
            ["Favoritos", total((e) => e.favorite)],
            ["Terminado", total((e) => e.status === "Terminado")],
            ["En emisión", total((e) => e.status === "En emisión")],
            ["Pendiente", total((e) => e.status === "Pendiente")],
            ["Abandonado", total((e) => e.status === "Abandonado")],
          ] as const
        )
          .filter(([, n]) => n)
          .map(([label, n]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{n}</dd>
            </div>
          ))}
      </dl>
      <label className="setting">
        <div>
          <strong>Marcar episodios como vistos</strong>
          <small>
            Todos los de las series terminadas y los que indique el archivo.
          </small>
        </div>
        <input
          type="checkbox"
          role="switch"
          checked={seen}
          disabled={busy}
          onChange={() => mark(!seen)}
        />
      </label>
      <p role="status" className={error ? "problem" : ""}>
        {busy
          ? "Buscando los títulos en AniList. Puede tardar medio minuto…"
          : error}
      </p>
      <div className="row choices">
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            wait(true);
            fail("");
            try {
              finish(await run({ entries, seen }));
            } catch (e: any) {
              fail(e.message + " No se ha cambiado nada.");
            } finally {
              wait(false);
            }
          }}
        >
          {busy ? "Importando…" : "Importar"}
        </button>
        <button disabled={busy} onClick={close}>
          Cancelar
        </button>
      </div>
    </Modal>
  );
}

const natural = new Intl.Collator("es", { numeric: true });
export function ProfilePage({
  recap,
  online,
  importList,
  p,
  profiles,
  active,
  items,
  finished,
  post,
  msg,
  open,
}: {
  recap: () => void;
  online: boolean;
  importList: ImportList;
  p: Profile;
  profiles: string[];
  active: number;
  items: Record<number, Anime>;
  finished: (key: string) => boolean;
  post: Post;
  msg: (s: string) => void;
  open: (id: number) => void;
}) {
  const [dialog, show] = useState(""),
    [copy, restore] = useState<any>(),
    [all, expand] = useState(false),
    [games, tally] = useState(0),
    [list, choose] = useState<Found>(),
    picker = useRef<HTMLInputElement>(null),
    chooser = useRef<HTMLInputElement>(null);
  // Solo se ofrece si hay algo guardado.
  useEffect(() => {
    fetch("/export/partidas/cuantas")
      .then((r) => r.json())
      .then((n) => tally(+n || 0))
      .catch(() => {});
  }, []);
  const close = () => show("");
  const history = useMemo(() => {
    const found = new Map<number, string[]>();
    for (const k of Object.keys(p.watch)
      .filter((k) => p.watch[k].seen || p.watch[k].pos > 0)
      .sort(
        (x, y) =>
          p.watch[y].at - p.watch[x].at ||
          // Marcados a la vez: el último es el capítulo más alto.
          natural.compare(y, x),
      )) {
      const id = +k.split(":")[0],
        row = found.get(id);
      if (row) row.push(k);
      else if (items[id]) found.set(id, [k]);
    }
    return found;
  }, [p.watch, items]);
  const seen = Object.keys(p.watch).filter(finished).length,
    seconds = Object.values(p.watch).reduce((n, w) => n + w.seconds, 0),
    total = Object.keys(p.watch)
      .filter(finished)
      .reduce((n, k) => n + minutes(items[+k.split(":")[0]]) * 60, 0);
  const rows = [...history].slice(0, all ? undefined : 12);
  return (
    <>
      <div className="people" role="group" aria-label="Perfiles">
        {profiles.map((n, i) => (
          <button
            key={n}
            aria-pressed={i === active}
            onClick={() => i !== active && post("profile", { index: i })}
          >
            <i aria-hidden="true">{n[0]}</i>
            {n}
            {i === active && <Check />}
          </button>
        ))}
        <button onClick={() => show("new")}>
          <i aria-hidden="true">
            <Plus />
          </i>
          Crear perfil
        </button>
      </div>
      <section className="panel">
        <div className="setting">
          <div>
            <h2>{p.name}</h2>
            <small>
              {count(seen, "episodio visto", "episodios vistos")} ·{" "}
              {count(history.size, "título", "títulos")} · unos {span(total)} de
              anime
            </small>
            <small>
              {span(seconds)} medidos en MEGU. Lo importado o marcado a mano no
              suma tiempo medido.
            </small>
          </div>
          <div className="tools">
            <button className="primary" onClick={recap}>
              <Sparkles /> Ver tu resumen
            </button>
            <button className="secondary" onClick={() => show("rename")}>
              <Pencil /> Renombrar
            </button>
            {profiles.length > 1 && (
              <button className="secondary" onClick={() => show("remove")}>
                <Trash2 /> Borrar
              </button>
            )}
          </div>
        </div>
        <div className="setting">
          <div>
            <strong>Copia de seguridad</strong>
            <small>
              Progreso, listas y calificaciones. MEGU guarda además una al día
              en data/copias.
            </small>
          </div>
          <div className="tools">
            <a className="secondary" href="/export">
              <Download /> Guardar copia
            </a>
            <button
              className="secondary"
              onClick={() => picker.current!.click()}
            >
              <Upload /> Restaurar
            </button>
            <input
              ref={picker}
              hidden
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                // Permite volver a elegir el mismo archivo.
                const text = await file?.text();
                e.target.value = "";
                if (!text) return;
                try {
                  const input = JSON.parse(text);
                  if (typeof input.name !== "string" || !input.watch)
                    throw Error();
                  restore(input);
                } catch {
                  msg("Ese archivo no es una copia de MEGU");
                }
              }}
            />
          </div>
        </div>
        {games > 0 && (
          <div className="setting">
            <div>
              <strong>Partidas de Megu Arcade</strong>
              <small>
                Lo guardado en los juegos de consola. MEGU guarda además una
                copia al día en data/copias/partidas.
              </small>
            </div>
            <div className="tools">
              <a className="secondary" href="/export/partidas">
                <Download /> Guardar partidas
              </a>
            </div>
          </div>
        )}
        <div className="setting">
          <div>
            <strong>Traer tu lista de otra app</strong>
            <small>
              {online
                ? "Archivo XML de MyAnimeList o Legion. Se suma a lo que ya tienes."
                : "Necesita conexión para reconocer los títulos."}
            </small>
          </div>
          <div className="tools">
            <button
              className="secondary"
              disabled={!online}
              onClick={() => chooser.current!.click()}
            >
              <ListPlus /> Importar lista
            </button>
            <input
              ref={chooser}
              hidden
              type="file"
              accept=".xml"
              onChange={async (e) => {
                const text = await e.target.files?.[0]?.text();
                e.target.value = "";
                if (!text) return;
                try {
                  choose(readList(text));
                } catch {
                  msg(
                    "No hay animes en ese archivo. Elige el que acaba en .xml",
                  );
                }
              }}
            />
          </div>
        </div>
      </section>
      <h2>Historial</h2>
      {!rows.length && <p>Lo que veas aparecerá aquí.</p>}
      <div className="history">
        {rows.map(([id, keys]) => {
          const a = items[id],
            done = keys.filter(finished).length,
            total = Math.max(a.episodes || 0, done);
          return (
            <button key={id} onClick={() => open(id)}>
              <Cover id={id} />
              <div>
                <strong>{a.title.romaji}</strong>
                <small>
                  {total
                    ? done + " de " + total + " vistos"
                    : count(done, "visto", "vistos")}
                </small>
                <progress
                  aria-label={"Avance de " + a.title.romaji}
                  max={total || 1}
                  value={done}
                />
                <small>
                  Último: {display(items, keys[0])} ·{" "}
                  {p.watch[keys[0]].at ? day(p.watch[keys[0]].at) : "importado"}
                </small>
              </div>
            </button>
          );
        })}
      </div>
      {history.size > 12 && (
        <button className="secondary" onClick={() => expand(!all)}>
          {all ? "Ver menos" : "Ver las " + history.size + " series"}
        </button>
      )}
      {dialog === "new" && (
        <Name
          label="Crear perfil"
          value=""
          button="Crear"
          close={close}
          save={(name) => post("profile", { name })}
        />
      )}
      {dialog === "rename" && (
        <Name
          label="Renombrar perfil"
          value={p.name}
          button="Guardar"
          close={close}
          save={(name) => post("profile", { index: active, name })}
        />
      )}
      {dialog === "remove" && (
        <Modal label="Borrar perfil" close={close}>
          <h2>¿Borrar «{p.name}»?</h2>
          <p>
            Se pierden su progreso ({count(seen, "episodio", "episodios")}),
            listas y calificaciones. Los vídeos no se tocan. Si lo quieres
            conservar, guarda antes una copia.
          </p>
          <div className="row choices">
            <button onClick={close}>Cancelar</button>
            <a href="/export">Guardar copia</a>
            <button
              className="danger"
              onClick={async () => {
                if (
                  await post("profile", {
                    index: active,
                    name: p.name,
                    remove: true,
                  })
                ) {
                  msg("Perfil borrado");
                  close();
                }
              }}
            >
              Borrar perfil
            </button>
          </div>
        </Modal>
      )}
      {list && (
        <AddList
          list={list}
          name={p.name}
          close={() => choose(undefined)}
          run={importList}
        />
      )}
      {copy && (
        <Restore
          input={copy}
          name={p.name}
          close={() => restore(undefined)}
          {...{ post, msg }}
        />
      )}
    </>
  );
}
