// El decorado de cada consola: lo que hay detrás del aparato y cómo suena al llegar a ella.
// Son dibujos quietos: la tarjeta gráfica solo los mueve y los funde al cambiar.
//
// Nada con bordes pasa por detrás de la cabecera ni del título y los botones: las figuras van entre
// los 155 y los 770 de alto. Lo que cuelga del techo entre el logo y la hora lleva la clase
// «ma-top», y lo que hay abajo entre el título y los botones, «ma-low»: cuando la pantalla es menos
// ancha esos huecos se cierran, y stand.css baja lo primero y quita lo segundo.
const W = 1920,
  H = 1080;
const svg = (inside: string) =>
  `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${inside}</svg>`;
const times = (n: number, f: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => f(i)).join("");
const from = (rows: string[], f: (c: string, x: number, y: number) => string) =>
  rows
    .flatMap((r, y) => [...r].map((c, x) => (c === "." ? "" : f(c, x, y))))
    .join("");

// Megu Boy: dentro del pozo, con piezas a medio caer.
const well = () => {
  const S = 80,
    tone: Record<string, [string, string, string]> = {
      a: ["#5a4fb8", "#8479e0", "#3a3188"],
      b: ["#463c9c", "#6d62cc", "#2c2470"],
      c: ["#352d7c", "#5249ad", "#211a55"],
    };
  // Unas caen a los lados; las otras ya están abajo, entre el título y el botón.
  const falling = [
      "........................",
      ".a...................bbb",
      ".aa.....................",
      "..a.....................",
      "........................",
      "........................",
      ".c......................",
      ".c......................",
      ".cc.....................",
      "........................",
      "........................",
      "........................",
    ],
    floor = ["ccbaacbbaacccbbaaabbcaaa"],
    heap = ["........a...............", ".......aa..bb...........", ""];
  const pieces = (rows: string[]) =>
    from(rows, (c, x, y) => {
      const [face, lit, dark] = tone[c],
        X = x * S,
        Y = H - (rows.length - y) * S;
      return `<path d="M${X} ${Y}h${S}v${S}h-${S}Z" fill="${dark}"/><path d="M${X} ${Y}h${S}l-10 10h-60v60l-10 10Z" fill="${lit}"/><path d="M${X + 10} ${Y + 10}h60v60h-60Z" fill="${face}"/>`;
    });
  return svg(
    `<defs><linearGradient id="skA" x2="0" y2="1"><stop stop-color="#16113a"/><stop offset="1" stop-color="#3b3290"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#skA)"/>` +
      `<g stroke="#8d82ff" stroke-opacity=".09" stroke-width="2">${times(24, (i) => `<path d="M${i * S} 0V${H}"/>`)}${times(14, (i) => `<path d="M0 ${H - i * S}H${W}"/>`)}</g>` +
      pieces(falling) +
      // El suelo baja un poco: así no toca el récord ni los botones.
      `<g transform="translate(0 16)">${pieces(floor)}<g class="ma-low">${pieces(heap)}</g></g>`,
  );
};

// Megu Fono: toda la pared es su pantalla, con la serpiente a tamaño gigante.
const crystal = () => {
  const S = 60;
  const maze = [
    "................................",
    ".ssssss................ssssss...",
    ".s....s................s..f.s...",
    ".s.ssss................s....h...",
    ".s.s...................s........",
    ".s.s...................s........",
    ".s.ssssss..............sss......",
    ".s......s................s......",
    ".ssssssss................s......",
    "........s................s......",
    "........ssssssssssssssssss......",
    "................................",
  ];
  return svg(
    `<defs><radialGradient id="fkA" cx=".5" cy=".42" r=".8"><stop stop-color="#bcd47c"/><stop offset="1" stop-color="#8ba552"/></radialGradient><pattern id="fkB" width="${S}" height="${S}" patternUnits="userSpaceOnUse"><path d="M${S} 0V${S}H0" fill="none" stroke="#5f7a33" stroke-opacity=".16" stroke-width="3"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#fkA)"/>` +
      // La sombra que deja el cristal líquido sobre su fondo.
      ["#6f8b3f", "#2d3f18"]
        .map(
          (ink, i) =>
            `<g class="ma-maze" fill="${ink}" fill-opacity="${i ? 0.86 : 0.45}" transform="translate(${i ? 0 : 9} ${i ? 0 : 11})">${from(
              maze,
              (c, x, y) => {
                const X = x * S,
                  Y = y * S + 90;
                return c === "f"
                  ? `<path d="M${X + 20} ${Y}h20v20h20v20h-20v20h-20v-20h-20v-20h20Z"/>`
                  : `<rect x="${X + 2}" y="${Y + 2}" width="${S - 4}" height="${S - 4}"/>`;
              },
            )}</g>`,
        )
        .join("") +
      `<rect width="${W}" height="${H}" fill="url(#fkB)"/>`,
  );
};

