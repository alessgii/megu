// Lo que hace falta para usar Megu solo con el mando: elegir de una lista, escribir y saber
// qué hace cada botón. Lo pide arrows.ts; con ratón y teclado no aparece.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowBigUp, Check, Delete, Eye, EyeOff, Space } from "lucide-react";
import { Modal } from "../shared/modal";

type Field = HTMLInputElement | HTMLTextAreaElement;
// React escucha el cambio de verdad, no la propiedad.
function put(e: Field | HTMLSelectElement, value: string) {
  const kind =
    e instanceof HTMLSelectElement
      ? HTMLSelectElement
      : e instanceof HTMLInputElement
        ? HTMLInputElement
        : HTMLTextAreaElement;
  Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(e, value);
  e.dispatchEvent(
    new Event(kind === HTMLSelectElement ? "change" : "input", {
      bubbles: true,
    }),
  );
}
const named = (e: HTMLElement) =>
  e.getAttribute("aria-label") ||
  (e as Field).labels?.[0]?.querySelector("strong")?.innerText ||
  (e as Field).labels?.[0]?.childNodes[0]?.textContent?.trim() ||
  "";

function Picker({
  from,
  close,
}: {
  from: HTMLSelectElement;
  close: () => void;
}) {
  const [options] = useState(() =>
      [...from.options]
        .filter((o) => !o.disabled)
        .map((o) => ({ value: o.value, text: o.text, on: o.selected })),
    ),
    now = useRef<HTMLButtonElement>(null),
    label = named(from) || "Elegir";
  useLayoutEffect(() => {
    now.current?.focus({ preventScroll: true });
    now.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <Modal label={label} close={close}>
      <h2>{label}</h2>
      <div className={options.length > 12 ? "pick many" : "pick"}>
        {options.map((o) => (
          <button
            key={o.value}
            ref={o.on ? now : undefined}
            aria-pressed={o.on}
            onClick={() => {
              if (!o.on) put(from, o.value);
              close();
            }}
          >
            {o.text}
            {o.on && <Check />}
          </button>
        ))}
      </div>
    </Modal>
  );
}

const letters = ["1234567890", "qwertyuiop", "asdfghjklñ", "zxcvbnm.-'"],
  signs = ["1234567890", "áéíóúü¿?¡!", "@#$%&*()_+", '/\\:;,"=<>~'];
function Keyboard({ from, close }: { from: Field; close: () => void }) {
  const [text, set] = useState(from.value),
    [upper, shift] = useState(false),
    [other, swap] = useState(false),
    secret = from.type === "password",
    [shown, show] = useState(!secret),
    box = useRef<HTMLElement>(null),
    // Se anota al dibujar: el campo recupera el foco al terminar.
    now = useRef(text);
  const write = (next: string) => {
    const most = from.maxLength;
    if (most >= 0 && next.length > most) return;
    now.current = next;
    set(next);
    put(from, next);
  };
  const add = (c: string) => {
      write(now.current + (upper ? c.toUpperCase() : c));
      shift(false);
    },
    erase = () => write([...now.current].slice(0, -1).join(""));
  const leave = () => {
    close();
    setTimeout(() => from.isConnected && from.focus({ preventScroll: true }));
  };
  const done = () => {
    leave();
    // Lo mismo que Entrar: envía el formulario si se puede.
    const form = from.form,
      main = form?.querySelector<HTMLButtonElement>(
        "button:not([type=button])",
      );
    if (from instanceof HTMLInputElement && main && !main.disabled)
      setTimeout(() => form!.requestSubmit(main));
  };
  const act = useRef({ add, erase, done, leave });
  act.current = { add, erase, done, leave };
  useLayoutEffect(() => {
    box.current!.querySelector<HTMLElement>("[data-first]")!.focus();
  }, []);
  useEffect(() => {
    // Con un teclado de verdad a mano también se puede escribir aquí.
    const key = (e: KeyboardEvent) => {
      const a = act.current,
        run: Record<string, () => void> = {
          Escape: a.leave,
          MeguX: a.erase,
          MeguY: () => a.add(" "),
          MeguStart: a.done,
          MeguL: () => shift((x) => !x),
          MeguR: () => swap((x) => !x),
          Backspace: a.erase,
        },
        go =
          run[e.key] ||
          (e.isTrusted &&
          e.key.length === 1 &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.metaKey &&
          !(e.key === " " && document.activeElement?.closest(".typing"))
            ? () => a.add(e.key)
            : undefined);
      if (!go) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      go();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  const rows = other ? signs : letters;
  return createPortal(
    <section
      ref={box}
      className="typing"
      role="dialog"
      aria-modal="true"
      aria-label="Teclado"
    >
      <output aria-live="polite" aria-label={named(from) || "Texto"}>
        {text ? (
          <b>{shown ? text : "•".repeat([...text].length)}</b>
        ) : (
          <small>{named(from) || from.placeholder}</small>
        )}
        <i />
      </output>
      <div className="typing-keys">
        {rows.flatMap((row, y) =>
          [...row].map((c, x) => (
            <button
              key={y + "-" + x}
              data-first={y === 1 && x === 0 ? "" : undefined}
              onClick={() => add(c)}
            >
              {upper ? c.toUpperCase() : c}
            </button>
          )),
        )}
        <button
          className="wide"
          aria-label="Mayúsculas"
          aria-pressed={upper}
          onClick={() => shift(!upper)}
        >
          <ArrowBigUp />
        </button>
        <button className="wide" onClick={() => swap(!other)}>
          {other ? "abc" : "#+á"}
        </button>
        <button
          className={secret ? "wide" : "wider"}
          aria-label="Espacio"
          onClick={() => add(" ")}
        >
          <Space />
        </button>
        {secret && (
          <button
            className="one"
            aria-label={shown ? "Ocultar" : "Mostrar"}
            onClick={() => show(!shown)}
          >
            {shown ? <EyeOff /> : <Eye />}
          </button>
        )}
        <button className="one" aria-label="Borrar" onClick={erase}>
          <Delete />
        </button>
        <button className="wide primary" onClick={done}>
          Listo
        </button>
      </div>
    </section>,
    document.body,
  );
}

// Al pie, qué hace cada botón con lo que está elegido.
type Hint = [button: string, text: string];
function hints(): Hint[] {
  if (document.querySelector(".player, .ma.vis, .room, .door, .saver"))
    return [];
  const box = [...document.querySelectorAll<HTMLElement>("[role=dialog]")].at(
      -1,
    ),
    e = document.activeElement as HTMLElement | null;
  if (box?.matches(".typing"))
    return [
      ["A", "Pulsar"],
      ["X", "Borrar"],
      ["Y", "Espacio"],
      ["LB", "Mayúsculas"],
      ["RB", "Símbolos"],
      ["≡", "Listo"],
      ["B", "Cerrar"],
    ];
  const a = e?.matches("select")
    ? "Elegir"
    : e?.matches("textarea, input:not([type=checkbox], [type=radio])")
      ? "Escribir"
      : e?.matches("input")
        ? "Cambiar"
        : e?.matches(".poster")
          ? "Abrir"
          : "Aceptar";
  if (box)
    return [
      ["A", a],
      ["B", "Cerrar"],
    ];
  const home = !location.hash.replace(/^#\/?/, ""),
    hero = document.querySelector(".hero:has(.dots)");
  return [
    ["A", a],
    ...(home ? [] : [["B", "Volver"] as Hint]),
    ["LB RB", "Sección"],
    ...(hero && hero.getBoundingClientRect().bottom > 160
      ? [["LT RT", "Destacados"] as Hint]
      : []),
  ];
}
function Hints() {
  const [list, set] = useState<Hint[]>([]);
  useEffect(() => {
    let old = "";
    const look = () => {
      const next = "pad" in document.documentElement.dataset ? hints() : [],
        text = JSON.stringify(next);
      if (text !== old) set(next);
      old = text;
    };
    const t = setInterval(look, 250);
    return () => clearInterval(t);
  }, []);
  if (!list.length) return null;
  return createPortal(
    <div className="hints" aria-hidden="true">
      {list.map(([key, text]) => (
        <span key={key}>
          {key.split(" ").map((k) => (
            <kbd key={k}>{k}</kbd>
          ))}
          {text}
        </span>
      ))}
    </div>,
    document.body,
  );
}

export function Sofa() {
  const [field, open] = useState<Field | HTMLSelectElement>();
  useEffect(() => {
    const ask = (e: Event) => open((e as CustomEvent).detail);
    window.addEventListener("megu-field", ask);
    return () => window.removeEventListener("megu-field", ask);
  }, []);
  const close = () => open(undefined);
  return (
    <>
      {field instanceof HTMLSelectElement ? (
        <Picker from={field} close={close} />
      ) : (
        field && <Keyboard from={field} close={close} />
      )}
      <Hints />
    </>
  );
}
