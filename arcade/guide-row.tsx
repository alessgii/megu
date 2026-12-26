import React, { useState, type RefObject } from "react";
import { icons } from "./guide-icons";
import { ago, Face } from "./recents";
import { pointed } from "./room";
import type { Item } from "./guide";

// Cuánto se lleva visto.
export const Run = ({ of }: { of: number }) => (
  <s
    className="mg-run"
    style={{ "--v": Math.min(100, of * 100) + "%" } as React.CSSProperties}
  />
);
// Si la imagen no llega, el título ocupa su sitio.
export function Picture({ src, run }: { src: string; run?: number }) {
  const [lost, lose] = useState(false);
  return lost ? null : (
    <span className="mg-face">
      <img src={src} alt="" draggable={false} onError={() => lose(true)} />
      {!!run && <Run of={run} />}
    </span>
  );
}

export function GuideRow({
  r,
  on,
  previousPart,
  partLabel,
  here,
  held,
  ribbon,
  unfinished,
  system,
  onPoint,
  onAction,
  onChoose,
  point,
}: {
  r: Item;
  on: boolean;
  previousPart?: Item["part"];
  partLabel?: string;
  here: RefObject<HTMLButtonElement | null>;
  held: boolean;
  ribbon: boolean;
  unfinished: boolean;
  system: string;
  onPoint: () => void;
  onAction: () => void;
  onChoose: () => void;
  point: () => void;
}) {
  const Icon = icons[r.id];
  return (
    <React.Fragment key={(r.foot ? "foot" : r.part || "") + r.id}>
      {r.lead && <h3 className="lead">{r.lead}</h3>}
      {r.part && !r.foot && r.part !== previousPart && (
        <h3 className={r.part}>{partLabel}</h3>
      )}
      <button
        ref={on ? here : undefined}
        type="button"
        tabIndex={-1}
        className={
          [
            on && "on",
            r.level !== undefined && "dial",
            (r.game || r.image) && "game",
            r.brief && "brief",
            held && "held",
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        aria-current={on || undefined}
        onPointerMove={(e) => {
          if (!pointed(e)) return;
          onPoint();
        }}
        onClick={(e) => {
          onAction();
          const bar = e.currentTarget.querySelector("i");
          if (!bar || !r.set) return onChoose();
          // En una barra cuenta dónde se toca.
          const b = bar.getBoundingClientRect();
          point();
          if (e.clientY >= b.top - 14)
            r.set(Math.round(((e.clientX - b.left) / b.width) * 20) * 5);
        }}
      >
        {r.game ? (
          <Face id={r.id} />
        ) : r.image ? (
          <Picture src={r.image} run={r.run} key={r.image} />
        ) : (
          ribbon && Icon && <Icon aria-hidden="true" />
        )}
        <span>
          {r.text}
          {r.game && (!r.brief || ribbon) && (
            <small>
              {unfinished && <em>A medias </em>}
              {[system, ago(r.game.at)].filter(Boolean).join(" · ")}
            </small>
          )}
        </span>
        {r.level !== undefined && (
          <i
            className={r.off ? "off" : undefined}
            style={{ "--v": r.level + "%" } as React.CSSProperties}
          />
        )}
        {r.value && <b>{r.value}</b>}
      </button>
    </React.Fragment>
  );
}
