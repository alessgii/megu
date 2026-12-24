// megu-boot.js: arranque de Megu Arcade. Sin dependencias (WebGL2 + Web Audio).
//
//   import { bootMegu } from './megu-boot.js'
//   bootMegu({ logo: '#logo', mark: '#logo svg', onReveal: () => mostrarArcade() })
//
// Llámalo dentro del click en "Arcade": el navegador solo permite sonido tras un gesto.
// Opciones:
//   logo      elemento o selector del logo del nav (destino final del vuelo)
//   mark      elemento o selector de la M dentro del logo, o fracción de su ancho (0.3)
//   memory    números 0..1, uno por torre: tus récords, horas o partidas
//   short     true = solo el último tramo (~3 s)
//   sound     false = mudo     volume 0..1
//   onReveal  momento de mostrar la pantalla del arcade
//   onDone    fin; el overlay ya se retiró
// Devuelve { done: Promise, skip() }. Cualquier tecla, clic o botón de mando la salta.

export const T = { ding: 1.62, wipe: 1.95, dolly: 2.9, beams: 4.55, burst: 5.6, word: 6.75, fly: 7.75, end: 8.45, short: 5.3 }

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const seg = (t, a, b) => clamp((t - a) / (b - a))
const io = x => x * x * x * (x * (x * 6 - 15) + 10)
const out = x => 1 - (1 - x) ** 4
const mix = (a, b, k) => a + (b - a) * k
const $ = e => typeof e === 'string' ? document.querySelector(e) : e

// ---------- La M: en bloques y en limpio ----------
const GRID = ['..###...###..', '..###...###..', '..####.####..', '.#####.#####.', '.###########.',
  '.###.###.###.', '.###.###.###.', '###...#...###', '###...#...###']
const PIECES = []
for (let r = 8; r >= 0; r--) for (const m of GRID[r].matchAll(/#+/g)) PIECES.push({ r, c: m.index, n: m[0].length })
PIECES.forEach((p, i) => p.land = .42 + i / (PIECES.length - 1) * 1.08)
const VOX = PIECES.flatMap(p => Array.from({ length: p.n }, (_, k) => ({ x: p.c + k - 6, y: 4 - p.r, land: p.land })))

const POLY = [[48, 336], [112, 68], [182, 68], [238, 188], [304, 68], [374, 68], [430, 336], [332, 336], [304, 216], [238, 344], [170, 214], [144, 336]]
  .map(([x, y]) => [(x - 239) / 382 * 13, (206 - y) / 382 * 13])
const TRI = [[1, 2, 10], [1, 10, 11], [1, 11, 0], [2, 3, 10], [3, 9, 10], [3, 4, 8], [3, 8, 9], [4, 5, 8], [5, 6, 7], [5, 7, 8]]

function solidM() {
  const v = [], z = 1.3
  for (const s of [1, -1]) for (const t of TRI) for (const i of t) v.push(...POLY[i], s * z, 0, 0, s, .5, .5)
  POLY.forEach((a, i) => {
    const b = POLY[(i + 1) % 12], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), n = [-dy / l, dx / l, 0]
    for (const [p, zz] of [[a, z], [b, z], [b, -z], [a, z], [b, -z], [a, -z]]) v.push(...p, zz, ...n, .5, .5)
  })
  return new Float32Array(v)
}
function box() {
  const v = []
  for (let ax = 0; ax < 3; ax++) for (const s of [.5, -.5]) for (const [a, b] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, -.5], [.5, .5], [-.5, .5]]) {
    const p = [0, 0, 0], n = [0, 0, 0]
    p[ax] = s; n[ax] = s * 2
    if (ax === 0) { p[2] = a; p[1] = b } else if (ax === 1) { p[0] = a; p[2] = b } else { p[0] = a; p[1] = b }
    v.push(...p, ...n, a + .5, b + .5)
  }
  return new Float32Array(v)
}

