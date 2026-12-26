// Decorações das 10 equipas, desenhadas em canvas. Coordenadas em METROS no espaço do carro.
// Atlas (W x 0,625 W): 1/4 lado esquerdo (+X), 1/4 lado direito (-X), 1/2 vista de cima. O canto livre por cima do bico, no lado
// esquerdo, guarda as costas da asa traseira (o que se vê na câmara de perseguição). Alpha < 1 = folha metálica (dourados, cromados).
import * as THREE from 'three';
import { APARELHO } from '../core/aparelho.js';
import { soltaCanvas } from '../render/memoria.js';
import { TEAMS, MARCAS_REAIS } from '../core/config.js';
import { REAIS, ESTILO_REAL } from './marcas.js';
import { url } from '../core/assets.js';
import { diz } from '../core/lingua.js';

const FONTS = ['anton', 'saira-xc-900', 'orbitron-900', 'michroma', 'audiowide', 'exo2-900i', 'teko-700', 'oxanium-800', 'bungee', 'blackops', 'racing', 'krona', 'playfair-900i', 'cinzel-900', 'pacifico', 'righteous', 'zendots', 'kanit-900i', 'barlow-cond-800i', 'barlow-700', 'unbounded-900', 'rubikmono', 'chakra-700i', 'lobster', 'montserrat-900', 'spacegrotesk-700', 'squada', 'bigshoulders-900', 'archivo-exp-900', 'archivo-exp-700'];
let fontsP = null, fontsOk = false;
export const fontsReady = () => fontsOk;
export function loadLiveryFonts() {
  return (fontsP ??= Promise.all(FONTS.map(async (n) => { const f = new FontFace(n, `url("${url(`assets/textures/car/fonts/${n}.woff2`)}")`); document.fonts.add(await f.load()); })).then(() => { fontsOk = true; }));
}

// ------------------------------------------------------------------ caneta em metros
const TAU = Math.PI * 2, REF = 100;
class Pen {
  constructor(g, kind, W, H) {
    this.g = g; this.kind = kind; const sx = W / 5.8, h4 = H / 4; g.save();
    if (kind === 'L' || kind === 'R') { const y0 = kind === 'L' ? 0 : h4; g.beginPath(); g.rect(0, y0, W, h4); g.clip(); g.transform(sx, 0, 0, -h4 / 1.1, 2.6 * sx, y0 + h4); this.box = [-2.6, 0, 3.2, 1.1]; }
    else if (kind === 'T') { g.beginPath(); g.rect(0, 2 * h4, W, 2 * h4); g.clip(); g.transform(sx, 0, 0, -2 * h4 / 2.1, 2.6 * sx, 3 * h4); this.box = [-2.6, -1.05, 3.2, 1.05]; }
    else if (kind === 'B') { const k = 1.6, sy = h4 / 1.1; g.beginPath(); g.rect((1.27 + 2.6) * sx, 0, 1.6 * sx, 0.37 * sy); g.clip(); g.transform(sx * k, 0, 0, -sy * k, (2.07 + 2.6) * sx, h4 - (0.73 - 0.75 * k) * sy); this.box = [-0.5, 0.75, 0.5, 0.985]; }
    else { const o = kind === 'PL' ? 1.28 : 2.08, sy = h4 / 1.1; g.beginPath(); g.rect((o + 2.6 - 0.01) * sx, h4, 0.8 * sx, 0.37 * sy); g.clip(); g.transform(sx, 0, 0, -sy, (o - 2.27 + 2.6) * sx, 2 * h4 - 0.735 * sy); this.box = [2.25, 0, 3.07, 0.37]; }
    this.mir = kind === 'L' || kind === 'PL' ? -1 : 1;
  }
  done() { this.g.restore(); }
  grad(a, b, c, d, ...st) { const q = this.g.createLinearGradient(a, b, c, d); st.forEach((s, i) => Array.isArray(s) ? q.addColorStop(s[0], s[1]) : q.addColorStop(i / (st.length - 1), s)); return q; }
  radial(x, y, r, ...st) { const q = this.g.createRadialGradient(x, y, 0, x, y, r); st.forEach((s, i) => q.addColorStop(i / (st.length - 1), s)); return q; }
  fill(c) { const [a, b, d, e] = this.box; this.g.fillStyle = c; this.g.fillRect(a, b, d - a, e - b); return this; }
  rect(a, b, c, d, col) { this.g.fillStyle = col; this.g.fillRect(a, b, c - a, d - b); return this; }
  trace(pts) { const g = this.g; g.beginPath(); pts.forEach((p, i) => { if (!i) g.moveTo(p[0], p[1]); else if (p.length === 2) g.lineTo(p[0], p[1]); else if (p.length === 4) g.quadraticCurveTo(...p); else g.bezierCurveTo(...p); }); return g; }
  /** pontos: [x,y] reta, [cx,cy,x,y] quadrática, [c1x,c1y,c2x,c2y,x,y] cúbica */
  poly(pts, col, foil) { const g = this.trace(pts); g.closePath(); g.fillStyle = col; g.fill(); if (foil) this.foil(() => g.fill()); return this; }
  line(pts, w, col, foil, cap = 'butt') { const g = this.trace(pts); g.lineWidth = w; g.lineCap = cap; g.lineJoin = 'miter'; g.strokeStyle = col; g.stroke(); if (foil) this.foil(() => g.stroke()); return this; }
  circle(x, y, r, col, foil) { const g = this.g; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = col; g.fill(); if (foil) this.foil(() => g.fill()); return this; }
  ring(x, y, r, w, col, foil, a = 0, b = TAU) { const g = this.g; g.beginPath(); g.arc(x, y, r, a, b); g.lineWidth = w; g.strokeStyle = col; g.stroke(); if (foil) this.foil(() => g.stroke()); return this; }
  foil(f, k = 0.3) { const g = this.g; g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = g.strokeStyle = `rgba(0,0,0,${k})`; f(); g.restore(); return this; }
  alpha(a, f) { this.g.save(); this.g.globalAlpha *= a; f(this); this.g.restore(); return this; }
  clip(pts, f) { this.g.save(); this.trace(pts).closePath(); this.g.clip(); f(this); this.g.restore(); return this; }
  /** Referencial local onde +x = sentido de leitura e +y = para baixo. read (só em cima): 'front' lê-se de frente, 'back' de trás. */
  at(x, y, k, { slope = 0, read = 'front', skew = 0 } = {}, f) {
    const g = this.g; g.save(); g.translate(x, y); if (this.kind === 'T') g.rotate(read === 'front' ? Math.PI / 2 : read === 'back' ? -Math.PI / 2 : read === 'rear' ? Math.PI : 0); g.rotate(slope); g.scale(this.mir * k, -k); if (skew) g.transform(1, 0, -Math.tan(skew), 1, 0, 0); f(g); g.restore(); return this;
  }
  /** Texto: h = altura das maiúsculas (m); fit = largura máxima (m); align em relação ao sentido de leitura. */
  text(s, x, y, h, { font = 'anton', color = '#fff', stroke, sw = 0.1, align = 'center', sp = 0, fit = 0, shadow, foil, ...o } = {}) {
    const g = this.g; g.save(); g.font = `${REF}px "${font}"`; g.letterSpacing = sp * REF + 'px'; const cap = g.measureText('H').actualBoundingBoxAscent || 70, w = g.measureText(s).width - sp * REF; g.restore();
    let k = h / cap; if (fit && w * k > fit) k = fit / w;
    this.at(x, y, k, o, () => {
      g.font = `${REF}px "${font}"`; g.letterSpacing = sp * REF + 'px'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const x0 = align === 'center' ? -w / 2 : align === 'right' ? -w : 0, y0 = cap / 2; g.lineJoin = 'miter'; g.miterLimit = 3;
      if (shadow) { g.fillStyle = shadow[0]; g.fillText(s, x0 + shadow[1] * cap, y0 + shadow[2] * cap); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = sw * cap * 2; g.strokeText(s, x0, y0); }
      g.fillStyle = color; g.fillText(s, x0, y0); if (foil) this.foil(() => g.fillText(s, x0, y0));
    }); return w * k;
  }
  /** Logótipo de patrocinador centrado em (x, y): h = altura (m), fit = largura máxima (m). */
  logo(id, x, y, h, color = '#fff', { fit = 0, c2, align = 'center', ...o } = {}) {
    const L = LOGOS[id], g = this.g; g.save(); g.font = `${REF}px "${L.font}"`; const cap = g.measureText('H').actualBoundingBoxAscent, tk = (L.th || 0.62) * 100 / cap; g.letterSpacing = (L.sp || 0) * REF + 'px'; const tw = L.t ? (g.measureText(L.t).width - (L.sp || 0) * REF) * tk : 0; g.restore();
    const iw = L.icon ? (L.iw || 100) + (L.t ? L.gap ?? 16 : 0) : 0, w = iw + tw; let k = h / 100; if (fit && w * k > fit) k = fit / w;
    this.at(x, y, k, o, () => {
      g.translate(align === 'center' ? -w / 2 : align === 'right' ? -w : 0, -50); g.fillStyle = g.strokeStyle = color; g.lineCap = 'butt'; g.lineJoin = 'miter';
      if (L.icon) { g.save(); L.icon(g, color, c2 || color); g.restore(); }
      if (L.t) { g.translate(iw, L.sub ? (L.ty || 0) + 8 + (L.th || 0.62) * 100 : 50 + (L.th || 0.62) * 50 + (L.ty || 0)); g.save(); g.scale(tk, tk); g.font = `${REF}px "${L.font}"`; g.letterSpacing = (L.sp || 0) * REF + 'px'; g.textAlign = 'left'; g.fillStyle = color; g.fillText(L.t, 0, 0); g.restore();
        if (L.sub) { g.font = '100px "barlow-700"'; g.letterSpacing = '0px'; const sw = g.measureText(L.sub).width, n = L.sub.length, sk = 0.2; g.letterSpacing = Math.max(0, (tw / sk - sw) / (n - 1)) + 'px'; g.translate(0, 26); g.scale(sk, sk); g.fillStyle = c2 || color; g.fillText(L.sub, 0, 0); } }
    }); return w * k;
  }
}

