import { useEffect, useRef, useState } from "react";

// El volumen del equipo, si el servidor sabe cambiarlo. Al arrastrar solo se manda lo último.
type Sound = { level: number | null; muted?: boolean };
export function useSystem() {
  const [sound, hear] = useState<Sound>({ level: null }),
    next = useRef<Partial<Sound>>(undefined),
    sending = useRef(false);
  useEffect(() => {
    void fetch("/volumen")
      .then((r) => (r.ok ? r.json() : { level: null }))
      .then(hear, () => {});
  }, []);
  async function send() {
    if (sending.current) return;
    sending.current = true;
    try {
      while (next.current) {
        const body = JSON.stringify(next.current);
        next.current = undefined;
        const r = await fetch("/volumen", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        });
        // Lo que ha quedado de verdad, si no hay otro cambio en camino.
        if (r.ok && !next.current) hear(await r.json());
      }
    } catch {
    } finally {
      sending.current = false;
    }
  }
  return {
    ...sound,
    change(w: { level?: number; muted?: boolean }) {
      if (w.level !== undefined) {
        w.level = Math.min(100, Math.max(0, w.level));
        // Subir o bajar quita el silencio, como en una tele.
        w.muted = false;
      }
      next.current = { ...next.current, ...w };
      hear((s) => ({ ...s, ...w }));
      void send();
    },
  };
}
