// Lo que el mando enseña en cualquier parte de Megu: quién es P1 y la puerta al arcade.
import "./door.css";
import { Gamepad2 } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Modal } from "../shared/modal";
import { chime } from "./chime";
import { useGamepad } from "./gamepad";
import { doubtful, first, type News } from "./pads";

// Un círculo con cuatro luces, una por jugador. Primero nace él; de detrás sale el texto, y al final
// vuelve a entrar. Si llega otro aviso, el texto se recoge, cambia dentro y sale el nuevo: nunca hay dos.
const arc = "M50 7A43 43 0 0 0 7 50";
type Phase = "born" | "open" | "fold" | "gone";
export function PadNews() {
  const [news, set] = useState<News>(),
    [phase, go] = useState<Phase>("born");
  useEffect(() => {
    let timer = 0,
      now: Phase | "" = "",
      next: News;
    const to = (p: Phase, ms: number, then: () => void) => {
      clearTimeout(timer);
      go((now = p));
      timer = window.setTimeout(then, ms);
    };
    const open = () => to("open", 3300, () => to("fold", 260, leave)),
      leave = () =>
        to("gone", 220, () => {
          now = "";
          set(undefined);
        }),
      swap = () => {
        set(next);
        // Un instante solo el círculo, para que se vea qué jugador es.
        timer = window.setTimeout(open, 260);
      };
    const heard = (e: Event) => {
      next = (e as CustomEvent<News>).detail;
      void chime(
        next.gone ? "gone" : next.player === undefined ? "join" : "sit",
        next.player,
      );
      if (now === "open") to("fold", 260, swap);
      else if (now === "fold") to("fold", 120, swap);
      else {
        set(next);
        to("born", 620, open);
      }
    };
    window.addEventListener("megu-pad", heard);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("megu-pad", heard);
    };
  }, []);
  if (!news) return null;
  const pad = news.player === 0 && !news.gone ? first() : undefined;
  return (
    <p
      className={[
        "pad-news",
        phase,
        news.gone && "lost",
        news.player === undefined && !news.gone && "joining",
      ]
        .filter(Boolean)
        .join(" ")}
      role="status"
    >
      <span className="pad-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {[0, 90, 270, 180].map((turn, i) => (
            <path
              key={turn}
              d={arc}
              transform={`rotate(${turn} 50 50)`}
              className={i === news.player && !news.gone ? "lit" : undefined}
              style={{ "--i": turn / 90 } as React.CSSProperties}
            />
          ))}
        </svg>
        {news.player === undefined ? (
          <Gamepad2 aria-hidden="true" />
        ) : (
          <b>P{news.player + 1}</b>
        )}
      </span>
      <span className="pad-text">
        {news.text}
        {(news.more || (pad && doubtful(pad))) && (
          <small>{news.more || "Select + Start abre la guía"}</small>
        )}
      </span>
    </p>
  );
}

// Flechas, Enter y Escape en una pregunta: con el teclado o traducidos del mando.
export function useDialogKeys(
  box: React.RefObject<HTMLElement | null>,
  close: () => void,
) {
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const all = [...box.current!.querySelectorAll("button")],
        at = all.indexOf(document.activeElement as HTMLButtonElement);
      // Lo que haya detrás, como un episodio, no se entera.
      if (e.key !== "Tab") e.stopImmediatePropagation();
      if (/^Arrow/.test(e.key)) {
        e.preventDefault();
        const to = at + (/Right|Down/.test(e.key) ? 1 : -1);
        all[Math.max(0, Math.min(all.length - 1, to))]?.focus();
      } else if (e.key === "Escape") shut.current();
      else if (e.key === "Enter" && !e.isTrusted) all[Math.max(0, at)]?.click();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
}

export function Door({
  enter,
  close,
}: {
  enter: () => void;
  close: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useDialogKeys(box, close);
  useGamepad({ a: "Enter", start: "Enter", b: "Escape" }, true);
  return (
    <Modal label="¿Entrar a Megu Arcade?" close={close}>
      <div className="door" ref={box}>
        <svg viewBox="0 0 40 34" aria-hidden="true">
          <path
            fill="currentColor"
            d="M0 31 7 3h7l6 13 7-13h7l6 28H30l-3-13-7 14-7-14-3 13Z"
          />
        </svg>
        <h2>¿Entrar a Megu Arcade?</h2>
        <button className="primary" onClick={enter}>
          <kbd>A</kbd> Entrar
        </button>
        <button onClick={close}>
          <kbd>B</kbd> Ahora no
        </button>
      </div>
    </Modal>
  );
}