// ------------------------------------------------------------------ patrocinadores inventados (ícone em caixa 100x100, y para baixo)
const P = (g, pts, close = true) => { g.beginPath(); pts.forEach((p, i) => i ? (p.length === 2 ? g.lineTo(...p) : p.length === 4 ? g.quadraticCurveTo(...p) : g.bezierCurveTo(...p)) : g.moveTo(...p)); if (close) g.closePath(); };
const C = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
export const LOGOS = {
  octana: { t: 'OCTANA', font: 'exo2-900i', iw: 78, icon: (g, a, b) => { P(g, [[44, 4], [80, 46, 80, 66], [80, 96, 42, 96], [4, 96, 4, 64], [4, 44, 44, 4]]); g.fill(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = b === a ? 'rgba(0,0,0,.35)' : b; P(g, [[4, 78], [40, 40, 80, 58], [80, 96, 42, 96], [4, 96, 4, 78]]); g.fill(); } },
  turbilhao: { t: 'TURBILHÃO', font: 'archivo-exp-700', th: 0.44, sp: 0.06, sub: diz('RELOJOARIA DE PRECISÃO'), ty: 10, iw: 92, icon: (g) => { g.lineWidth = 9; C(g, 46, 50, 41); g.stroke(); g.lineWidth = 7; P(g, [[46, 22], [46, 50], [66, 62]], false); g.stroke(); for (let i = 0; i < 12; i++) { g.save(); g.translate(46, 50); g.rotate(i * TAU / 12); g.fillRect(-1.5, -34, 3, i % 3 ? 5 : 10); g.restore(); } } },
  farol: { t: 'FAROL', font: 'montserrat-900', th: 0.5, sub: 'SEGUROS', ty: 4, iw: 74, icon: (g) => { P(g, [[24, 98], [30, 34], [46, 34], [52, 98]]); g.fill(); g.fillRect(27, 14, 22, 15); P(g, [[25, 12], [38, 0], [51, 12]]); g.fill(); g.globalAlpha *= 0.75; P(g, [[52, 18], [76, 6], [76, 36], [52, 26]]); g.fill(); P(g, [[24, 18], [0, 6], [0, 36], [24, 26]]); g.fill(); } },
  bica: { t: 'Bica', font: 'pacifico', th: 0.62, iw: 92, ty: 2, icon: (g) => { P(g, [[8, 42], [76, 42], [74, 92, 42, 92], [10, 92, 8, 42]]); g.fill(); g.lineWidth = 9; g.beginPath(); g.arc(76, 58, 13, -1.5, 1.5); g.stroke(); g.lineWidth = 7; for (const x of [28, 44, 60]) { P(g, [[x, 34], [x - 9, 24, x, 16], [x + 8, 8, x, 0]], false); g.stroke(); } } },
  trevo: { t: 'trevo', font: 'righteous', th: 0.66, iw: 96, icon: (g) => { for (const [x, y] of [[28, 28], [68, 28], [28, 66], [68, 66]]) { C(g, x, y, 22); g.fill(); } P(g, [[44, 46], [52, 46], [60, 100], [50, 100]]); g.fill(); } },
  nimbo: { t: 'nimbo', font: 'unbounded-900', th: 0.56, iw: 120, icon: (g) => { C(g, 32, 60, 26); g.fill(); C(g, 62, 42, 32); g.fill(); C(g, 92, 62, 24); g.fill(); g.fillRect(32, 58, 60, 28); } },
  caravela: { t: 'CARAVELA', font: 'krona', th: 0.44, sub: diz('CARGA MARÍTIMA'), ty: 8, iw: 88, icon: (g) => { P(g, [[4, 74], [88, 74], [72, 96, 46, 96], [18, 96, 4, 74]]); g.fill(); P(g, [[42, 4], [42, 66], [4, 66], [30, 40, 42, 4]]); g.fill(); P(g, [[50, 14], [86, 40, 78, 66], [50, 66]]); g.fill(); } },
  lince: { t: 'LINCE', font: 'blackops', th: 0.7, iw: 92, icon: (g) => { P(g, [[4, 2], [28, 26], [64, 26], [88, 2], [84, 60], [46, 98], [8, 60]]); g.fill(); g.globalCompositeOperation = 'destination-out'; P(g, [[20, 50], [40, 60], [22, 62]]); g.fill(); P(g, [[72, 50], [52, 60], [70, 62]]); g.fill(); g.globalCompositeOperation = 'source-over'; } },
  faisca: { t: 'FAÍSCA', font: 'racing', th: 0.72, iw: 60, icon: (g) => { P(g, [[42, 0], [4, 56], [28, 56], [16, 100], [60, 38], [34, 38], [54, 0]]); g.fill(); } },
  azulejo: { t: 'AZULEJO', font: 'michroma', th: 0.42, sub: 'BANCO DIGITAL', ty: 9, iw: 92, icon: (g) => { g.lineWidth = 7; g.strokeRect(5, 8, 84, 84); for (let i = 0; i < 4; i++) { g.save(); g.translate(47, 50); g.rotate(i * Math.PI / 2 + Math.PI / 4); P(g, [[0, 0], [20, -20, 0, -46], [-20, -20, 0, 0]]); g.fill(); g.restore(); } } },
  orvalho: { t: 'Orvalho', font: 'lobster', th: 0.66, iw: 62, icon: (g) => { P(g, [[30, 0], [60, 44, 60, 66], [60, 98, 30, 98], [0, 98, 0, 66], [0, 44, 30, 0]]); g.lineWidth = 8; g.fill(); } },
  bussola: { t: 'BÚSSOLA', font: 'oxanium-800', th: 0.56, iw: 96, icon: (g) => { P(g, [[48, 0], [57, 41], [96, 50], [57, 59], [48, 100], [39, 59], [0, 50], [39, 41]]); g.fill(); g.lineWidth = 5; C(g, 48, 50, 30); g.stroke(); } },
  pipoca: { t: 'PIPOCA!', font: 'bungee', th: 0.86 },
  gelo: { t: 'GIGAGELO', font: 'rubikmono', th: 0.6, iw: 84, icon: (g) => { g.lineWidth = 9; for (let i = 0; i < 3; i++) { g.save(); g.translate(42, 50); g.rotate(i * Math.PI / 3); P(g, [[0, -46], [0, 46]], false); g.stroke(); P(g, [[-14, -40], [0, -26], [14, -40]], false); g.stroke(); P(g, [[-14, 40], [0, 26], [14, 40]], false); g.stroke(); g.restore(); } } },
  mola: { t: 'MOLA', font: 'anton', th: 0.84, iw: 54, icon: (g) => { g.lineWidth = 11; P(g, [[4, 10], [50, 20], [4, 34], [50, 48], [4, 62], [50, 76], [4, 90]], false); g.stroke(); } },
  atrito: { t: 'ATRITO', font: 'exo2-900i', th: 0.8, sp: 0.04 },
  vaga: { t: 'VAGA', font: 'audiowide', th: 0.62, iw: 110, icon: (g) => { g.lineWidth = 12; for (const y of [30, 54, 78]) { P(g, [[2, y], [18, y - 26, 36, y - 4], [52, y + 14, 70, y - 4], [88, y - 24, 106, y]], false); g.stroke(); } } },
  nortada: { t: 'NORTADA', font: 'saira-xc-900', th: 0.86, iw: 92, icon: (g) => { P(g, [[0, 28], [92, 10], [92, 26], [0, 40]]); g.fill(); P(g, [[14, 52], [92, 36], [92, 52], [14, 64]]); g.fill(); P(g, [[34, 76], [92, 62], [92, 78], [34, 88]]); g.fill(); } },
  dragona: { t: 'DRAGONA', font: 'cinzel-900', th: 0.62, iw: 76, icon: (g) => { P(g, [[38, 0], [76, 18], [76, 56], [70, 84, 38, 100], [6, 84, 0, 56], [0, 18]]); g.fill(); g.globalCompositeOperation = 'destination-out'; P(g, [[38, 18], [58, 52], [38, 82], [18, 52]]); g.fill(); g.globalCompositeOperation = 'source-over'; } },
  galo: { t: 'GALO BRAVO', font: 'squada', th: 0.76, iw: 70, icon: (g) => { P(g, [[10, 96], [6, 50, 30, 36], [20, 22], [32, 24], [32, 8], [44, 20], [54, 4], [56, 26], [70, 40], [54, 44], [64, 74, 50, 96]]); g.fill(); } },
  pixelar: { t: 'PIXELAR', font: 'zendots', th: 0.54, iw: 80, icon: (g) => { for (const [x, y] of [[0, 0], [28, 0], [56, 28], [0, 28], [28, 56], [0, 56], [56, 0]]) g.fillRect(x, y + 8, 24, 24); } },
  cortica: { t: 'cortiça·lab', font: 'spacegrotesk-700', th: 0.6, iw: 80, icon: (g) => { C(g, 40, 50, 38); g.fill(); g.globalCompositeOperation = 'destination-out'; for (const [x, y, r] of [[28, 38, 7], [52, 34, 5], [44, 58, 9], [24, 64, 4], [60, 60, 4]]) { C(g, x, y, r); g.fill(); } g.globalCompositeOperation = 'source-over'; } },
  verniz: { t: 'VERNIZ+', font: 'archivo-exp-900', th: 0.62 },
  sardinha: { t: 'Sardinha Air', font: 'playfair-900i', th: 0.6, iw: 118, icon: (g) => { P(g, [[0, 50], [30, 16, 74, 40], [96, 50, 118, 26], [108, 50], [118, 76], [96, 52, 74, 60], [30, 86, 0, 50]]); g.fill(); g.globalCompositeOperation = 'destination-out'; C(g, 20, 46, 5); g.fill(); g.globalCompositeOperation = 'source-over'; } },
};

// ------------------------------------------------------------------ equipas
// base(p): padrão contínuo em (z, altura), usado nos lados e, dobrado pelos ombros, em cima. side/top/rear: grafismos e textos próprios.
const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const DESIGN = {
  vulcano: {
    base(p) {
      p.fill(p.grad(3.2, 0, -2.6, 0, '#e01226', '#c40d1e', '#8f0716')); const r = rnd(77);
      for (let i = 0; i < 26; i++) { const z = -2.5 + i * 0.1 + r() * 0.05, h = 1.15 - i * 0.034 + r() * 0.2, w = 0.16 + r() * 0.16; p.poly([[z - w, -0.05], [z + w * 0.5, -0.05], [z - 0.35 - r() * 0.25, h]], ['#7d0612', '#a30a19', '#15161a', '#5a0410', '#e8451a'][(r() * 5) | 0]); }
      p.poly([[3.2, 0], [3.2, 0.1], [0.6, 0.17], [-0.9, 0.24], [-2.6, 0.5], [-2.6, 0]], '#15161a'); p.line([[3.2, 0.115], [0.6, 0.185], [-0.9, 0.255], [-2.6, 0.52]], 0.022, '#f4f1ea'); p.line([[3.2, 0.145], [0.6, 0.215], [-0.9, 0.285], [-2.6, 0.56]], 0.01, '#ff7a1a');
    },
    side(p, t) {
      p.logo('octana', -0.28, 0.387, 0.2, '#f4f1ea', { c2: '#ff7a1a', fit: 1.00 }); p.text('27', -0.52, 0.765, 0.2, { font: 'kanit-900i', color: '#f4f1ea', stroke: '#15161a', sw: 0.05 }); p.text('VULCANO', -1.11, 0.705, 0.07, { font: 'exo2-900i', color: '#f4f1ea', fit: 0.48, slope: 0.155 });
      p.logo('farol', 1.06, 0.42, 0.125, '#f4f1ea', { fit: 0.54 }); p.logo('mola', 1.95, 0.37, 0.085, '#f4f1ea', { fit: 0.36 }); p.logo('dragona', -2.3, 0.78, 0.09, '#f4f1ea', { fit: 0.33 }); p.text('L. CASTELLANI', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#f4f1ea', sp: 0.04 });
    },
    top(p) {
      p.poly([[3.2, -0.045], [3.2, 0.045], [1.0, 0.075], [-2.6, 0.05], [-2.6, -0.05], [1.0, -0.075]], '#f4f1ea'); p.poly([[3.2, -0.016], [3.2, 0.016], [-2.6, 0.018], [-2.6, -0.018]], '#c40d1e');
      p.circle(2.12, 0, 0.115, '#f4f1ea'); p.text('27', 2.12, 0, 0.115, { font: 'kanit-900i', color: '#15161a', fit: 0.17 });
      for (const s of [1, -1]) { p.logo('octana', -0.12, s * 0.47, 0.1, '#f4f1ea', { fit: 0.3, c2: '#ff7a1a' }); p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#c40d1e'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#15161a'); p.logo('farol', 2.505, s * 0.57, 0.085, '#f4f1ea', { fit: 0.5 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, '#15161a');
    },
    rear(p) { p.fill('#c40d1e'); p.logo('octana', 0, 0.916, 0.078, '#f4f1ea', { c2: '#ff7a1a', fit: 0.6 }); },
    plate(p) { p.fill('#c40d1e').rect(2.2, 0, 3.2, 0.09, '#15161a').rect(2.2, 0.09, 3.2, 0.1, '#f4f1ea'); p.text('VUL', 2.565, 0.222, 0.065, { font: 'kanit-900i', color: '#f4f1ea', fit: 0.26 }); },
  },
  atlantico: {
    base(p) {
      p.fill(p.grad(0, 1.0, 0, 0, '#071c42', '#0a2756', '#0d3a78')); const wave = (y0, a, f, ph, k) => { const q = [[-2.6, -0.1]]; for (let z = -2.6; z <= 3.21; z += 0.05) q.push([z, y0 - (z + 0.4) * k + a * Math.sin(z * f + ph) * (1 - z * 0.12)]); q.push([3.2, -0.1]); return q; };
      const L = [[0.74, 0.09, 1.9, 0.3, 0.2, '#0e4a86'], [0.61, 0.085, 2.1, 1.0, 0.18, '#0c6f9e'], [0.47, 0.08, 2.3, 1.8, 0.16, '#0fa3b1'], [0.29, 0.06, 2.5, 2.7, 0.14, '#12c9bd']]; L.forEach(([a, b, c, d, k, col], i) => { const w = wave(a, b, c, d, k); p.poly(w, col); if (i === 3) p.line(w.slice(1, -1), 0.022, '#ffffff'); else p.line(w.slice(1, -1), 0.006, '#7fe8ee'); });
      p.poly(wave(0.17, 0.04, 2.7, 3.4, 0.1), '#071c42');
    },
    side(p, t) {
      p.poly([[0.44, 0.285], [0.34, 0.5], [-0.98, 0.5], [-0.88, 0.285]], '#0a2756'); p.logo('caravela', -0.25, 0.397, 0.17, '#ffffff', { fit: 1.00 }); p.text('7', -0.5, 0.775, 0.21, { font: 'righteous', color: '#ffffff' }); p.text('atlântico', -1.06, 0.715, 0.066, { font: 'righteous', color: '#ffffff', fit: 0.5, slope: 0.155 });
      p.logo('orvalho', 1.06, 0.44, 0.14, '#ffffff', { fit: 0.5 }); p.logo('vaga', 1.95, 0.38, 0.09, '#ffffff', { fit: 0.42 }); p.logo('nortada', -2.3, 0.8, 0.1, '#ffffff', { fit: 0.33 }); p.text('T. MOREIRA', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#ffffff', sp: 0.04 });
    },
    top(p) {
      p.poly([[3.2, -0.3], [3.2, 0.3], [2.75, 0.16, 2.42, 0.0], [2.75, -0.16, 3.2, -0.3]], '#12c9bd'); p.text('7', 2.14, 0, 0.17, { font: 'righteous', color: '#ffffff' });
      for (const s of [1, -1]) { p.logo('nimbo', -0.12, s * 0.47, 0.085, '#ffffff', { fit: 0.30 }); p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#12c9bd'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#0a2756'); p.logo('vaga', 2.505, s * 0.57, 0.08, '#0a2756', { fit: 0.5 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, '#0a2756');
    },
    rear(p) { p.fill(p.grad(-0.5, 0, 0.5, 0, '#12c9bd', '#0a2756', '#12c9bd')); p.text('CARAVELA', 0, 0.916, 0.045, { font: 'krona', color: '#ffffff', fit: 0.6 }); },
    plate(p) { p.fill('#0a2756'); p.poly([[2.2, 0], [2.2, 0.16], [2.5, 0.05, 2.75, 0.09], [2.9, 0.12, 3.2, 0.06], [3.2, 0]], '#12c9bd'); p.text('ATL', 2.565, 0.222, 0.060, { font: 'righteous', color: '#ffffff', fit: 0.26 }); },
  },
  falcao: {
    base(p) {
      p.fill(p.grad(0, 1.05, 0, 0, '#141417', '#0b0b0d', '#060607')); // penas douradas a abrir do cockpit para a traseira
      for (let i = 0; i < 11; i++) { const f = i / 10, y1 = 0.2 + f * 0.86, z1 = -1.35 - Math.sin(f * 2.6) * 0.95; if (i > 1 && i < 8) p.clip([[-0.98, -0.2], [-0.98, 1.3], [-2.8, 1.3], [-2.8, -0.2]], () => pena(p, f, z1, y1, i)); else pena(p, f, z1, y1, i); }
      p.line([[3.2, 0.2], [1.6, 0.3, 0.55, 0.34]], 0.014, '#d6a63a', true); p.rect(-2.6, 0, 3.2, 0.05, '#d6a63a').foil(() => p.g.fillRect(-2.6, 0, 5.8, 0.05));
    },
    side(p, t) {
      p.text('FALCÃO NEGRO', -0.29, 0.375, 0.08, { font: 'cinzel-900', color: '#e0b24a', foil: true, fit: 0.94 }); p.text('13', -0.5, 0.79, 0.17, { font: 'playfair-900i', color: '#f2e3b8', stroke: '#0b0b0d', sw: 0.09, foil: true });
      p.logo('turbilhao', 1.06, 0.43, 0.135, '#e0b24a', { fit: 0.56 }); p.logo('dragona', 1.97, 0.38, 0.085, '#f2e3b8', { fit: 0.42 }); p.poly([[-2.52, 0.68], [-2.06, 0.68], [-2.06, 0.89], [-2.52, 0.89]], '#0b0b0d'); p.logo('sardinha', -2.3, 0.785, 0.11, '#f2e3b8', { fit: 0.34 }); p.text('R. OKAFOR', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#f2e3b8', sp: 0.04 });
    },
    top(p) {
      p.rect(2.0, -0.35, 3.2, 0.35, '#0b0b0d'); for (const s of [1, -1]) { p.line([[3.2, s * 0.05], [2.0, s * 0.09, 1.0, s * 0.24]], 0.014, '#d6a63a', true); p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#d6a63a').foil(() => p.g.fillRect(2.4, Math.min(s * 0.2, s * 1.05), 0.175, 0.85)); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#0b0b0d'); p.text('TURBILHÃO', 2.505, s * 0.57, 0.04, { font: 'cinzel-900', color: '#0b0b0d', fit: 0.5 }); p.logo('dragona', -0.12, s * 0.47, 0.08, '#e0b24a', { fit: 0.30 }); }
      p.text('13', 2.14, 0, 0.13, { font: 'playfair-900i', color: '#f2e3b8', fit: 0.19, foil: true }); p.rect(-2.6, -0.55, -2.05, 0.55, '#0b0b0d');
    },
    rear(p) { p.fill('#0b0b0d').rect(-0.5, 0.868, 0.5, 0.876, '#d6a63a').rect(-0.5, 0.955, 0.5, 0.962, '#d6a63a'); p.text('TURBILHÃO', 0, 0.916, 0.048, { font: 'cinzel-900', color: '#e0b24a', fit: 0.62, foil: true }); },
    plate(p) { p.fill('#0b0b0d'); for (let i = 0; i < 5; i++) p.line([[2.2, 0.03 + i * 0.03], [2.7, 0.03 + i * 0.012, 3.2, 0.02]], 0.007, '#d6a63a', true); p.text('FAL', 2.565, 0.222, 0.058, { font: 'cinzel-900', color: '#e0b24a', fit: 0.26, foil: true }); },
  },
  relampago: {
    base(p) {
      p.fill(p.grad(0, 1.0, 0, 0, '#ffd21f', '#ffc800', '#ffb000'));
      p.poly([[-2.6, 0], [-2.6, 1.1], [-1.55, 1.1], [-1.95, 0.72], [-1.45, 0.76], [-1.95, 0.4], [-1.25, 0.46], [-1.75, 0]], '#111214'); p.line([[-1.47, 1.1], [-1.83, 0.775], [-1.33, 0.815], [-1.83, 0.455], [-1.13, 0.515], [-1.67, 0]], 0.03, '#ff5a00');
      p.poly([[0.95, 0], [0.52, 0.42], [0.75, 0.44], [0.3, 1.1], [0.55, 1.1], [1.1, 0.5], [0.86, 0.47], [1.25, 0]], '#111214');
      p.poly([[3.2, 0], [3.2, 0.13], [1.2, 0.13], [1.0, 0]], '#111214'); p.poly([[0.98, 0], [0.86, 0.16], [-1.6, 0.16], [-1.72, 0]], '#111214');
    },
    side(p, t) {
      p.logo('faisca', -0.3, 0.362, 0.225, '#111214', { fit: 1.00 }); p.text('88', -0.54, 0.775, 0.19, { font: 'racing', color: '#111214' }); p.text('RELÂMPAGO', -1.08, 0.695, 0.062, { font: 'racing', color: '#111214', fit: 0.42, slope: 0.155 });
      p.logo('pipoca', 1.36, 0.39, 0.1, '#111214', { fit: 0.42 }); p.logo('mola', 2.02, 0.35, 0.09, '#111214', { fit: 0.34 }); p.logo('faisca', -2.3, 0.78, 0.13, '#ffc800', { fit: 0.34 }); p.text('M. DUARTE', 0.12, 0.6, 0.032, { font: 'barlow-cond-800i', color: '#111214', sp: 0.04 });
    },
    top(p) {
      p.poly([[3.2, -0.2], [2.72, 0.02], [2.86, 0.05], [2.42, 0.2], [2.74, -0.02], [2.6, -0.05], [3.0, -0.2]], '#111214'); p.text('88', 2.14, 0, 0.14, { font: 'racing', color: '#111214', fit: 0.21 });
      for (const s of [1, -1]) { p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#ffc800'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#111214'); p.logo('faisca', 2.505, s * 0.57, 0.1, '#111214', { fit: 0.5 }); p.logo('lince', -0.14, s * 0.47, 0.1, '#111214', { fit: 0.30 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, '#111214');
    },
    rear(p) { p.fill('#ffc800'); p.logo('faisca', 0, 0.915, 0.098, '#111214', { fit: 0.6 }); for (const s of [1, -1]) for (let i = 0; i < 3; i++) p.poly([[s * (0.33 + i * 0.055), 0.86], [s * (0.36 + i * 0.055), 0.86], [s * (0.385 + i * 0.055), 0.98], [s * (0.355 + i * 0.055), 0.98]], '#111214'); },
    plate(p) { p.fill('#ffc800'); p.poly([[3.2, 0], [3.2, 0.36], [2.86, 0.36], [2.93, 0.2], [2.8, 0.2], [2.9, 0]], '#111214'); p.rect(2.2, 0, 3.2, 0.08, '#111214'); p.text('REL', 2.565, 0.222, 0.069, { font: 'racing', color: '#111214', fit: 0.28 }); },
  },
  glaciar: {
    base(p) {
      p.fill(p.grad(0, 1.0, 0, 0, '#ffffff', '#eef3f7', '#d9e6ef')); const r = rnd(4242), pal = ['#2ea8ff', '#0f6fd1', '#8fd4ff', '#bfe6ff', '#0a4a9c', '#5cc0ff']; // estilhaços de gelo
      for (let i = 0; i < 70; i++) { const f = Math.pow(r(), 0.75), z = -2.8 + f * 2.05, y = -0.1 + r() * 1.2, s = 0.34 * (1.15 - f); if (y > 0.98 - f * 0.55 && f > 0.35) continue; p.poly([[z - s * (0.4 + r()), y - s * r()], [z + s * (0.6 + r()), y - s * 0.6 * r()], [z + s * r() * 0.8, y + s * (0.5 + r())], [z - s * r(), y + s * r() * 0.6]], pal[(r() * 6) | 0]); }
      p.poly([[3.2, 0], [3.2, 0.09], [0.5, 0.15], [-0.6, 0.2], [-1.3, 0]], '#0a4a9c'); p.line([[3.2, 0.1], [0.5, 0.16], [-0.6, 0.21], [-1.35, 0.0]], 0.022, '#e4002b');
    },
    side(p, t) {
      p.logo('gelo', -0.25, 0.382, 0.17, '#0a4a9c', { fit: 1.00 }); p.text('4', -0.44, 0.775, 0.2, { font: 'archivo-exp-900', color: '#e4002b' }); p.text('GLACIAR', -0.96, 0.730, 0.06, { font: 'archivo-exp-900', color: '#0a4a9c', fit: 0.44, slope: 0.155, stroke: '#eef3f7', sw: 0.16 });
      p.logo('azulejo', 1.06, 0.43, 0.13, '#0a4a9c', { fit: 0.56 }); p.logo('cortica', 1.97, 0.38, 0.085, '#0a4a9c', { fit: 0.42 }); p.poly([[-2.56, 0.69], [-2.04, 0.69], [-2.04, 0.87], [-2.56, 0.87]], '#eef3f7'); p.logo('gelo', -2.3, 0.78, 0.09, '#0a4a9c', { fit: 0.34 }); p.text('E. LINDQVIST', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#0a4a9c', sp: 0.04 });
    },
    top(p) {
      p.poly([[3.2, -0.07], [3.2, 0.07], [2.42, 0.0]], '#e4002b'); p.text('4', 2.14, 0, 0.16, { font: 'archivo-exp-900', color: '#e4002b' });
      for (const s of [1, -1]) { p.line([[2.05, s * 0.2], [1.2, s * 0.3]], 0.03, '#2ea8ff'); p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#eef3f7'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#2ea8ff'); p.logo('azulejo', 2.505, s * 0.57, 0.085, '#0a4a9c', { fit: 0.5 }); p.logo('cortica', -0.12, s * 0.47, 0.085, '#0a4a9c', { fit: 0.30 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, '#eef3f7');
    },
    rear(p) { p.fill('#eef3f7').rect(-0.5, 0.75, -0.34, 1, '#2ea8ff').rect(0.34, 0.75, 0.5, 1, '#2ea8ff'); p.logo('gelo', 0, 0.916, 0.075, '#0a4a9c', { fit: 0.58 }); },
    plate(p) { p.fill('#eef3f7'); p.poly([[2.2, 0], [2.2, 0.15], [2.5, 0.08], [2.62, 0.13], [2.8, 0.06], [3.2, 0.1], [3.2, 0]], '#2ea8ff'); p.poly([[2.2, 0], [2.2, 0.07], [2.6, 0.05], [2.75, 0.08], [3.2, 0.03], [3.2, 0]], '#0a4a9c'); p.text('GLA', 2.565, 0.222, 0.053, { font: 'archivo-exp-900', color: '#e4002b', fit: 0.28 }); },
  },
  esmeralda: {
    base(p) {
      p.fill(p.grad(3.2, 0, -2.6, 0, '#00573d', '#006a49', '#003d2b')); const r = rnd(911), N = 13, M = 4, V = []; // facetas de pedra lapidada
      for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) V.push([-2.7 + i * 0.27 + (r() - 0.5) * 0.17, -0.06 + j * 0.31 + (j && j < M ? (r() - 0.5) * 0.17 : 0)]);
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = V[i * 5 + j], b = V[i * 5 + 5 + j], c = V[i * 5 + 6 + j], d = V[i * 5 + 1 + j], fade = Math.max(0, 1 - i / N); for (const t of [[a, b, c], [a, c, d]]) { const k = (r() * 6) | 0; p.alpha(0.2 + fade * 0.8, () => p.poly(t, ['#004a33', '#007a53', '#00935f', '#00573d', '#003826', '#12b573'][k])); } }
      p.poly([[3.2, 0], [3.2, 0.1], [0.8, 0.15], [-1.0, 0.21], [-2.6, 0.38], [-2.6, 0]], '#00281c'); p.line([[3.2, 0.112], [0.8, 0.162], [-1.0, 0.222], [-2.6, 0.396]], 0.022, '#c9f24b');
    },
    side(p, t) {
      p.circle(-0.5, 0.775, 0.125, '#e9dcc0'); p.ring(-0.5, 0.775, 0.112, 0.008, '#00573d'); p.text('11', -0.5, 0.775, 0.125, { font: 'bigshoulders-900', color: '#00281c' }); p.text('ESMERALDA', -1.08, 0.705, 0.05, { font: 'michroma', color: '#e9dcc0', fit: 0.5, slope: 0.155 });
      p.logo('trevo', -0.27, 0.382, 0.21, '#c9f24b', { fit: 1.00 }); p.logo('nortada', 1.06, 0.42, 0.11, '#e9dcc0', { fit: 0.52 }); p.logo('bussola', 1.96, 0.38, 0.085, '#e9dcc0', { fit: 0.42 }); p.logo('trevo', -2.3, 0.78, 0.12, '#c9f24b', { fit: 0.33 }); p.text('H. ASHWORTH', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#e9dcc0', sp: 0.04 });
    },
    top(p) {
      for (const s of [1, -1]) { p.line([[3.2, s * 0.06], [2.0, s * 0.13], [1.0, s * 0.24]], 0.018, '#c9f24b'); p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#c9f24b'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#00573d'); p.logo('bussola', 2.505, s * 0.57, 0.08, '#00281c', { fit: 0.5 }); p.logo('trevo', -0.12, s * 0.47, 0.1, '#c9f24b', { fit: 0.30 }); }
      p.circle(2.14, 0, 0.105, '#e9dcc0'); p.text('11', 2.14, 0, 0.11, { font: 'bigshoulders-900', color: '#00281c' }); p.rect(-2.6, -0.55, -2.05, 0.55, '#00573d');
    },
    rear(p) { p.fill('#00573d').rect(-0.5, 0.75, 0.5, 0.875, '#c9f24b'); p.logo('trevo', 0, 0.92, 0.082, '#c9f24b', { fit: 0.6 }); },
    plate(p) { p.fill('#00573d').rect(2.2, 0, 3.2, 0.075, '#00281c').rect(2.2, 0.075, 3.2, 0.088, '#c9f24b'); p.text('ESM', 2.565, 0.222, 0.077, { font: 'bigshoulders-900', color: '#e9dcc0', fit: 0.26 }); },
  },
  tangerina: {
    base(p) {
      p.fill(p.grad(0, 1, 0, 0, '#ff7a14', '#ff6200', '#f04e00')); // faixas curvas anos 70
      const cur = (o) => [[3.2, o * 0.45], [1.7, 0.02 + o * 0.6, 0.7, 0.06 + o], [-0.55, 0.13 + o * 1.05, -1.02, 0.42 + o], [-1.35, 0.64 + o, -1.6, 1.2 + o]];
      p.poly([[3.2, 0], ...cur(0).slice(0, 1), ...cur(0).slice(1), [-2.6, 1.2], [-2.6, 0]], '#22262c'); for (const [o, w, c] of [[0.02, 0.045, '#22262c'], [0.065, 0.045, '#fff4e6'], [0.125, 0.045, '#5fd0ff']]) p.line(cur(o), w, c);
      const z = -2.3, y = 0.76, R = 0.19; p.circle(z, y, R, '#ff6200'); p.circle(z, y, R * 0.88, '#fff4e6'); for (let i = 0; i < 9; i++) { const a = i * TAU / 9, b = a + TAU / 9 - 0.13, m = (a + b) / 2; p.poly([[z + Math.cos(m) * R * 0.12, y + Math.sin(m) * R * 0.12], [z + Math.cos(a) * R * 0.78, y + Math.sin(a) * R * 0.78], [z + Math.cos(m) * R * 0.9, y + Math.sin(m) * R * 0.9, z + Math.cos(b) * R * 0.78, y + Math.sin(b) * R * 0.78]], '#ff7a14'); }
    },
    side(p, t) {
      p.logo('nimbo', -0.27, 0.4, 0.165, '#22262c', { fit: 0.86 }); p.text('31', -0.48, 0.79, 0.18, { font: 'righteous', color: '#22262c' }); p.text('tangerina', -1.00, 0.745, 0.066, { font: 'righteous', color: '#22262c', fit: 0.46, slope: 0.155 });
      p.logo('galo', 1.06, 0.45, 0.13, '#22262c', { fit: 0.56 }); p.logo('verniz', 1.96, 0.37, 0.07, '#22262c', { fit: 0.42 }); p.text('J. VAN RIJN', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#22262c', sp: 0.04 });
    },
    top(p) {
      p.rect(0.95, -0.36, 3.2, 0.36, '#ff6200'); for (const s of [1, -1]) { p.line([[3.2, s * 0.028], [1.0, s * 0.045]], 0.03, '#fff4e6'); p.line([[3.2, s * 0.068], [1.0, s * 0.105]], 0.03, '#5fd0ff'); p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#ff6200'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#22262c'); p.logo('nimbo', 2.505, s * 0.57, 0.085, '#22262c', { fit: 0.5 }); p.logo('galo', -0.12, s * 0.47, 0.09, '#22262c', { fit: 0.30 }); }
      p.circle(2.12, 0, 0.118, '#22262c'); p.text('31', 2.12, 0, 0.1, { font: 'righteous', color: '#fff4e6', fit: 0.16 }); p.rect(-2.6, -0.55, -2.05, 0.55, '#22262c');
    },
    rear(p) { p.fill('#ff6200').rect(-0.5, 0.75, 0.5, 0.876, '#22262c').rect(-0.5, 0.876, 0.5, 0.884, '#fff4e6'); p.logo('nimbo', 0, 0.923, 0.075, '#22262c', { fit: 0.6 }); },
    plate(p) { p.fill('#ff6200').rect(2.2, 0, 3.2, 0.055, '#22262c').rect(2.2, 0.055, 3.2, 0.08, '#fff4e6').rect(2.2, 0.08, 3.2, 0.105, '#5fd0ff'); p.text('TAN', 2.565, 0.222, 0.060, { font: 'righteous', color: '#22262c', fit: 0.26 }); },
  },
  nebula: {
    base(p) {
      p.fill(p.grad(3.2, 0.1, -2.6, 0.9, [0, '#1a0a45'], [0.3, '#3c1683'], [0.55, '#7a1aa8'], [0.78, '#ff2fa8'], [1, '#ff7ac8'])); const r = rnd(31337);
      for (let i = 0; i < 34; i++) { const z = -2.4 + r() * 4.6, y = r() * 1.05, s = 0.15 + r() * 0.42, c = ['#28e0ff', '#ff2fa8', '#5b2be0', '#14063a', '#ff66c4'][(r() * 5) | 0]; p.alpha(0.34, () => p.circle(z, y, s, p.radial(z, y, s, c, 'rgba(60,22,131,0)'))); }
      for (let i = 0; i < 260; i++) { const z = -2.6 + r() * 5.8, y = r() * 1.1, s = 0.0025 + Math.pow(r(), 6) * 0.011; p.circle(z, y, s, r() > 0.75 ? '#a8f4ff' : '#ffffff'); }
      p.poly([[3.2, 0], [3.2, 0.08], [0.4, 0.15], [-1.0, 0.21], [-2.6, 0.3], [-2.6, 0]], '#0d0426'); p.line([[3.2, 0.09], [0.4, 0.16], [-1.0, 0.22], [-2.6, 0.31]], 0.02, '#28e0ff');
    },
    side(p, t) {
      p.g.save(); p.g.translate(-0.52, 0.775); p.g.rotate(-0.28); p.g.scale(1, 0.3); p.ring(0, 0, 0.28, 0.025, '#28e0ff'); p.g.restore(); p.text('42', -0.52, 0.775, 0.16, { font: 'orbitron-900', color: '#ffffff' }); p.text('NÉBULA', -1.10, 0.710, 0.06, { font: 'orbitron-900', color: '#ffffff', fit: 0.46, slope: 0.155 });
      p.logo('pixelar', -0.26, 0.382, 0.185, '#ffffff', { fit: 1.00, c2: '#28e0ff' }); p.logo('vaga', 1.06, 0.43, 0.115, '#28e0ff', { fit: 0.54 }); p.logo('bussola', 1.96, 0.38, 0.085, '#ffffff', { fit: 0.42 }); p.logo('pixelar', -2.3, 0.78, 0.09, '#ffffff', { fit: 0.34 }); p.text('K. NAKAMURA', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#ffffff', sp: 0.04 });
    },
    top(p) {
      p.text('42', 2.14, 0, 0.12, { font: 'orbitron-900', color: '#ffffff', fit: 0.2 }); p.g.save(); p.g.translate(2.14, 0); p.g.rotate(0.3); p.g.scale(0.36, 1); p.ring(0, 0, 0.16, 0.02, '#28e0ff'); p.g.restore();
      for (const s of [1, -1]) { p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#ff2fa8'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#3c1683'); p.logo('pixelar', 2.505, s * 0.57, 0.08, '#ffffff', { fit: 0.5 }); p.logo('bussola', -0.12, s * 0.47, 0.085, '#ffffff', { fit: 0.30 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, '#3c1683');
    },
    rear(p) { p.fill(p.grad(-0.5, 0, 0.5, 0, '#28e0ff', '#3c1683', '#ff2fa8')); p.logo('pixelar', 0, 0.916, 0.08, '#ffffff', { fit: 0.6 }); },
    plate(p) { p.fill(p.grad(2.3, 0, 3.05, 0, '#ff2fa8', '#3c1683')).rect(2.2, 0, 3.2, 0.075, '#0d0426').rect(2.2, 0.075, 3.2, 0.088, '#28e0ff'); p.text('NEB', 2.565, 0.222, 0.056, { font: 'orbitron-900', color: '#ffffff', fit: 0.27 }); },
  },
  cometa: {
    base(p) {
      p.fill(p.grad(0, 1.0, 0, 0, '#c3cad0', '#aeb6bd', '#8d969e')); // cauda do cometa em trama de pontos
      p.rect(-2.7, 0, -1.78, 1.1, '#101215'); for (let i = 0; i < 56; i++) for (let j = 0; j < 14; j++) { const z = 0.35 - i * 0.04, y = 0.02 + j * 0.08 + (i % 2) * 0.04, k = i / 55; if (Math.abs(y - 0.5) < 0.05 + i * 0.016) p.circle(z, y, 0.0015 + 0.062 * Math.pow(k, 1.1), '#101215'); }
      for (let i = 0; i < 9; i++) { const y = 0.16 + i * 0.1; p.poly([[0.9 - Math.abs(i - 3) * 0.22, y], [-2.6, y + 0.03 + i * 0.012], [-2.6, y + 0.012 + i * 0.012]], i === 3 || i === 6 ? '#c6ff00' : '#101215'); }
      p.poly([[3.2, 0], [3.2, 0.09], [0.9, 0.15], [-2.6, 0.21], [-2.6, 0]], '#101215'); p.line([[3.2, 0.1], [0.9, 0.16], [-2.6, 0.22]], 0.02, '#c6ff00');
    },
    side(p, t) {
      p.poly([[0.36, 0.28], [0.28, 0.51], [-1.04, 0.51], [-0.96, 0.28]], '#101215'); p.logo('lince', -0.26, 0.377, 0.185, '#c6ff00', { fit: 1.00 }); p.text('19', -0.52, 0.775, 0.19, { font: 'chakra-700i', color: '#c6ff00', stroke: '#101215', sw: 0.13 }); p.text('COMETA', -1.08, 0.710, 0.064, { font: 'chakra-700i', color: '#c6ff00', fit: 0.44, slope: 0.155, stroke: '#101215', sw: 0.3 });
      p.logo('farol', 1.06, 0.42, 0.13, '#101215', { fit: 0.54 }); p.logo('atrito', 1.96, 0.37, 0.07, '#101215', { fit: 0.4 }); p.logo('lince', -2.3, 0.79, 0.12, '#c6ff00', { fit: 0.34 }); p.text('F. HARTMANN', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#101215', sp: 0.04 });
    },
    top(p) {
      p.poly([[3.2, -0.08], [3.2, 0.08], [2.42, 0.0]], '#101215'); p.text('19', 2.14, 0, 0.14, { font: 'chakra-700i', color: '#101215', fit: 0.21 });
      for (const s of [1, -1]) { p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#c6ff00'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#101215'); p.logo('lince', 2.505, s * 0.57, 0.09, '#101215', { fit: 0.5 }); p.logo('farol', -0.1, s * 0.47, 0.1, '#101215', { fit: 0.30 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, '#101215');
    },
    rear(p) { p.fill('#c6ff00'); p.logo('lince', 0, 0.916, 0.09, '#101215', { fit: 0.6 }); },
    plate(p) { p.fill('#aeb6bd').rect(2.2, 0, 3.2, 0.085, '#101215').rect(2.2, 0.085, 3.2, 0.1, '#c6ff00'); p.text('COM', 2.565, 0.222, 0.065, { font: 'chakra-700i', color: '#101215', fit: 0.27 }); },
  },
  ventos: {
    base(p) {
      p.fill(p.grad(0, 1.0, 0, 0, '#ff5a9f', '#ff3f8e', '#f22a7c')); // rosa dos ventos gigante e triângulos de azulejo
      const star = (z, y, R, k, a0, c1, c2) => { for (let i = 0; i < 8; i++) { const a = a0 + i * TAU / 8, l = i % 2 ? R * 0.62 : R; for (const s of [1, -1]) p.poly([[z, y], [z + Math.cos(a) * l, y + Math.sin(a) * l], [z + Math.cos(a + s * TAU / 16) * R * k, y + Math.sin(a + s * TAU / 16) * R * k]], s > 0 ? c1 : c2); } };
      p.poly([[-2.6, 0], [-2.6, 1.1], [-1.5, 1.1], [-1.2, 0.57], [-1.6, 0]], '#14204a'); for (let i = 0; i < 9; i++) p.poly([[-1.6 + i * 0.05, i * 0.071], [-1.43 + i * 0.05, 0.035 + i * 0.071], [-1.56 + i * 0.045, 0.071 + i * 0.071]], '#ffffff');
      star(-1.42, 0.58, 0.5, 0.2, 0, '#ffffff', '#ffc2da'); p.ring(-1.42, 0.58, 0.29, 0.014, '#ffffff'); p.ring(-1.42, 0.58, 0.325, 0.006, '#ffffff');
      p.poly([[3.2, 0], [3.2, 0.1], [0.8, 0.18], [-1.5, 0.26], [-1.6, 0]], '#14204a'); p.line([[3.2, 0.11], [0.8, 0.19], [-1.48, 0.27]], 0.02, '#ffffff');
    },
    side(p, t) {
      p.text('55', -0.52, 0.775, 0.17, { font: 'montserrat-900', color: '#ffffff' }); p.logo('sardinha', -0.22, 0.382, 0.21, '#ffffff', { fit: 1.00 }); p.text('ROSA DOS VENTOS', -0.42, 0.2, 0.034, { font: 'montserrat-900', color: '#ffffff', sp: 0.12, fit: 0.8 });
      p.logo('bica', 1.06, 0.43, 0.15, '#ffffff', { fit: 0.52 }); p.logo('trevo', 1.96, 0.38, 0.09, '#14204a', { fit: 0.42 }); p.logo('bica', -2.3, 0.785, 0.125, '#ffffff', { fit: 0.34 }); p.text('I. VASCONCELOS', 0.62, 0.61, 0.032, { font: 'barlow-cond-800i', color: '#ffffff', sp: 0.04 });
    },
    top(p) {
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4; for (const s of [1, -1]) p.poly([[2.56, 0], [2.56 + Math.cos(a) * 0.19, Math.sin(a) * 0.115], [2.56 + Math.cos(a + s * TAU / 8) * 0.045, Math.sin(a + s * TAU / 8) * 0.045]], s > 0 ? '#ffffff' : '#14204a'); }
      p.text('55', 2.12, 0, 0.12, { font: 'montserrat-900', color: '#ffffff', fit: 0.2 }); for (const s of [1, -1]) { p.rect(2.4, s * 0.2, 2.575, s * 1.05, '#ffffff'); p.rect(2.575, s * 0.2, 2.8, s * 1.05, '#14204a'); p.logo('sardinha', 2.505, s * 0.57, 0.1, '#ff3f8e', { fit: 0.52 }); p.logo('bica', -0.12, s * 0.47, 0.12, '#ffffff', { fit: 0.30 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, '#14204a');
    },
    rear(p) { p.fill('#ffffff').rect(-0.5, 0.75, 0.5, 0.876, '#14204a'); p.logo('sardinha', 0, 0.92, 0.092, '#ff3f8e', { fit: 0.62 }); },
    plate(p) { p.fill('#ff3f8e').rect(2.2, 0, 3.2, 0.085, '#14204a').rect(2.2, 0.085, 3.2, 0.1, '#ffffff'); p.text('RDV', 2.565, 0.222, 0.058, { font: 'montserrat-900', color: '#ffffff', fit: 0.27 }); },
  },
};
/** Pena do Falcão: lâmina fina que nasce no cockpit. */
function pena(p, f, z1, y1, i) { const y0 = i < 2 ? 0.27 + i * 0.03 : i > 7 ? 0.5 + (i - 8) * 0.03 : 0.36 + f * 0.05, yc = i < 2 ? 0.24 + i * 0.03 : i > 7 ? y0 + 0.07 : 0.26 + f * 0.36; p.poly([[0.62, y0], [-0.25 - f * 0.2, yc, z1, y1], [-0.35 - f * 0.2, yc - 0.035, 0.62, y0 - 0.015]], i % 3 === 1 ? '#f2e3b8' : '#d6a63a', true); }

// Cores das outras peças e capacete de cada piloto
export const STYLE = MARCAS_REAIS ? ESTILO_REAL : {
  vulcano: { halo: '#15161a', rim: '#17181b', ring: '#c40d1e', suit: '#b30b1b', glove: '#15161a', helmet: ['#f4f1ea', '#c40d1e', '#15161a', 'chama'] },
  atlantico: { halo: '#0a2756', rim: '#141b28', ring: '#12c9bd', suit: '#0a2756', glove: '#12c9bd', helmet: ['#12c9bd', '#0a2756', '#ffffff', 'ondas'] },
  falcao: { halo: '#0b0b0d', rim: '#121213', ring: '#d6a63a', suit: '#101012', glove: '#d6a63a', helmet: ['#0b0b0d', '#d6a63a', '#f2e3b8', 'penas'] },
  relampago: { halo: '#111214', rim: '#151515', ring: '#ffc800', suit: '#ffc800', glove: '#111214', helmet: ['#ff5a00', '#111214', '#ffc800', 'raio'] },
  glaciar: { halo: '#eef3f7', rim: '#1b2027', ring: '#2ea8ff', suit: '#eef3f7', glove: '#2ea8ff', helmet: ['#2ea8ff', '#eef3f7', '#e4002b', 'cristal'] },
  esmeralda: { halo: '#00281c', rim: '#101a16', ring: '#c9f24b', suit: '#00573d', glove: '#e9dcc0', helmet: ['#e9dcc0', '#00573d', '#c9f24b', 'faixa'] },
  tangerina: { halo: '#22262c', rim: '#1a1c20', ring: '#5fd0ff', suit: '#22262c', glove: '#ff6200', helmet: ['#5fd0ff', '#ff6200', '#fff4e6', 'gomos'] },
  nebula: { halo: '#1a0a45', rim: '#150f22', ring: '#ff2fa8', suit: '#3c1683', glove: '#ff2fa8', helmet: ['#1a0a45', '#ff2fa8', '#28e0ff', 'orbita'] },
  cometa: { halo: '#101215', rim: '#16181b', ring: '#c6ff00', suit: '#8d969e', glove: '#c6ff00', helmet: ['#c6ff00', '#101215', '#aeb6bd', 'pontos'] },
  ventos: { halo: '#14204a', rim: '#1a1c28', ring: '#ff3f8e', suit: '#ffffff', glove: '#ff3f8e', helmet: ['#14204a', '#ff3f8e', '#ffffff', 'estrela'] },
};

// ------------------------------------------------------------------ composição
/** Desenha o atlas completo de uma equipa num canvas W x 0,625 W. */
export function drawLivery(teamIndex, W = 2048, canvas = document.createElement('canvas')) {
  const H = W * 0.625, t = TEAMS[teamIndex], D = (MARCAS_REAIS ? REAIS : DESIGN)[t.id]; canvas.width = W; canvas.height = H; const g = canvas.getContext('2d');
  for (const k of ['L', 'R']) { const p = new Pen(g, k, W, H); D.base(p); D.side(p, t); p.done(); }
  const p = new Pen(g, 'T', W, H); // o padrão lateral dobra pelos ombros: sidepods (|x| 0,6, y 0,57) e bico (|x| 0,17, y 0,42)
  for (const s of [1, -1]) for (const [a, b, xs, ys] of [[-2.6, 0.95, 0.6, 0.57], [0.95, 3.2, 0.17, 0.42]]) { g.save(); g.beginPath(); g.rect(a, 0, b - a, s * 1.05); g.clip(); g.translate(0, s * (xs + ys / 0.66)); g.scale(1, -s / 0.66); p.box = [-2.6, -0.5, 3.2, 1.3]; D.base(p); p.box = [-2.6, -1.05, 3.2, 1.05]; g.restore(); }
  D.top(p, t); p.done(); const b = new Pen(g, 'B', W, H); D.rear(b, t); b.done();
  for (const k of ['PL', 'PR']) { const q = new Pen(g, k, W, H); D.plate(q, t); q.done(); } return canvas;
}

/** Capacete: projeção equiretangular, frente ao centro. */
export function drawHelmet(teamIndex, W = 1024, canvas = document.createElement('canvas')) {
  const H = W / 2, t = TEAMS[teamIndex], [a, b, c, kind] = STYLE[t.id].helmet, g = canvas.getContext('2d'); canvas.width = W; canvas.height = H; g.scale(W / 1024, W / 1024);
  g.fillStyle = a; g.fillRect(0, 0, 1024, 512); const F = (pts, col) => { P(g, pts); g.fillStyle = col; g.fill(); }, r = rnd(teamIndex * 97 + 5);
  if (kind === 'chama') { for (let i = 0; i < 16; i++) F([[i * 64, 512], [i * 64 + 10, 330, i * 64 + 40 + r() * 20, 190 + r() * 90], [i * 64 + 40, 340, i * 64 + 74, 512]], i % 2 ? b : '#ff7a1a'); g.fillStyle = b; g.fillRect(0, 0, 1024, 74); g.fillStyle = c; g.fillRect(0, 74, 1024, 14); }
  else if (kind === 'ondas') { [[250, b], [310, c], [330, '#0c6f9e'], [400, b]].forEach(([y, col], k) => { const q = [[0, 512]]; for (let x = 0; x <= 1024; x += 16) q.push([x, y + 30 * Math.sin(x / 1024 * TAU * 3 + k)]); q.push([1024, 512]); F(q, col); }); g.fillStyle = b; g.fillRect(0, 0, 1024, 60); }
  else if (kind === 'penas') { for (let i = 0; i < 24; i++) { const x = i * 1024 / 24; F([[x, 60], [x + 50, 200, x + 20, 380], [x + 6, 200, x, 60]], i % 3 ? b : c); } g.fillStyle = b; g.fillRect(0, 440, 1024, 12); }
  else if (kind === 'raio') { for (const o of [0, 512]) { F([[o + 60, 60], [o + 230, 230], [o + 170, 240], [o + 380, 460], [o + 260, 300], [o + 330, 290], [o + 170, 60]], b); } g.fillStyle = c; g.fillRect(0, 0, 1024, 60); g.fillRect(0, 440, 1024, 72); }
  else if (kind === 'cristal') { for (let i = 0; i < 70; i++) { const x = r() * 1024, y = r() * 512, s = 30 + r() * 80; F([[x, y], [x + s, y + s * r()], [x + s * r(), y + s]], [b, '#8fd4ff', '#0a4a9c', b][(r() * 4) | 0]); } g.fillStyle = c; g.fillRect(0, 418, 1024, 18); }
  else if (kind === 'faixa') { g.fillStyle = b; g.fillRect(0, 0, 1024, 130); g.fillRect(0, 380, 1024, 132); g.fillStyle = c; g.fillRect(0, 130, 1024, 16); g.fillRect(0, 364, 1024, 16); }
  else if (kind === 'gomos') { for (let i = 0; i < 12; i++) F([[i * 85.3 + 8, 0], [i * 85.3 + 77, 0], [i * 85.3 + 77, 190], [i * 85.3 + 42, 240, i * 85.3 + 8, 190]], i % 2 ? b : '#ff8a2e'); g.fillStyle = '#22262c'; g.fillRect(0, 400, 1024, 112); g.fillStyle = c; g.fillRect(0, 388, 1024, 12); }
  else if (kind === 'orbita') { const q = g.createLinearGradient(0, 0, 0, 512); q.addColorStop(0, b); q.addColorStop(0.6, a); g.fillStyle = q; g.fillRect(0, 0, 1024, 512); for (let i = 0; i < 160; i++) { g.fillStyle = '#fff'; C(g, r() * 1024, r() * 512, 0.8 + r() * 2.2); g.fill(); } g.strokeStyle = c; g.lineWidth = 9; g.beginPath(); for (let x = 0; x <= 1024; x += 8) g.lineTo(x, 270 + 90 * Math.sin(x / 1024 * TAU)); g.stroke(); }
  else if (kind === 'pontos') { for (let i = 0; i < 40; i++) for (let j = 0; j < 14; j++) { g.fillStyle = b; C(g, i * 25.6 + (j % 2) * 12.8, 512 - j * 22, 13 * (1 - j / 14)); g.fill(); } g.fillStyle = b; g.fillRect(0, 0, 1024, 50); }
  else { for (const x of [0, 256, 512, 768, 1024]) for (let i = 0; i < 8; i++) { const an = i * TAU / 8, l = i % 2 ? 62 : 118; for (const s of [1, -1]) F([[x, 180], [x + Math.cos(an) * l, 180 + Math.sin(an) * l], [x + Math.cos(an + s * 0.39) * 34, 180 + Math.sin(an + s * 0.39) * 34]], s > 0 ? c : b); } g.fillStyle = b; g.fillRect(0, 400, 1024, 112); g.fillStyle = c; g.fillRect(0, 392, 1024, 8); }
  for (const x of [230, 794]) { g.font = '92px "kanit-900i"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.lineJoin = 'round'; g.strokeStyle = b; g.strokeText(t.number, x, 262); g.fillStyle = b === '#eef3f7' ? '#0a4a9c' : '#fff'; if (b === '#ffffff') g.fillStyle = a; g.fillText(t.number, x, 262); }
  return canvas;
}

// ------------------------------------------------------------------ cache com contagem de uso (partilhada por jogo e showroom)
const cache = new Map();
function acquire(kind, i, W, draw) {
  const key = `${kind}:${i}:${W}:${TEAMS[i].number}`; let e = cache.get(key);
  if (!e) { const cv = draw(i, W), tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 16; if (kind === 'h') tx.wrapS = THREE.RepeatWrapping; tx.onUpdate = () => { tx.onUpdate = null; }; if (APARELHO.movel) { tx.anisotropy = 4; soltaCanvas(tx); } e = { key, texture: tx, refs: 0 }; cache.set(key, e); }
  e.refs++; return e;
}
function release(e) { if (--e.refs <= 0 && !e.keep) { e.texture.dispose(); cache.delete(e.key); } }
export const acquireLivery = (i, W) => acquire('l', i, W, drawLivery);
export const acquireHelmet = (i, W) => acquire('h', i, W, drawHelmet);
export { release as releaseLivery, release as releaseHelmet };
