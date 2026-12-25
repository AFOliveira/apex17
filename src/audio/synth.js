// Sons curtos e ambientes gerados por código, uma vez no arranque. Funções puras: devolvem [esquerda, direita] em Float32Array.
const TAU = Math.PI * 2, mtof = (m) => 440 * 2 ** ((m - 69) / 12), clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const make = (fs, sec) => [new Float32Array(Math.ceil(fs * sec)), new Float32Array(Math.ceil(fs * sec))];

class Bq { constructor(f, q, fs) { const g = Math.tan(Math.PI * Math.min(f, fs * 0.45) / fs); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; this.a = 0; this.b = 0; }
  bp(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; return v1 * this.k; } }

/** Nota FM macia (sino/piano elétrico). */
function note(o, fs, { t = 0, m, f = mtof(m), v = 0.2, a = 0.003, d = 0.25, idx = 1.2, ratio = 2, pan = 0, dur = d * 5, glide = 0 }) {
  const i0 = (t * fs) | 0, n = Math.min(o[0].length - i0, (dur * fs) | 0), gl = v * Math.cos((pan + 1) * Math.PI / 4), gr = v * Math.sin((pan + 1) * Math.PI / 4); let p = 0, q = 0;
  for (let i = 0; i < n; i++) { const x = i / fs, env = Math.min(1, x / a) * Math.exp(-x / d) * Math.min(1, (n - i) / (fs * 0.006)), ff = f * (1 + glide * Math.exp(-x / 0.03)); p += TAU * ff / fs; q += TAU * ff * ratio / fs; const y = env * Math.sin(p + idx * Math.exp(-x / (d * 0.45)) * Math.sin(q)); o[0][i0 + i] += y * gl; o[1][i0 + i] += y * gr; }
}
/** Sopro filtrado de f0 para f1. */
function sweep(o, fs, r, { t = 0, dur = 0.5, f0 = 400, f1 = 4000, v = 0.2, q = 1.2, shape = 0.5, pan0 = 0, pan1 = 0 }) {
  const i0 = (t * fs) | 0, n = Math.min(o[0].length - i0, (dur * fs) | 0); let a = 0, b = 0, a2 = 0, b2 = 0;
  for (let i = 0; i < n; i++) { const x = i / n, f = f0 * (f1 / f0) ** x, g = Math.tan(Math.PI * f / fs), k = 1 / q, h = 1 / (1 + g * (g + k)), e = x < shape ? (x / shape) ** 2 : ((1 - x) / (1 - shape)) ** 2, pn = pan0 + (pan1 - pan0) * x;
    let v3 = r() * 2 - 1 - b, v1 = h * (a + g * v3), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b; const l = v1 * k; v3 = r() * 2 - 1 - b2; v1 = h * (a2 + g * v3); v2 = b2 + g * v1; a2 = 2 * v1 - a2; b2 = 2 * v2 - b2; const rr = v1 * k;
    o[0][i0 + i] += v * e * (l * 0.8 + rr * 0.2) * Math.cos((pn + 1) * Math.PI / 4) * 1.4; o[1][i0 + i] += v * e * (rr * 0.8 + l * 0.2) * Math.sin((pn + 1) * Math.PI / 4) * 1.4; }
}
function thump(o, fs, { t = 0, f0 = 140, f1 = 46, d = 0.09, v = 0.5 }) { const i0 = (t * fs) | 0, n = Math.min(o[0].length - i0, (d * 7 * fs) | 0); let p = 0; for (let i = 0; i < n; i++) { const x = i / fs; p += TAU * (f1 + (f0 - f1) * Math.exp(-x / 0.028)) / fs; const y = v * Math.min(1, x / 0.0015) * Math.exp(-x / d) * Math.sin(p); o[0][i0 + i] += y; o[1][i0 + i] += y; } }
function click(o, fs, r, { t = 0, v = 0.1, d = 0.004, f = 3000 }) { const i0 = (t * fs) | 0, n = Math.min(o[0].length - i0, (d * 8 * fs) | 0), b = new Bq(f, 1.4, fs); for (let i = 0; i < n; i++) { const y = v * Math.exp(-i / fs / d) * b.bp(r() * 2 - 1); o[0][i0 + i] += y; o[1][i0 + i] += y; } }
/** Sala pequena e limpa cozida no próprio som. */
function room(o, fs, { time = 0.9, mix = 0.2, damp = 0.35 } = {}) {
  const C = [0.0297, 0.0371, 0.0411, 0.0437], A = [0.0050, 0.0017], n = o[0].length, dry = [o[0].slice(), o[1].slice()];
  for (let ch = 0; ch < 2; ch++) { const wet = new Float32Array(n);
    for (const c of C) { const D = Math.round((c + ch * 0.0009) * fs), b = new Float32Array(D), g = 10 ** (-3 * c / time); let k = 0, lp = 0; for (let i = 0; i < n; i++) { const y = b[k]; lp += (y - lp) * (1 - damp); b[k] = (dry[ch][i] * 0.8 + dry[1 - ch][i] * 0.2) + lp * g; if (++k === D) k = 0; wet[i] += y * 0.25; } }
    for (const a of A) { const D = Math.round((a + ch * 0.0003) * fs), b = new Float32Array(D); let k = 0; for (let i = 0; i < n; i++) { const y = b[k] - 0.6 * wet[i]; b[k] = wet[i] + 0.6 * y; if (++k === D) k = 0; wet[i] = y; } }
    const fade = Math.min(n, (0.03 * fs) | 0); for (let i = 0; i < n; i++) o[ch][i] = (dry[ch][i] + wet[i] * mix) * Math.min(1, (n - i) / fade); }
  return o;
}

