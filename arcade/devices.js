// Los cuatro aparatos propios de Megu Arcade, dibujados en SVG. Sin dependencias.
//
// Lo que tenga la clase "ma-on" solo se enciende cuando el aparato está seleccionado.
// screen: [x, y, ancho, alto] de su pantalla dentro del dibujo; glass: elemento que se coloca justo ahí.

import { caps } from './caps.ts'

const px = (x, y, s, t, o = '') => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" font-family="'Press Start 2P',monospace" ${o}>${t}</text>`
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`)

// ---------- Aparatos ----------
function meguBoy(g) {
  let cells = ''
  for (let i = 0; i < 10; i++) { const x = 439 + i % 5 * 61, y = 247 + (i / 5 | 0) * 62; cells += `<rect x="${x}" y="${y}" width="61" height="62" fill="${i === 9 ? '#2b3026' : 'none'}" stroke="#2b3026" stroke-width="3.5"/>` + px(x + 32, y + 47, 30, i, `fill="${i === 9 ? '#8a947c' : '#2b3026'}"`) }
  return `<svg viewBox="0 0 1182 664"><defs>
<linearGradient id="mbA" x1="0" y1="0" x2=".35" y2="1"><stop stop-color="#7469c6"/><stop offset=".45" stop-color="#5349a4"/><stop offset="1" stop-color="#3c337f"/></linearGradient>
<linearGradient id="mbL" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8b9680"/><stop offset=".45" stop-color="#7f8a73"/><stop offset="1" stop-color="#8b957d"/></linearGradient>
<radialGradient id="mbB" cx=".35" cy=".3"><stop stop-color="#fff"/><stop offset="1" stop-color="#c9c8d6"/></radialGradient></defs>
<rect x="1" y="1" width="1180" height="662" rx="112" ry="160" fill="url(#mbA)"/><path d="M4 170Q4 4 114 4H1068Q1178 4 1178 170" fill="none" stroke="#a79ef0" stroke-opacity=".7" stroke-width="4"/>
<rect x="249" y="27" width="685" height="606" rx="24" fill="#17161c"/><rect x="250" y="28" width="683" height="604" rx="23" fill="none" stroke="#7a70c4" stroke-opacity=".45" stroke-width="2"/>
<rect x="291" y="57" width="600" height="540" fill="#394034"/><g class="ma-on"${g.glass ? ' visibility="hidden"' : ''}><rect x="291" y="57" width="600" height="540" fill="url(#mbL)"/><path d="M291 57H891V69H303V597H291Z" fill="#20251c" fill-opacity=".28"/>
${px(600, 166, 72, 'TETRIS', 'fill="#2b3026" fill-opacity=".28"')}${px(594, 159, 72, 'TETRIS', 'fill="#2b3026"')}${px(592, 218, 30, 'NIVEL', 'fill="#2b3026"')}${cells}
${px(592, 435, 30, 'MUSICA SI', 'fill="#2b3026"')}${px(592, 499, 30, 'RECORD ' + (g.record || 0), 'fill="#2b3026"')}<g class="ma-blink">${px(592, 560, 22, 'PULSA START', 'fill="#2b3026"')}</g></g>
<text x="591" y="621" text-anchor="middle" font-size="17" font-weight="700" font-style="italic" letter-spacing="1.5" fill="#8f8ca6">megu boy</text>
<g class="ma-ctl"><path d="M97 255q0-8 8-8h39q8 0 8 8v48h47q8 0 8 8v47q0 8-8 8h-47v47q0 8-8 8h-39q-8 0-8-8v-47H50q-8 0-8-8v-47q0-8 8-8h47Z" fill="#17161c"/><path d="M97 251q0-8 8-8h39q8 0 8 8v48h47q8 0 8 8v43q0 8-8 8h-47v47q0 8-8 8h-39q-8 0-8-8v-47H50q-8 0-8-8v-43q0-8 8-8h47Z" fill="#2b2a33"/>
<circle cx="124.5" cy="329" r="16" fill="#17161c"/><path d="M124.5 267l8 15h-16ZM124.5 391l8-15h-16ZM61 329l15-8v16ZM188 329l-15-8v16Z" fill="#55535f"/>
<circle cx="1012" cy="349" r="39" fill="#2a245c"/><circle cx="1012" cy="344" r="39" fill="url(#mbB)"/><circle cx="1103" cy="320" r="39" fill="#2a245c"/><circle cx="1103" cy="315" r="39" fill="url(#mbB)"/>
<g font-size="24" font-weight="800" fill="#63627a" text-anchor="middle"><text transform="translate(1012 353) rotate(-14)">B</text><text transform="translate(1103 324) rotate(-14)">A</text></g>
<g fill="#d5d3e2"><rect x="61" y="564" width="53" height="18" rx="9"/><rect x="135" y="564" width="52" height="18" rx="9"/></g><g font-size="12" font-weight="800" letter-spacing="1" fill="#b9b3e6" text-anchor="middle"><text x="87" y="609">SELECT</text><text x="161" y="609">START</text></g>
<path d="M1013 584l12 38M1028 580l12 38M1043 575l12 38M1058 571l12 38M1073 566l12 38M1088 561l12 38" stroke="#241e55" stroke-width="5" stroke-linecap="round"/></g></svg>`
}

function phone(g) {
  const L = '#1d2a12', body = [[3, 9], [4, 9], [5, 9], [6, 9], [7, 9], [7, 8], [7, 7], [8, 7], [9, 7], [10, 7], [11, 7], [11, 8], [11, 9], [12, 9], [13, 9], [14, 9], [15, 9]]
  const snake = body.map(([x, y]) => `<rect x="${71 + x * 13}" y="${134 + y * 13}" width="12" height="12"/>`).join('')
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '✱', '0', '#'].map((k, i) => { const c = i % 3, r = i / 3 | 0, x = 62 + c * 92, y = 520 + r * 62 + (c === 1 ? 8 : 0); return `<rect x="${x}" y="${y + 4}" width="76" height="44" rx="21" fill="#8a5a05"/><rect x="${x}" y="${y}" width="76" height="44" rx="21" fill="#fff6df"/><text x="${x + 38}" y="${y + 31}" text-anchor="middle" font-size="25" font-weight="800" fill="#5d3f08">${k}</text>` }).join('')
  return `<svg viewBox="0 0 384 820"><defs><linearGradient id="phA" x1="0" y1="0" x2="1" y2=".25"><stop stop-color="#ffd35c"/><stop offset=".55" stop-color="#f0ab1f"/><stop offset="1" stop-color="#b87708"/></linearGradient></defs>