// Megu PC: el fondo de escritorio, con su mosaico y su barra de tareas.
const desktop = () => {
  const tile = [
    "a...a...",
    ".a.a.b..",
    "..a.b.b.",
    ".a.b...b",
    "a.b.a.b.",
    ".b.a.b.a",
    "b.a.b.a.",
    ".b...a..",
  ];
  const icon = (x: number, y: number, name: string, d: string) =>
    `<g transform="translate(${x} ${y})">${d}<text x="36" y="104" text-anchor="middle" font-size="22" fill="#fff" font-family="VT323,monospace">${name}</text></g>`;
  return svg(
    `<defs><pattern id="dkA" width="64" height="64" patternUnits="userSpaceOnUse"><rect width="64" height="64" fill="#0f7f80"/>${from(
      tile,
      (c, x, y) =>
        `<rect x="${x * 8}" y="${y * 8}" width="8" height="8" fill="${c === "a" ? "#127273" : "#1a8f8f"}"/>`,
    )}</pattern></defs><rect width="${W}" height="${H}" fill="url(#dkA)"/>` +
      `<g class="ma-edge">${
        icon(
          96,
          190,
          "Mi PC",
          '<path d="M6 8h60v44H6Z" fill="#d8d3c4"/><path d="M12 14h48v32H12Z" fill="#14207e"/><path d="M24 52h24v8H24ZM10 60h52v12H10Z" fill="#c4bfae"/>',
        ) +
        icon(
          96,
          340,
          "Papelera",
          '<path d="M16 18h40l-6 54H22Z" fill="#d8dee0"/><path d="M12 10h48v8H12ZM28 4h16v6H28Z" fill="#aeb8bb"/><path d="M26 26l3 38M36 26v38M46 26l-3 38" stroke="#7f8b8e" stroke-width="4"/>',
        ) +
        icon(
          96,
          490,
          "Récords",
          '<path d="M14 4h34l12 12v56H14Z" fill="#fff"/><path d="M22 24h30M22 36h30M22 48h20" stroke="#14207e" stroke-width="4"/>',
        )
      }</g>` +
      // Una ventana de detrás, a medio tapar.
      `<g transform="translate(1345 160) scale(.75)"><path d="M0 0h400v200H0Z" fill="#c4c4c4"/><path d="M0 200V0h400l-4 4H4v192Z" fill="#fff"/><path d="M400 0v200H0l4-4h392V4Z" fill="#6f6f6f"/><path d="M8 8h384v34H8Z" fill="#7a7a7a"/><text x="18" y="34" font-size="28" fill="#d8d8d8" font-family="VT323,monospace">MEGU.TXT</text><path d="M8 50h384v142H8Z" fill="#fff"/><g fill="#222" font-size="28" font-family="VT323,monospace"><text x="20" y="84">La primera casilla</text><text x="20" y="114">siempre es segura.</text><text x="20" y="150">Las demás...</text></g></g>` +
      `<path d="M0 ${H - 40}h${W}v40H0Z" fill="#c4c4c4"/><path d="M0 ${H - 40}h${W}v4H0Z" fill="#fff"/>`,
  );
};

// Megu Mate: un tablero que se pierde hacia el fondo, bajo la lámpara del club.
const club = () => {
  const horizon = 560,
    floor = H - horizon;
  // Filas cada vez más juntas, como se ven a lo lejos.
  const row = (i: number) => horizon + floor / (1 + i * 0.62),
    column = (i: number, y: number) =>
      W / 2 + i * 300 * ((y - horizon + 40) / (floor + 40)) * 1.25;
  let board = "";
  for (let r = 0; r < 14; r++)
    for (let c = -9; c < 9; c++) {
      if ((r + c) % 2 === 0) continue;
      const a = row(r),
        b = row(r + 1);
      board += `<path d="M${column(c, a).toFixed(1)} ${a.toFixed(1)}L${column(c + 1, a).toFixed(1)} ${a.toFixed(1)}L${column(c + 1, b).toFixed(1)} ${b.toFixed(1)}L${column(c, b).toFixed(1)} ${b.toFixed(1)}Z"/>`;
    }
  return svg(
    `<defs><linearGradient id="clA" x2="0" y2="1"><stop stop-color="#0b1f17"/><stop offset="1" stop-color="#17392b"/></linearGradient><linearGradient id="clB" x2="0" y2="1"><stop stop-color="#0a1710"/><stop offset=".25" stop-color="#5b3018"/><stop offset="1" stop-color="#8a4c28"/></linearGradient><radialGradient id="clC" cx=".5" cy=".4" r=".62"><stop stop-color="#ffd890" stop-opacity=".5"/><stop offset=".5" stop-color="#ffc466" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></radialGradient><linearGradient id="clD" x2="0" y2="1"><stop stop-color="#1c0c05" stop-opacity="0"/><stop offset=".5" stop-color="#1c0c05"/></linearGradient></defs>` +
      `<rect width="${W}" height="${horizon}" fill="url(#clA)"/><g fill="none" stroke="#c99b4a" stroke-opacity=".28" stroke-width="3">${times(5, (i) => `<rect x="${60 + i * 372}" y="165" width="312" height="285"/><rect x="${74 + i * 372}" y="179" width="284" height="257"/>`)}</g><rect y="${horizon - 58}" width="${W}" height="58" fill="#3a1c0c"/><rect y="${horizon - 58}" width="${W}" height="5" fill="#a86b35"/>` +
      `<rect y="${horizon}" width="${W}" height="${floor}" fill="url(#clB)"/><g fill="#1f0d05" fill-opacity=".72">${board}</g><rect y="700" width="${W}" height="380" fill="url(#clD)"/><rect width="${W}" height="${H}" fill="url(#clC)"/>`,
  );
};

// Megu Super: el cuarto de alguien en 1992.
const room = () => {
  const colors = ["#ea4a5c", "#f3b32e", "#3fae6a", "#4c7fe0"];
  const shape = (i: number, x: number, y: number, turn: number) => {
    const c = colors[i % 4];
    return `<g transform="translate(${x} ${y}) rotate(${turn})">${
      [
        `<path d="M-60 0l24-26 24 26 24-26 24 26 24-26" fill="none" stroke="${c}" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"/>`,
        `<circle r="34" fill="${c}"/><circle r="34" cx="9" cy="9" fill="none" stroke="#2d2550" stroke-width="5"/>`,
        `<path d="M0-38l40 68h-80Z" fill="${c}"/><path d="M12-26l40 68h-80Z" fill="none" stroke="#2d2550" stroke-width="5"/>`,
        `<path d="M-54 0q18-34 36 0t36 0 36 0" fill="none" stroke="${c}" stroke-width="13" stroke-linecap="round"/>`,
      ][(i * 7 + (i >> 2)) % 4]
    }</g>`;
  };
  const spots = [
      [120, 245, -12],
      [340, 225, 20],
      [220, 430, 8],
      [500, 370, -24],
      [90, 610, 16],
      [580, 580, 0],
      [1800, 235, 14],
      [1590, 220, -18],
      [1710, 415, 30],
      [1430, 330, 10],
      [1830, 600, -8],
      [1340, 580, 22],
    ],
    high = [
      [660, 120, -6],
      [1200, 115, 12],
    ];
  const some = (list: number[][], first = 0) =>
    list.map(([x, y, t], i) => shape(first + i, x, y, t)).join("");
  return svg(
    `<defs><linearGradient id="roA" x2="0" y2="1"><stop stop-color="#d3cdea"/><stop offset="1" stop-color="#eee9f6"/></linearGradient><linearGradient id="roB" x2="0" y2="1"><stop stop-color="#7a68cf"/><stop offset=".45" stop-color="#5a47ad"/><stop offset="1" stop-color="#503e9f"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#roA)"/><g opacity=".62">${some(spots)}<g class="ma-top">${some(high, spots.length)}</g></g>` +
      // Las cuatro franjas de siempre, en la cenefa: la alfombra queda lisa para el título.
      colors
        .map(
          (c, i) =>
            `<path d="M0 ${702 + i * 11}H${W}v11H0Z" fill="${c}" fill-opacity=".8"/>`,
        )
        .join("") +
      `<path d="M0 746h${W}v24H0Z" fill="#fff"/><path d="M0 766h${W}v6H0Z" fill="#b6aed4"/><path d="M0 770h${W}v310H0Z" fill="url(#roB)"/>`,
  );
};

