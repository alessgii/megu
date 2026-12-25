import { chromium, type Browser, type LaunchOptions } from "playwright";

// Un mando enchufado de verdad al equipo no debe jugar las pruebas: aquí solo existen los simulados.
const unplugged = () => {
  navigator.getGamepads = () => [];
  for (const name of ["gamepadconnected", "gamepaddisconnected"])
    window.addEventListener(
      name,
      (e) => e.isTrusted && e.stopImmediatePropagation(),
      true,
    );
  // Cada prueba empieza de cero, sin recibir lo que guardó el navegador de otra.
  try {
    localStorage.setItem(
      "megu-navegador",
      localStorage.getItem("megu-navegador") || crypto.randomUUID(),
    );
  } catch {}
};
export async function launch(options?: LaunchOptions): Promise<Browser> {
  const b = await chromium.launch(options),
    open = b.newPage.bind(b);
  b.newPage = async (options) => {
    const p = await open(options);
    await p.addInitScript(unplugged);
    return p;
  };
  return b;
}
