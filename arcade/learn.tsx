// Enseña a Megu qué botón es la guía cuando el navegador no lo entrega donde se espera.
import React, { useEffect, useState } from "react";
import { useKeys } from "./kit";
import { learn } from "./pads";

export default function Learn({ close }: { close: (ok: boolean) => void }) {
  const [taken, warn] = useState(false),
    [left, count] = useState(12);
  useEffect(
    () => learn((what) => (what === "ok" ? close(true) : warn(true))),
    [],
  );
  // Si el botón no llega nunca, se sale solo.
  useEffect(() => {
    if (!left) return close(false);
    const t = setTimeout(() => count(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  useKeys((key) => {
    if (key === "Escape") close(false);
    return true;
  }, true);
  return (
    <div className="ma-veil ma-learn" onClick={() => close(false)}>
      <section
        className="ma-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Botón guía"
        onClick={(e) => e.stopPropagation()}
      >
        <svg viewBox="0 0 300 190" aria-hidden="true">
          <path
            className="body"
            d="M78 26Q150 10 222 26Q262 34 278 92Q296 158 276 174Q254 188 226 156Q210 136 188 136H112Q90 136 74 156Q46 188 24 174Q4 158 22 92Q38 34 78 26Z"
          />
          <path
            className="cut"
            d="M84 66h16v16h16v16h-16v16h-16v-16h-16v-16h16Z"
          />
          <g className="cut">
            <circle cx="214" cy="68" r="9" />
            <circle cx="214" cy="108" r="9" />
            <circle cx="194" cy="88" r="9" />
            <circle cx="234" cy="88" r="9" />
          </g>
          <circle className="hot" cx="150" cy="62" r="17" />
        </svg>
        <h2>Presiona el botón guía</h2>
        <p role="status">
          {taken
            ? "Ese ya sirve para jugar. Prueba con el del centro."
            : "El del centro del mando. Se recuerda para este mando."}
        </p>
        <button type="button" className="on" onClick={() => close(false)}>
          <span>Cancelar</span>
          <b>{left}</b>
        </button>
      </section>
    </div>
  );
}