<rect x="262" y="0" width="46" height="90" rx="16" fill="#26221a"/><path d="M92 34H292Q366 34 370 110L380 420Q384 640 350 760Q334 818 270 818H114Q50 818 34 760Q0 640 4 420L14 110Q18 34 92 34Z" fill="url(#phA)"/>
<path d="M92 38H292Q360 38 366 110" fill="none" stroke="#fff3c9" stroke-width="4" stroke-linecap="round"/><g fill="#7d5205"><rect x="150" y="62" width="84" height="7" rx="3.5"/><rect x="164" y="76" width="56" height="7" rx="3.5"/></g>
<path d="M66 104H318Q342 104 342 128V356Q342 406 292 406H92Q42 406 42 356V128Q42 104 66 104Z" fill="#26221a"/><rect x="66" y="136" width="252" height="177.580" fill="#4d5a36"/>
<g class="ma-on"${g.glass ? ' visibility="hidden"' : ''}><rect x="66" y="128" width="252" height="214" rx="6" fill="#a9c26a"/><g fill="${L}">${px(193, 182, 38, 'SNAKE')}${snake}<rect x="289" y="252" width="8" height="8"/><rect x="285" y="256" width="16" height="5"/>${px(193, 300, 16, 'RECORD ' + (g.record || 0))}<g class="ma-blink">${px(193, 328, 13, 'PULSA 5')}</g></g></g>
<text x="192" y="357" text-anchor="middle" font-size="24" font-weight="800" fill="#d9b564">megu fono</text>
<rect x="132" y="434" width="120" height="52" rx="26" fill="#8a5a05"/><rect x="132" y="429" width="120" height="52" rx="26" fill="#fff6df"/><path d="M164 455h56" stroke="#e92f4a" stroke-width="7" stroke-linecap="round"/>
<g stroke-width="8" stroke-linecap="round" fill="none"><path d="M66 452l16 12 16-12" stroke="#5d3f08"/><path d="M286 464l16-12 16 12" stroke="#5d3f08"/></g>${keys}<rect x="180" y="786" width="24" height="6" rx="3" fill="#7d5205"/></svg>`
}

const MINES = ['.........', '.111..111', '.1F1..1#1', '.111..111', '......111', '1111111F#', '#####32##', '#########', '#########']
const FLAG = ['.....rr', '...rrrr', '.rrrrrr', 'rrrrrrr', '.rrrrrr', '...rrrr', '.....rr', '......#', '......#', '....####', '..########', '..########']
function pc(g) {
  // La ventana de la partida en Fácil, a la escala del monitor.
  const col = { 1: '#1c3fd0', 2: '#0b7a2c', 3: '#d01f2f', 4: '#5c1a9c' }, S = 41.4, X0 = 420 - S * 4.5, Y0 = 117
  let b = ''
  MINES.forEach((r, j) => [...r].forEach((c, i) => {
    const x = X0 + i * S, y = Y0 + j * S
    b += c === '#' || c === 'F' ? `<path d="M${x} ${y}h${S}v${S}h-${S}Z" fill="#c4c4c4"/><path d="M${x} ${y + S}V${y}h${S}l-4 4H${x + 4}V${y + S - 4}Z" fill="#fff"/><path d="M${x + S} ${y}v${S}h-${S}l4-4h${S - 8}V${y + 4}Z" fill="#7d7d7d"/>` : `<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="#bababa" stroke="#8d8d8d"/>`
    if (c === 'F') b += FLAG.map((row, v) => [...row].map((k, u) => k === '.' ? '' : `<rect x="${x + 7 + u * 2.6}" y="${y + 5 + v * 2.6}" width="2.800" height="2.800" fill="${k === 'r' ? '#e0142c' : '#111'}"/>`).join('')).join('')
    if (col[c]) b += px(x + S / 2 + 1.5, y + 33, 24, c, `fill="${col[c]}"`)
  }))
  const led = (x, t) => `<rect x="${x}" y="90" width="50" height="20" fill="#1a0306"/>${px(x + 26, 107, 14, t, 'fill="#ff2f45"')}`
  return `<svg viewBox="0 0 840 800"><defs><linearGradient id="pcA" x1="0" y1="0" x2=".2" y2="1"><stop stop-color="#f4ecd6"/><stop offset=".6" stop-color="#ddd2b4"/><stop offset="1" stop-color="#b3a684"/></linearGradient>
