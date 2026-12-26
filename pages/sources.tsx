import React, { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { Modal } from "../shared/modal";
import type { Source } from "../shared/model";
import { api, type Choice, type Intent, type Props } from "../shared/shared";

export function Variants({
  intent,
  close,
  choose,
}: {
  intent: Intent;
  close: () => void;
  choose: (row: Choice) => Promise<void>;
}) {
  const [rows, set] = useState<Choice[]>([]),
    [error, fail] = useState(""),
    [server, select] = useState(""),
    [idx, index] = useState(0),
    [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    api("variants", intent)
      .then((data) => {
        if (!active) return;
        if (data.local) {
          void choose({ server: "", quality: 0, kind: "local" }).catch((e) =>
            fail(e.message),
          );
          return;
        }
        set(data.rows);
        select(data.rows[0].server);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const options = rows.filter((r) => r.server === server);
  return (
    <Modal label={"Fuentes de " + intent.provider} close={close}>
      <div className="row">
        <h2>{intent.provider}</h2>
        <span />
        <button aria-label="Cerrar" onClick={close}>
          <X />
        </button>
      </div>
      {error ? (
        <p>{error}</p>
      ) : !options.length ? (
        <p>Consultando fuentes…</p>
      ) : (
        <>
          <div className="row">
            <label>
              Servidor{" "}
              <select
                aria-label="Servidor"
                value={server}
                onChange={(e) => {
                  select(e.target.value);
                  index(0);
                }}
              >
                {[...new Set(rows.map((r) => r.server))].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              Calidad{" "}
              <select
                aria-label="Calidad"
                value={idx}
                onChange={(e) => index(+e.target.value)}
              >
                {options.map((r, i) => (
                  <option value={i} key={i}>
                    {r.quality
                      ? r.quality + "p"
                      : r.kind === "hls"
                        ? "Automática"
                        : "Original"}{" "}
                    · {r.kind.toUpperCase()}
                    {r.external ? " · solo MPV" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {intent.season && (
            <p>
              Opciones del primer episodio pendiente. Se comprobarán en cada
              episodio.
            </p>
          )}
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              wait(true);
              try {
                await choose(options[idx]);
              } catch (e: any) {
                fail(e.message);
              } finally {
                wait(false);
              }
            }}
          >
            {busy
              ? "Preparando…"
              : intent.mode === "stream"
                ? "Reproducir"
                : intent.season
                  ? "Descargar temporada"
                  : "Descargar episodio"}
          </button>
        </>
      )}
    </Modal>
  );
}
export function Sources({
  id,
  season,
  download,
  post,
  msg,
  close,
}: Props & {
  id: number;
  season: number;
  download: number;
  close: (ok: boolean) => void;
}) {
  const [text, set] = useState(""),
    [provider, choose] = useState(""),
    [quality, q] = useState(0);
  let rows: Source[] = [];
  try {
    const raw = JSON.parse(text);
    if (
      Array.isArray(raw) &&
      raw.every(
        (r) => r && typeof r.url === "string" && typeof r.episode === "number",
      )
    )
      rows = raw;
  } catch {
    rows = text
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((url, i) => ({
        url: url.trim(),
        episode: download > 0 ? download : i + 1,
        quality: 0,
        provider: "Directo",
        audio: "und",
        sub: "und",
      }));
  }
  if (download > 0) rows = rows.filter((r) => r.episode === download);
  return (
    <Modal label="Importación avanzada" close={() => close(false)}>
      <div className="row">
        <h2>
          Temporada {season} {download > 0 ? " · E" + download : ""}
        </h2>
        <span />
        <button aria-label="Cerrar" onClick={() => close(false)}>
          <X />
        </button>
      </div>
      <p>
        Usa enlaces directos de descarga autorizada.{" "}
        {download < 0 ? "Una URL por línea desde el episodio 1." : ""} También
        puedes pegar un manifiesto JSON con variantes.
      </p>
      <label>
        Abrir manifiesto
        <input
          type="file"
          accept=".json,.txt"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              if (file.size > 4000000) return msg("Archivo demasiado grande");
              set(await file.text());
              choose("");
              q(0);
            }
          }}
        />
      </label>
      <textarea
        autoFocus
        placeholder={
          '[{"episode":1,"url":"https://…","provider":"Directo","quality":1080,"audio":"ja","sub":"es"}]'
        }
        value={text}
        onChange={(e) => {
          set(e.target.value);
          choose("");
          q(0);
        }}
      />
      <div className="row">
        <select value={provider} onChange={(e) => choose(e.target.value)}>
          <option value="">Proveedor automático</option>
          {[...new Set(rows.map((r) => String(r.provider || "Directo")))].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
        <select value={quality} onChange={(e) => q(+e.target.value)}>
          <option value={0}>Mejor disponible</option>
          {[
            ...new Set(rows.map((r) => Number(r.quality || 0)).filter(Boolean)),
          ].map((s) => (
            <option key={s} value={s}>
              {s}p
            </option>
          ))}
        </select>
      </div>
      <button
        className="primary"
        onClick={async () => {
          if (!rows.length) return msg("Agrega una fuente para este episodio");
          if (await post("queue", { id, season, rows, provider, quality }))
            close(true);
        }}
      >
        <Download /> Descargar {download < 0 ? "temporada" : "episodio"}
      </button>
    </Modal>
  );
}
