// Los últimos juegos en el menú guía: su portada, cuándo se jugó y cómo se dejó.
import React, { useEffect, useRef } from "react";
import { face, ratioOf } from "./covers";
import { remember, useRecords } from "./kit";
import type { Field } from "./mines";
import { coverSnake } from "./play-snake";
import { coverTetris } from "./play-tetris";
import { place, trace } from "./position";
import { about } from "./guide";
import { moment, stashed, type Played } from "./session";

export function ago(at: number, now = Date.now()) {
  const min = Math.floor((now - at) / 60000),
    days = Math.round(
      (new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) /
        864e5,
    );
  if (min < 1) return "Ahora mismo";
  if (min < 60) return `Hace ${min} min`;
  if (!days) return `Hace ${Math.floor(min / 60)} h`;
  if (days === 1) return "Ayer";
  if (days < 7) return `Hace ${days} días`;
  return new Date(at).toLocaleDateString("es", {
    day: "numeric",
    month: "long",
  });
}
// ¿Quedó una partida esperando?
export function useHalf() {
  const { book } = useRecords();
  return (id: string) => {
    if (id === "ajedrez") return !!book.chess?.moves;
    if (id === "buscaminas") return !!stashed("mines");
    return about(id).rom ? !!about(id).rom!.left : !!stashed(id);
  };
}

function Drawn({ make, ratio }: { make: () => HTMLElement; ratio?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const e = make();
    // Una portada no tiene medida propia: se encaja con su proporción.
    if (ratio) {
      e.style.aspectRatio = String(ratio);
      e.style[ratio > 1.15 ? "height" : "width"] = "auto";
    }
    box.current!.replaceChildren(e);
  }, []);
  return <span className="mg-face" ref={box} />;
}
// La portada de una consola, o la pantalla de un juego propio.
export function Face({ id }: { id: string }) {
  const { best, book } = useRecords(),
    { rom } = about(id);
  if (rom) return <Drawn make={() => face(rom)} ratio={ratioOf(rom)} />;
  if (id === "tetris") return <Drawn make={() => coverTetris(best)} />;
  if (id === "snake") return <Drawn make={() => coverSnake(best)} />;
  if (id === "buscaminas") {
    const f = stashed<{ field: Field }>("mines")?.field ?? {
      w: 9,
      h: 9,
      open: [] as boolean[],
      flag: [] as boolean[],
    };
    return (
      <span className="mg-face">
        <svg viewBox={`-0.5 -0.5 ${f.w + 1} ${f.h + 1}`} aria-hidden="true">
          <path
            d={`M-.5-.5h${f.w + 1}v${f.h + 1}h-${f.w + 1}Z`}
            fill="#c3c3c3"
          />
          {Array.from({ length: f.w * f.h }, (_, i) => {
            const x = i % f.w,
              y = Math.floor(i / f.w);
            return f.open[i] ? (
              <path key={i} d={`M${x} ${y}h.95v.95h-.95Z`} fill="#a9a9a9" />
            ) : (
              <React.Fragment key={i}>
                <path d={`M${x} ${y}h.95v.95h-.95Z`} fill="#808080" />
                <path d={`M${x} ${y}h.8v.8h-.8Z`} fill="#fff" />
                <path
                  d={`M${x + 0.14} ${y + 0.14}h.66v.66h-.66Z`}
                  fill={f.flag[i] ? "#e92f4a" : "#c3c3c3"}
                />
              </React.Fragment>
            );
          })}
        </svg>
      </span>
    );
  }
  const saved = book.chess,
    moves: string[] = saved?.moves.split(" ").filter(Boolean) || [],
    flipped =
      saved?.rival === "friend"
        ? moves.length % 2 === 1 && remember("chess-follow") !== "off"
        : saved?.side === "b";
  return (
    <span className="mg-face">
      <svg viewBox="0 0 8 8" aria-hidden="true">
        <path d="M0 0h8v8H0Z" fill="#e9d3ae" />
        <path
          d={Array.from({ length: 32 }, (_, i) => {
            const y = i >> 2;
            return `M${(i % 4) * 2 + ((y + 1) % 2)} ${y}h1v1h-1Z`;
          }).join("")}
          fill="#a9713f"
        />
        {trace(moves).map((m) => {
          const [x, y] = place(m.at, flipped);
          return (
            <image
              key={m.id}
              href={`/chess/${m.color}${m.type}.svg`}
              {...{ x, y }}
              width="1"
              height="1"
            />
          );
        })}
      </svg>
    </span>
  );
}
// Cómo se dejó, a lo grande, donde estaba el juego abierto.
export function Moment({ of }: { of: Played }) {
  const src = moment(of.id);
  return (
    <div className="mg-moment" key={of.id} aria-hidden="true">
      {src ? <img src={src} alt="" /> : <Face id={of.id} />}
    </div>
  );
}