export const SOUNDS = {
  mover: (fs, r) => { const o = make(fs, 0.09); note(o, fs, { f: 1975, v: 0.10, d: 0.014, idx: 0.5, ratio: 1.5 }); click(o, fs, r, { v: 0.05, d: 0.0025, f: 5200 }); return o; },
  mudar: (fs, r) => { const o = make(fs, 0.16); note(o, fs, { f: 1318, v: 0.13, d: 0.024, idx: 0.7, ratio: 2 }); note(o, fs, { f: 1975, t: 0.022, v: 0.08, d: 0.025, idx: 0.4, ratio: 2 }); click(o, fs, r, { v: 0.05, d: 0.003, f: 4200 }); return o; },
  escolher: (fs) => { const o = make(fs, 0.75); note(o, fs, { m: 81, v: 0.15, d: 0.09, idx: 0.9, pan: -0.15 }); note(o, fs, { m: 88, t: 0.055, v: 0.17, d: 0.15, idx: 0.8, pan: 0.15 }); note(o, fs, { m: 57, v: 0.10, d: 0.08, idx: 0.3 }); return room(o, fs, { time: 0.8, mix: 0.35 }); },
  voltar: (fs) => { const o = make(fs, 0.6); note(o, fs, { m: 81, v: 0.11, d: 0.06, idx: 0.7, pan: 0.15 }); note(o, fs, { m: 74, t: 0.055, v: 0.13, d: 0.11, idx: 0.7, pan: -0.15 }); return room(o, fs, { time: 0.6, mix: 0.3 }); },
  erro: (fs) => { const o = make(fs, 0.35); note(o, fs, { f: 196, v: 0.22, d: 0.05, idx: 1.4, ratio: 1 }); note(o, fs, { f: 185, t: 0.1, v: 0.22, d: 0.07, idx: 1.4, ratio: 1 }); return o; },
  iniciar: (fs, r) => { const o = make(fs, 2.4); sweep(o, fs, r, { dur: 0.75, f0: 260, f1: 6200, v: 0.20, q: 0.9, shape: 0.82, pan0: -0.5, pan1: 0.4 }); thump(o, fs, { t: 0.55, f0: 170, f1: 41, d: 0.22, v: 0.42 }); [50, 57, 62, 65, 69, 76].forEach((m, i) => note(o, fs, { m: m + 12, t: 0.55 + i * 0.012, v: 0.085, d: 0.5, idx: 1.5, ratio: 1, pan: (i - 2.5) * 0.22 })); return room(o, fs, { time: 1.8, mix: 0.45 }); },
  pausa: (fs, r) => { const o = make(fs, 0.5); sweep(o, fs, r, { dur: 0.22, f0: 2600, f1: 240, v: 0.14, shape: 0.1 }); note(o, fs, { m: 62, v: 0.13, d: 0.09, idx: 0.6 }); return room(o, fs, { time: 0.5, mix: 0.25 }); },
  retomar: (fs, r) => { const o = make(fs, 0.5); sweep(o, fs, r, { dur: 0.22, f0: 300, f1: 3200, v: 0.12, shape: 0.75 }); note(o, fs, { m: 69, t: 0.12, v: 0.13, d: 0.1, idx: 0.6 }); return room(o, fs, { time: 0.5, mix: 0.25 }); },
  luz: (fs, r) => { const o = make(fs, 0.5), n = (0.17 * fs) | 0; let p = 0; for (let i = 0; i < n; i++) { const x = i / fs, e = Math.min(1, x / 0.004) * Math.min(1, (0.17 - x) / 0.02); p += TAU * 740 / fs; const y = e * (0.17 * Math.sin(p) + 0.05 * Math.sin(2 * p) + 0.035 * Math.sin(3 * p)); o[0][i] += y; o[1][i] += y; } thump(o, fs, { f0: 150, f1: 62, d: 0.05, v: 0.22 }); click(o, fs, r, { v: 0.10, d: 0.002, f: 3600 }); return room(o, fs, { time: 0.5, mix: 0.22 }); },
  partida: (fs, r) => { const o = make(fs, 2.2), n = (0.62 * fs) | 0; let p = 0; for (let i = 0; i < n; i++) { const x = i / fs, e = Math.min(1, x / 0.004) * Math.min(1, (0.62 - x) / 0.22); p += TAU * 1480 / fs; const y = e * (0.17 * Math.sin(p) + 0.05 * Math.sin(p * 0.5) + 0.03 * Math.sin(2 * p)); o[0][i] += y; o[1][i] += y; } thump(o, fs, { f0: 190, f1: 38, d: 0.26, v: 0.55 }); sweep(o, fs, r, { dur: 1.1, f0: 5200, f1: 300, v: 0.16, shape: 0.05, pan0: 0, pan1: 0 }); return room(o, fs, { time: 1.4, mix: 0.3 }); },
  recorde: (fs) => { const o = make(fs, 2.6); [74, 78, 81, 85, 88, 93].forEach((m, i) => { note(o, fs, { m, t: i * 0.062, v: 0.13, d: 0.34 + i * 0.05, idx: 1.0, ratio: 2, pan: (i - 2.5) * 0.26 }); note(o, fs, { m: m + 12, t: 0.03 + i * 0.062, v: 0.035, d: 0.2, idx: 0.3, ratio: 3, pan: (2.5 - i) * 0.26 }); }); note(o, fs, { m: 50, t: 0.3, v: 0.15, d: 0.6, idx: 0.7, ratio: 1 }); return room(o, fs, { time: 2, mix: 0.5 }); },
  pessoal: (fs) => { const o = make(fs, 1.3); [[74, 0], [81, 0.085], [86, 0.17]].forEach(([m, t], i) => note(o, fs, { m, t, v: 0.13, d: 0.2 + i * 0.08, idx: 0.9, pan: (i - 1) * 0.25 })); return room(o, fs, { time: 1.1, mix: 0.4 }); },
  setor: (fs) => { const o = make(fs, 0.4); note(o, fs, { m: 86, v: 0.08, d: 0.05, idx: 0.5 }); return room(o, fs, { time: 0.4, mix: 0.25 }); },
  ultima: (fs) => { const o = make(fs, 2.2); [0, 0.24, 0.48].forEach((t) => { note(o, fs, { m: 81, t, v: 0.13, d: 0.42, idx: 2.0, ratio: 3.51 }); note(o, fs, { m: 69, t, v: 0.07, d: 0.3, idx: 0.6, ratio: 1 }); }); return room(o, fs, { time: 1.6, mix: 0.4 }); },
  passar: (fs, r) => { const o = make(fs, 0.55); sweep(o, fs, r, { dur: 0.3, f0: 700, f1: 3400, v: 0.09, shape: 0.6, pan0: -0.4, pan1: 0.4 }); note(o, fs, { m: 78, t: 0.10, v: 0.08, d: 0.07, idx: 0.6 }); note(o, fs, { m: 85, t: 0.17, v: 0.08, d: 0.1, idx: 0.6 }); return room(o, fs, { time: 0.6, mix: 0.3 }); },
  meta: (fs, r) => { const o = make(fs, 4.2); const ch = [[0, [50, 57, 62, 66, 69]], [0.26, [50, 57, 62, 66, 69]], [0.40, [55, 59, 62, 67, 71]], [0.80, [50, 57, 62, 66, 69, 73, 76]]];
    ch.forEach(([t, ms], j) => { const long = j === 3; ms.forEach((m, i) => { note(o, fs, { m: m + 12, t: t + i * 0.006, a: 0.012, v: 0.075, d: long ? 0.95 : 0.12, idx: 2.2, ratio: 1, pan: (i - 2.5) * 0.24 }); if (long) note(o, fs, { m: m + 24, t: t + 0.06 + i * 0.05, v: 0.045, d: 0.6, idx: 0.8, ratio: 2, pan: (2.5 - i) * 0.24 }); }); thump(o, fs, { t, f0: 130, f1: 48, d: long ? 0.25 : 0.07, v: long ? 0.35 : 0.2 }); }); sweep(o, fs, r, { t: 0.45, dur: 0.6, f0: 800, f1: 7000, v: 0.07, shape: 0.6 }); return room(o, fs, { time: 2.4, mix: 0.45 }); },
  caixa: (fs, r) => { const o = make(fs, 0.09); click(o, fs, r, { v: 0.35, d: 0.005, f: 1700 }); thump(o, fs, { f0: 210, f1: 90, d: 0.012, v: 0.3 }); return o; },
  asa: (fs, r) => { const o = make(fs, 0.3); click(o, fs, r, { v: 0.35, d: 0.006, f: 2100 }); click(o, fs, r, { t: 0.024, v: 0.25, d: 0.005, f: 1500 }); sweep(o, fs, r, { t: 0.01, dur: 0.24, f0: 900, f1: 2600, v: 0.10, shape: 0.25 }); return o; },
  /** Rebentamento de pneu: estalo seco, sopro e borracha a bater. */
  furo: (fs, r) => { const o = make(fs, 0.9); click(o, fs, r, { v: 0.9, d: 0.012, f: 900 }); thump(o, fs, { f0: 190, f1: 55, d: 0.07, v: 0.8 }); sweep(o, fs, r, { t: 0.01, dur: 0.4, f0: 4200, f1: 500, v: 0.4, shape: 0.05 }); for (let i = 0; i < 6; i++) thump(o, fs, { t: 0.14 + i * 0.1, f0: 130, f1: 70, d: 0.02, v: 0.3 - i * 0.04 }); return o; },
  /** Explosão: corpo muito grave e sopro comprido. */
  bum: (fs, r) => { const o = make(fs, 2.4); thump(o, fs, { f0: 120, f1: 30, d: 0.5, v: 0.95 }); thump(o, fs, { t: 0.02, f0: 210, f1: 48, d: 0.2, v: 0.6 }); sweep(o, fs, r, { dur: 1.5, f0: 1900, f1: 120, v: 0.55, q: 0.5, shape: 0.04 }); sweep(o, fs, r, { t: 0.05, dur: 2.1, f0: 500, f1: 90, v: 0.4, q: 0.4, shape: 0.1 }); return room(o, fs, { time: 1.2, mix: 0.3 }); },
  /** Pistola de rodas: dois apertos com zumbido. */
  pistola: (fs, r) => { const o = make(fs, 0.95); for (const t of [0, 0.5]) { sweep(o, fs, r, { t, dur: 0.33, f0: 1500, f1: 3300, v: 0.3, q: 3, shape: 0.5 }); for (let i = 0; i < 13; i++) click(o, fs, r, { t: t + 0.02 + i * 0.024, v: 0.22, d: 0.004, f: 2300 }); thump(o, fs, { t: t + 0.33, f0: 260, f1: 90, d: 0.03, v: 0.35 }); } return o; },
  /** Rolha a saltar. */
  rolha: (fs, r) => { const o = make(fs, 0.4); click(o, fs, r, { v: 0.9, d: 0.006, f: 1300 }); thump(o, fs, { f0: 620, f1: 170, d: 0.03, v: 0.8 }); sweep(o, fs, r, { t: 0.01, dur: 0.25, f0: 2600, f1: 5200, v: 0.18, shape: 0.1 }); return room(o, fs, { time: 0.5, mix: 0.25 }); },
  /** Champanhe a esguichar. */
  espuma: (fs, r) => { const o = make(fs, 3.2); for (const [t, d, a, b] of [[0, 0.9, 3200, 6800], [0.55, 0.8, 5200, 3600], [1.1, 1.1, 3000, 7200], [1.9, 1.2, 6200, 2400]]) sweep(o, fs, r, { t, dur: d, f0: a, f1: b, v: 0.24, q: 0.6, shape: 0.35, pan0: -0.4 + t * 0.3, pan1: 0.4 - t * 0.2 }); return o; },
  vazio: (fs) => make(fs, 0.01),
};