// ---------- Shaders ----------
const COMMON = `#version 300 es
precision highp float;
uniform vec4 uEra; uniform vec2 uRes; uniform float uT, uHalo;
vec3 bgCol(vec2 p){
  float a=uRes.x/uRes.y; vec2 q=(p-.5)*vec2(a,1.);
  vec2 k=floor((q+vec2(uT*.07,-uT*.07))*9.);
  vec3 gba=mix(vec3(.16,.07,.30),vec3(.05,.04,.15),p.y)+.022*mod(k.x+k.y,2.);
  float n=sin(q.x*3.+uT*.5)*sin(q.y*4.-uT*.35)*.5+.5;
  vec3 ps=mix(vec3(.035,.075,.20),vec3(.012,.018,.06),smoothstep(.1,.95,p.y))+vec3(.02,.05,.13)*n*(1.-p.y);
  ps+=vec3(.30,.06,.14)*exp(-dot(q,q)*9.)*.7;
  vec3 hd=vec3(.043,.047,.063)+vec3(.62,.08,.16)*exp(-dot(q,q)*7.)*uHalo;
  return gba*(uEra.x+uEra.y)+ps*uEra.z+hd*uEra.w;
}`
const VS = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU;
layout(location=3) in vec3 iP; layout(location=4) in vec3 iS; layout(location=5) in vec4 iC;
uniform mat4 uVP; uniform float uYaw, uSolid; out vec3 vN,vW; out vec2 vU; out vec4 vC;
void main(){ vec3 p=aP*iS,n=aN; vC=iC;
  if(uSolid>.5){p=aP;float c=cos(uYaw),s=sin(uYaw);mat3 r=mat3(c,0,-s,0,1,0,s,0,c);p=r*p;n=r*n;vC=vec4(3.,0,0,0);}
  else p+=iP;
  vN=n;vW=p;vU=aU;gl_Position=uVP*vec4(p,1.); }`
const FS = COMMON + `
in vec3 vN,vW; in vec2 vU; in vec4 vC; uniform vec3 uCam; uniform float uD,uLit,uHot,uGlint,uHeat; out vec4 o;
const vec3 RED=vec3(1.,.251,.349);
void main(){
  vec3 N=normalize(vN),V=normalize(uCam-vW),H=normalize(normalize(vec3(-.45,.8,.55))+V),c; float tone=1.;
  float dif=max(dot(N,normalize(vec3(-.45,.8,.55))),0.);
  if(vC.x<.5){ // bloque
    vec2 e=min(vU,1.-vU); float hi=step(vU.x,.17)+step(1.-vU.y,.17), lo=step(1.-vU.x,.13)+step(vU.y,.13);
    float b=clamp(hi,0.,1.)*(1.-clamp(lo,0.,1.)); lo=clamp(lo,0.,1.);
    tone=.02+b*.38-lo*.02; if(vC.y>0.)tone=1.;
    c=RED*(1.-lo*.38)+vec3(.0,.30,.28)*b;
    vec3 L=c*(.42+.85*dif)+vec3(1.,.8,.85)*pow(max(dot(N,H),0.),40.)*.7;
    c=mix(c,L,uLit); c=mix(c,vec3(1.,.93,.9),max(vC.y,uHeat));
  } else if(vC.x<1.5){ // torre
    vec3 R=vec3(0.,1.,3.)-vW; float r2=dot(R,R);
    c=vec3(.10,.17,.38)*(.18+.75*dif)+vec3(.5,.7,1.)*.10*pow(1.-max(dot(N,V),0.),3.);
    c+=RED*max(dot(N,normalize(R)),0.)*150./(r2+90.)*.55;
    vec2 e=min(vU,1.-vU); if(N.y>.5) c+=vec3(.35,.55,1.)*(.15+.6*step(min(e.x,e.y),.07))*(.3+vC.y);
    else c+=vec3(.25,.45,1.)*.22*step(min(e.x,1.),.04)*smoothstep(-14.,2.,vW.y);
    float f=1.-exp(-max(length(uCam-vW)-uD*.75,0.)*.030); f=max(f,smoothstep(-9.,-25.,vW.y));
    c=mix(c,bgCol(gl_FragCoord.xy/uRes),clamp(f,0.,1.));
  } else if(vC.x<2.5){ c=mix(RED,vec3(1.,.9,.82),vC.y)*(.6+vC.y*1.6);
  } else { // M final
    c=RED*(.16+.95*dif)+vec3(1.,.75,.8)*pow(max(dot(N,H),0.),28.)*.8+RED*.5*pow(1.-max(dot(N,V),0.),3.);
    c=mix(RED,c,uLit); float g=vW.x+vW.y*.6-uGlint; c+=vec3(1.,.8,.8)*exp(-g*g*.9)*.75*step(.5,N.z);
    c=mix(c,vec3(1.6,1.35,1.3),uHot);
  }
  o=vec4(c,tone);
}`
const QUAD = `#version 300 es
out vec2 v; void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}`
const BGF = COMMON + `in vec2 v; out vec4 o; void main(){o=vec4(bgCol(v),1.);}`
const BLUR = `#version 300 es
precision highp float; in vec2 v; uniform sampler2D uS; uniform vec2 uDir; uniform float uTh; out vec4 o;
void main(){ vec3 c=vec3(0); float w=0.; for(int i=-6;i<=6;i++){float k=exp(-float(i*i)/14.);vec3 s=texture(uS,v+uDir*float(i)).rgb;
 if(uTh>0.)s*=smoothstep(uTh,uTh+.5,max(s.r,max(s.g,s.b))); c+=s*k;w+=k;} o=vec4(c/w,1.);}`
const POST = COMMON + `
in vec2 v; uniform sampler2D uS,uB,uTx; uniform vec2 uOut; uniform float uPx,uPower,uWipe,uBloom,uRing,uFlash,uTxA; out vec4 o;
float bayer(ivec2 p){ int x=p.x&3,y=p.y&3; int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[y*4+x])+.5)/16.; }
vec3 pal(int i){ return i>=3?vec3(.765,.812,.631):i==2?vec3(.545,.584,.427):i==1?vec3(.302,.325,.235):vec3(.115,.12,.105); }
void main(){
  vec2 fc=gl_FragCoord.xy; ivec2 g=ivec2(fc/uPx), sz=textureSize(uS,0); float by=bayer(g);
  vec2 q=(v-.5)*vec2(uOut.x/uOut.y,1.);
  bool low=uEra.x+uEra.y>.5; vec3 c; vec4 s=texelFetch(uS,min(g,sz-1),0);
  vec2 tuv=vec2(v.x,1.-v.y); float tx=low?texelFetch(uTx,ivec2(g.x,textureSize(uTx,0).y-1-g.y),0).a:texture(uTx,tuv).a; tx*=uTxA;
  if(low){
    c=mix(s.rgb,vec3(1.),tx); c=floor(c*31.+by*.9)/31.;
    vec2 f=fract(fc/uPx); float grid=step(1./uPx*1.01,f.x)*step(1./uPx*1.01,f.y);
    c*=mix(.88,1.,grid);
    float d=(float(g.x)/float(sz.x)+(1.-float(g.y)/float(sz.y))*.45)/1.45, w=uWipe*1.25-.08;
    if(d>w){ float tone=min(s.a,1.-tx); float sh=texelFetch(uS,clamp(g+ivec2(-1,1),ivec2(0),sz-1),0).a;
      int i=int(floor(tone*3.+.5)); vec3 l=pal(i); if(i==3&&sh<.6)l*=.90;
      l*=mix(1.05,1.,grid); l*=1.-.16*dot(q,q); c=l*uPower;
    } else { float k=1.-smoothstep(0.,.13,w-d); k=floor(k*4.+by)/4.; c=mix(c,vec3(1.,.95,.8),k*.85); }
  } else {
    c=texture(uS,v).rgb+texture(uB,v).rgb*uBloom;
    c+=(by-.5)*.03*uEra.z; c*=1.-uEra.z*.10*mod(float(g.y),2.); c*=1.-uEra.z*.35*dot(q,q);
    if(uRing>0.&&uRing<1.){ float r=length(q),R=uRing*1.35,a=atan(q.y,q.x),f=(1.-uRing)*(1.-uRing);
      c+=vec3(1.,.62,.62)*f*(exp(-abs(r-R)*70.)*1.3+exp(-abs(r-R)*9.)*.35);
      for(int i=0;i<3;i++){float fi=float(i); float ar=smoothstep(.15,1.,.5+.5*cos(a+fi*2.1-uRing*(5.+fi)));
        c+=vec3(1.,.35,.42)*f*ar*ar*exp(-abs(r-R*(.45+.17*fi))*90.);} }
    c+=vec3(1.,.55,.52)*uFlash*exp(-dot(q,q)*3.5); c=mix(c,vec3(.75,.78,.86),tx*.8);
  }
  o=vec4(c,1.);
}`

// ---------- Texto de píxel 5x7 para el copyright de cada época ----------
const GLY = {
  M: '10001110111010110101100011000110001', E: '11111100001000011110100001000011111', G: '01110100011000010111100011000101110',
  U: '10001100011000110001100011000101110', 0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110',
  2: '01110100010000100010001000100011111', 6: '00110010001000011110100011000101110', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100', '-': '00000000000000011111000000000000000', '(': '00010001000100001000010000010000010', ')': '01000001000001000010000100010001000', C: '01110100011000010000100001000101110', ' ': '0'.repeat(35)
}
function pixText(g, s, cx, y, k) {
  let x = Math.round(cx - (s.length * 6 - 1) * k / 2)
  for (const ch of s) { const b = GLY[ch] || GLY[' ']; for (let i = 0; i < 35; i++) if (b[i] === '1') g.fillRect(x + (i % 5) * k, y + (i / 5 | 0) * k, k, k); x += 6 * k }
}

// ---------- Sonido: la misma melodía de 4 notas en cada generación ----------
const MOTIF = [587.33, 880, 1318.51, 1479.98] // Re La Mi Fa#
export function scoreMegu(ctx, dest, off = 0, t0 = ctx.currentTime) {
  const at = t => t0 + t - off, ok = t => t - off > -.01
  const master = ctx.createDynamicsCompressor(); master.threshold.value = -12; master.ratio.value = 8; const trim = ctx.createGain(); trim.gain.value = .85; master.connect(trim).connect(dest)
  const wet = ctx.createConvolver(), n = ctx.sampleRate * 3 | 0, ir = ctx.createBuffer(2, n, ctx.sampleRate)
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2 }
  wet.buffer = ir; const wg = ctx.createGain(); wg.gain.value = .55; wet.connect(wg).connect(master)
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
  const env = (t, g, a, d) => { const e = ctx.createGain(); e.gain.setValueAtTime(0, at(t)); e.gain.linearRampToValueAtTime(g, at(t) + a); e.gain.exponentialRampToValueAtTime(.0001, at(t) + a + d); return e }
  const osc = (t, f, type, g, a, d, o = {}) => {
    if (!ok(t)) return
    const s = ctx.createOscillator(), e = env(t, g, a, d); s.type = type; s.frequency.setValueAtTime(f, at(t)); s.detune.value = o.det || 0
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, at(t) + a + d)
    let last = s
    if (o.lp) { const l = ctx.createBiquadFilter(); l.frequency.setValueAtTime(o.lp[0], at(t)); l.frequency.exponentialRampToValueAtTime(o.lp[1], at(t) + (o.lp[2] || d)); s.connect(l); last = l }
    if (o.fm) { const m = ctx.createOscillator(), mg = env(t, f * o.fm, .002, d * .5); m.frequency.value = f * 3.5; m.connect(mg).connect(s.frequency); m.start(at(t)); m.stop(at(t) + a + d) }
    last.connect(e); e.connect(master); if (o.wet) { const w = ctx.createGain(); w.gain.value = o.wet; e.connect(w).connect(wet) }
    s.start(at(t)); s.stop(at(t) + a + d + .05)
  }
  const noise = (t, a, d, g, type, f0, f1, w = 0) => {
    if (!ok(t)) return
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), e = env(t, g, a, d); s.buffer = nb; s.loop = true; b.type = type; b.Q.value = 1.2
    b.frequency.setValueAtTime(f0, at(t)); b.frequency.exponentialRampToValueAtTime(f1, at(t) + a + d)
    s.connect(b).connect(e); e.connect(master); if (w) { const x = ctx.createGain(); x.gain.value = w; e.connect(x).connect(wet) }
    s.start(at(t)); s.stop(at(t) + a + d + .05)
  }
  // interruptor + 8 bits
  noise(.02, .001, .035, .5, 'bandpass', 2600, 900); osc(.03, 95, 'sine', .4, .002, .09)
  const penta = [147, 165, 220, 247, 294, 330, 440, 494, 587]
  for (const p of PIECES) { osc(p.land, penta[8 - p.r], 'square', .07, .001, .055); noise(p.land, .001, .025, .10, 'lowpass', 2500, 600) }
  MOTIF.forEach((f, i) => osc(T.ding + i * .075, f, 'square', .11, .002, i === 3 ? .55 : .1))
  // 32 bits: campana digital
  noise(T.wipe, .3, .35, .10, 'bandpass', 700, 7500, .3)
  for (let i = 0; i < 8; i++) osc(T.wipe + .04 + i * .07, MOTIF[i % 4] * (i > 3 ? 2 : 1), 'triangle', .12, .002, .4, { fm: 1.2, wet: .35 })
  // 128 bits: vacío, coro, melodía lenta
  noise(T.dolly - .05, .9, .9, .13, 'lowpass', 180, 1500, .8)
  for (const [f, d] of [[36.7, 0], [73.4, -6], [73.4, 7], [110, 4], [146.8, -5]]) osc(T.dolly, f, f < 40 ? 'sine' : 'sawtooth', f < 40 ? .3 : .07, 1, 2.1, { det: d, lp: [160, 900, 2.4], wet: .5 })
  MOTIF.forEach((f, i) => { osc(3.55 + i * .3, f / 2, 'sine', .15, .03, 1.5, { wet: 1.1 }); osc(3.55 + i * .3, f, 'triangle', .035, .03, 1, { wet: 1.2 }) })
  // subida
  noise(T.beams, .98, .06, .20, 'bandpass', 300, 6000, .4)
  if (ok(T.beams)) osc(T.beams, 73, 'sawtooth', .09, .98, .06, { to: 587, lp: [300, 5000, 1], wet: .4 }); else noise(off + .01, .27, .04, .2, 'bandpass', 500, 6000, .4)
  // HD: golpe y acorde
  osc(T.burst, 120, 'sine', .8, .003, 1.3, { to: 32 }); noise(T.burst, .002, .5, .28, 'lowpass', 5000, 200, .9)
  for (const [f, g] of [[73.4, .11], [146.8, .08], [220, .07], [329.6, .055], [370, .055], [440, .045], [587.3, .04]]) for (const d of [-8, 8]) osc(T.burst, f, 'sawtooth', g * .6, .02, 3, { det: d, lp: [3800, 350, 2.6], wet: .7 })
  MOTIF.forEach((f, i) => { osc(5.78 + i * .17, f, 'triangle', .15, .004, 1.4, { fm: .5, wet: .9 }); osc(5.78 + i * .17, f * 2, 'sine', .045, .004, 1.2, { wet: 1 }) })
  noise(T.word, .14, .3, .06, 'bandpass', 900, 4500, .5)
  // vuelo al nav y guiño final de 8 bits
  noise(T.fly, .35, .3, .08, 'bandpass', 500, 3500, .4)
  osc(T.end - .08, 1174.7, 'square', .045, .001, .07); osc(T.end, 1760, 'square', .045, .001, .22)
  return master
}

// ---------- Motor ----------
function engine(cv, opt) {
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) return null
  const prog = (v, f) => {
    const p = gl.createProgram()
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h) }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n) }
    return { p, u }
  }
  const P = { scene: prog(VS, FS), bg: prog(QUAD, BGF), blur: prog(QUAD, BLUR), post: prog(QUAD, POST) }
  const inst = new Float32Array(10 * 4200), ib = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW)
  const mesh = (data, withInst) => {
    const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    ;[[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o) })
    if (withInst) { gl.bindBuffer(gl.ARRAY_BUFFER, ib); [[3, 3, 0], [4, 3, 12], [5, 4, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(l, 1) }) }
    return { vao, n: data.length / 8 }
  }
  const BOX = mesh(box(), true), SOLID = mesh(solidM(), false), EMPTY = gl.createVertexArray()

  // torres: cada una es un dato tuyo
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const mem = opt.memory?.length ? opt.memory : null, towers = []
  for (let i = -8; i <= 8; i++) for (let j = -9; j <= 7; j++) {
    const x = i * 4.6 + (rnd() - .5) * 1.6, z = j * 4.6 + (rnd() - .5) * 1.6, r = Math.hypot(x, z)
    towers.push({ x, z, r, w: 1.5 + rnd() * 1.5, k: 0, q: rnd() })
  }
  towers.sort((a, b) => a.r - b.r)
  towers.forEach((o, i) => { o.k = mem ? clamp(mem[i % mem.length] * (.75 + .25 * o.q)) : o.q ** 1.5; o.top = o.r < 30 ? -13 + o.k * 6.5 : -13 + o.k * 20 })
  const beams = towers.filter(o => o.r > 7 && o.r < 34).filter((_, i) => i % 2 === 0).slice(0, 52)

  const tex = (w, h, filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h } }
  let rt = null
  function targets(w, h, aa) {
    if (rt && rt.w === w && rt.h === h) return rt
    if (rt) { for (const x of [rt.s, rt.a, rt.b]) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f) } rt.rb.forEach(r => gl.deleteRenderbuffer(r)); gl.deleteFramebuffer(rt.ms) }
    const s = tex(w, h, gl.LINEAR), bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2), a = tex(bw, bh, gl.LINEAR), b = tex(bw, bh, gl.LINEAR)
    const ms = gl.createFramebuffer(), rb = [gl.RGBA8, gl.DEPTH_COMPONENT24].map((fmt, i) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, aa, fmt, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); return r })
    return rt = { w, h, s, a, b, ms, rb }
  }
  const tc = document.createElement('canvas'), tg = tc.getContext('2d'), tt = gl.createTexture(); let tkey = ''
  function text(era, w, h, dpr, ding) {
    const key = [era, w, h, ding].join(); if (key === tkey) return; tkey = key
    tc.width = w; tc.height = h; tg.fillStyle = '#fff'
    if (era < 2) {
      const cell = h / viewH(era, w, h), k = era ? 2 : 1
      if (ding) pixText(tg, 'MEGU', w / 2, Math.round(h / 2 + cell * 4.6), k + 1)
      pixText(tg, (era ? '(C)1989-1996' : '(C)1989') + (w > 140 ? ' MEGU' : ''), w / 2, h - 7 * 1 - (era ? 12 : 8), 1)
    } else {
      const px = era === 2 ? 13 * h / 480 : 13 * dpr
      tg.font = `500 ${px}px ${opt.font || 'Manrope, system-ui, sans-serif'}`; tg.textAlign = 'center'
      tg.fillText(era === 2 ? '© 1989–2001 Megu' : '© 1989–' + new Date().getFullYear() + ' Megu', w / 2, h - px * 2.4)
    }
    gl.bindTexture(gl.TEXTURE_2D, tt); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
  }
  // altura visible en unidades de bloque; en 8/32 bits cada bloque mide píxeles enteros
  function viewH(era, w, h) { const want = Math.max(18, 16.5 * h / w); return era < 2 ? h / Math.max(1, Math.floor(h / want)) : want }

  function matrix(cam, tgt, fov, asp, near, far) {
    let z = cam.map((c, i) => c - tgt[i]); const l = Math.hypot(...z); z = z.map(a => a / l)
    const xl = Math.hypot(z[2], z[0]), x = [z[2] / xl, 0, -z[0] / xl], y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]
    const f = 1 / Math.tan(fov / 2), A = (far + near) / (near - far), B = 2 * far * near / (near - far), d = v => -(v[0] * cam[0] + v[1] * cam[1] + v[2] * cam[2]), m = []
    const X = [...x, d(x)], Y = [...y, d(y)], Z = [...z, d(z)]
    for (let i = 0; i < 4; i++) m.push(X[i] * f / asp, Y[i] * f, Z[i] * A + (i === 3 ? B : 0), -Z[i])
    return m
  }
  const finalH = asp => Math.max(25, 25 / asp)

  function render(t) {
    const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.max(2, Math.round(innerWidth * dpr)), Hh = Math.max(2, Math.round(innerHeight * dpr)), asp = W / Hh
    if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh }
    const era = t < T.wipe + .62 ? 0 : t < T.dolly + .22 ? 1 : t < T.burst ? 2 : 3
    let px = era === 0 ? Math.max(1, Math.round(Hh / 144)) : era === 1 ? Math.max(1, Math.round(Hh / 216)) : era === 2 ? Math.max(1, Hh / 480) : 1
    const w = Math.ceil(W / px), h = Math.ceil(Hh / px), E = [0, 0, 0, 0]; E[era] = 1
    const R = targets(w, h, era < 2 ? 0 : 4)
    text(era, w, h, dpr, t > T.ding)
    // cámara: de casi ortográfica (plana) a gran angular (dolly zoom) y de vuelta
    const a = io(seg(t, T.dolly, 4.15)), b = io(seg(t, 3.7, T.burst + .1)), c = out(seg(t, T.burst, 6.9))
    const h0 = viewH(era < 2 ? era : 2, w, h), H = mix(mix(h0, Math.max(27, 21 / asp), a), finalH(asp), c)
    const fov = mix(mix(.06, 1.02, a), .06, io(seg(t, T.burst + .05, 6.7)))
    const yaw = mix(mix(-.62 * a, .42, b), 0, c), pit = mix(mix(.40 * a, -.10, b), 0, c)
    const tgt = [0, mix(mix(-1, -2.2, a), 0, c), 0], D = H / 2 / Math.tan(fov / 2)
    const cam = [tgt[0] + D * Math.sin(yaw) * Math.cos(pit), tgt[1] + D * Math.sin(pit), D * Math.cos(yaw) * Math.cos(pit)]
    const VP = matrix(cam, tgt, fov, asp, Math.max(.5, D - 60), D + 130)
    // instancias
    let n = 0; const put = (x, y, z, sx, sy, sz, k, v) => { inst.set([x, y, z, sx, sy, sz, k, v, 0, 0], n * 10); n++ }
    const solid = t >= T.burst, pulse = seg(t, T.beams + .35, T.burst)
    if (!solid) for (const q of VOX) {
      const u = (q.land - t) / .32; if (u > 1) continue
      const fall = u > 0 ? Math.ceil(u * 13) : 0, z = 1 + 1.4 * a
      const j = pulse ** 3 * .10, jj = Math.sin(q.x * 12.9 + q.y * 78.2 + t * 60)
      put(q.x + jj * j, q.y + fall, 0, 1, 1, z, 0, u <= 0 && t - q.land < .045 ? 1 : 0)
    }
    const sink = io(seg(t, T.burst, 6.35))
    if (t > T.dolly && sink < 1) for (const o of towers) {
      const g = out(seg(t, T.dolly + .2 + o.r * .012, T.dolly + 1.3 + o.r * .016)); if (g <= 0) continue
      const top = mix(-34, o.top, g) - sink * 30, lit = Math.exp(-Math.abs(t - T.beams - o.q * .3) * 6)
      put(o.x, top - 20, o.z, o.w, 40, o.w, 1, lit * 2)
    }
    const nBox = n
    if (t > T.beams && t < T.burst + .02) beams.forEach(o => {
      const s0 = seg(t, T.beams + o.q * .3, T.burst) ** 1.7, top = o.top
      for (let i = 0; i < 64; i++) {
        const s = s0 - i * .0055 * (.4 + s0); if (s <= 0) break
        const m = 1 - s, y = m * m * top + 2 * m * s * (top + 19), x = m * m * o.x + 2 * m * s * o.x * 1.05, z = m * m * o.z + 2 * m * s * o.z * 1.05, k = 1 - i / 64
        put(x, y, z, .24 * k, .24 * k + .1, .24 * k, 2, k * k)
      }
    })
    gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, n * 10)

    const common = p => { gl.useProgram(p.p); gl.uniform4fv(p.u.uEra, E); gl.uniform2f(p.u.uRes, w, h); gl.uniform1f(p.u.uT, t); gl.uniform1f(p.u.uHalo, Math.exp(-Math.max(0, t - T.burst) * 1.9) * .9) }
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.ms); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.bindVertexArray(EMPTY); common(P.bg); gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.enable(gl.DEPTH_TEST); common(P.scene); const u = P.scene.u
    gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uCam, cam); gl.uniform1f(u.uD, D)
    gl.uniform1f(u.uLit, solid ? 1 - io(seg(t, 6.2, 6.85)) : a); gl.uniform1f(u.uHeat, pulse ** 2 * .85); gl.uniform1f(u.uHot, solid ? 1 - seg(t, T.burst + .02, T.burst + .5) : 0)
    gl.uniform1f(u.uGlint, mix(-16, 20, seg(t, 6.0, 6.75))); gl.uniform1f(u.uSolid, 0)
    gl.uniform1f(u.uYaw, -Math.PI * 2 * (1 - out(seg(t, T.burst, 6.8))))
    gl.bindVertexArray(BOX.vao); if (nBox) gl.drawArraysInstanced(gl.TRIANGLES, 0, BOX.n, nBox)
    if (solid && !render.hideM) { gl.uniform1f(u.uSolid, 1); gl.bindVertexArray(SOLID.vao); gl.vertexAttrib3f(4, 1, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, SOLID.n) }
    if (n > nBox) { // estelas, aditivas
      gl.uniform1f(u.uSolid, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(BOX.vao); gl.bindBuffer(gl.ARRAY_BUFFER, ib)
      const o = nBox * 40;[[3, 3, 0], [4, 3, 12], [5, 4, 24]].forEach(([l, k, q]) => gl.vertexAttribPointer(l, k, gl.FLOAT, false, 40, o + q))
      gl.drawArraysInstanced(gl.TRIANGLES, 0, BOX.n, n - nBox)
      ;[[3, 3, 0], [4, 3, 12], [5, 4, 24]].forEach(([l, k, q]) => gl.vertexAttribPointer(l, k, gl.FLOAT, false, 40, q))
      gl.depthMask(true); gl.disable(gl.BLEND)
    }
    gl.disable(gl.DEPTH_TEST)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.s.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.bindVertexArray(EMPTY); gl.activeTexture(gl.TEXTURE0)
    if (era > 1) {
      gl.useProgram(P.blur.p); gl.uniform1i(P.blur.u.uS, 0); gl.viewport(0, 0, R.a.w, R.a.h); const r = R.a.h / 300
      for (const [src, dst, x, y, th] of [[R.s, R.a, 1, 0, .55], [R.a, R.b, 0, 1, 0], [R.b, R.a, 3, 0, 0], [R.a, R.b, 0, 3, 0]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform2f(P.blur.u.uDir, x * r / R.a.w, y * r / R.a.h); gl.uniform1f(P.blur.u.uTh, th); gl.drawArrays(gl.TRIANGLES, 0, 3) }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, Hh); common(P.post); const o = P.post.u
    ;[[R.s.t, 'uS'], [R.b.t, 'uB'], [tt, 'uTx']].forEach(([x, nme], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(o[nme], i) }); gl.activeTexture(gl.TEXTURE0)
    gl.uniform2f(o.uOut, W, Hh); gl.uniform1f(o.uPx, px); gl.uniform1f(o.uPower, Math.floor(seg(t, .08, .34) * 5) / 5); gl.uniform1f(o.uWipe, seg(t, T.wipe, T.wipe + .55) * (t > T.wipe ? 1 : 0))
    gl.uniform1f(o.uBloom, era === 2 ? .45 + pulse * .5 : 1.1 * (1 - io(seg(t, 5.9, 6.85)))); gl.uniform1f(o.uRing, seg(t, T.burst, T.burst + 1.15)); gl.uniform1f(o.uFlash, solid ? .5 * (1 - seg(t, T.burst, T.burst + .28)) ** 2 : 0)
    gl.uniform1f(o.uTxA, era < 2 ? (t > .34 ? 1 : 0) : era === 2 ? seg(t, 3.5, 3.9) * (1 - pulse) : seg(t, 6.6, 6.9)); gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return { render, finalH, free: () => gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

// ---------- Entrada ----------
let live = null
export function bootMegu(opt = {}) {
  live?.kill()
  const logo = $(opt.logo), start = opt.short ? T.short : 0
  let finish; const done = new Promise(r => finish = r)
  const reveal = () => { if (!reveal.did) { reveal.did = 1; opt.onReveal?.() } }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches && !opt.manual
  const root = document.createElement('div'), cv = document.createElement('canvas')
  root.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:hidden;cursor:none;touch-action:none'; root.setAttribute('aria-hidden', 'true')
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:#0b0c10'; root.append(cv)
  let eng = null; if (!calm) try { eng = engine(cv, opt) } catch (e) { console.warn('megu-boot:', e) }
  if (!eng) { reveal(); opt.onDone?.(); finish(); return { done, skip() { } } }

  // copia exacta del logo del nav, alineada sobre la M de la escena
  let ghost = null, base, mk
  if (logo) {
    base = logo.getBoundingClientRect()
    const m = typeof opt.mark === 'number' ? { left: base.left, top: base.top, width: base.width * opt.mark, height: base.height } : ($(opt.mark) || logo).getBoundingClientRect()
    mk = { x: m.left - base.left, y: m.top - base.top, w: m.width, h: m.height }
    ghost = logo.cloneNode(true)
    // estilos ya calculados: la copia se ve igual aunque tu CSS dependa de ids o de la posición en el DOM
    const src = [logo, ...logo.querySelectorAll('*')];[ghost, ...ghost.querySelectorAll('*')].forEach((e, i) => { const c = getComputedStyle(src[i]); let css = ''; for (const k of c) if (!/^(transition|animation|visibility)/.test(k)) css += `${k}:${c.getPropertyValue(k)};`; e.removeAttribute('id'); e.style.cssText = css })
    const wrap = document.createElement('div'), cs = getComputedStyle(logo); wrap.style.cssText = `position:absolute;left:0;top:0;width:${base.width}px;height:${base.height}px;transform-origin:0 0;visibility:hidden;font:${cs.font};letter-spacing:${cs.letterSpacing};color:${cs.color}`
    ghost.style.margin = 0; wrap.append(ghost); root.append(wrap); ghost = wrap; logo.style.visibility = 'hidden'
  }
  document.body.append(root)

  function frame(t) {
    eng.render.hideM = !!ghost && t >= T.word
    if (t < T.fly + .5) eng.render(t)
    if (ghost) {
      ghost.style.visibility = t >= T.word - .06 ? 'visible' : 'hidden'
      const W = innerWidth, H = innerHeight, s0 = 13 / eng.finalH(W / H) * H / mk.w, w = io(seg(t, T.word, T.word + .55)), f = io(seg(t, T.fly, T.end))
      const fit = Math.min(s0, W * .84 / base.width), s1 = mix(s0, fit, w)
      const mx = W / 2 - (mk.x + mk.w / 2) * s1, my = H / 2 - (mk.y + mk.h / 2) * s1
      const x = mix(mx, W / 2 - base.width / 2 * s1, w), s = Math.exp(mix(Math.log(s1), 0, f)), k = s1 === 1 ? f : (s1 - s) / (s1 - 1)
      ghost.style.transform = `translate(${mix(x, base.left, k)}px,${mix(my, base.top, k)}px) scale(${s})`
      const cut = mk.x + mk.w * 1.03, right = mix(base.width - cut, -base.width * .1, w)
      ghost.style.clipPath = w >= 1 ? 'none' : `inset(-30% ${right}px -30% -10%)`
    }
    cv.style.opacity = 1 - io(seg(t, T.fly, T.fly + .5))
    if (t >= T.fly) reveal()
  }

  let raf = 0, t0 = performance.now(), gain = null, actx = null, own = false, jump = 0, dead = false
  if (opt.sound !== false && !opt.manual) try {
    actx = opt.audioContext || (own = true, new AudioContext()); actx.resume?.(); gain = actx.createGain(); gain.gain.value = opt.volume ?? .8; gain.connect(actx.destination); scoreMegu(actx, gain, start, actx.currentTime + .05); t0 += 50
  } catch { }
  const now = () => start + Math.max(0, performance.now() - t0) / 1000 + jump
  function kill(cutAudio = true) {
    if (dead) return; dead = true; cancelAnimationFrame(raf); root.remove(); if (logo) logo.style.visibility = ''; eng.free(); live = null
    for (const e of ['keydown', 'pointerdown']) removeEventListener(e, skip, true)
    if (actx) { const g = gain, c = actx; if (cutAudio) g.gain.setTargetAtTime(0, c.currentTime, .05); setTimeout(() => { g.disconnect(); if (own) c.close() }, cutAudio ? 400 : 3500) }
    finish()
  }
  function skip(e) {
    if (e?.type === 'keydown' && (e.ctrlKey || e.metaKey || e.altKey)) return
    e?.preventDefault?.(); e?.stopPropagation?.()
    if (dead || now() >= T.fly) return; jump += T.fly - now(); gain?.gain.setTargetAtTime(0, actx.currentTime, .12); skip.did = 1
  }
  const pad = () => [...(navigator.getGamepads?.() || [])].some(g => g?.buttons.some(b => b.pressed)); let held = pad()
  live = { kill }
  if (opt.manual) return { done, frame, kill, skip }
  setTimeout(() => { if (!dead) for (const e of ['keydown', 'pointerdown']) addEventListener(e, skip, true) }, 250)
  const loop = () => { const t = now(), p = pad(); if (p && !held) skip(); held = p; if (t >= T.end) { frame(T.end); kill(!!skip.did); opt.onDone?.(); return } frame(t); raf = requestAnimationFrame(loop) }
  frame(start); raf = requestAnimationFrame(loop)
  return { done, skip }
}
