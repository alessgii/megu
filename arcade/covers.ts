// Las portadas en pantalla: la imagen guardada o, si no hay ninguna segura, una dibujada aquí
// con el título y el estilo de su consola.
import { titleOf, type Rom, type System } from "./sistemas-arcade";

// Proporción de una caja de cada consola, para las dibujadas.
export const boxes: Record<System, number> = {
  super: 1.4,
  advance: 1,
  neo: 0.71,
  ps1: 1,
  n64: 1.05,
};
export const ratioOf = (rom: Rom) =>
  rom.cover ? rom.cover.w / rom.cover.h : boxes[rom.system];
export const coverUrl = (rom: Rom) =>
  rom.cover
    ? `/caratulas/${rom.system}/${encodeURIComponent(rom.file)}?v=${rom.cover.v}`
    : undefined;

// Anchura media de una letra respecto a su altura, según la tipografía.
const wide: Record<System, number> = {
  super: 0.6,
  advance: 0.56,
  neo: 0.51,
  ps1: 0.62,
  n64: 0.6,
};
const tall: Record<System, number> = {
  super: 1,
  advance: 0.98,
  neo: 1.02,
  ps1: 1,
  n64: 1,
};
// Reparte el título en las líneas con las que sale más grande.
export function lay(
  title: string,
  ratio: number,
  letter: number,
  line: number,
) {
  const words = title.split(/\s+/),
    // El cuadro que queda libre, en centésimas del ancho de la portada.
    [w, h] = [86, (100 / ratio) * 0.66];
  let best = { size: 0, lines: [title] };
  for (let most = 3; most <= Math.max(3, title.length); most++) {
    const lines: string[] = [];
    for (const word of words) {
      const last = lines.length - 1;
      if (lines[last] && (lines[last] + " " + word).length <= most)
        lines[last] += " " + word;
      else lines.push(word);
    }
    const size = Math.min(
      w / (Math.max(...lines.map((l) => l.length)) * letter),
      h / (lines.length * line),
      34,
    );
    if (size > best.size) best = { size, lines };
  }
  return best;
}
const seedOf = (s: string) => {
  const n = [...s].reduce(
    (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619),
    2166136261,
  );
  return (n ^ (n >>> 15)) >>> 5;
};

