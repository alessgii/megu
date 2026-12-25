// Lo que el mando enseña en cualquier parte de Megu: quién es P1 y la puerta al arcade.
import "./door.css";
import { Gamepad2 } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Modal } from "../modal";
import { useGamepad } from "./gamepad";
import { doubtful, first, type News } from "./pads";

export function PadNews() {
  const [news, set] = useState<News & { turn: number }>();
  useEffect(() => {
    let turn = 0;
    const heard = (e: Event) =>
      set({ ...(e as CustomEvent<News>).detail, turn: ++turn });
    window.addEventListener("megu-pad", heard);
    return () => window.removeEventListener("megu-pad", heard);
  }, []);
  useEffect(() => {
    if (!news) return;
    const t = setTimeout(() => set(undefined), 3200);
    return () => clearTimeout(t);
  }, [news]);
  if (!news) return null;
  const pad = news.player === 0 ? first() : undefined;
  return (
    <p className="pad-news" role="status" key={news.turn}>
      {news.player === undefined ? (
        <Gamepad2 aria-hidden="true" />
      ) : (
        <b>P{news.player + 1}</b>
      )}
      <span>
        {news.text}
        {pad && doubtful(pad) && <small>Select + Start abre la guía</small>}
      </span>
    </p>
  );
}

export function Door({
  enter,
  close,
}: {
  enter: () => void;
  close: () => void;
}) {
  const box = useRef<HTMLDivElement>(null),
    shut = useRef(close);
  shut.current = close;
  // Flechas, Enter y Escape: con el teclado o traducidos del mando.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const all = [...box.current!.querySelectorAll("button")],
        at = all.indexOf(document.activeElement as HTMLButtonElement);
      // Lo que haya detrás, como un episodio, no se entera.
      if (e.key !== "Tab") e.stopImmediatePropagation();
      if (/^Arrow/.test(e.key)) {
        e.preventDefault();
        all[/Right|Down/.test(e.key) ? 1 : 0].focus();
      } else if (e.key === "Escape") shut.current();
      else if (e.key === "Enter" && !e.isTrusted) all[Math.max(0, at)].click();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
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
