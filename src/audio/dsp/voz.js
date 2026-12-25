// Voz de um carro: motor V10 sintetizado explosão a explosão, pneus, vento, pisos e propagação até ao ouvinte
// (atraso real, logo Doppler verdadeiro, reflexo no asfalto e absorção do ar).
// Sem imports: o mesmo ficheiro corre no AudioWorklet, na alternativa sem worklet e em Node.

// [nome, inicial, mínimo, máximo]
export const PARAMS = [
  ['on', 0, 0, 1], ['key', 0, 0, 1e6], ['team', 0, 0, 63],
  ['rpm', 4500, 0, 20000], ['load', 0, 0, 1], ['boost', 0, 0, 1], ['up', 0, 0, 1e6], ['down', 0, 0, 1e6], ['inside', 0, 0, 1], ['aspect', 0, -1, 1],
  ['speed', 0, 0, 150], ['slipF', 0, 0, 1], ['slipR', 0, 0, 1], ['lock', 0, 0, 1], ['kerb', 0, 0, 1], ['grass', 0, 0, 1], ['gravel', 0, 0, 1],
  ['scrape', 0, 0, 1], ['bottom', 0, 0, 1], ['brake', 0, 0, 1],
  ['gl', 0, 0, 4], ['gr', 0, 0, 4], ['delay', 0, 0, 1.3], ['ddelay', 0, -0.6, 0.6], ['lp', 18000, 200, 20000], ['refl', 0, 0, 0.02],
];
export const P = Object.fromEntries(PARAMS.map((p, i) => [p[0], i]));

// V10 a 72 graus: 5 ignições por volta, bancadas alternadas (cada escape recebe uma a cada 144 graus).
export const CYL = 10, IDLE = 4500, MAX = 12500;
const ORDER = [1, 6, 5, 10, 2, 7, 3, 8, 4, 9];
const BANK = ORDER.map((c) => (c > 5 ? 1 : 0));

// Carácter por equipa: comprimento do escape, formantes, distorção, aspereza, desequilíbrio entre bancadas, brilho
export const TIMBRE = [
  [1.000, 1.02, 1.12, 1.00, 0.60, 1.08], [1.042, 0.95, 0.94, 0.90, 0.70, 0.94], [1.072, 0.92, 1.05, 1.15, 0.54, 0.92], [0.964, 1.07, 1.15, 1.10, 0.64, 1.12], [1.012, 1.00, 0.90, 0.85, 0.74, 1.00],
  [1.054, 0.97, 0.98, 0.95, 0.66, 0.96], [0.982, 1.04, 1.06, 1.05, 0.62, 1.04], [0.952, 1.09, 1.02, 0.95, 0.68, 1.10], [1.024, 0.98, 1.10, 1.12, 0.58, 1.00], [0.994, 1.05, 0.96, 0.92, 0.72, 1.05],
];

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sat = (x) => { if (x > 3) return 1; if (x < -3) return -1; const q = x * x; return x * (27 + q) / (27 + 9 * q); }; // ~tanh

// Ressoador de 2 polos (SVF); passa-banda com pico unitário
class Res {
  constructor() { this.a = 0; this.b = 0; this.k = 1; this.a1 = 0; this.a2 = 0; this.a3 = 0; }
  set(f, q, fs) { const g = Math.tan(Math.PI * Math.min(f, fs * 0.45) / fs), k = 1 / q; this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; return this; }
  bp(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; return v1 * this.k; }
  lp(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; return v2; }
}