// Megu Advance: el interior de una carcasa translúcida, a contraluz.
const shell = () => {
  const trace = (d: string) => `<path d="${d}"/>`,
    dot = ([x, y]: number[]) => `<circle cx="${x}" cy="${y}" r="17"/>`;
  return svg(
    `<defs><linearGradient id="adA" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="#ffffff"/><stop offset=".5" stop-color="#d3f5f1"/><stop offset="1" stop-color="#8fdcdc"/></linearGradient><linearGradient id="adB" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#adA)"/>` +
      // Las pistas del circuito, que se adivinan detrás del plástico.
      `<g fill="none" stroke="#1c98a6" stroke-opacity=".34" stroke-width="9" stroke-linecap="round" stroke-linejoin="round">${[
        "M-20 240H190l70 70V520l60 60",
        "M-20 290H160l60 60V560l50 50V690",
        "M-20 340H130l50 50V640",
        "M1940 200H1720l-80 80V430l-60 60",
        "M1940 250H1750l-70 70V470l-90 90V700",
        "M1940 300H1780l-60 60V620l50 50V715",
      ]
        .map(trace)
        .join(
          "",
        )}<g class="ma-top">${["M560-220V60l60 60H820", "M620-220V30l50 50H860", "M1270-220V70l-70 70H1080"].map(trace).join("")}</g></g><g fill="#1c98a6" fill-opacity=".34">${[
        [320, 580],
        [270, 690],
        [180, 640],
        [1580, 490],
        [1590, 700],
        [1770, 715],
      ]
        .map(dot)
        .join("")}<g class="ma-top">${[
        [820, 120],
        [860, 80],
        [1080, 140],
      ]
        .map(dot)
        .join("")}</g></g>` +
      // Los reflejos largos del plástico pulido.
      `<path d="M0 0H${W}V150Q${W / 2} 60 0 210Z" fill="url(#adB)"/><path d="M-40 720Q${W / 2} 560 ${W + 40} 690V722Q${W / 2} 610-40 768Z" fill="#fff" fill-opacity=".5"/>`,
  );
};

