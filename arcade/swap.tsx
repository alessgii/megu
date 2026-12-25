// Cambio en caliente: el panel de la guía tapa la pantalla mientras un juego se va y llega el otro.
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { about } from "./guide";
import { calm } from "./kit";
import { moment } from "./session";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export default function Swap({
  to,
  go,
  ready,
  done,
}: {
  to: string;
  // Abre el juego nuevo; el anterior ya no se ve.
  go: () => void;
  ready: () => boolean;
  done: () => void;
}) {
  const [out, leave] = useState(false);
  useEffect(() => {
    let gone = false;
    void (async () => {
      await wait(calm() ? 0 : 240);
      if (gone) return;
      go();
      // Hasta que haya algo que enseñar. Si tarda, mejor ver lo que dice el propio juego.
      await wait(120);
      for (const end = performance.now() + 5000; performance.now() < end;) {
        if (gone || ready()) break;
        await wait(30);
      }
      if (gone) return;
      leave(true);
      await wait(calm() ? 0 : 320);
      if (!gone) done();
    })();
    return () => {
      gone = true;
    };
  }, []);
  const { title, on } = about(to),
    [src] = useState(() => moment(to));
  return createPortal(
    <div className={"mg-swap" + (out ? " out" : "")} role="status">
      {src && <img src={src} alt="" />}
      <h2>{title}</h2>
      <p>{on}</p>
    </div>,
    document.body,
  );
}
