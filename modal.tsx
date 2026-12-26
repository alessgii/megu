import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function Modal({
  label,
  close,
  children,
}: {
  label: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null),
    dismiss = useRef(close),
    // Se anota al dibujar: después la página ya está inerte y sin foco.
    [before] = useState(() => document.activeElement as HTMLElement | null);
  dismiss.current = close;
  useLayoutEffect(() => {
    const box = ref.current!;
    if (!box.contains(document.activeElement))
      (
        box.querySelector<HTMLElement>("select, input, .primary, button") || box
      ).focus();
    const key = (e: KeyboardEvent) => {
      // Con una ventana sobre otra, solo se cierra la de encima.
      const top = [...document.querySelectorAll("[role=dialog]")].at(-1);
      if (e.key === "Escape" && top === box) dismiss.current();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      setTimeout(() => before?.isConnected && before.focus());
    };
  }, []);
  // Fuera de la página, que queda inerte mientras la ventana está abierta.
  return createPortal(
    <aside
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
    >
      <article>{children}</article>
    </aside>,
    document.body,
  );
}