/** Choque: corpo grave, carbono a partir e estilhaços. heavy 0..1 */
export function crash(fs, seed, heavy) {
  const r = rng(seed), o = make(fs, 0.7 + heavy * 1.3), n = o[0].length; thump(o, fs, { f0: 150 + 60 * r(), f1: 42 + 14 * r(), d: 0.05 + 0.09 * heavy, v: 0.75 });
  const R = Array.from({ length: 7 }, () => { const f = 420 * 2 ** (r() * 3.6); return { l: new Bq(f, 7 + 14 * r(), fs), r: new Bq(f * (1 + 0.01 * r()), 7 + 14 * r(), fs), g: 0.9 * (600 / f) ** 0.25 }; });
  let e = 0; for (let i = 0; i < n; i++) { const x = i / fs, dens = 0.09 * Math.exp(-x / (0.018 + 0.03 * heavy)) + 0.0016 * heavy * Math.exp(-x / 0.35); if (r() < dens) e += (r() ** 2) * 1.3 * (x < 0.05 ? 1 : 0.55); const a = e * (r() * 2 - 1), b = e * (r() * 2 - 1); e *= Math.exp(-1 / (fs * 0.0016)); let l = a * 0.16, rr = b * 0.16; for (const q of R) { l += q.g * q.l.bp(a); rr += q.g * q.r.bp(b); } o[0][i] += l * 0.55; o[1][i] += rr * 0.55; }
  room(o, fs, { time: 0.7, mix: 0.18 }); return o;
}

