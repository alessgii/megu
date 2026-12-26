import React, { useEffect, useState } from "react";
import qrcode from "qrcode-generator";
import { Modal } from "../shared/modal";
import { api } from "../shared/shared";

// Dibujado como un solo trazo: nítido a cualquier tamaño y sin salir del equipo.
function Code({ text }: { text: string }) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (qr.isDark(y, x)) path += "M" + (x + 3) + " " + (y + 3) + "h1v1h-1z";
  return (
    <svg
      className="qr"
      role="img"
      aria-label={"Código QR de " + text}
      viewBox={"0 0 " + (n + 6) + " " + (n + 6)}
      shapeRendering="crispEdges"
    >
      <path
        fill="white"
        d={"M0 0h" + (n + 6) + "v" + (n + 6) + "h-" + (n + 6)}
      />
      <path fill="#0b0c10" d={path} />
    </svg>
  );
}
export function Pairing({ close }: { close: () => void }) {
  const [info, set] = useState<{ urls: string[]; error?: string }>();
  useEffect(() => {
    let stop = false;
    const ask = () =>
      api("remote-info", {})
        .then((r) => !stop && set(r))
        .catch((e) => !stop && set({ urls: [], error: e.message }));
    void ask();
    const t = setInterval(ask, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);
  return (
    <Modal label="Control remoto" close={close}>
      <h2>Control remoto</h2>
      {info?.error ? (
        <p className="problem">{info.error}</p>
      ) : (
        info && (
          <>
            <p>
              Con el celular en el mismo Wi-Fi, apunta la cámara al código o
              escribe la dirección. Deja MEGU abierto en esta pantalla.
            </p>
            {info.urls.map((url) => (
              <div className="pair" key={url}>
                <Code text={url} />
                <p className="address">{url}</p>
              </div>
            ))}
          </>
        )
      )}
      <button onClick={close}>Listo</button>
    </Modal>
  );
}
