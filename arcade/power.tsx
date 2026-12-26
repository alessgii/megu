// Con Megu como consola, «Apagar» pregunta qué: cambiar de lado, reiniciar o apagar el equipo.
// En el anime sale al mantener el botón guía.
import "./power.css";
import { Power, RotateCw } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Modal } from "../shared/modal";
import { api } from "../shared/shared";
import { useDialogKeys } from "./door";
import { useGamepad } from "./gamepad";

type Action = "reboot" | "poweroff";
export function PowerAsk({
  to,
  go: cross,
  stay,
  close,
}: {
  // El otro lado de Megu.
  to: string;
  go: () => void;
  stay: string;
  close: () => void;
}) {
  const box = useRef<HTMLDivElement>(null),
    [gone, go] = useState<Action>(),
    [simulated, pretend] = useState(false),
    [error, fail] = useState("");
  const back = () => {
    // Con el equipo apagándose de verdad ya no hay vuelta.
    if (!gone || simulated) close();
  };
  useDialogKeys(box, back);
  useGamepad({ a: "Enter", start: "Enter", b: "Escape" }, true);
  useEffect(() => {
    if (simulated) box.current?.querySelector("button")?.focus();
  }, [simulated]);
  async function run(action: Action) {
    if (gone) return;
    fail("");
    go(action);
    try {
      const saving: Promise<void>[] = [];
      window.dispatchEvent(new CustomEvent("megu-keep", { detail: saving }));
      await Promise.race([
        Promise.allSettled(saving),
        new Promise((r) => setTimeout(r, 2000)),
      ]);
      if ((await api("energia", { action })).simulated) pretend(true);
    } catch {
      go(undefined);
      fail(
        action === "reboot"
          ? "No se pudo reiniciar el equipo"
          : "No se pudo apagar el equipo",
      );
    }
  }
  const mark = (
    <svg viewBox="0 0 40 34" aria-hidden="true">
      <path
        fill="currentColor"
        d="M0 31 7 3h7l6 13 7-13h7l6 28H30l-3-13-7 14-7-14-3 13Z"
      />
    </svg>
  );
  return (
    <Modal label={gone ? "Apagando" : "¿Qué hacemos?"} close={back}>
      <div className={gone ? "power gone" : "power"} ref={box}>
        {gone ? (
          <>
            {mark}
            <h2 role="status">
              {simulated
                ? gone === "reboot"
                  ? "Aquí se reiniciaría el equipo"
                  : "Aquí se apagaría el equipo"
                : gone === "reboot"
                  ? "Reiniciando…"
                  : "Hasta luego"}
            </h2>
            {simulated && (
              <>
                <p>Es el modo de prueba: no se ha apagado nada.</p>
                <button onClick={close}>
                  <kbd>A</kbd> Volver
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <h2>¿Qué hacemos?</h2>
            <button className="primary" onClick={cross}>
              {mark} {to}
            </button>
            <button onClick={() => void run("reboot")}>
              <RotateCw aria-hidden="true" /> Reiniciar
            </button>
            <button onClick={() => void run("poweroff")}>
              <Power aria-hidden="true" /> Apagar
            </button>
            <p role="status">
              {error || (
                <>
                  <kbd>B</kbd> {stay}
                </>
              )}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