const VOW = [[730, 1090], [530, 1840], [570, 840], [660, 1720], [440, 1020], [300, 870], [390, 1990]];
/** Muitas vozes somadas. cheer = gritos sustentados; senão, murmúrio de conversa. */
function voices(o, fs, r, { count, cheer }) {
  const n = o[0].length;
  for (let v = 0; v < count; v++) {
    const kind = r(), f0 = (kind < 0.5 ? 105 + 60 * r() : kind < 0.85 ? 180 + 80 * r() : 260 + 90 * r()) * (cheer ? 1.75 : 1), pan = r() * 2 - 1, gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4), near = 0.35 + r() * 0.65; let A = null, B = null, ph = r(), i = 0, lp = 0;
    while (i < n) { const len = ((cheer ? 0.5 + r() * 1.4 : 0.09 + r() * 0.2) * fs) | 0, gap = ((cheer ? r() * 0.5 : r() < 0.2 ? r() * 0.8 : 0.02 + r() * 0.05) * fs) | 0, [p, q] = VOW[(r() * (cheer ? 4 : 7)) | 0], u = kind < 0.5 ? 1 : 1.16; A = new Bq(p * u, 6, fs); B = new Bq(q * u, 9, fs); const g = (0.4 + 0.6 * r()) * near, bend = cheer ? 0.25 * (r() - 0.2) : 0.3 * (r() - 0.5), f = f0 * (0.9 + 0.25 * r()), vib = 4.5 + 2 * r(), end = Math.min(n, i + len), i0 = i;
      for (; i < end; i++) { const x = (i - i0) / len; ph += f * (1 + bend * x + (cheer ? 0.018 * Math.sin(TAU * vib * i / fs) : 0)) / fs; if (ph >= 1) ph -= 1; lp += ((1 - 2 * ph) + (r() - 0.5) * (cheer ? 0.7 : 0.35) - lp) * 0.32; const y = g * Math.sin(Math.PI * Math.min(1, x * 1.02)) ** 0.6 * (A.bp(lp) + 0.55 * B.bp(lp)); o[0][i] += y * gl; o[1][i] += y * gr; } i += gap; }
  }
}
function seamless(o, fs, xf) { const n = o[0].length - ((xf * fs) | 0), x = (xf * fs) | 0; return o.map((c) => { const y = c.slice(0, n); for (let i = 0; i < x; i++) { const t = i / x; y[i] = c[i] * Math.sin(t * Math.PI / 2) + c[n + i] * Math.cos(t * Math.PI / 2); } return y; }); }
function level(o, rms) { let e = 0; for (const c of o) for (const x of c) e += x * x; const g = rms / Math.sqrt(e / (o[0].length * 2) + 1e-12); for (const c of o) for (let i = 0; i < c.length; i++) c[i] = clamp(c[i] * g, -0.98, 0.98); return o; }