export class VozCore {
  constructor(fs, { full = true, seed = 1 } = {}) {
    this.fs = fs; this.full = full; this.rs = (seed * 2654435761) >>> 0 || 1;
    this.p = Float64Array.from(PARAMS, (q) => q[1]);
    this.amp = 0; this.key = -1; this.up = -1; this.down = -1;
    this.rpm = 4500; this.rv = 0; this.load = 0; this.boost = 0; this.ins = 0; this.gl = 0; this.gr = 0; this.asp = 0; this.v = 0;
    this.fph = 0; this.fk = 0; this.next = 0.5; this.fuel = 0; this.cutT = 0; this.cutG = 1; this.blip = 0; this.loadSlow = 0; this.bang = 0; this.thud = 0;
    this.f = new Float64Array(12); // estados dos impulsos: rápido A (3), rápido B (3), lento A (2), lento B (2)
    this.cEnv = 0; // rebentamentos no escape
    this.gA = new Float32Array(1024); this.gB = new Float32Array(1024); this.gw = 0; this.rA = 0; this.rB = 0;
    this.dcA = 0; this.dcB = 0; this.dcx = 0; this.dcy = 0; this.lpIn = 0; this.lpIn2 = 0; this.hp1 = 0;
    this.F = [new Res(), new Res(), new Res(), new Res()]; this.I = [new Res(), new Res(), new Res()]; this.nF = new Res();
    this.turbo = 0; this.osc = new Float64Array(10); this.wob = 0; this.wob2 = 0;
    this.cyl = new Float64Array(CYL); this.off = new Float64Array(CYL); this._team(0);
    // efeitos
    this.S = Array.from({ length: 18 }, () => new Res()); this.sq = [0, 0]; this.sj = [0, 0, 0, 0]; this.sl = [0, 0, 0, 0]; this.lv = new Float64Array(12);
    this.w1 = 0; this.w2 = 0; this.w3 = 0; this.w4 = 0; this.buf1 = 0; this.kph = 0; this.kEnv = 0; this.gEnv = 0; this.rmb = 0; this.rmb2 = 0; this.gl1 = 0; this.am = 0; this.am2 = 0;
    this._fxFilters();
    // propagação
    this.N = 1 << Math.ceil(Math.log2(fs * 1.35)); this.line = new Float32Array(this.N); this.w = 0;
    this.d = 0; this.dT = 0; this.dv = 0; this.lastDelay = -1; this.dOld = 0; this.xf = 1; this.al1 = 0; this.al2 = 0; this.rl = 0; this.refl = 0;
    this.b = Array.from({ length: 5 }, () => new Float32Array(2048));
  }
  _rnd() { let x = this.rs; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.rs = x >>> 0; return this.rs / 4294967296; }
  _team(i) {
    this.team = i; this.T = TIMBRE[i % TIMBRE.length];
    let r = (i * 7919 + 13) >>> 0; const rn = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296 * 2 - 1; };
    for (let k = 0; k < CYL; k++) { this.cyl[k] = 1 + 0.075 * rn(); this.off[k] = 0.022 * rn(); }
  }
  _fxFilters() {
    const f = this.fs, S = this.S, z = [[840, 5], [1480, 4], [2550, 3.5], [620, 5], [1120, 4], [1950, 3.5], // chiar frente / trás
      [72, 1.6], [185, 2.2], [410, 2.4], [1250, 1.4], [2500, 1.6], [4100, 1.8], // corretor / gravilha
      [690, 14], [1240, 18], [2130, 16], [3480, 14], [2700, 2.2], [1040, 1.1]]; // raspar / travões / rolamento
    z.forEach(([a, q], i) => S[i].set(a, q, f));
  }
  /** Limpa a voz (troca de carro com a voz em silêncio). */
  reset() {
    this.line.fill(0); this.d = this.dT = this.p[P.delay] * this.fs; this.dv = this.p[P.ddelay]; this.lastDelay = this.p[P.delay]; this.xf = 1;
    this.rpm = this.p[P.rpm]; this.rv = 0; this.load = this.p[P.load]; this.ins = this.p[P.inside]; this.gl = this.p[P.gl]; this.gr = this.p[P.gr]; this.v = this.p[P.speed];
    this.fuel = 0; this.cEnv = 0; this.cutT = 0; this.blip = 0; this.up = this.p[P.up]; this.down = this.p[P.down]; this._team(this.p[P.team] | 0); this.lv.fill(0);
  }

  process(L, R, n) {
    const p = this.p, fs = this.fs;
    if (p[P.key] !== this.key) { this.key = p[P.key]; this.reset(); }
    const on = p[P.on];
    if (on === 0 && this.amp < 1e-4) { L.fill(0, 0, n); R.fill(0, 0, n); this.amp = 0; return; }
    const [ex, il, ir, nz, nz2] = this.b;
    for (let i = 0; i < n; i++) { nz[i] = this._rnd() * 2 - 1; nz2[i] = this._rnd() * 2 - 1; }
    this._motor(n, ex, il, ir, nz, nz2);
    this._efeitos(n, ex, il, ir, nz, nz2);
    this._propaga(n, ex, il, ir, L, R);
    const a0 = this.amp, a1 = a0 + (on - a0) * (1 - Math.exp(-n / (fs * 0.028))), da = (a1 - a0) / n;
    for (let i = 0; i < n; i++) { const a = a0 + da * i; L[i] *= a; R[i] *= a; }
    this.amp = a1;
  }

  _motor(n, ex, il, ir, nz, nz2) {
    const p = this.p, fs = this.fs, T = this.T, full = this.full, inv = 1 / n, dt = 1 / fs;
    const k = (tau) => 1 - Math.exp(-n / (fs * tau));
    // passagens de caixa: corte de ignição breve ao subir, golpe de acelerador ao reduzir
    if (p[P.up] !== this.up) { if (this.up >= 0) { this.cutT = 0.042; this.thud = 1; } this.up = p[P.up]; }
    if (p[P.down] !== this.down) { if (this.down >= 0) { this.blip = 1; this.fuel = Math.min(1.4, this.fuel + 0.75); this.thud = 0.8; } this.down = p[P.down]; }
    let tl = clamp(p[P.load], 0, 1); this.blip *= Math.exp(-n / (fs * 0.07)); tl = Math.max(tl, this.blip * 0.75);
    if (this.loadSlow - tl > 0.3) this.fuel = Math.min(1.4, Math.max(this.fuel, this.loadSlow)); // levantar o pé deixa mistura por queimar
    this.loadSlow += (tl - this.loadSlow) * k(0.12); this.fuel *= Math.exp(-n / (fs * 0.55));
    const l0 = this.load, l1 = l0 + (tl - l0) * k(tl > l0 ? 0.014 : 0.022); this.load = l1;
    const bo0 = this.boost, bo1 = bo0 + (p[P.boost] - bo0) * k(0.09); this.boost = bo1;
    this.asp += (p[P.aspect] - this.asp) * k(0.05);
    if (this.cutT > 0) { this.cutT -= n * dt; if (this.cutT <= 0) this.bang = 1; }
    const cg = this.cutT > 0 ? 0.06 : 1; this.cutG += (cg - this.cutG) * k(this.cutT > 0 ? 0.004 : 0.006);
    // respiração das rotações: mais nervosa ao ralenti
    this.wob += (nz[0] - this.wob) * 0.02; this.wob2 += (nz2[0] - this.wob2) * 0.12;
    const rn = clamp((this.rpm - IDLE) / (MAX - IDLE), 0, 1.05), idle = 1 - sstep(0.02, 0.25, rn), load = (l0 + l1) / 2;
    const rT = p[P.rpm] * (1 + this.wob * (0.012 + 0.10 * idle) + this.wob2 * 0.004);
    // constantes do bloco
    const amp = (0.24 + 0.76 * Math.pow(load, 0.75)) * (0.50 + 0.52 * rn) * this.cutG, over = 1 - sstep(0.05, 0.3, load);
    const tf = (0.165 - 0.066 * load - 0.046 * rn) * 1e-3 / T[5], ts = 0.44e-3 * Math.sqrt(9000 / Math.max(3000, this.rpm));
    const hf = dt / tf, kf = Math.exp(-hf), hs = dt / ts, ks = Math.exp(-hs), hf2 = hf * hf * 0.5;
    const DA = 0.00146 * T[0] * fs, DB = 0.00166 * T[0] * fs, iA = DA | 0, fA = DA - iA, iB = DB | 0, fB = DB - iB, gRef = 0.52 - 0.12 * load, cRef = 0.55;
    const drive = (0.85 + 1.9 * load + 0.9 * load * rn + 0.35 * bo1) * T[2], dn = 1 / (0.55 + 0.45 * drive), half = T[4], vary = 0.032 + 0.13 * idle + 0.15 * over;
    const F = this.F, I = this.I, fm = T[1];
    F[0].set(1020 * fm, 1.7, fs); F[1].set(2480 * fm * (0.94 + 0.1 * rn), 2.1, fs); F[2].set(4350 * fm, 2.3, fs); F[3].set(330 * fm, 1.3, fs);
    const g0 = 0.55 + 0.25 * load, g1 = (0.16 + 0.95 * load) * (0.42 + 0.95 * rn) * T[5], g2 = (0.06 + 0.85 * load) * (0.22 + 1.15 * rn) * T[5], g3 = 0.42 - 0.12 * rn, dry = 0.42;
    I[0].set(232, 2.6, fs); I[1].set(655 * fm, 2.2, fs); I[2].set(1480 * fm, 2.4, fs);
    const jet = 0.016 * load * rn * T[3], cn = (0.07 + 0.10 * load) * T[3], cl = 1 - Math.exp(-TAU * 5200 / fs), dc = 1 - TAU * 28 / fs, kC = Math.exp(-dt / 0.0035);
    const inside = this.ins > 0.001 || p[P.inside] > 0.001, gwn = 1 - Math.exp(-TAU * 900 / fs);
    const f = this.f, gA = this.gA, gB = this.gB; const cS = 1 - Math.exp(-TAU * 1500 / fs), gHi = 1.15 + 0.95 * load * (0.35 + 0.65 * rn), gLo = 1 - 0.22 * load * rn; let hs2 = this.hs2 || 0, gw = this.gw, rA = this.rA, rB = this.rB, r = this.rpm, rv = this.rv, fph = this.fph, next = this.next, cE = this.cEnv, dcx = this.dcx, dcy = this.dcy;
    let a0 = f[0], a1 = f[1], a2 = f[2], b0 = f[3], b1 = f[4], b2 = f[5], s0 = f[6], s1 = f[7], u0 = f[8], u1 = f[9], lpi = this.lpIn, lpr = this.lpIn2, nlp = this.hp1;
    const w = 95, kph = CYL / 120 * dt; // mola crítica: ~15 ms, sem degraus à taxa de amostragem
    for (let i = 0; i < n; i++) {
      rv += (w * w * (rT - r) - 2 * w * rv) * dt; r += rv * dt;
      const inc = r * kph; fph += inc;
      a2 = kf * (a2 + hf * a1 + hf2 * a0); a1 = kf * (a1 + hf * a0); a0 *= kf; b2 = kf * (b2 + hf * b1 + hf2 * b0); b1 = kf * (b1 + hf * b0); b0 *= kf;
      s1 = ks * (s1 + hs * s0); s0 *= ks; u1 = ks * (u1 + hs * u0); u0 *= ks;
      if (fph >= next) { // ignição: impulso colocado no instante exato, entre amostras
        const c = this.fk, d = Math.min(1, (fph - next) / inc); let g = amp * this.cyl[c] * (1 + (this._rnd() - 0.5) * 2 * vary);
        if (over > 0.5 && this._rnd() < 0.10 * over) g *= 0.35; // falhas de queima sem carga
        if (this.bang > 0) { g += 0.9; cE += 0.35; this.bang = 0; } // estalo ao voltar a ignição
        const pf = this.fuel * over * (0.045 + 0.05 * rn); if (pf > 0.004 && this._rnd() < pf) { const q = this._rnd(); g += (0.7 + 2.1 * q * q) * Math.min(1, this.fuel + 0.25); cE += 0.18 + 0.55 * q; }
        const x = d * hf, e = Math.exp(-x) * g, y = d * hs, h = Math.exp(-y) * g;
        if (BANK[c] === 0) { a0 += e; a1 += e * x; a2 += e * x * x * 0.5; s0 += h; s1 += h * y; } else { b0 += e; b1 += e * x; b2 += e * x * x * 0.5; u0 += h; u1 += h * y; }
        let c2 = c + 1; if (c2 === CYL) { c2 = 0; fph -= CYL; } this.fk = c2;
        next = c2 + 0.5 + this.off[c2] + (this._rnd() - 0.5) * 0.02 * (1 + 2 * idle);
      }
      cE *= kC;
      const nn = nz[i], n2 = nz2[i]; nlp += (nn - nlp) * gwn;
      const xA = 2.7 * a1 + 1.0 * a2 + 0.80 * s1 + nn * (a0 * cn + cE * 0.8) - 0.30 * amp, xB = 2.7 * b1 + 1.0 * b2 + 0.80 * u1 + n2 * (b0 * cn + cE * 0.55) - 0.30 * amp;
      // guias de onda: cada escape reflete na ponta aberta (sinal trocado, agudos perdidos)
      let q = gA[(gw - iA) & 1023], t = gA[(gw - iA - 1) & 1023]; rA += (q + (t - q) * fA - rA) * cRef; const yA = xA - gRef * rA; gA[gw] = yA;
      q = gB[(gw - iB) & 1023]; t = gB[(gw - iB - 1) & 1023]; rB += (q + (t - q) * fB - rB) * cRef; const yB = xB - gRef * rB; gB[gw] = yB; gw = (gw + 1) & 1023;
      const mix = yA + half * yB, z = sat(drive * (mix * 0.62 + 0.17)) * dn + (nn - nlp) * jet;
      const y0 = z - dcx + dc * dcy; dcx = z; dcy = y0;
      const raw = dry * y0 + g0 * F[0].bp(y0) + g1 * F[1].bp(y0) + g2 * F[2].bp(y0) + g3 * F[3].bp(y0); hs2 += (raw - hs2) * cS; const exh = hs2 * gLo + (raw - hs2) * gHi;
      ex[i] = exh;
      if (inside) { // admissão por cima da cabeça do piloto + escapes abafados, um de cada lado
        const it = -(s1 + u1) * 0.8 + 0.30 * amp + n2 * (0.05 + 0.10 * load) * amp, ad = 1.15 * I[0].bp(it) + 1.05 * I[1].bp(it) + 0.75 * I[2].bp(it);
        lpi += (exh - lpi) * cl; const wd = (half * yA - yB) * 0.18; lpr += (wd - lpr) * cl;
        const c = 0.84 * lpi + ad * (0.42 + 0.92 * load); il[i] = c + lpr; ir[i] = c - lpr;
      } else { il[i] = 0; ir[i] = 0; }
    }
    f[0] = a0; f[1] = a1; f[2] = a2; f[3] = b0; f[4] = b1; f[5] = b2; f[6] = s0; f[7] = s1; f[8] = u0; f[9] = u1;
    this.gw = gw; this.rA = rA; this.rB = rB; this.rpm = r; this.rv = rv; this.fph = fph; this.next = next; this.cEnv = cE; this.dcx = dcx; this.dcy = dcy; this.lpIn = lpi; this.lpIn2 = lpr; this.hp1 = nlp; this.hs2 = hs2;
    if (full) this._eletrico(n, ex, il, ir, nz, bo0, bo1, load, rn, inside);
  }

  // Turbo, motor elétrico (boost) e engrenagens: tons puros que seguem rotações e velocidade
  _eletrico(n, ex, il, ir, nz, bo0, bo1, load, rn, inside) {
    const fs = this.fs, o = this.osc, w = TAU / fs, tgt = Math.pow(load, 0.7) * (0.35 + 0.65 * rn);
    this.turbo += (tgt - this.turbo) * (1 - Math.exp(-n / (fs * (tgt > this.turbo ? 0.38 : 0.7))));
    const sp = this.turbo, hz = this.rpm / 60, ft = w * (3300 + 5200 * sp), gT = 0.0065 * sp * sp, v = this.v;
    const fg = w * hz * 17.63, fd = w * v * 41.3, gG = inside ? 0.016 * (0.35 + 0.65 * rn) : 0, gD = inside ? 0.012 * sstep(4, 40, v) : 0;
    const fe = w * hz * 12, fb = w * (170 + 190 * bo1 + 60 * rn), gE = 0.075, db = (bo1 - bo0) / n, any = bo0 + bo1 > 0.002;
    for (let i = 0; i < n; i++) {
      o[0] += ft * (1 + nz[i] * 0.16); o[1] += ft * 1.503; let e = gT * (Math.sin(o[0]) + 0.35 * Math.sin(o[1])), m = 0;
      if (any) { const b = bo0 + db * i; o[4] += fe; o[5] += fe * 1.0072; o[6] += fb; o[7] += w * 31; const am = 0.72 + 0.28 * Math.sin(o[7]);
        e += b * gE * am * (0.55 * Math.sin(o[4]) + 0.45 * Math.sin(o[5]) + 0.30 * Math.sin(2 * o[4] + 0.6 * Math.sin(o[6])) + 0.9 * Math.sin(o[6] + 1.6 * Math.sin(o[6]))); }
      if (inside) { o[2] += fg; o[3] += fd; m = gG * (Math.sin(o[2]) + 0.4 * Math.sin(2 * o[2])) * (0.8 + 0.4 * nz[i]) + gD * (Math.sin(o[3]) + 0.5 * Math.sin(2.02 * o[3])); }
      ex[i] += e * 0.8; il[i] += e + m; ir[i] += e + m * 0.8;
    }
    for (let i = 0; i < 10; i++) if (o[i] > 1e4) o[i] %= TAU * 50;
  }

  _lvl(i, target, n, tau) { const l = this.lv, a = l[i]; l[i] = a + (target - a) * (1 - Math.exp(-n / (this.fs * tau))); return a; }

  _efeitos(n, ex, il, ir, nz, nz2) {
    const p = this.p, fs = this.fs, S = this.S, inv = 1 / n, lv = this.lv, full = this.full;
    this.v += (p[P.speed] - this.v) * (1 - Math.exp(-n / (fs * 0.06))); const v = this.v, vn = v / 90;
    const lpk = (f) => 1 - Math.exp(-TAU * f / fs);
    // vento e rolamento: turbilhão lento no capacete, sopro largo por fora
    { const a = this._lvl(0, vn * vn, n, 0.08), d = (lv[0] - a) * inv, c1 = lpk(150 + 5 * v), c2 = lpk(600 + 22 * v), cb = lpk(7); let w1 = this.w1, w2 = this.w2, w3 = this.w3, w4 = this.w4, bf = this.buf1;
      if (lv[0] > 1e-4) for (let i = 0; i < n; i++) {
        const g = a + d * i; bf += (nz2[i] - bf) * cb; const m = 1 + bf * 9; w1 += (nz[i] - w1) * c1; w2 += (w1 - w2) * c1; w3 += (nz2[i] - w3) * c2; w4 += (nz[i] - w4) * c2;
        const low = w2 * 1.05 * m; il[i] += g * (low + 0.055 * w3); ir[i] += g * (low * 0.92 + 0.055 * w4); ex[i] += g * (0.13 * w4 + 0.20 * S[17].bp(nz2[i]));
      }
      this.w1 = w1; this.w2 = w2; this.w3 = w3; this.w4 = w4; this.buf1 = bf; }
    if (!full) { this._chiar(n, 1, Math.max(p[P.slipF], p[P.slipR]), p[P.lock], v, ex, il, ir, nz, nz2); return; }
    this._chiar(n, 0, p[P.slipF], p[P.lock], v, ex, il, ir, nz, nz2); this._chiar(n, 1, p[P.slipR], 0, v, ex, il, ir, nz2, nz);
    const mv = Math.min(1, v / 14);
    // corretor: pancadas à frequência de rotação da roda, com dentes mais fracos pelo meio
    { const a = this._lvl(3, p[P.kerb] * mv, n, 0.02); if (a + lv[3] > 1e-3) { const f = v / (TAU * 0.36) * 3 / fs, ke = Math.exp(-1 / (fs * 0.006));
      for (let i = 0; i < n; i++) { this.kph += f; if (this.kph >= 1) { this.kph -= 1; this.kn = ((this.kn | 0) + 1) % 3; this.kEnv += this.kn === 0 ? 1 : 0.42; } this.kEnv *= ke;
        const x = this.kEnv * (0.55 + 0.9 * nz[i]), y = a * (1.5 * S[6].bp(x) + 1.25 * S[7].bp(x) + 0.75 * S[8].bp(x)); il[i] += y; ir[i] += y; ex[i] += 0.7 * y; } } }
    // relva: restolho grave e irregular; gravilha: grãos soltos a bater no fundo
    { const a = this._lvl(4, p[P.grass] * mv, n, 0.04), c = lpk(420 + 7 * v), cm = lpk(24); if (a + lv[4] > 1e-3) for (let i = 0; i < n; i++) {
      this.gl1 += (nz[i] - this.gl1) * c; this.rmb += (nz2[i] - this.rmb) * cm; const m = 0.6 + Math.abs(this.rmb) * 12, y = a * (0.95 * this.gl1 * m + this.rmb * 2.4); il[i] += y; ir[i] += y; ex[i] += 0.8 * y; } }
    { const a = this._lvl(5, p[P.gravel] * mv, n, 0.03), pr = (90 + 11 * v) / fs, cm = lpk(110); if (a + lv[5] > 1e-3) for (let i = 0; i < n; i++) {
      let x = 0; const u = this._rnd(); if (u < pr) { const q = this._rnd(); x = (0.25 + 5 * q * q * q) * (nz[i] > 0 ? 1 : -1); } this.rmb2 += (nz2[i] - this.rmb2) * cm;
      const y = a * (1.5 * S[9].bp(x) + 1.6 * S[10].bp(x) + 1.3 * S[11].bp(x) + this.rmb2 * 2.2 + nz[i] * 0.03); il[i] += y; ir[i] += y; ex[i] += 0.8 * y; } }
    // raspar no muro e fundo no asfalto: chapa e carbono a ranger
    { const s = this._lvl(6, p[P.scrape] * Math.min(1, v / 6), n, 0.018), b = this._lvl(7, p[P.bottom] * mv, n, 0.012), ca = lpk(46); if (s + b + lv[6] + lv[7] > 1e-3) for (let i = 0; i < n; i++) {
      this.am += (nz2[i] - this.am) * ca; const m = clamp(0.35 + this.am * 11, 0, 1.6), x = nz[i] * m, h = S[15].bp(x), y = s * (1.9 * S[12].bp(x) + 2.0 * S[13].bp(x) + 1.7 * S[14].bp(x) + 1.3 * h + 0.13 * x) + b * (1.6 * h + 0.20 * x); il[i] += y; ir[i] += y; ex[i] += y; } }
    // travões de carbono: sopro áspero
    { const a = this._lvl(8, p[P.brake] * sstep(3, 25, v) * (1 - 0.45 * vn), n, 0.05); if (a + lv[8] > 1e-3) for (let i = 0; i < n; i++) { const y = a * 0.17 * S[16].bp(nz2[i]); il[i] += y; ir[i] += y; ex[i] += 0.6 * y; } }
    // golpe mecânico da caixa
    if (this.thud > 1e-3) { const ke = Math.exp(-1 / (fs * 0.007)); for (let i = 0; i < n; i++) { this.thud *= ke; const y = this.thud * (0.30 * Math.sin(this.thud * 9) + 0.10 * nz[i]); il[i] += y; ir[i] += y; ex[i] += 0.25 * y; } }
  }

  // Chiar de pneu: oscilador de adere-e-escorrega com frequência nervosa, ruído de borracha e ressonâncias do piso do pneu
  _chiar(n, ax, slip, lock, v, ex, il, ir, nz, nz2) {
    const fs = this.fs, tgt = Math.pow(sstep(0.16, 0.9, slip), 1.15) * Math.min(1, v / 7), a = this._lvl(1 + ax, tgt, n, 0.03), b = this.lv[1 + ax]; if (a + b < 1e-3) return;
    const S = this.S, o = ax * 3, base = (ax ? 610 : 790) * (0.86 + 0.30 * slip) * (1 + 0.12 * v / 60) * (1 - 0.30 * lock), c1 = 1 - Math.exp(-TAU * 85 / fs), c2 = 1 - Math.exp(-TAU * 9 / fs), ca = 1 - Math.exp(-TAU * 60 / fs), d = (b - a) / n;
    const tone = sstep(0.25, 0.7, slip) * (1 - 0.35 * lock); let j1 = this.sj[ax], j2 = this.sj[2 + ax], ph = this.sq[ax], am = this.sl[ax];
    for (let i = 0; i < n; i++) {
      j1 += (nz[i] - j1) * c1; j2 += (nz2[i] - j2) * c2; am += (nz2[i] - am) * ca;
      const f = base * (1 + j1 * 0.95 + j2 * 1.3) / fs; ph += f; if (ph >= 1) ph -= 1;
      let s = 2 * ph - 1; if (ph < f) { const t = ph / f; s -= t + t - t * t - 1; } else if (ph > 1 - f) { const t = (ph - 1) / f; s -= t * t + t + t + 1; }
      const m = clamp(0.62 + am * 7.5, 0.05, 1.5), x = m * (tone * s * 0.85 + nz[i] * (0.75 + 0.5 * lock)), y = (a + d * i) * (0.80 * S[o].bp(x) + 0.62 * S[o + 1].bp(x) + 0.36 * S[o + 2].bp(x) + 0.03 * x) * 0.9;
      il[i] += y * (ax ? 0.85 : 0.95); ir[i] += y * (ax ? 0.95 : 0.85); ex[i] += y;
    }
    this.sj[ax] = j1; this.sj[2 + ax] = j2; this.sq[ax] = ph; this.sl[ax] = am;
  }

  // Som até ao ouvinte: linha de atraso com a distância real. Cortes de câmara trocam de leitura com fusão curta.
  _propaga(n, ex, il, ir, L, R) {
    const p = this.p, fs = this.fs, line = this.line, M = this.N - 1, kd = 1 / (fs * 0.12), kv = 1 / (fs * 0.02), kx = 1 / (fs * 0.03);
    if (p[P.delay] !== this.lastDelay) { this.dT = p[P.delay] * fs; this.lastDelay = p[P.delay]; }
    if (this.xf >= 1 && Math.abs(this.dT - this.d) > 0.0045 * fs) { this.dOld = this.d; this.d = this.dT; this.xf = 0; }
    const ks = 1 - Math.exp(-n / (fs * 0.035)), i0 = this.ins, i1 = i0 + (p[P.inside] - i0) * ks, g0 = this.gl, g1 = g0 + (p[P.gl] - g0) * ks, h0 = this.gr, h1 = h0 + (p[P.gr] - h0) * ks;
    this.refl += (p[P.refl] * fs - this.refl) * ks; const rf = this.refl, gr = rf > 0.5 ? 0.42 : 0, ca = 1 - Math.exp(-TAU * p[P.lp] / fs), inv = 1 / n, vT = p[P.ddelay], lim = this.N - 8;
    let d = this.d, dT = this.dT, dv = this.dv, dO = this.dOld, xf = this.xf, a1 = this.al1, a2 = this.al2, rl = this.rl, w = this.w;
    const read = (dd) => { if (dd < 2) dd = 2; else if (dd > lim) dd = lim; const x = w - dd, k = Math.floor(x), t = x - k, y0 = line[(k - 1) & M], y1 = line[k & M], y2 = line[(k + 1) & M], y3 = line[(k + 2) & M], c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2); return ((c3 * t + c2) * t + c1) * t + y1; };
    for (let i = 0; i < n; i++) {
      line[w] = ex[i]; dv += (vT - dv) * kv; dT += vT; d += dv + (dT - d) * kd;
      const ins = i0 + (i1 - i0) * i * inv; let y = 0;
      if (ins < 0.999) { y = read(d); if (xf < 1) { dO += dv; y = y * xf + read(dO) * (1 - xf); xf += kx; if (xf > 1) xf = 1; }
        if (gr) { rl += (read(d + rf) - rl) * 0.45; y = (y + rl * gr) * 0.86; }
        a1 += (y - a1) * ca; a2 += (a1 - a2) * ca; y = a2 * (1 - ins); } else if (xf < 1) xf = Math.min(1, xf + kx);
      w = (w + 1) & M; L[i] = (y + il[i] * ins) * (g0 + (g1 - g0) * i * inv); R[i] = (y + ir[i] * ins) * (h0 + (h1 - h0) * i * inv);
    }
    if (Math.abs(a2) < 1e-20) { a1 = 0; a2 = 0; rl = 0; }
    this.d = d; this.dT = dT; this.dv = dv; this.dOld = dO; this.xf = xf; this.al1 = a1; this.al2 = a2; this.rl = rl; this.w = w; this.ins = i1; this.gl = g1; this.gr = h1;
  }
}