<linearGradient id="pcG" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient><pattern id="pcS" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.5" fill="#000" fill-opacity=".13"/></pattern><clipPath id="pcC"><rect x="138" y="42" width="564" height="462" rx="34"/></clipPath></defs>
<path d="M300 570H540L566 640H274Z" fill="#8f8465"/><rect x="70" y="0" width="700" height="590" rx="34" fill="url(#pcA)"/><path d="M76 40Q76 4 108 4H732Q764 4 764 40" fill="none" stroke="#fffdf2" stroke-width="5"/><path d="M112 46Q112 18 142 18H698Q728 18 728 46V500Q728 530 698 530H142Q112 530 112 500Z" fill="#a2967a"/><rect x="128" y="32" width="584" height="482" rx="40" fill="#1a1d1b"/>
<rect x="138" y="42" width="564" height="462" rx="34" fill="#222a28"/><g class="ma-on" clip-path="url(#pcC)"><rect x="138" y="42" width="564" height="462" fill="#0f7f80"/>
<rect x="229" y="50" width="382" height="446" fill="#c4c4c4"/><path d="M230 496V51H611" fill="none" stroke="#fff" stroke-width="2"/><path d="M610 50V495H229" fill="none" stroke="#4d4d4d" stroke-width="2"/><rect x="232" y="53" width="376" height="18" fill="#14207e"/><g font-size="12" font-weight="700" fill="#111"><text x="237" y="66.500" fill="#fff">Buscaminas</text><text x="237" y="83.500">Partida</text><text x="289" y="83.500">Opciones</text><text x="354" y="83.500">Ayuda</text><text x="603" y="83.500" text-anchor="end">Fácil</text></g><rect x="593" y="56" width="13" height="11" fill="#c4c4c4"/><path d="M596.500 58.500l6 6M602.500 58.500l-6 6" stroke="#111" stroke-width="1.500"/>
${led(236, '009')}${led(554, '000')}<circle cx="420" cy="100" r="10" fill="#ffd23a" stroke="#111" stroke-width="1.600"/><circle cx="416.500" cy="98" r="1.500"/><circle cx="423.500" cy="98" r="1.500"/><path d="M415 102.500q5 5 10 0" fill="none" stroke="#111" stroke-width="1.600"/>${b}
<g fill="#fff" transform="translate(-5 0)"><g transform="translate(0 86)"><path d="M170 82h34l8 8v34h-42Z"/><path d="M178 98h24M178 106h24M178 114h16" stroke="#0f7f80" stroke-width="3"/></g><path d="M168 88h16l5 6h23v28h-44Z" fill="#ffd257"/></g><g font-size="14" font-weight="700" fill="#fff" text-anchor="middle"><text x="186" y="142">Estante</text><text x="186" y="230">Ayuda</text></g>
<rect x="138" y="42" width="564" height="462" fill="url(#pcS)"/></g><rect x="138" y="42" width="564" height="462" rx="34" fill="url(#pcG)"/>
<text x="116" y="566" font-size="19" font-weight="800" fill="#7d7255">megu pc</text><circle cx="716" cy="559" r="7" fill="#6b6249"/><circle class="ma-on" cx="716" cy="559" r="7" fill="#46e07a"/><rect x="640" y="551" width="54" height="16" rx="4" fill="#a2967a"/>
<rect x="20" y="636" width="800" height="156" rx="16" fill="url(#pcA)"/><path d="M26 654Q26 640 40 640H800Q814 640 814 654" fill="none" stroke="#fffdf2" stroke-width="4"/><rect x="430" y="664" width="250" height="38" rx="4" fill="#a2967a"/><rect x="446" y="679" width="218" height="7" fill="#29261d"/><rect x="620" y="688" width="34" height="9" fill="#6b6249"/><rect x="430" y="714" width="250" height="50" rx="4" fill="#cfc4a5" stroke="#a2967a" stroke-width="2"/><circle cx="452" cy="750" r="4" fill="#6b6249"/>
<circle cx="746" cy="714" r="26" fill="#a2967a"/><circle cx="746" cy="711" r="22" fill="#efe6cd"/><path d="M746 700v11" stroke="#6b6249" stroke-width="4" stroke-linecap="round"/><path d="M60 676h300M60 692h300M60 708h300M60 724h300M60 740h300M60 756h300" stroke="#a2967a" stroke-width="5" stroke-linecap="round"/></svg>`
}

const BOARD = ['rnbqkbnr', 'pppppppp', '........', '........', '........', '........', 'PPPPPPPP', 'RNBQKBNR']
function chess(g) {
  const S = 74; let b = ''
  const men = g.men || BOARD.flatMap((r, y) => [...r].flatMap((c, x) => c === '.' ? [] : [{ x, y, src: `/chess/${c < 'a' ? 'w' : 'b'}${c.toUpperCase()}.svg` }]))
  const last = g.last || [], files = g.flipped ? 'hgfedcba' : 'abcdefgh'
  for (let i = 0; i < 64; i++) {
    const x = i % 8, y = i >> 3, dark = (x + y) % 2, on = last.some(([a, z]) => a === x && z === y)
    b += `<rect x="${54 + x * S}" y="${54 + y * S}" width="${S}" height="${S}" fill="${dark ? on ? '#d3982a' : '#a5714c' : on ? '#e5b245' : '#ecd8b6'}"/>`
  }
  for (const m of men) b += `<image href="${m.src}" x="${54 + m.x * S}" y="${54 + m.y * S}" width="${S}" height="${S}"/>`
  const leds = Array.from({ length: 8 }, (_, i) => { const at = 54 + S * (i + .5); return `<circle cx="${at}" cy="37" r="7.400" fill="#3a0d09"/><circle cx="37" cy="${at}" r="7.400" fill="#3a0d09"/><text x="${at}" y="665">${files[i]}</text><text x="659.5" y="${at + 5.5}">${g.flipped ? i + 1 : 8 - i}</text>` }).join('')
  // Marco, cristal apagado y encendido, tinta y marca de cada tema.
  const skin = { wood: ['#a87c34', '#1c0d06', '#301a0e', '#f0d6a0', '#35200c'], paper: ['#f4ead2', '#b9ae97', '#f4ead2', '#2b211a', '#9a3324'] }[g.skin] || ['#1c0c06', '#4b5441', '#a8b592', '#1d2418', '#d9a477']
  const word = (x, y, s, t) => g.skin === 'wood' || g.skin === 'paper' ? `<text x="${x}" y="${y}" font-size="${s * 1.15}" font-weight="800" text-anchor="middle">${String(t).length > 8 || t.includes?.(' ') ? t[0] + t.slice(1).toLowerCase() : t}</text>` : px(x, y, s, t)
  // El mismo panel que en la partida: la cámara lleva uno hasta el otro.
  const keys = caps.map(([, d], i) => { const x = 690 + i % 3 * 90, y = 492 + (i / 3 | 0) * 55; return `<rect x="${x}" y="${y + 4}" width="80" height="34" rx="9" fill="#1c0c06"/><rect x="${x}" y="${y}" width="80" height="34" rx="9" fill="#ecd8b6"/><path d="${d}" transform="translate(${x + 30} ${y + 7}) scale(.84)" fill="#4a2415"/>` }).join('')
  return `<svg viewBox="0 0 998 700"><defs><linearGradient id="chA" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#9c5430"/><stop offset=".5" stop-color="#7a3b20"/><stop offset="1" stop-color="#542411"/></linearGradient></defs>
