// megu-arcade.js: el estante de Megu Arcade. Pantalla completa, sin navbar, sin dependencias.
//
//   import { mountArcade } from './megu-arcade.js'
//   const arcade = mountArcade({
//     games: [{ id: 'tetris', record: 27261 }, { id: 'snake', record: 200 }, { id: 'buscaminas' }, { id: 'ajedrez', move: 8 }],
//     onPlay: id => location.hash = '#/arcade/' + id,
//     onExit: () => location.hash = '#/'
//   })
//   bootMegu({ logo: arcade.logo, mark: arcade.mark, onReveal: arcade.show })   // o arcade.show() directo
//
// Cada juego acepta además: name, info, action, colors: [claro, oscuro], w, h, size y
// device: un string SVG/HTML o un elemento tuyo (así cada emulador trae su propia consola).
// Lo que tenga la clase "ma-on" solo se enciende cuando el aparato está seleccionado.
// screen: [x, y, ancho, alto] de su pantalla dentro del dibujo; glass: elemento que se coloca justo ahí.
// Al jugar no se amplía el aparato entero: quien lo monta lleva la cámara a la pantalla. onPlay avisa al momento,
// screen() da el rectángulo y el elemento que hay que mover, place(id) prepara la vuelta y settle() la termina.
// Métodos: show(), hide(), exit(), screen(), place(id), settle(), update(id, datos), destroy().
// Controles: flechas, Enter, mando y deslizar. Mantener Esc o B apaga la consola.

import { caps } from './caps.ts'