// Limitador final com antecipação: ganho calculado antes do pico chegar, teto fixo, sem recorte.
export class LimiteCore {
  constructor(fs, { ceiling = 0.89, look = 0.004, release = 0.12 } = {}) {
    this.c = ceiling; this.N = Math.max(16, Math.round(fs * look)); this.bl = new Float32Array(this.N); this.br = new Float32Array(this.N); this.i = 0; this.g = 1; this.rel = 1 - Math.exp(-1 / (fs * release));
    this.gm = new Float32Array(this.N).fill(1); this.sum = this.N; this.hold = new Float32Array(this.N).fill(1); this.min = 1; this.minAge = 0; this.red = 1;
  }
  process(iL, iR, L, R, n) {
    const N = this.N, c = this.c, bl = this.bl, br = this.br, gm = this.gm, h = this.hold; let k = this.i, g = this.g, sum = this.sum, red = 1;
    for (let i = 0; i < n; i++) {
      const l = iL ? iL[i] : 0, r = iR ? iR[i] : l, pk = Math.max(Math.abs(l), Math.abs(r)), want = pk > c ? c / pk : 1;
      h[k] = want; // mínimo deslizante na janela de antecipação
      if (want <= this.min) { this.min = want; this.minAge = 0; } else if (++this.minAge >= N) { let m = 1, a = 0; for (let j = 0; j < N; j++) { const q = h[(k - j + N) % N]; if (q < m) { m = q; a = j; } } this.min = m; this.minAge = a; }
      g = this.min < g ? this.min : g + (this.min - g) * this.rel;
      sum += g - gm[k]; gm[k] = g; const s = sum / N; // média móvel: rampa suave que chega ao valor certo com o pico
      const oL = bl[k], oR = br[k]; bl[k] = l; br[k] = r; k = k + 1 === N ? 0 : k + 1;
      L[i] = clamp(oL * s, -0.985, 0.985); if (R) R[i] = clamp(oR * s, -0.985, 0.985); if (s < red) red = s;
    }
    if (k === 0 || Math.abs(sum) > 1e6) { sum = 0; for (let j = 0; j < N; j++) sum += gm[j]; }
    this.i = k; this.g = g; this.sum = sum; this.red = red;
  }
}