// Megu Neo: un salón recreativo de noche.
const hall = () => {
  const horizon = 690,
    // Bajan deprisa hacia los lados: así pasan por debajo del logo y de la hora.
    red = "M-20 338L640 60H1280L1940 338",
    gold = "M-20 392L660 112H1260L1940 392";
  const far = (x: number, w: number, glow: string) =>
    `<path d="M${x} 330h${w}v360h-${w}Z" fill="#0b090f"/><path d="M${x + 8} 340h${w - 16}v44h-${w - 16}Z" fill="${glow}" fill-opacity=".62"/><path d="M${x + 20} 408h${w - 40}v112h-${w - 40}Z" fill="${glow}" fill-opacity=".32"/><path d="M${x + 4} 556h${w - 8}l10 28h-${w + 12}Z" fill="#1c1822"/>`;
  const bits = [
    ["#f5c542", "M0 0l34-20 8 36Z"],
    ["#e23b4c", "M0 0q30-34 60 0t60 0"],
    ["#38b7d8", "M0 0a22 14 0 1 0 1 0Z"],
    ["#b04ce0", "M0 0l30 8-24 18Z"],
  ];
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return svg(
    `<defs><linearGradient id="haA" x2="0" y2="1"><stop stop-color="#08060b"/><stop offset="1" stop-color="#2a0a12"/></linearGradient><linearGradient id="haB" x2="0" y2="1"><stop stop-color="#1a0a12"/><stop offset="1" stop-color="#0a0710"/></linearGradient><radialGradient id="haC" cx=".5" cy=".5" r=".5"><stop stop-color="#ff2f45" stop-opacity=".5"/><stop offset="1" stop-color="#ff2f45" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${horizon}" fill="url(#haA)"/>` +
      // Tubos de neón a lo largo del techo.
      `<g class="ma-top" fill="none" stroke-linecap="round"><g stroke="#ff2f45"><path d="${red}" stroke-opacity=".22" stroke-width="34"/><path d="${red}" stroke-width="7"/></g><g stroke="#f5c542"><path d="${gold}" stroke-opacity=".16" stroke-width="26"/><path d="${gold}" stroke-width="5"/></g></g>` +
      far(40, 190, "#38b7d8") +
      far(250, 176, "#e23b4c") +
      far(446, 160, "#f5c542") +
      far(1314, 160, "#b04ce0") +
      far(1494, 176, "#3fae6a") +
      far(1690, 190, "#e23b4c") +
      `<rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#haB)"/>` +
      // La moqueta de los salones, con sus garabatos al fondo: donde va el título está lisa.
      `<g class="ma-low">${times(46, (i) => {
        const y = horizon + 12 + (i / 46) * 62,
          k = 0.35 + ((y - horizon) / (H - horizon)) * 1.1,
          [c, d] = bits[i % 4];
        return `<path transform="translate(${(random() * W).toFixed()} ${y.toFixed()}) scale(${k.toFixed(2)} ${(k * 0.55).toFixed(2)}) rotate(${(random() * 360).toFixed()})" d="${d}" ${i % 4 === 1 ? `fill="none" stroke="${c}" stroke-width="7"` : `fill="${c}"`} opacity="${(0.12 + k * 0.17).toFixed(2)}"/>`;
      })}</g>` +
      `<ellipse cx="960" cy="${horizon + 60}" rx="1000" ry="260" fill="url(#haC)"/>`,
  );
};

