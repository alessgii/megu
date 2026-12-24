import React, { useState } from "react";

// Una portada recién añadida tarda en llegar: se vuelve a pedir varias veces.
export function Cover({ id, wide = false }: { id: number; wide?: boolean }) {
  const [retry, set] = useState(0),
    [waiting, wait] = useState(false);
  return (
    <img
      loading="lazy"
      onError={() => {
        wait(true);
        if (retry < 6)
          setTimeout(
            () => {
              set(retry + 1);
              wait(false);
            },
            2000 * (retry + 1),
          );
      }}
      src={
        waiting
          ? "/blank.svg"
          : "/art/" + id + (wide ? "wide" : "cover") + ".jpg?v=" + retry
      }
      alt=""
    />
  );
}