export function crowd(fs, cheer) {
  const r = rng(cheer ? 71 : 17), o = make(fs, cheer ? 8.5 : 11), n = o[0].length; voices(o, fs, r, { count: cheer ? 34 : 38, cheer }); level(o, 0.12);
  const a = new Bq(cheer ? 1500 : 700, 0.7, fs), b = new Bq(cheer ? 1600 : 760, 0.7, fs); let m = 0; for (let i = 0; i < n; i++) { m += ((r() - 0.5) - m) * 0.0004; const g = (cheer ? 0.16 : 0.05) * (1 + m * 14); o[0][i] += g * a.bp(r() * 2 - 1); o[1][i] += g * b.bp(r() * 2 - 1); }
  if (cheer) { // palmas e assobios
    for (let k = 0; k < 900; k++) { const i0 = (r() * (n - 900)) | 0, f = new Bq(900 + 1500 * r(), 2, fs), g = 0.10 + 0.22 * r() * r(), p = r(), L = (fs * 0.02) | 0; for (let i = 0; i < L; i++) { const y = g * Math.exp(-i / (fs * 0.0035)) * f.bp(r() * 2 - 1); o[0][i0 + i] += y * (1 - p); o[1][i0 + i] += y * p; } }
    for (let k = 0; k < 7; k++) { const i0 = (r() * (n - fs)) | 0, L = (fs * (0.25 + 0.5 * r())) | 0, f0 = 1700 + 1100 * r(), p = r(), up = r() < 0.6 ? 0.35 : -0.2; let ph = 0; for (let i = 0; i < L; i++) { const x = i / L; ph += TAU * f0 * (1 + up * Math.sin(Math.PI * x) + 0.01 * Math.sin(i / fs * 60)) / fs; const y = 0.05 * Math.sin(Math.PI * x) * Math.sin(ph); o[0][i0 + i] += y * (1 - p); o[1][i0 + i] += y * p; } } }
  return level(seamless(room(o, fs, { time: 1.1, mix: 0.5 }), fs, 0.5), cheer ? 0.17 : 0.13);
}