// Megu Station: un mundo de los primeros polígonos, al caer la tarde.
const lands = () => {
  let seed = 23;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tri = (fill: string, ...p: number[]) =>
    `<path d="M${p.map((n) => n.toFixed()).join(" ")}Z" fill="${fill}" stroke="${fill}" stroke-width="1"/>`;
  // Cada pico, con su cara a la luz y la otra en sombra. En el centro son bajos: ahí va el juego.
  const range = (n: number, base: number, high: number, tones: string[]) =>
    times(n, (i) => {
      const w = W / (n - 2),
        x = (i - 0.5) * w,
        far = Math.abs(x - W / 2) / (W / 2),
        y = base - high * (0.3 + far * 0.7) * (0.65 + random() * 0.35),
        fold = x + (random() - 0.5) * w * 0.5,
        half = base - (base - y) * 0.42;
      return (
        tri(tones[0], x, y, x - w, base, fold, base) +
        tri(tones[1], x, y, fold, base, x + w, base) +
        tri(tones[2], x, y, fold, half, x + w * 0.44, half + 20)
      );
    });
  const solid = (x: number, y: number, k: number, inside: string) =>
    `<g transform="translate(${x} ${y}) scale(${k})">${inside}</g>`;
  // Un cono, un cubo, una bola y una estrella, con las caras contadas.
  const cone =
      tri("#7fe0c3", 0, -70, -58, 44, 6, 62) +
      tri("#3f9f8b", 0, -70, 6, 62, 60, 36),
    cube =
      tri("#f6a9c4", -8, -66, -66, -34, -4, 0, 56, -36) +
      tri("#d9688f", -66, -34, -4, 0, -4, 70, -62, 32) +
      tri("#9a3f68", -4, 0, 56, -36, 52, 32, -4, 70),
    ball =
      tri("#ffd0a8", -26, -60, 28, -62, 8, -18, -44, -14) +
      tri("#f59a76", -44, -14, 8, -18, 18, 34, -30, 48) +
      tri("#f59a76", -26, -60, -44, -14, -64, 2, -56, -32) +
      tri("#d8705c", -44, -14, -64, 2, -52, 34, -30, 48) +
      tri("#d8705c", 28, -62, 8, -18, 62, -4, 58, -34) +
      tri("#a94a52", 8, -18, 18, 34, 48, 40, 62, -4) +
      tri("#8a3a4c", -30, 48, 18, 34, 48, 40, 16, 64),
    gem =
      tri("#b5c4ff", 0, -74, -48, -6, 6, 8) +
      tri("#7f93ea", 0, -74, 6, 8, 48, -10) +
      tri("#5a6cc6", 0, 74, -48, -6, 6, 8) +
      tri("#3d4a96", 0, 74, 6, 8, 48, -10);
  return svg(
    `<defs><linearGradient id="laA" x2="0" y2="1"><stop stop-color="#10163a"/><stop offset=".5" stop-color="#4d4a8f"/><stop offset=".82" stop-color="#c8788f"/><stop offset="1" stop-color="#ffbe8d"/></linearGradient><linearGradient id="laB" x2="0" y2="1"><stop stop-color="#2b3a6b"/><stop offset=".3" stop-color="#1a2450"/><stop offset="1" stop-color="#0d1330"/></linearGradient></defs><rect width="${W}" height="720" fill="url(#laA)"/>` +
      `<path d="M880 430h160l94 94v110H786V524Z" fill="#ffd9a6" fill-opacity=".85"/>` +
      range(13, 722, 330, ["#8a6aa6", "#5b4a8c", "#a884b4"]) +
      range(9, 736, 250, ["#4b5596", "#2c3570", "#6472b4"]) +
      `<rect y="722" width="${W}" height="${H - 722}" fill="url(#laB)"/>` +
      solid(190, 300, 1.05, cone) +
      solid(420, 218, 0.62, ball) +
      solid(1500, 226, 0.66, gem) +
      solid(1735, 318, 1, cube),
  );
};

