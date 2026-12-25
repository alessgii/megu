// Antes de abrir Megu: un navegador que aún no la conoce recibe lo que guardó el último.
export {};
const mine = "megu-navegador",
  // Depende de la potencia de cada equipo: no viaja.
  own = new Set([mine, "arcade-light"]);
const kept = () =>
  Object.fromEntries(
    Object.entries({ ...localStorage })
      .filter(([k]) => /^(arcade-|megu-)/.test(k) && !own.has(k))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
let sent = "";
async function keep() {
  const id = localStorage.getItem(mine),
    data = kept(),
    text = JSON.stringify(data);
  if (!id || text === "{}" || text === sent) return;
  const r = await fetch("/navegador", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, data }),
  });
  if (r.ok) sent = text;
}
const quietly = () => void keep().catch(() => {});
try {
  if (!localStorage.getItem(mine)) {
    if (!Object.keys(kept()).length) {
      const r = await fetch("/navegador", {
        signal: AbortSignal.timeout(3000),
      });
      if (r.ok)
        for (const [k, v] of Object.entries(await r.json()))
          if (!own.has(k)) localStorage.setItem(k, String(v));
    }
    localStorage.setItem(mine, crypto.randomUUID());
  }
  setInterval(quietly, 15000);
  document.addEventListener("visibilitychange", quietly);
  // Antes de apagar el equipo se espera a que esté guardado.
  window.addEventListener("megu-keep", (e) =>
    (e as CustomEvent<Promise<void>[]>).detail.push(keep()),
  );
} catch {
  // Sin almacenamiento en el navegador, o sin respuesta, Megu se abre igual.
}
await import("./main");