/** Paddock: gerador ao longe, pistolas de rodas, ferramentas, altifalante. */
export function paddock(fs) {
  const r = rng(5), o = make(fs, 12.5), n = o[0].length, pa = make(fs, 12.5); voices(pa, fs, r, { count: 1, cheer: false }); const h = new Bq(1300, 1.4, fs), hb = new Bq(210, 0.8, fs); let lp = 0;
  for (let i = 0; i < n; i++) { const t = i / fs, w = r() * 2 - 1; lp += (w - lp) * 0.02; const hum = 0.05 * Math.sin(TAU * 100 * t) + 0.03 * Math.sin(TAU * 200 * t + 1) + 0.015 * Math.sin(TAU * 301 * t); const s = Math.sin(TAU * t / 6) > -0.2 ? 0.55 * h.bp(clamp((pa[0][i] + pa[1][i]) * 2, -0.6, 0.6)) : 0; o[0][i] += hum + lp * 0.5 + s * 0.35 + 0.10 * hb.bp(w); o[1][i] += hum * 0.8 + lp * 0.4 + s * 0.5 + 0.08 * hb.bp(r() * 2 - 1); }
  for (const [t, d, p] of [[1.2, 0.5, 0.2], [1.95, 0.35, 0.2], [5.1, 0.6, 0.8], [8.4, 0.45, 0.5], [9.1, 0.3, 0.5]]) { const i0 = (t * fs) | 0, L = (d * fs) | 0, b1 = new Bq(1900, 2.5, fs), b2 = new Bq(3300, 3, fs); let ph = 0; for (let i = 0; i < L; i++) { const x = i / L; ph += (34 + 22 * Math.min(1, x * 5)) / fs; if (ph >= 1) ph -= 1; const e = Math.min(1, x * 20) * Math.min(1, (1 - x) * 12), hit = Math.exp(-ph * 9) * (r() * 2 - 1), y = 0.16 * e * (b1.bp(hit) + 0.7 * b2.bp(hit + 0.3 * (r() - 0.5))); o[0][i0 + i] += y * (1 - p); o[1][i0 + i] += y * p; } }
  for (let k = 0; k < 9; k++) { const t = r() * 11.5, p = r() - 0.5, f = 1800 + 2600 * r(); note(o, fs, { t, f, v: 0.022, d: 0.05, idx: 1.6, ratio: 2.76, pan: p }); }
  return level(seamless(room(o, fs, { time: 1.3, mix: 0.5, damp: 0.5 }), fs, 0.5), 0.10);
}