// Megu 64: un mundo redondo a pleno día, con islas en el aire y monedas.
const hills = () => {
  const cloud = (x: number, y: number, k: number, o: number) =>
    `<g transform="translate(${x} ${y}) scale(${k})" opacity="${o}"><path d="M-90 24a34 34 0 0 1 14-65 52 52 0 0 1 96-16 42 42 0 0 1 62 30 28 28 0 0 1 4 51Z" fill="#fff"/><path d="M-90 24a34 34 0 0 1-22-22q90 16 206-6a28 28 0 0 1-8 28Z" fill="#bfe0ff"/></g>`;
  // Hierba redonda por arriba y roca por debajo.
  const island = (x: number, y: number, k: number, top: string) =>
    `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-120 6Q-96 74-34 96-6 146 22 100 92 78 120 6Z" fill="#a8693f"/><path d="M-34 96Q-6 146 22 100 92 78 120 6H30Q24 66-34 96Z" fill="#7f4a2c"/><ellipse cy="4" rx="122" ry="30" fill="#2f8f4c"/><ellipse cy="-4" rx="122" ry="28" fill="#5cc86a"/><ellipse cx="-26" cy="-11" rx="66" ry="12" fill="#8be07f"/>${top}</g>`;
  const tree = `<path d="M-8-8v-44h16v44Z" fill="#8a5432"/><circle cy="-76" r="42" fill="#2f9e58"/><circle cx="-11" cy="-87" r="22" fill="#62c873"/>`,
    star = `<path d="M0-104 15-73 49-69 24-46 31-12 0-29-31-12-24-46-49-69-15-73Z" fill="#ffd23f" stroke="#d9961a" stroke-width="5" stroke-linejoin="round"/><g fill="#5c3a08"><ellipse cx="-9" cy="-56" rx="4" ry="9"/><ellipse cx="9" cy="-56" rx="4" ry="9"/></g>`;
  const coin = (x: number, y: number) =>
    `<ellipse cx="${x}" cy="${y}" rx="17" ry="23" fill="#d9961a"/><ellipse cx="${x - 3}" cy="${y}" rx="15" ry="21" fill="#ffd84f"/><rect x="${x - 7}" y="${y - 11}" width="7" height="22" rx="3" fill="#d9961a"/>`;
  const hill = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    a: string,
    b: string,
  ) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${a}"/><path d="M${x - rx * 0.62} ${y - ry * 0.66}Q${x - rx * 0.2} ${y - ry * 1.02} ${x + rx * 0.2} ${y - ry * 0.9}Q${x - rx * 0.24} ${y - ry * 0.86} ${x - rx * 0.62} ${y - ry * 0.66}Z" fill="${b}"/>`;
  return svg(
    `<defs><linearGradient id="hiA" x2="0" y2="1"><stop stop-color="#1f63c4"/><stop offset=".45" stop-color="#4aa3ec"/><stop offset=".72" stop-color="#a9dcff"/></linearGradient><linearGradient id="hiB" x2="0" y2="1"><stop stop-color="#2f8f58"/><stop offset=".35" stop-color="#1c5f4c"/><stop offset="1" stop-color="#123a48"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#hiA)"/>` +
      cloud(600, 250, 0.8, 0.7) +
      cloud(1330, 214, 0.95, 0.75) +
      cloud(1040, 330, 0.55, 0.5) +
      hill(250, 800, 420, 260, "#58b98c", "#7fd0a2") +
      hill(960, 850, 620, 230, "#6cc79a", "#8ddab0") +
      hill(1690, 800, 430, 290, "#58b98c", "#7fd0a2") +
      hill(-20, 880, 430, 260, "#3fa564", "#62c07c") +
      hill(1960, 880, 450, 270, "#3fa564", "#62c07c") +
      `<path d="M0 760Q480 690 960 716T1920 750V${H}H0Z" fill="url(#hiB)"/>` +
      island(210, 400, 1, tree) +
      island(1712, 392, 1.05, star) +
      coin(128, 208) +
      coin(210, 190) +
      coin(292, 208),
  );
};