const px = (x, y, s, t, o = '') => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" font-family="'Press Start 2P',monospace" ${o}>${t}</text>`
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`)
const num = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.')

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

const BASE = {
  tetris: { name: 'Tetris', device: meguBoy, w: 1182, h: 664, screen: [291, 57, 600, 540], size: .98, colors: ['#4b3fa6', '#130f30'] },
  snake: { name: 'Snake', device: phone, w: 384, h: 820, screen: [66, 136, 252, 177.580], size: 1.12, colors: ['#a86a08', '#2a1702'] },
  buscaminas: { name: 'Buscaminas', device: pc, w: 840, h: 800, screen: [138, 42, 564, 462], size: 1.12, colors: ['#147476', '#04201f'] },
  ajedrez: { name: 'Ajedrez', device: chess, w: 998, h: 700, screen: [54, 54, 592, 592], size: 1.02, colors: ['#96301f', '#260a05'] }
}
const LOGO = `<svg viewBox="48 68 382 276" aria-hidden="true"><path fill="currentColor" d="M48 336 112 68H182L238 188 304 68H374L430 336H332L304 216 238 344 170 214 144 336Z"/></svg><span>megu</span>`

const CSS = `
.ma{position:fixed;inset:0;z-index:9000;background:#000;color:#fff;font:600 16px/1.4 Manrope,system-ui,sans-serif;visibility:hidden;overflow:hidden;user-select:none;-webkit-user-select:none}
.ma *{box-sizing:border-box}.ma.vis{visibility:visible}.ma-in{position:absolute;inset:0;overflow:hidden;display:grid;grid-template-rows:auto minmax(0,1fr) auto}
.ma-bg{position:absolute;inset:0;opacity:0;transition:opacity .6s;background:radial-gradient(75% 60% at 50% 42%,var(--a),transparent),linear-gradient(var(--b) 0 66%,color-mix(in srgb,var(--a) 42%,var(--b)) 66.1%,var(--b) 100%)}.ma-bg.sel{opacity:1}
.ma header,.ma footer{position:relative;z-index:3;display:flex;align-items:center;gap:20px;padding:22px clamp(18px,4vw,72px)}
.ma-logo{display:inline-flex;align-items:center;gap:7px;font:800 34px/1 Manrope,system-ui,sans-serif;letter-spacing:-.065em;margin-right:auto;padding-right:3px}.ma-logo svg{display:block;width:36.500px;height:26.400px;color:#ff4059}.ma-logo span{position:relative;top:-2px}
.ma-clock{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums}
.ma button{font:700 16px/1 Manrope,system-ui,sans-serif;color:#fff;border:0;cursor:pointer;min-height:48px;border-radius:24px;padding:0 20px;background:rgb(0 0 0/.32);display:inline-flex;align-items:center;justify-content:center;gap:10px}
.ma button:hover{background:rgb(0 0 0/.5)}.ma button:focus-visible{outline:3px solid #fff;outline-offset:3px}
.ma .ma-off{position:relative;overflow:hidden}.ma-off i{position:absolute;inset:0;background:#e92f4a;transform-origin:0 0;transform:scaleX(var(--hold,0))}.ma-off>:not(i){position:relative}
.ma kbd{font:700 13px/1 Manrope,system-ui,sans-serif;border:1.5px solid rgb(255 255 255/.55);border-radius:5px;padding:4px 6px}
.ma-stage{position:relative;z-index:2;perspective:1600px;touch-action:pan-y}
.ma .ma-dev{position:absolute;left:50%;top:50%;padding:0;min-height:0;border-radius:24px;background:none!important;display:block;width:var(--w);aspect-ratio:var(--r);transform:translate(-50%,-50%) translateX(var(--x)) rotateY(var(--ry)) scale(var(--s));transition:transform .55s cubic-bezier(.2,.85,.25,1),opacity .4s;will-change:transform}
.ma-dev>span{display:block;width:100%;height:100%;opacity:.4;transition:opacity .45s;pointer-events:none}.ma-dev svg{display:block;width:100%;height:100%;overflow:visible;font-family:Manrope,system-ui,sans-serif}
.ma-dev::after{content:"";position:absolute;left:4%;right:4%;bottom:-7%;height:9%;border-radius:50%;background:radial-gradient(closest-side,rgb(0 0 0/.6),transparent);z-index:-1}
.ma-dev.sel>span{opacity:1}.ma-on{opacity:0}.ma-dev.sel .ma-on{opacity:1;animation:ma-on .5s .16s both steps(5)}
@keyframes ma-on{0%{opacity:0}30%{opacity:.6}45%{opacity:.15}100%{opacity:1}}
.ma footer{align-items:flex-end;padding-bottom:clamp(20px,4.500vh,48px);padding-top:clamp(14px,3.500vh,40px)}.ma-info{margin-right:auto}.ma-info h1{font:400 clamp(52px,10vh,112px)/1 Anton,Impact,sans-serif;margin:0 0 8px}.ma-info p{margin:0;font-size:20px;color:inherit}
.ma .ma-arrow{width:56px;height:56px;padding:0;border-radius:50%}.ma .ma-arrow:disabled{opacity:.3;cursor:default}
.ma .ma-go{background:#e92f4a;min-height:56px;border-radius:28px;font-size:19px;padding:0 28px 0 12px}.ma .ma-go:hover{background:#ff4059}.ma-go b{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#fff;color:#c21f39;font-weight:800}
.ma.enter .ma-in{animation:ma-in .7s both cubic-bezier(.2,.8,.2,1)}@keyframes ma-in{from{opacity:0;transform:scale(1.06)}}
.ma.play header,.ma.play footer{opacity:0;pointer-events:none}.ma header,.ma footer{transition:opacity .25s}.ma.play .ma-dev:not(.sel){opacity:0}.ma.still .ma-dev.sel{transition:none}.ma.still .ma-dev.sel>span{transform-origin:0 0;will-change:transform}
.ma-dev>span{position:relative}.ma-glass{position:absolute;overflow:hidden}.ma-glass>*{display:block;width:100%;height:100%}
@media(max-width:700px){.ma footer{flex-wrap:wrap;gap:12px}.ma-info{flex:1 0 100%}.ma .ma-go{flex:1}.ma-off kbd{display:none}.ma-clock{font-size:17px}}
@media(prefers-reduced-motion:reduce){.ma *,.ma{animation:none!important;transition:none!important}}`

const chev = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`

export function mountArcade(opt = {}) {
  if (!document.getElementById('ma-css')) { const s = document.createElement('style'); s.id = 'ma-css'; s.textContent = CSS; document.head.append(s) }
  const games = (opt.games || Object.keys(BASE).map(id => ({ id }))).map(g => ({ size: 1, w: 4, h: 3, colors: ['#444', '#111'], name: g.id, ...BASE[g.id], ...g }))
  const infoOf = g => g.info ?? (g.id === 'ajedrez' ? `Dos personas, jugada ${g.move || 1}` : g.record ? `Récord ${num(g.record)}` : 'Sin estrenar')
  const root = document.createElement('section'); root.className = 'ma'; root.setAttribute('aria-label', 'Megu Arcade'); root.inert = true
  root.innerHTML = `<div class="ma-in">${games.map(g => `<div class="ma-bg" style="--a:${g.colors[0]};--b:${g.colors[1]}"></div>`).join('')}
<header><div class="ma-logo" role="img" aria-label="megu">${LOGO}</div><span class="ma-clock"></span><button class="ma-off"><i></i><span>Apagar</span><kbd>Esc</kbd></button></header>
<div class="ma-stage">${games.map(g => `<button class="ma-dev" tabindex="-1" aria-label="${esc(g.name)}" style="--r:${g.w}/${g.h}"><span></span></button>`).join('')}</div>
<footer><div class="ma-info" aria-live="polite"><h1></h1><p></p></div><button class="ma-arrow" aria-label="Anterior">${chev('M15 5l-7 7 7 7')}</button><button class="ma-arrow" aria-label="Siguiente">${chev('M9 5l7 7-7 7')}</button><button class="ma-go"><b aria-hidden="true">A</b><span></span></button></footer></div>`
  ;(opt.parent || document.body).append(root)
  const q = s => root.querySelector(s), all = s => [...root.querySelectorAll(s)], inner = q('.ma-in'), stage = q('.ma-stage'), devs = all('.ma-dev'), bgs = all('.ma-bg'), [prev, next] = all('.ma-arrow'), off = q('.ma-off'), go = q('.ma-go')
  const paint = i => { const g = games[i], d = typeof g.device === 'function' ? g.device(g) : g.device, box = devs[i].firstChild; if (d instanceof Node) box.replaceChildren(d); else box.innerHTML = d || ''
    if (g.glass && g.screen) { const [x, y, w, h] = g.screen, e = document.createElement('div'); e.className = 'ma-glass ma-on'; e.style.cssText = `left:${x / g.w * 100}%;top:${y / g.h * 100}%;width:${w / g.w * 100}%;height:${h / g.h * 100}%`; e.append(g.glass); box.append(e) } }
  games.forEach((_, i) => paint(i))
  let cur = Math.max(0, games.findIndex(g => g.id === opt.start)), on = false, playing = false, busy = false, raf = 0, timer = 0, hold = 0, ctx = null
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  function beep(notes, type = 'square', v = .05) {
    if (opt.sound === false || (typeof opt.sound === 'function' && !opt.sound())) return
    try { ctx ||= opt.audioContext || new AudioContext(); ctx.resume?.(); notes.forEach(([f, t, d, to]) => { const o = ctx.createOscillator(), g = ctx.createGain(), a = ctx.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, a); if (to) o.frequency.exponentialRampToValueAtTime(to, a + d); g.gain.setValueAtTime(v, a); g.gain.exponentialRampToValueAtTime(.0001, a + d); o.connect(g).connect(ctx.destination); o.start(a); o.stop(a + d + .02) }) } catch { }
  }
  function layout() {
    const W = stage.clientWidth, H = stage.clientHeight, narrow = W < 700, g0 = games[cur]
    devs.forEach((d, i) => {
      const g = games[i], k = i - cur, a = Math.abs(k), w = Math.min(H * .92 * Math.min(g.size, 1.08) * g.w / g.h, W * (narrow ? .9 : .62))
      const half = Math.min(H * .92 * g0.size * g0.w / g0.h, W * (narrow ? .9 : .62)) / 2, sc = k ? .56 : 1
      d.style.setProperty('--w', w + 'px'); d.style.setProperty('--s', sc); d.style.setProperty('--ry', (k ? -Math.sign(k) * 24 : 0) + 'deg')
      const x = k ? Math.sign(k) * (Math.max(half + w * .28 + W * .035, W * (narrow ? .6 : .36)) + (a - 1) * W * .3) : 0
      d.style.setProperty('--x', x + 'px'); d.style.zIndex = 10 - a; d.style.opacity = a > 2 ? 0 : ''
      d.classList.toggle('sel', !k); bgs[i].classList.toggle('sel', !k)
    })
    q('h1').textContent = g0.name; q('.ma-info p').textContent = infoOf(g0); go.lastChild.textContent = g0.action || (g0.id === 'ajedrez' && g0.move > 1 ? 'Seguir' : 'Jugar'); prev.disabled = cur === 0; next.disabled = cur === games.length - 1
  }
  function move(i) { if (playing || busy) return; i = Math.max(0, Math.min(games.length - 1, i)); if (i === cur) return; cur = i; layout(); beep([[440, 0, .05], [660, .05, .07]]) }
  function play() {
    if (playing || busy || !on) return; playing = busy = true; root.classList.add('play', 'still'); layout(); beep([[587, 0, .08], [880, .08, .08], [1318, .16, .08], [1480, .24, .3]])
    opt.onPlay?.(games[cur].id, devs[cur])
  }
  function screen() {
    const g = games[cur], el = devs[cur].firstChild, r = el.getBoundingClientRect(), [x, y, w, h] = g.screen || [0, 0, g.w, g.h], u = r.width / g.w
    return { el, box: r, rect: new DOMRect(r.left + x * u, r.top + y * u, w * u, h * u) }
  }
  function place(id) {
    cur = Math.max(0, games.findIndex(g => g.id === id)); root.getAnimations().concat(inner.getAnimations()).forEach(a => a.cancel()); inner.style.opacity = ''
    root.classList.remove('enter'); root.classList.add('vis', 'play', 'still'); root.inert = false; playing = busy = true; layout()
    if (!on) { on = true; padWas = null; raf = requestAnimationFrame(tick) }
  }
  function settle() { if (!on) return; playing = busy = false; padWas = null; void root.offsetWidth; root.classList.remove('play', 'still'); layout(); beep([[880, 0, .06], [587, .06, .09]]); go.focus({ preventScroll: true, focusVisible: false }) }
  async function exit() {
    if (busy || !on) return; busy = true; hold = 0; beep([[900, 0, .32, 60]], 'triangle', .14)
    if (!calm.matches) await inner.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(1,.006)', filter: 'brightness(4)', offset: .5, easing: 'ease-in' }, { transform: 'scale(.004,.004)', filter: 'brightness(6)' }], { duration: 430, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' }).finished
    inner.style.opacity = 0; opt.onExit?.()
    if (!calm.matches) await root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 90, fill: 'forwards' }).finished
    hide()
  }
  function show() {
    root.getAnimations().concat(inner.getAnimations()).forEach(a => a.cancel()); inner.style.opacity = ''; root.inert = false; root.classList.remove('enter', 'play', 'still'); void root.offsetWidth; root.classList.add('vis', 'enter'); playing = busy = false
    layout(); if (!on) { on = true; padWas = null; raf = requestAnimationFrame(tick) } go.focus({ preventScroll: true, focusVisible: false })
  }
  function hide() { on = false; busy = playing = false; clearTimeout(timer); cancelAnimationFrame(raf); root.classList.remove('vis', 'enter', 'play', 'still'); root.inert = true; root.getAnimations().concat(inner.getAnimations()).forEach(a => a.cancel()); inner.style.opacity = '' }

  // mando + mantener para apagar + reloj
  let held = 0, padWas = null, escDown = false, last = 0, lastMin = ''
  function tick(t) {
    const dt = Math.min(.1, (t - last) / 1000 || 0); last = t
    const p = [...(navigator.getGamepads?.() || [])].find(Boolean), b = i => !!p?.buttons[i]?.pressed, ax = p?.axes[0] || 0
    const st = { l: b(14) || ax < -.6, r: b(15) || ax > .6, a: b(0) || b(9), b: b(1) }, w = padWas || { l: 1, r: 1, a: 1, b: 1 }
    if (p && !playing) { if (st.l && !w.l) move(cur - 1); if (st.r && !w.r) move(cur + 1); if (st.a && !w.a) play() }
    padWas = st
    const holding = !playing && !busy && (escDown || (st.b && p)); hold = holding ? hold + dt / .7 : Math.max(0, hold - dt * 4); if (hold !== held) off.style.setProperty('--hold', Math.min(1, held = hold)); if (hold >= 1 && holding) { escDown = false; exit() }
    const d = new Date(), m = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); if (m !== lastMin) q('.ma-clock').textContent = lastMin = m
    // Quieto y sin mando no hace falta mirar en cada cuadro.
    if (on) hold || escDown ? raf = requestAnimationFrame(tick) : timer = setTimeout(() => { raf = requestAnimationFrame(tick) }, p ? 16 : 250)
  }
  const wake = () => { if (on) { clearTimeout(timer); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick) } }
  const key = e => {
    if (!on || playing || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') { if (!escDown) { escDown = true; last = performance.now(); wake() } e.preventDefault() } else if (e.key === 'ArrowLeft') { move(cur - 1); e.preventDefault() } else if (e.key === 'ArrowRight') { move(cur + 1); e.preventDefault() }
    else if (e.key === 'Enter' && !e.repeat && !root.contains(document.activeElement)) play()
  }
  const up = e => { if (e.key === 'Escape') escDown = false }, blur = () => escDown = false
  addEventListener('keydown', key); addEventListener('keyup', up); addEventListener('blur', blur)
  const ro = new ResizeObserver(layout); ro.observe(stage)
  prev.onclick = () => move(cur - 1); next.onclick = () => move(cur + 1); go.onclick = play; off.onclick = exit
  let sx = null, swiped = false
  stage.addEventListener('pointerdown', e => { sx = e.clientX; swiped = false }); stage.addEventListener('pointerup', e => { if (sx === null) return; const d = e.clientX - sx; sx = null; if (Math.abs(d) > 45) { swiped = true; move(cur - Math.sign(d)) } })
  devs.forEach((d, i) => { d.ondragstart = () => false; d.onclick = () => { if (swiped) { swiped = false; return } i === cur ? play() : move(i) } })
  let wl = 0; stage.addEventListener('wheel', e => { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 8 || performance.now() - wl < 320) return; wl = performance.now(); move(cur + Math.sign(d)) }, { passive: true })
  layout()
  return {
    el: root, logo: q('.ma-logo'), mark: q('.ma-logo svg'), show, hide, exit, screen, place, settle,
    update(id, data) { const i = games.findIndex(g => g.id === id); if (i < 0) return; Object.assign(games[i], data); paint(i); layout() },
    destroy() { hide(); ro.disconnect(); removeEventListener('keydown', key); removeEventListener('keyup', up); removeEventListener('blur', blur); root.remove() }
  }
}
