import React, { useEffect, useRef, useState } from "react";
import { Check, Ellipsis, Play } from "lucide-react";

export type Action = {
  label: string;
  run?: () => unknown;
  disabled?: boolean;
  // En una lista de opciones, la elegida.
  checked?: boolean;
};
export function Menu({
  label,
  actions,
  icon,
}: {
  label: string;
  actions: Action[];
  icon?: React.ReactNode;
}) {
  const [open, set] = useState(false),
    ref = useRef<HTMLDivElement>(null),
    toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current!.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) set(false);
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);
  function keys(e: React.KeyboardEvent) {
    if (!open) return;
    if (e.key === "Escape") {
      // Dentro del reproductor, cerrar el menú no debe cerrar el vídeo.
      e.preventDefault();
      set(false);
      toggle.current?.focus();
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const rows = [
        ...ref.current!.querySelectorAll<HTMLElement>("[role=menuitem]"),
      ];
      const at = rows.indexOf(document.activeElement as HTMLElement);
      const step = e.key === "ArrowDown" ? 1 : -1;
      rows[(at + step + rows.length) % rows.length].focus();
    }
  }
  return (
    <div
      className="menu"
      ref={ref}
      onKeyDown={keys}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          set(false);
      }}
    >
      <button
        ref={toggle}
        className="more"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {icon || <Ellipsis />}
      </button>
      {open && (
        <div role="menu" aria-label={label}>
          {actions.map((a, i) =>
            // Sin acción es el título de un grupo.
            !a.run ? (
              <small key={i}>{a.label}</small>
            ) : (
              <button
                role="menuitem"
                key={i}
                aria-current={a.checked || undefined}
                disabled={a.disabled}
                onClick={() => {
                  set(false);
                  toggle.current?.focus();
                  a.run!();
                }}
              >
                {a.label}
                {a.checked && <Check />}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

export function EpisodeRow({
  code,
  number,
  name,
  detail,
  image,
  fallback,
  progress,
  seen,
  main,
  actions,
}: {
  code: string;
  number: string;
  name?: string;
  detail: string;
  image?: string;
  fallback: string;
  progress: number;
  seen: boolean;
  main?: Action & { quiet?: boolean };
  actions: Action[];
}) {
  const [failed, fail] = useState(""),
    tries = useRef(0);
  // La primera carga puede fallar si la fuente responde lento.
  useEffect(() => {
    if (!failed || tries.current++ >= 2) return;
    const t = setTimeout(() => fail(""), 5000);
    return () => clearTimeout(t);
  }, [failed]);
  const src = image && failed !== image ? image : fallback;
  return (
    <div className={"line" + (seen ? " seen" : "") + (main ? "" : " idle")}>
      <button
        className="still"
        disabled={!main || main.disabled}
        aria-label={main ? main.label + " " + code : code}
        onClick={main?.run}
      >
        <img
          loading="lazy"
          alt=""
          src={src}
          className={src === fallback ? "generic" : ""}
          onError={() => image && fail(image)}
        />
        {main && !main.quiet && <Play fill="currentColor" />}
        {seen && (
          <b className="badge">
            <Check /> Visto
          </b>
        )}
        {progress > 0 && !seen && (
          <i className="bar" style={{ width: progress * 100 + "%" }} />
        )}
      </button>
      <div className="about">
        {name && <small>Episodio {number}</small>}
        <strong title={name}>{name || "Episodio " + number}</strong>
        <small>{detail}</small>
      </div>
      {main && (
        <button
          className="secondary do"
          disabled={main.disabled}
          onClick={main.run}
        >
          {main.label}
        </button>
      )}
      {!!actions.length && (
        <Menu label={"Más opciones de " + code} actions={actions} />
      )}
    </div>
  );
}

// Las series largas se muestran por tramos para no dibujar cientos de filas.
export const span = 50;
export function Ranges({
  codes,
  value,
  choose,
}: {
  codes: string[];
  value: number;
  choose: (n: number) => void;
}) {
  const number = (s: string) => s.match(/\d+$/)?.[0];
  return (
    <div className="ranges" role="group" aria-label="Tramo de episodios">
      {Array.from({ length: Math.ceil(codes.length / span) }, (_, i) => {
        const part = codes.slice(i * span, (i + 1) * span);
        return (
          <button key={i} aria-pressed={i === value} onClick={() => choose(i)}>
            {number(part[0])}–{number(part.at(-1)!)}
          </button>
        );
      })}
    </div>
  );
}
