import { useEffect, useRef } from "react";
import { pointed, type Row, type useMenu } from "./room";

// Los menús salen en la pantalla lateral, como en los tableros electrónicos.
export function Lines({
  title,
  rows,
  menu,
  note,
  say,
}: {
  say: (s: string) => string;
  title: string;
  rows: Row[];
  menu: ReturnType<typeof useMenu>;
  note?: string;
}) {
  const here = useRef<HTMLButtonElement>(null);
  // Si la lista no cabe entera, sigue a la fila elegida.
  useEffect(() => {
    here.current?.scrollIntoView({ block: "nearest" });
  }, [menu.cursor]);
  return (
    <div
      className={"lines" + (rows.length > 7 ? " many" : "")}
      role="group"
      aria-label={title}
    >
      <h2>{say(title)}</h2>
      {rows.map((r, i) => (
        <button
          type="button"
          key={r.id}
          tabIndex={-1}
          aria-label={
            r.text +
            (!r.value || r.value === "○"
              ? ""
              : ": " + r.value.replace("●", "elegido"))
          }
          ref={i === menu.cursor ? here : undefined}
          className={i === menu.cursor ? "on" : undefined}
          onPointerMove={(e) => pointed(e) && menu.point(i)}
          onClick={(e) => {
            // La mitad izquierda del valor lo baja y la derecha lo sube.
            const v = e.currentTarget
              .querySelector("em")
              ?.getBoundingClientRect();
            menu.run(
              i,
              v &&
                r.turn &&
                e.clientX > v.left &&
                e.clientX < v.left + v.width / 2
                ? -1
                : 1,
            );
          }}
        >
          <span>{say(r.text)}</span>
          {r.value && <em>{say(r.value)}</em>}
        </button>
      ))}
      {note && <p>{say(note)}</p>}
    </div>
  );
}