/** Resposta ao impulso ao ar livre entre bancadas: ecos nítidos e cauda curta. */
export function outdoorIR(fs, sec = 1.5) {
  const r = rng(99), o = make(fs, sec), n = o[0].length;
  for (let ch = 0; ch < 2; ch++) { const c = o[ch]; let lp = 0; for (let i = 0; i < n; i++) { const t = i / fs, k = 0.5 * Math.exp(-t * 2.2) + 0.04; lp += (r() * 2 - 1 - lp) * k; c[i] = t < 0.02 ? 0 : 0.16 * lp * Math.exp(-t / 0.30) * Math.min(1, (t - 0.02) / 0.04); }
    for (const [t, g] of [[0.031, 0.5], [0.047, 0.42], [0.083, 0.36], [0.127, 0.27], [0.171, 0.19], [0.262, 0.11]]) { const i0 = ((t + (r() - 0.5) * 0.008) * fs) | 0, w = (0.0007 * fs) | 0; for (let i = 0; i < w * 4; i++) c[i0 + i] += g * 0.10 * Math.exp(-i / w) * (0.6 + 0.8 * r()); }
    const f = (0.1 * fs) | 0; for (let i = 0; i < f; i++) c[n - 1 - i] *= i / f; let e = 0; for (const x of c) e += x * x; const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) c[i] *= g; } // energia 1: o envio lê-se diretamente em dB
  return o;
}
/** Cauda de sala para a música. */
export function hallIR(fs, sec = 3) { const r = rng(3), o = make(fs, sec), n = o[0].length; for (let ch = 0; ch < 2; ch++) { let lp = 0; for (let i = 0; i < n; i++) { const t = i / fs; lp += (r() * 2 - 1 - lp) * (0.55 * Math.exp(-t * 1.5) + 0.05); o[ch][i] = lp * Math.exp(-t / 0.62) * Math.min(1, t / 0.018) * Math.min(1, (sec - t) / 0.3); } } return o; }