// El fondo cambia con el título: dos juegos sin portada no se confunden.
const paint: Record<System, (n: number) => string> = {
  // Los rayos de un cartel de lucha.
  neo(n) {
    const [a, b] = [
        ["#b3202f", "#6d0f1c"],
        ["#1f4fa8", "#0f2a63"],
        ["#c77a12", "#7a3f06"],
        ["#5b2a93", "#30124f"],
        ["#0e7d63", "#06443a"],
      ][n % 5],
      x = 20 + (n % 60);
    let rays = "";
    for (let i = 0; i < 9; i++) {
      const t = ((i * 40 + (n % 40)) * Math.PI) / 180,
        u = t + 0.3;
      rays += `<path d="M${x} 96L${x + Math.cos(t) * 220} ${96 + Math.sin(t) * 220}L${x + Math.cos(u) * 220} ${96 + Math.sin(u) * 220}Z"/>`;
    }
    return `<rect width="100" height="141" fill="${b}"/><g fill="${a}">${rays}</g><path d="M0 141V118L100 98V141Z" fill="#0b090f"/><path d="M0 118L100 98V101L0 121Z" fill="#f5c542"/>`;
  },
  // Cartón de los noventa: un color liso y figuras sueltas.
  super(n) {
    const colors = ["#ea4a5c", "#f3b32e", "#3fae6a", "#4c7fe0"],
      [back, dark] = [
        ["#7a66d6", "#4a3aa0"],
        ["#3d7fd9", "#20509a"],
        ["#d9527a", "#99294f"],
        ["#2f9e87", "#17685a"],
      ][n % 4];
    let bits = "";
    for (let i = 0; i < 7; i++) {
      const x = (n * (i + 3) * 17) % 100,
        y = (n * (i + 5) * 11) % 62,
        c = colors[(n + i) % 4];
      bits += [
        `<circle cx="${x}" cy="${y}" r="${5 + (i % 3) * 2}" fill="${c}"/>`,
        `<path d="M${x} ${y}l4-5 4 5 4-5 4 5" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/>`,
        `<path d="M${x} ${y}l7 11h-14Z" fill="${c}"/>`,
      ][(n + i) % 3];
    }
    return `<rect width="100" height="71.4" fill="${back}"/><g opacity=".75">${bits}</g><path d="M0 62.400h100v9H0Z" fill="${dark}"/>${colors.map((c, i) => `<path d="M${i * 25} 60.400h25v2h-25Z" fill="${c}"/>`).join("")}`;
  },
  // Los primeros polígonos: una cordillera de triángulos.
  ps1(n) {
    const [sky, a, b] = [
      ["#2a2f63", "#5d6bc0", "#8f9ce6"],
      ["#4a2548", "#a5527f", "#e08aa8"],
      ["#123c45", "#2b8180", "#79d0b8"],
      ["#4b2f22", "#b3663c", "#f0ae73"],
    ][n % 4];
    let land = "";
    for (let i = 0; i < 6; i++) {
      const x = i * 20 - 4,
        y = 34 + ((n >>> i) % 26);
      land += `<path d="M${x} ${y}L${x - 18} 100H${x + 6}Z" fill="${a}"/><path d="M${x} ${y}L${x + 6} 100H${x + 24}Z" fill="${i % 2 ? b : sky}"/>`;
    }
    return `<rect width="100" height="100" fill="${sky}"/><circle cx="${20 + (n % 60)}" cy="26" r="13" fill="${b}"/>${land}`;
  },
  // Colinas redondas bajo un cielo de color, con estrellas.
  n64(n) {
    const [sky, far, near] = [
      ["#4fa8ee", "#3fae6a", "#23824b"],
      ["#f28a3c", "#d9484d", "#9c2a3c"],
      ["#7a66d6", "#4a59c9", "#2b3590"],
      ["#22b3b0", "#2f7fd0", "#1c4f97"],
    ][n % 4];
    let stars = "";
    for (let i = 0; i < 6; i++) {
      const x = (n * (i + 3) * 17) % 100,
        y = (n * (i + 2) * 7) % 34,
        k = 1.6 + ((n >>> i) % 3) * 0.7;
      stars += `<path transform="translate(${x} ${y}) scale(${k})" d="M0-2 .6-.7 2-.6.9.3 1.200 1.700 0 1-1.200 1.700-.9.3-2-.6-.6-.7Z" fill="#ffd23f"/>`;
    }
    const a = 14 + (n % 30);
    return `<rect width="100" height="96" fill="${sky}"/>${stars}<g transform="translate(0 20)"><circle cx="${a}" cy="78" r="34" fill="${far}"/><circle cx="${a + 58}" cy="84" r="42" fill="${far}"/><circle cx="${a + 26}" cy="98" r="42" fill="${near}"/><circle cx="${a - 22}" cy="92" r="28" fill="${near}"/><circle cx="${a + 82}" cy="98" r="36" fill="${near}"/></g>`;
  },
  // Gel de color con burbujas.
  advance(n) {
    const [a, b] = [
      ["#5fe0dc", "#0b6f82"],
      ["#ffb08f", "#c9472f"],
      ["#b9a4ff", "#4c35a8"],
      ["#9be37d", "#1f7a4a"],
      ["#ffd76a", "#c0701a"],
    ][n % 5];
    let gel = "";
    for (let i = 0; i < 6; i++)
      gel += `<circle cx="${(n * (i + 2) * 13) % 100}" cy="${(n * (i + 7) * 19) % 100}" r="${7 + ((n >>> i) % 15)}" fill="#fff" fill-opacity=".14" stroke="#fff" stroke-opacity=".35" stroke-width=".7"/>`;
    return `<defs><linearGradient id="gel${n}" x2=".4" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100" height="100" fill="url(#gel${n})"/>${gel}<path d="M0 0H100V16Q50 28 0 20Z" fill="#fff" fill-opacity=".24"/>`;
  },
};

export function drawn(rom: Rom) {
  const { system } = rom,
    title = titleOf(rom),
    // El subtítulo va aparte y más pequeño, como en las cajas de verdad.
    [main, ...more] = title.split(" - "),
    { size, lines } = lay(
      main,
      boxes[system] * (more.length ? 1.35 : 1),
      wide[system],
      tall[system],
    ),
    e = document.createElement("div");
  e.className = "ma-face " + system;
  e.innerHTML = `<svg viewBox="0 0 100 ${100 / boxes[system]}" aria-hidden="true">${paint[system](seedOf(title))}</svg><b style="font-size:${size.toFixed(2)}cqw"></b><small></small>`;
  e.querySelector("b")!.append(
    ...lines.flatMap((l, i) => (i ? [document.createElement("br"), l] : [l])),
  );
  if (more.length) {
    const small = lay(more.join(" "), boxes[system] * 3, wide[system], 1),
      sub = document.createElement("i");
    sub.style.fontSize = Math.min(small.size, size * 0.62).toFixed(2) + "cqw";
    sub.append(
      ...small.lines.flatMap((l, i) =>
        i ? [document.createElement("br"), l] : [l],
      ),
    );
    e.querySelector("b")!.append(sub);
  }
  e.querySelector("small")!.textContent = rom.year ? String(rom.year) : "";
  return e;
}
// La imagen aparece cuando está lista; hasta entonces, y si falla, se ve la dibujada.
export function face(rom: Rom): HTMLElement {
  const url = coverUrl(rom);
  if (!url) return drawn(rom);
  const e = document.createElement("div");
  e.className = "ma-face picture";
  const image = new Image();
  image.alt = "";
  image.draggable = false;
  image.src = url;
  image.decode().then(
    () => e.replaceChildren(image),
    () => e.replaceWith(drawn(rom)),
  );
  return e;
}