export const backdrops: Record<string, () => string> = {
  tetris: well,
  snake: crystal,
  buscaminas: desktop,
  ajedrez: club,
  super: room,
  advance: shell,
  neo: hall,
  ps1: lands,
  n64: hills,
};

// ---------- Sonido ----------
// Frecuencia, comienzo y duración en segundos, y a qué frecuencia acaba.
type Note = [from: number, start: number, length: number, to?: number];
type Voice = { wave: OscillatorType; level: number; notes: Note[] };
type Voices = {
  // Al llegar a la consola, al pasar de juego y al elegirlo.
  arrive: Voice[];
  step: Voice[];
  go: Voice[];
};
const one = (wave: OscillatorType, level: number, ...notes: Note[]): Voice => ({
  wave,
  level,
  notes,
});
export const voices: Record<string, Voices> = {
  // Dos canales cuadrados, como la portátil.
  tetris: {
    arrive: [
      one(
        "square",
        0.035,
        [523, 0, 0.07],
        [784, 0.07, 0.07],
        [1047, 0.14, 0.16],
      ),
      one("triangle", 0.09, [131, 0, 0.12], [196, 0.14, 0.18]),
    ],
    step: [one("square", 0.03, [660, 0, 0.04], [880, 0.04, 0.05])],
    go: [
      one(
        "square",
        0.04,
        [784, 0, 0.06],
        [1047, 0.06, 0.06],
        [1568, 0.12, 0.24],
      ),
    ],
  },
  // Pitidos de teclado de móvil, de un solo tono.
  snake: {
    arrive: [
      one(
        "square",
        0.032,
        [1319, 0, 0.055],
        [1319, 0.1, 0.055],
        [1760, 0.2, 0.09],
      ),
    ],
    step: [one("square", 0.026, [1480, 0, 0.045])],
    go: [
      one(
        "square",
        0.034,
        [1175, 0, 0.05],
        [1480, 0.07, 0.05],
        [1976, 0.14, 0.12],
      ),
    ],
  },
  // El disco que arranca y el altavoz de la caja.
  buscaminas: {
    arrive: [
      one("sawtooth", 0.018, [62, 0, 0.09], [58, 0.12, 0.05], [66, 0.19, 0.07]),
      one("square", 0.028, [880, 0.26, 0.09]),
    ],
    step: [one("triangle", 0.09, [1900, 0, 0.014, 700])],
    go: [
      one("triangle", 0.1, [1900, 0, 0.014, 700], [1500, 0.07, 0.014, 600]),
      one("sine", 0.06, [523, 0.12, 0.3], [659, 0.12, 0.3], [784, 0.12, 0.3]),
    ],
  },
  // Madera sobre madera.
  ajedrez: {
    arrive: [
      one("triangle", 0.2, [210, 0, 0.07, 120], [165, 0.13, 0.1, 90]),
      one("sine", 0.05, [294, 0.16, 0.6], [440, 0.16, 0.6]),
    ],
    step: [one("triangle", 0.18, [240, 0, 0.055, 130])],
    go: [
      one("triangle", 0.22, [230, 0, 0.07, 110]),
      one("sine", 0.06, [294, 0.06, 0.5], [370, 0.06, 0.5], [440, 0.06, 0.5]),
    ],
  },
  // Cuerdas y campana de cartucho de 16 bits.
  super: {
    arrive: [
      one("sawtooth", 0.014, [262, 0, 0.4], [330, 0, 0.4], [392, 0, 0.4]),
      one(
        "triangle",
        0.09,
        [1047, 0.1, 0.12],
        [1319, 0.2, 0.12],
        [1568, 0.3, 0.3],
      ),
    ],
    step: [one("triangle", 0.09, [988, 0, 0.05], [1319, 0.045, 0.09])],
    go: [
      one(
        "triangle",
        0.1,
        [784, 0, 0.08],
        [988, 0.07, 0.08],
        [1319, 0.14, 0.08],
        [1568, 0.21, 0.32],
      ),
    ],
  },
  // Limpio y con eco, de altavoz pequeño.
  advance: {
    arrive: [
      one("sine", 0.09, [740, 0, 0.12], [1109, 0.09, 0.14], [1480, 0.18, 0.4]),
      one("sine", 0.03, [1480, 0.36, 0.3], [1480, 0.54, 0.25]),
    ],
    step: [one("sine", 0.08, [1109, 0, 0.05, 1480])],
    go: [
      one("sine", 0.1, [1109, 0, 0.1], [1480, 0.08, 0.1], [2217, 0.16, 0.36]),
    ],
  },
  // Un acorde grave que se abre y unas campanas de cristal.
  ps1: {
    arrive: [
      one("sine", 0.12, [65, 0, 0.9], [98, 0.05, 0.85]),
      one("triangle", 0.04, [262, 0.1, 0.6], [392, 0.16, 0.6]),
      one("sine", 0.05, [1175, 0.24, 0.4], [1568, 0.34, 0.5]),
    ],
    step: [one("sine", 0.08, [784, 0, 0.05, 1175], [1568, 0.04, 0.08])],
    go: [
      one("sine", 0.13, [65, 0, 0.7, 98]),
      one(
        "sine",
        0.07,
        [784, 0, 0.12],
        [1175, 0.1, 0.12],
        [1568, 0.2, 0.12],
        [2349, 0.3, 0.45],
      ),
    ],
  },
  // Campanillas y un bajo redondo, a saltos.
  n64: {
    arrive: [
      one("sine", 0.12, [131, 0, 0.14], [196, 0.14, 0.14], [262, 0.28, 0.3]),
      one(
        "triangle",
        0.08,
        [659, 0, 0.1],
        [784, 0.1, 0.1],
        [1047, 0.2, 0.1],
        [1319, 0.3, 0.32],
      ),
    ],
    step: [one("triangle", 0.09, [587, 0, 0.05, 880], [1175, 0.05, 0.07])],
    go: [
      one("triangle", 0.16, [180, 0, 0.09, 90]),
      one(
        "triangle",
        0.09,
        [784, 0.1, 0.09],
        [1047, 0.18, 0.09],
        [1319, 0.26, 0.09],
        [1568, 0.34, 0.4],
      ),
    ],
  },
  // La moneda que cae y el bajo de la máquina.
  neo: {
    arrive: [
      one("sawtooth", 0.035, [73, 0, 0.34, 55]),
      one("square", 0.026, [988, 0.08, 0.06], [1319, 0.14, 0.3]),
    ],
    step: [
      one("square", 0.028, [196, 0, 0.05, 392]),
      one("triangle", 0.1, [110, 0, 0.08, 60]),
    ],
    go: [
      one("square", 0.034, [988, 0, 0.06], [1319, 0.06, 0.34]),
      one("sawtooth", 0.045, [110, 0.05, 0.4, 55]),
    ],
  },
};
