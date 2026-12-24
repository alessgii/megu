import React from "react";
import { place, type Man } from "./position";

export function Men({
  men,
  flipped,
  dragging,
}: {
  men: Man[];
  flipped?: boolean;
  dragging?: string;
}) {
  return (
    <>
      {[...men]
        .sort((a, b) => a.id - b.id)
        .map((m) => {
          const [x, y] = place(m.at, flipped);
          return (
            <img
              key={m.id}
              className={m.at === dragging ? "man lifted" : "man"}
              src={"/chess/" + m.color + m.type + ".svg"}
              alt=""
              draggable={false}
              style={{ transform: `translate(${x * 100}%, ${y * 100}%)` }}
            />
          );
        })}
    </>
  );
}