<rect width="998" height="700" rx="30" fill="url(#chA)"/><path d="M4 40Q4 4 40 4H958Q994 4 994 40" fill="none" stroke="#d99565" stroke-width="4"/><path d="M20 90Q300 70 640 96T988 84M12 676Q320 690 560 670T988 682M668 300Q800 286 988 306" fill="none" stroke="#3f190b" stroke-opacity=".22" stroke-width="3"/>
<rect x="48" y="48" width="604" height="604" fill="#331409"/><g text-anchor="middle" font-size="16" font-weight="800" fill="#e6b98f">${leds}</g>${last[0] ? `<g class="ma-on" fill="#ff4a4a"><circle cx="${54 + S * (last[0][0] + .5)}" cy="37" r="7.400"/><circle cx="37" cy="${54 + S * (last[0][1] + .5)}" r="7.400"/></g>` : ''}${b}
<g class="ma-panel"><rect x="690" y="54" width="260" height="424" rx="12" fill="${skin[0]}"/><rect x="701" y="65" width="238" height="384" rx="4" fill="${skin[1]}"/><g class="ma-on" fill="${skin[3]}"><rect x="701" y="65" width="238" height="384" rx="4" fill="${skin[2]}"/>${word(820, 92, 14, g.turn || 'VAN BLANCAS')}${word(821, 146, 42, g.played || '--')}<rect x="709" y="164" width="222" height="2"/>${word(820, 437, 14, g.foe || 'STOCKFISH')}</g>
<text x="820" y="469" text-anchor="middle" font-size="14" font-weight="800" fill="${skin[4]}">megu mate</text>${keys}<rect x="690" y="610" width="260" height="36" rx="9" fill="#1c0c06"/><rect x="690" y="606" width="260" height="36" rx="9" fill="#cf2a42"/><text x="820" y="630" text-anchor="middle" font-size="17" font-weight="800" fill="#fff">Menú</text></g></svg>`
}

export const devices = {
  tetris: { name: 'Tetris', device: meguBoy, w: 1182, h: 664, screen: [291, 57, 600, 540], size: .98 },
  snake: { name: 'Snake', device: phone, w: 384, h: 820, screen: [66, 136, 252, 177.580], size: 1.12 },
  buscaminas: { name: 'Buscaminas', device: pc, w: 840, h: 800, screen: [138, 42, 564, 462], size: 1.12 },
  ajedrez: { name: 'Ajedrez', device: chess, w: 998, h: 700, screen: [54, 54, 592, 592], size: 1.02 }
}
export const logo = `<svg viewBox="48 68 382 276" aria-hidden="true"><path fill="currentColor" d="M48 336 112 68H182L238 188 304 68H374L430 336H332L304 216 238 344 170 214 144 336Z"/></svg><span>megu</span>`
