// Pilotos automáticos: linhas de corrida, perfis de velocidade, escolha de faixa (ultrapassar, defender, dar espaço) e controlo.
// Usam o mesmo Vehicle e a mesma física dos jogadores; só escrevem em vehicle.input.
import { cornerSpeed, brakeDecel, accel, steerFor, maxLatAccel } from './vehicle.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const G = 9.81;

/** Gerador pseudoaleatório com semente. */
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Feitio de cada piloto, pela ordem de TEAMS. ritmo: fator de velocidade; agr: agressividade; con: consistência; part: reação na partida; def: defesa
export const PILOTS = [
  { ritmo: 1.004, agr: 0.85, con: 0.80, part: 0.21, def: 0.8 }, // L. Castellani
  { ritmo: 1.002, agr: 0.60, con: 0.92, part: 0.24, def: 0.6 }, // T. Moreira
  { ritmo: 1.006, agr: 0.75, con: 0.88, part: 0.22, def: 0.7 }, // R. Okafor
  { ritmo: 0.998, agr: 0.95, con: 0.68, part: 0.18, def: 0.9 }, // M. Duarte
  { ritmo: 1.003, agr: 0.45, con: 0.96, part: 0.27, def: 0.5 }, // E. Lindqvist
  { ritmo: 0.996, agr: 0.50, con: 0.90, part: 0.28, def: 0.6 }, // H. Ashworth
  { ritmo: 1.001, agr: 0.80, con: 0.82, part: 0.20, def: 0.7 }, // J. van Rijn
  { ritmo: 1.000, agr: 0.70, con: 0.86, part: 0.19, def: 0.5 }, // K. Nakamura
  { ritmo: 0.995, agr: 0.65, con: 0.78, part: 0.25, def: 0.8 }, // F. Hartmann
  { ritmo: 0.997, agr: 0.88, con: 0.74, part: 0.23, def: 0.6 }, // I. Vasconcelos
];

// ---------- linhas ----------
const LANE = 1.55; //  distância mínima das linhas laterais ao eixo da pista: duas a par ficam a 3,1 m
const EDGE = 1.2; //   folga entre o eixo do carro e o limite do asfalto

/** Linha de curvatura mínima dentro da faixa [lo, hi], por relaxação multi-resolução. */
function relaxLine(track, lo, hi, init) {
  const N = track.n, D = Float64Array.from(init), { px, pz, lx, lz } = track;
  for (let i = 0; i < N; i++) D[i] = clamp(D[i], lo[i], hi[i]);
  for (const st of [32, 16, 8, 4]) {
    const idx = []; for (let i = 0; i < N; i += st) idx.push(i);
    const m = idx.length, X = new Float64Array(m), Z = new Float64Array(m);
    for (let q = 0; q < m; q++) { const i = idx[q]; X[q] = px[i] + lx[i] * D[i]; Z[q] = pz[i] + lz[i] * D[i]; }
    for (let it = 0; it < 260; it++) for (let q = 0; q < m; q++) {
      const i = idx[q], a = (q + m - 2) % m, b = (q + m - 1) % m, c = (q + 1) % m, d = (q + 2) % m;
      const gx = X[a] - 4 * X[b] - 4 * X[c] + X[d] + 6 * px[i], gz = Z[a] - 4 * Z[b] - 4 * Z[c] + Z[d] + 6 * pz[i];
      const t = -(gx * lx[i] + gz * lz[i]) / 6; D[i] = clamp(D[i] + (t - D[i]) * 0.9, lo[i], hi[i]); X[q] = px[i] + lx[i] * D[i]; Z[q] = pz[i] + lz[i] * D[i];
    }
    for (let q = 0; q < m; q++) { const a = idx[q], b = idx[(q + 1) % m], L = (b - a + N) % N; for (let k = 1; k < L; k++) { const t = k / L; D[(a + k) % N] = D[a] * (1 - t) + D[b] * t; } }
  }
  return smooth(D, 5);
}
function smooth(arr, sigma) {
  const n = arr.length, r = Math.ceil(sigma * 3), k = [], out = new Float32Array(n); let sum = 0;
  for (let j = -r; j <= r; j++) { const w = Math.exp((-j * j) / (2 * sigma * sigma)); k.push(w); sum += w; }
  for (let i = 0; i < n; i++) { let a = 0; for (let j = -r; j <= r; j++) a += k[j + r] * arr[(i + j + n) % n]; out[i] = a / sum; }
  return out;
}
/** Curvatura assinada (+ = esquerda) da linha d(s). */
function lineCurvature(track, D) {
  const N = track.n, X = new Float64Array(N), Z = new Float64Array(N), k = new Float64Array(N);
  for (let i = 0; i < N; i++) { X[i] = track.px[i] + track.lx[i] * D[i]; Z[i] = track.pz[i] + track.lz[i] * D[i]; }
  for (let i = 0; i < N; i++) { const a = (i + N - 5) % N, b = (i + 5) % N, ax = X[i] - X[a], az = Z[i] - Z[a], bx = X[b] - X[i], bz = Z[b] - Z[i]; k[i] = wrapAngle(Math.atan2(bx, bz) - Math.atan2(ax, az)) / (0.5 * (Math.hypot(ax, az) + Math.hypot(bx, bz))); }
  return smooth(k, 4);
}

/** Valor na faixa u de um trio de arrays, entre as amostras i e j (fração f). */
const mixAt = (A, i, j, f, u) => { const b = u >= 0 ? A[1] : A[2], w = Math.abs(u), a = A[0]; return (a[i] * (1 - f) + a[j] * f) * (1 - w) + (b[i] * (1 - f) + b[j] * f) * w; };
/** Três linhas partilhadas por todos: 0 = ideal, 1 = faixa da esquerda, 2 = faixa da direita. */
export class RacingLines {
  constructor(track) {
    this.track = track; const N = track.n, lo = new Float64Array(N), hi = new Float64Array(N);
    const LINES = track.lines; if (LINES) { // linhas otimizadas para este traçado
      const m = LINES.count, get = (a, i) => a[(i + m) % m] / 100;
      this.D = LINES.d.map((a) => { const D = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / N) * m, j = Math.floor(x), f = x - j, p0 = get(a, j - 1), p1 = get(a, j), p2 = get(a, j + 1), p3 = get(a, j + 2); D[i] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))); } return smooth(D, 3); });
      this.K = this.D.map((D) => lineCurvature(track, D)); return;
    }
    const race = track.raceD;
    for (let i = 0; i < N; i++) { lo[i] = LANE; hi[i] = Math.max(LANE + 0.2, track.halfWidth[i] - EDGE); }
    const left = relaxLine(track, lo, hi, race);
    for (let i = 0; i < N; i++) { hi[i] = -LANE; lo[i] = -Math.max(LANE + 0.2, track.halfWidth[i] - EDGE); }
    const right = relaxLine(track, lo, hi, race);
    this.D = [race, left, right]; this.K = [track.raceK, lineCurvature(track, left), lineCurvature(track, right)];
  }
  /** Interpola um trio de arrays em s para a faixa u (-1 = direita, 0 = ideal, +1 = esquerda). */
  mix(A, s, u) {
    const t = this.track, x = t.wrap(s) / t.ds, q = Math.floor(x), i = q >= t.n ? 0 : q; return mixAt(A, i, i + 1 >= t.n ? 0 : i + 1, x - q, u);
  }
  d(s, u) { return this.mix(this.D, s, u); }
  k(s, u) { return this.mix(this.K, s, u); }
}

const VTOP = 105;
/**
 * Perfil de velocidade (m/s) ao longo de uma linha: limite em curva, passagem para trás (travagem) e, se `drive`, para a frente (aceleração),
 * com elipse de aderência, inclinação lateral e subidas/descidas.
 */
export function speedProfile(track, D, K, stats, { corner = 1, brake = 1, power = 1, drive = false } = {}) {
  const N = track.n, v = new Float32Array(N), vc = new Float32Array(N), dl = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const k = K[i], bank = -Math.sign(k) * track.bank[i]; // + = inclinação que ajuda
    vc[i] = Math.min(VTOP, cornerSpeed(Math.abs(k), bank, stats) * corner); v[i] = vc[i]; dl[i] = track.ds * Math.max(0.3, 1 - track.curvature[i] * D[i]);
  }
  for (let q = 2 * N - 1; q >= 0; q--) {
    const i = q % N, j = (i + 1) % N, w = v[j]; if (w >= v[i]) continue;
    const use = Math.min(1, (w / vc[j]) ** 2), a = Math.max(1.5, brakeDecel(w, stats) * brake * Math.sqrt(Math.max(0.05, 1 - use * use)) + G * track.slope[i]);
    v[i] = Math.min(v[i], Math.sqrt(w * w + 2 * a * dl[i]));
  }
  if (drive) for (let q = 0; q < 2 * N; q++) {
    const i = q % N, j = (i + 1) % N, w = v[i]; if (w >= v[j]) continue;
    const use = Math.min(1, (w / vc[i]) ** 2), a = accel(w, stats) * power * Math.sqrt(Math.max(0.03, 1 - use * use)) - G * track.slope[i];
    v[j] = Math.min(v[j], Math.sqrt(Math.max(9, w * w + 2 * a * dl[i])));
  }
  return v;
}
export function profileTime(track, D, v) { let t = 0; for (let i = 0; i < track.n; i++) t += (track.ds * (1 - track.curvature[i] * D[i])) / Math.max(1, v[i]); return t; }

/** Rapidez com que se pode mudar de faixa (u por segundo): quase nada a meio de uma curva no limite, mais livre em reta. */
export function laneRate(lines, s, u, v) { return rateFor(lines.k(s, u), v); }
function rateFor(k, v) { const use = Math.min(1, (v * v * Math.abs(k)) / maxLatAccel(v)); return clamp(1.15 - v * 0.0062, 0.55, 1.05) * clamp(1.25 - 1.15 * use, 0.14, 1); }

// ---------- previsão ----------
export const PRED_N = 13, PRED_DT = 0.25; // 3 s
/** Trajetória prevista de um carro (deslocamento ao longo da pista e d), partilhada por todos os pilotos. */
export function predict(info, lines, Vref) {
  const t = lines.track; let s = info.s, v = Math.max(0, info.v), x = 0; const v0 = Math.max(6, t.at(Vref, s)), going = info.state.throttle > 0.4 && !info.finished;
  let r = clamp(v / v0, 0, 1.15); const drv = info.driver, auto = drv && drv.active, off = info.d - (auto ? lines.d(s, drv.u) : t.at(t.raceD, s));
  let u = auto ? drv.u : 0;
  info.predX[0] = 0; info.predD[0] = info.d; info.predV[0] = v;
  const usual = Math.min(t.at(Vref, s), t.at(Vref, s + v * 0.5), t.at(Vref, s + v)); info.odd = v < usual * 0.55 || (!auto && info.state.brake > 0.4 && v < usual * 0.95);
  if (drv && drv.teto < 1e3) info.odd = v < 5; else if (drv && drv.flagK < 1) info.odd = v < usual * 0.55 * drv.flagK || (!auto && info.state.brake > 0.4 && v < usual * 0.5); // com bandeira, ir devagar é normal
  for (let k = 1; k < PRED_N; k++) {
    if (going && r < 0.92) r = Math.min(0.92, r + 0.14 * PRED_DT);
    let vt = t.at(Vref, s) * r; if (auto) vt = going || info.state.brake > 0.05 ? Math.min(98, drv.limit(s, u)) : Math.min(vt, drv.limit(s, u));
    if (drv && drv.flagK < 1) vt = Math.min(vt, drv.capa(s));
    if (!auto && info.state.brake > 0.3) vt = Math.min(vt, v - 26 * info.state.brake * PRED_DT); // jogador a travar: contar que continua
    v += clamp(vt - v, -34 * PRED_DT, (auto ? Math.max(1, accel(v, drv.stats) * 0.95) : 11) * PRED_DT); if (v < 0) v = 0; x += v * PRED_DT; s += v * PRED_DT;
    const tt = k * PRED_DT; let d;
    if (auto) { const q = laneRate(lines, s, u, v) * PRED_DT; u += clamp(drv.uTarget - u, -q, q); d = lines.d(s, u) + off * Math.exp(-tt * 1.5); }
    else { const w = v < 8 ? 0 : 1 - Math.exp(-tt * 0.5), keep = info.d + info.vd * 0.5 * (1 - Math.exp(-tt / 0.5)), hw = t.at(t.halfWidth, s) - 1; d = keep * (1 - w) + (t.at(t.raceD, s) + off * 0.5) * w; if (v > 8) d = clamp(d, -hw, hw); }
    info.predX[k] = x; info.predD[k] = d; info.predV[k] = v;
  }
  for (let k = 0; k < PRED_N; k++) { const a = k ? k - 1 : 0, b = k < PRED_N - 1 ? k + 1 : k, dx = info.predX[b] - info.predX[a]; info.predA[k] = dx > 1 ? clamp((info.predD[b] - info.predD[a]) / dx, -0.5, 0.5) : 0; }
}
/** Distância lateral entre dois carros medida no referencial de quem segue com a inclinação `a` (tangente) em relação à pista. */
const across = (rel, dd, a) => Math.abs(dd - rel * a) / Math.sqrt(1 + a * a);

// ---------- piloto ----------
const LEN = 5.7; // comprimento com folga
const FADE = Float64Array.from({ length: PRED_N }, (_, k) => Math.exp(-k * PRED_DT * 1.5)); // desvio em relação à linha, a desaparecer
const CAND = [0, 0.5, -0.5, 1, -1];
const GUARD = 4; //  rapidez (1/s) com que a barreira lateral trava uma aproximação

export class Driver {
  constructor({ track, lines, info, vehicle, stats, traits, rng, pace }) {
    Object.assign(this, { track, lines, info, vehicle, stats, traits, rng });
    this.state = info.state; this.active = true;
    this.basePace = pace; this.balance = 0; //  equilíbrio discreto conforme a distância aos jogadores
    this.u = 0; this.uTarget = 0; this.form = 0; this.formT = 0; // forma: varia devagar durante a corrida
    this.reaction = traits.part + rng() * 0.16; this.mistake = null; this.corner = -1; this.defended = -1; this.goT = 0;
    this.steer = 0; this.thr = 0; this.brk = 0; this.cooldown = false; this.recover = 0; this.boost = false; this.follow = 0; this.blockT = 0; this.backT = 0; this.yieldT = 0; this.passId = -1; this.passT = -9; this.passSide = 1; this.passD = 0; this.passS = 0; this.turnT = -9; this.kLo = -1; this.kHi = 1;
    this.V = lines.D.map((D, q) => speedProfile(track, D, lines.K[q], stats, { corner: 0.972, brake: 0.9 }));
    this.teto = 1e9; // m/s: o que manda a fila do safety car ou a bandeira vermelha
    this.flagK = 1; this.noPass = false; this.cede = false; // bandeiras (bandeiras.js): teto em fração da velocidade normal, proibido ultrapassar, deixar passar quem dá uma volta de avanço
    this.errors = 0; this.saude = 1; // carro ferido (furo, asa partida, pneus gastos): anda mais devagar
  }
  /** Coloca o piloto na faixa em que o carro está (partida, recolocação). */
  sync() {
    const s = this.info.s, d = this.info.d, a = this.lines.d(s, 0), l = this.lines.d(s, 1), r = this.lines.d(s, -1);
    this.u = d > a ? clamp((d - a) / Math.max(0.5, l - a), 0, 1) : -clamp((a - d) / Math.max(0.5, a - r), 0, 1);
    this.uTarget = this.u; this.steer = 0; this.brk = 0; this.thr = 0; this.mistake = null; this.recover = 0;
  }
  /** Potência relativa: em dificuldades baixas a reta também perde um pouco, para se poder ultrapassar. */
  get power() { return clamp(1 - (1 - this.basePace) * 1.5 + this.balance * 1.2 + (this.traits.ritmo - 1) * 2, 0.72, 1.02) * (this.cooldown ? 0.8 : 1); }
  get pace() {
    const easy = 1 - this.basePace; let p = (1 - easy * 1.5) * (1 + (this.traits.ritmo - 1) * (1 + easy * 22)) * (1 + this.balance + this.form); if (this.cooldown) p *= 0.74; return Math.min(p, 1.03) * this.saude;
  }
  /** Limite de velocidade (travagem + curva) em s, na faixa u, já com o ritmo do piloto. */
  limit(s, u) { return this.lines.mix(this.V, s, u) * this.paceNow; }

  // ----- decisão de faixa (cerca de 15 Hz) -----
  plan(world) {
    const me = this.info, t = this.track, dt = PRED_DT, N = t.n, { D, K } = this.lines, V = this.V; this.paceNow = this.pace;
    if (world.time > this.formT) { this.formT = world.time + 7 + this.rng() * 12; this.form = (this.rng() - 0.5) * 0.02 * (1.6 - this.traits.con); }
    this.#maybeMistake(world);
    // vizinhos relevantes
    const near = this.near || (this.near = []), pool = this.pool || (this.pool = world.cars.map(() => ({ o: null, rel: 0 }))); near.length = 0; let ahead = null, behind = null, dA = 1e9, dB = 1e9;
    for (const o of world.cars) {
      if (o === me) continue; const rel = t.deltaS(o.s, me.s); if (rel < -45 || rel > 45 + me.v * 3) continue;
      o.rel = rel; const e = pool[near.length]; e.o = o; e.rel = rel; near.push(e);
      if (rel > 0 && rel < dA) { dA = rel; ahead = o; } if (rel <= 0 && -rel < dB) { dB = -rel; behind = o; }
    }
    this.ahead = ahead; this.gapA = dA; this.behind = behind; this.gapB = dB;
    const lap1 = world.time < 14, sepAI = lap1 ? 2.75 : 2.35;
    let best = null, bestX = -1; const res = this.res || (this.res = CAND.concat(0).map(() => ({ u: 0, x: 0, risk: 0, block: 0 })));
    const offTrack = Math.abs(me.d) > t.at(t.halfWidth, me.s) + 1.6;
    for (let c = 0; c <= CAND.length; c++) {
      const uc = c < CAND.length ? CAND[c] : this.uTarget, q = res[c]; q.u = uc; q.risk = 0; q.block = 0;
      const same = c < CAND.length ? -1 : CAND.indexOf(uc); if (same >= 0) { const e = res[same]; q.x = e.x; q.risk = e.risk; q.block = e.block; continue; } // manter a faixa atual já foi simulado
      let s = me.s, v = Math.max(me.v, 1), u = this.u, x = 0, dl = me.d; const e0 = me.d - this.lines.d(s, u);
      for (let k = 1; k < PRED_N; k++) {
        const xs = t.wrap(s) / t.ds, q0 = Math.floor(xs), i = q0 >= N ? 0 : q0, j = i + 1 >= N ? 0 : i + 1, f = xs - q0; // curvatura, limite e linha no mesmo sítio: uma só procura
        const lr = rateFor(mixAt(K, i, j, f, u), v) * dt; u += clamp(uc - u, -lr, lr); let vt = Math.min(mixAt(V, i, j, f, u) * this.paceNow, VTOP); const d = mixAt(D, i, j, f, u) + e0 * FADE[k];
        const am = clamp((d - dl) / Math.max(2, v * dt), -0.5, 0.5); dl = d;
        if (this.flagK < 1) vt = Math.min(vt, this.capa(s));
        for (const n of near) {
          const gap = n.rel + n.o.predX[k] - x; if (gap < -LEN - 0.6 || (gap > LEN + 0.6 && n.o.predV[k] + (gap - LEN - 1.5 - v * 0.05) * 1.1 >= vt)) continue; // longe: não trava nem toca
          const dd = Math.abs(gap) < 9 ? across(gap, n.o.predD[k] - d, (am + n.o.predA[k]) / 2) : Math.abs(n.o.predD[k] - d), sep = n.o.human ? (lap1 ? 3.1 : 2.85) : sepAI;
          if (dd < sep) {
            if (gap > 0) { const lim = n.o.predV[k] + (gap - LEN - 1.5 - v * 0.05) * 1.1; if (lim < vt) { vt = Math.max(0, lim); q.block = 1; } }
            if (Math.abs(gap) < LEN + 0.6) q.risk += (1.15 - k / PRED_N) * (Math.min(0.4, (sep - dd) * 1.33) + (sep - dd) / sep) * (gap < -2 ? 0.7 : 1);
          }
        }
        v += clamp(vt - v, -30 * dt, Math.max(1, accel(v, this.stats)) * dt); if (v < 0) v = 0; x += v * dt; s += v * dt;
      }
      q.x = x; if (x > bestX) bestX = x;
    }
    // interior da próxima curva: vale para quem ataca ou defende
    const cn = this.#nextCorner(me.s), toCorner = cn ? t.wrap(cn.sStart - me.s) : 1e9, inside = cn ? cn.dir : 0, agr = this.traits.agr;
    const human = ahead && ahead.human, v = Math.max(15, me.v), firm = 0.12 * clamp(1 - (world.time - this.turnT) / 0.8, 0, 1), room = clamp((t.at(t.halfWidth, me.s) - 5.7) / 1.8, 0.4, 1); let bc = 1e9; // firm: decisão fresca, não voltar atrás por uma diferença mínima; room: em pista estreita insistir por dentro custa mais do que rende
    for (const q of res) {
      let c = ((bestX - q.x) / v) * (0.8 + 0.6 * agr) + q.risk * (2.1 - 0.6 * agr) + Math.abs(q.u) * 0.035 + Math.abs(q.u - this.uTarget) * 0.07 + (q.u !== this.uTarget ? firm : 0);
      if (ahead && dA < 40 && toCorner < 260 && q.u * inside > 0.3 && !q.risk) c -= 0.12 * agr * room;
      if (human && dA < 14) c += Math.abs(q.risk) * 0.5;
      if (offTrack) c += Math.abs(q.u) * 0.2;
      if (this.noPass && !(ahead && ahead.perigo)) c += Math.abs(q.u) * 0.6; // em fila, salvo para contornar um carro parado
      if (this.cede && toCorner > 60 && q.u * inside < 0) c -= Math.abs(q.u) * 0.25; // azul: fica por fora e deixa a linha ideal
      for (const n of near) if (n.rel > -LEN - 5 && n.rel < LEN + 1.5) { const dd = n.o.d - me.d; if (Math.abs(dd) < 5.5 && Math.abs(dd) > 0.9 && (q.u - this.u) * Math.sign(dd) > 0.12) c += n.o.human ? 1.2 : 0.7; if (Math.abs(n.rel) < 11 && Math.abs(dd) < 5.5 && Math.abs(q.u) === 0.5) c += 0.2; } // não virar para cima de quem está ao lado
      q.c = c; if (c < bc) { bc = c; best = q; }
    }
    if (cn && (this.cede || this.noPass)) { this.defended = cn.number; this.defendU = 0; }
    // defesa: um só movimento por reta, antes de o atacante estar a par, nunca contra quem já lá está
    if (cn && !this.cooldown && behind && behind.rel < -LEN - 3 && dB < 11 + me.v * 0.22 && behind.v > me.v + 0.6 && toCorner > 60 && toCorner < 420 && this.defended !== cn.number && this.traits.def > 0.55 && Math.abs(best.u) < 0.4 && !(ahead && dA < 25)) {
      const easy = behind.human && this.basePace < 0.9; if (!easy && this.rng() < this.traits.def) this.defendU = inside * 0.75; else this.defendU = 0; this.defended = cn.number;
    }
    if (cn && this.defended === cn.number && this.defendU && toCorner < 420 && !best.risk && Math.abs(best.u) < 0.6) {
      const q = res.find((r) => r.u === Math.sign(this.defendU)); if (q && q.risk < 0.05) { this.uTarget = this.defendU; return; }
    } else if (cn && this.defended !== cn.number) this.defendU = 0;
    if (best.u !== this.uTarget) this.turnT = world.time; this.uTarget = best.u; this.risk = best.risk;
    if (world.time - this.passT < 0.2 && this.passSide * (this.lines.d(this.passS, best.u) - this.passD) < 2.9) this.uTarget = this.passSide; // a contornar alguém: manter o lado escolhido
  }

  #nextCorner(s) { const t = this.track; let b = null, bd = 1e9; for (const c of t.corners) { const d = t.wrap(c.sApex - s); if (d < bd) { bd = d; b = c; } } return b; }

  /** Lado por onde contornar um carro parado ou muito lento: escolhe uma vez e mantém, para não hesitar à frente dele. */
  #sideFor(o, rel, hw, world) {
    const me = this.info, t = this.track, at = o.d + clamp(o.vd * 0.6, -1.5, 1.5), now = me.d - o.d; let sd = this.passId === o.id && world.time - this.passT < 0.4 ? this.passSide : 0;
    if (rel < 16 && Math.abs(now) > 1.5) sd = Math.sign(now);
    else if (!sd || hw - 0.9 - sd * at - 2.9 < -1) {
      const cost = (k) => { let c = Math.max(0, k * (at - me.d) + 2.9) + 3 * Math.max(0, k * at + 3.8 - hw) - (this.u * k > 0.3 ? 0.4 : 0); for (const n of world.cars) { if (n === me || n === o) continue; const r = t.deltaS(n.s, me.s); if (Math.abs(r) < 9 && k * (n.d - me.d) > 0.5 && k * (n.d - me.d) < 5.5) c += 2.5; } return c; };
      sd = cost(1) < cost(-1) ? 1 : -1;
    }
    this.passId = o.id; this.passSide = sd; this.passT = world.time; this.passD = o.d; this.passS = o.s; return sd;
  }

  // erros plausíveis: travar tarde e alargar a saída, ou sair com excesso de acelerador
  #maybeMistake(world) {
    const id = this.track.cornerId[this.track.index(this.info.s + Math.max(40, this.info.v * 1.6))];
    if (id === this.corner) { if (this.mistake && world.time > this.mistake.until) this.mistake = null; return; }
    this.corner = id; if (id < 0 || this.cooldown || world.time < 18) return;
    const press = this.behind && this.gapB < 14 ? 1.5 : 1, p = 0.028 * (1 - this.traits.con) * press * (this.basePace < 0.9 ? 1.35 : 1);
    if (this.rng() < p) { this.mistake = { k: 0.05 + this.rng() * 0.06, wide: 0.7 + this.rng() * 1.3, dir: -this.track.corners[id].dir, until: world.time + 3.4 }; this.errors++; }
  }

  // ----- controlo (cada passo) -----
  control(h, world) {
    const me = this.info, t = this.track, st = this.state, inp = this.vehicle.input, v = Math.max(0, me.v), sp = Math.max(1, Math.hypot(me.v, me.vd));
    this.paceNow = this.pace; this.boost = false;
    if (world.phase === 'grid' || world.phase === 'lights') { inp.throttle = world.phase === 'lights' && world.lights >= 4 ? 0.35 : 0; inp.brake = 1; inp.steer = 0; inp.boost = false; return; }
    if (world.time < this.reaction) { inp.throttle = 0; inp.brake = 0.25; inp.steer = 0; return; }

    // faixa: transição suave, mais lenta a alta velocidade (nada de guinadas a 300 km/h)
    const rate = laneRate(this.lines, me.s, this.u, v); this.u += clamp(this.uTarget - this.u, -rate * h, rate * h);
    // posição e inclinação medem-se onde o carro está; só a curvatura se lê à frente (atraso do volante). Medir tudo à frente fazia o carro
    // cortar até 2,7 m a linha nas mudanças de direção, para cima de quem ia ao lado, sem a previsão dar por isso
    const s1 = me.s, hw = t.at(t.halfWidth, s1);
    let dT = this.lines.d(s1, this.u); const dN = this.lines.d(s1 + 4, this.u), dP = this.lines.d(s1 - 4, this.u); let slopeD = (dN - dP) / 8, kPath = this.lines.k(s1 + clamp(v * 0.09, 0.5, 8), this.u);
    if (this.mistake) { const inCorner = t.cornerId[t.index(me.s)] >= 0; if (inCorner) dT += this.mistake.dir * this.mistake.wide; }

    // separação lateral para quem está a par ou quase
    let vLim = Math.min(VTOP, this.limit(me.s + v * 0.045, this.u)), pinched = false; if (this.mistake) vLim *= 1 + this.mistake.k;
    let lo = -(hw - 1.05), hi = hw - 1.05; const k0m = this.#roadK(me.s, me.d); this.kLo = -1; this.kHi = 1; const dOff = me.d - dT, dec = brakeDecel(v, this.stats), dTfree = dT, early = world.time < 16, ang = v > 6 ? clamp(me.vd / v, -0.4, 0.4) : 0; let blocked = false;
    for (const o of world.cars) {
      if (o === me) continue; const rel = t.deltaS(o.s, me.s); if (rel > (o.v < 12 || o.human ? 260 : 130) || rel < -16) continue;
      // obstáculo parado ou quase: escolher um lado com espaço e desviar cedo
      const slow = rel > 0 && (o.v < 12 || (o.odd && world.time > 14)) && o.v < v + 5 && rel < 14 + v * 2.6, latNow = Math.abs(o.d - me.d);
      let sd = 0; if (slow) {
        sd = this.#sideFor(o, rel, hw, world); const near = o.d + clamp(o.vd * 0.5, -1.5, 1.5);
        if (sd > 0) lo = Math.max(lo, o.d + 2.9, near + 2.9); else hi = Math.min(hi, o.d - 2.9, near - 2.9); if (v < 1 && rel < LEN + 2.6 && latNow < 2.3) blocked = true;
      }
      const dv = o.v - v, relS = rel + dv * 0.35, side = me.d >= o.d ? 1 : -1, dO = o.d + clamp(o.vd * 0.3, -1.2, 1.2), sep = (o.human ? 2.95 : 2.62) + (early ? 0.2 : 0);
      const along = Math.abs(rel) < LEN + 1.2 || (Math.abs(relS) < LEN + 0.6 && Math.abs(rel) < 16);
      if (along && Math.abs(me.d - o.d) > 1.1) { const c = Math.sqrt(1 + ang * ang); if (side > 0) lo = Math.max(lo, dO + sep * c - rel * ang); else hi = Math.min(hi, dO - sep * c - rel * ang); }
      const perto = Math.abs(rel) - (rel * dv < 0 ? Math.abs(dv) * 0.5 : 0); if (perto < LEN + 0.2 && v > 8 && o.v > 5 && !slow) this.#guard(o, rel, perto, v, ang, k0m); // ao lado agora ou daqui a meio segundo
      // trajetórias que se vão cruzar: cede quem vem atrás (com jogadores ao lado, cede sempre o piloto automático)
      if ((rel > 0 && rel < 45 && !slow) || (o.human && !slow && rel > -LEN && v > 12 && this.yieldT < 1.2)) for (let k = 1; k <= 6; k++) {
        const g = rel + o.predX[k] - me.predX[k]; if (g > LEN + 1.2 || g < -LEN || across(g, o.predD[k] - me.predD[k], (o.predA[k] + me.predA[k]) / 2) > (o.human ? 2.95 : 2.45) + (Math.abs(g) > 2.5 ? (o.human ? 0.45 : 0.25) : 0)) continue; // em diagonal o bico fica mais perto
        if (rel <= 0) { this.yieldT = Math.min(4, this.yieldT + h * (this.yieldT > 1.19 ? 1e3 : 1)); vLim = Math.min(vLim, o.v - 2.5); break; } // alivia um instante, sem parar
        const lim = Math.max((rel + o.predX[k] - LEN - 1.2) / (k * PRED_DT), o.v * 0.72 - 1, 3); if (lim < vLim) { vLim = lim; this.follow = 0.3; } break;
      }
      // carro à frente na mesma faixa: aproximar sem tocar
      if (rel > 0) {
        const gap = rel - LEN - (early ? 1.6 : 0.9) - v * (early ? 0.07 : 0.035) * (1.25 - 0.5 * this.traits.agr) - (o.human && !slow ? v * 0.1 : 0), ab = (slow ? 0.95 : 0.62) * dec, vo = Math.max(0, o.v);
        const f = gap > 0 ? Math.sqrt(vo * vo + 2 * ab * gap * 0.8) : Math.max(0, vo + gap * 1.6), lim = Math.min(f, vo + Math.max(gap, -4) * 2.2 + (gap > 20 ? 50 : 0));
        if (slow) {
          const lat = sd * (me.d - o.d) + sd * (me.vd - o.vd) * clamp((rel - LEN) / Math.max(4, v - o.v), 0, 0.7);
          if (lat < 2.25) { if (lim < vLim) { vLim = lim; this.follow = 0.3; } if (rel > LEN + 0.4 || latNow > 2.1) vLim = Math.max(vLim, 3.5); } // contornar devagar
        } else if (lim < vLim) {
          // onde é que eu vou passar quando chegar ao sítio dele; só conta o desvio dele em relação à linha, não a própria linha a virar
          const dMe = this.lines.d(o.s, this.u) + dOff * Math.exp((-1.5 * rel) / Math.max(8, v)), drift = o.vd - (o.v * (this.lines.d(o.s + 4, this.u) - this.lines.d(o.s - 4, this.u))) / 8, latThen = Math.abs(o.d + clamp(drift * 0.5, -1.5, 1.5) - dMe);
          const lat = rel < 14 ? Math.min(v > 8 ? across(rel, o.d - me.d, (ang + clamp(o.vd / Math.max(6, o.v), -0.4, 0.4)) / 2) : latNow, latThen + 0.4) : Math.min(latThen, latNow + 0.6);
          if (lat < (o.human && v > 8 ? (dv < -8 ? 3.1 : 2.6) : 2.3)) { vLim = lim; this.follow = 0.3; }
        }
      }
    }
    if (this.flagK < 1) vLim = Math.min(vLim, this.capa(me.s + v * 0.045));
    if (this.noPass) vLim = this.#emFila(vLim);
    // encostado a um carro parado: recuar um pouco para ter ângulo
    this.yieldT = Math.max(0, this.yieldT - h * 0.5); this.blockT = blocked ? this.blockT + h : 0; if (this.blockT > 0.6 && !(this.behind && this.gapB < 10)) { this.backT = 1.25; this.blockT = 0; }
    if (this.backT > 0) { this.backT -= h; inp.throttle = 0; inp.brake = 0.8; inp.steer = 0; inp.boost = false; return; }
    if (lo > hi) { const m = (lo + hi) / 2; lo = hi = clamp(m, -(hw - 0.9), hw - 0.9); pinched = true; }
    dT = clamp(dT, lo, hi); if (dT !== dTfree) { slopeD *= 0.4; kPath = kPath * 0.5 + 0.5 * t.at(t.curvature, s1) / Math.max(0.5, 1 - t.at(t.curvature, s1) * dT); const ref = this.lines.d(s1, 0), side = dT > dTfree ? 1 : -1, full = this.lines.d(s1, side) - ref, ue = Math.abs(full) > 0.8 ? clamp((dT - ref) / full, 0, 1) * side : side; vLim = Math.min(vLim, this.limit(me.s + v * 0.045, ue), this.limit(me.s + v * 0.045 + 12, ue) * 1.03); }
    if (pinched && this.ahead && this.gapA < LEN) vLim = Math.min(vLim, Math.max(8, this.ahead.v - 2.5));
    this.#balanceBoost(v, vLim, world);

    // volante: linearização da dinâmica lateral (d'' = v²·Δk) com realimentação da guinada
    const head = this.vehicle.heading, psi = wrapAngle(head - t.headingAt(me.s)), offS = Math.abs(me.d) - t.at(t.halfWidth, me.s);
    const e = clamp(me.d - dT, -5, 5), k0 = t.at(t.curvature, s1), psiT = Math.atan(slopeD), w = v > 25 ? 2.3 : 2.9, vv = Math.max(6, v);
    const velPsi = v > 4 ? Math.atan2(me.vd, Math.max(2, me.v)) : psi, latErr = vv * Math.sin(clamp(velPsi - psiT, -0.8, 0.8));
    let kc = kPath - (w * w * e + 2 * 0.95 * w * latErr) / (vv * vv); const kMax = Math.min(0.12, this.#kLimit(vv)); if (this.kLo > this.kHi) this.kLo = this.kHi = (this.kLo + this.kHi) / 2;
    if (this.kLo > kMax || this.kHi < -kMax) { const a = this.gapA < LEN ? this.ahead : null; if (a && a.v < v + 3) vLim = Math.min(vLim, a.v - 3); } // sem aderência para se desviar: alivia quem vai atrás
    kc = clamp(clamp(kc, this.kLo, this.kHi), -kMax, kMax);
    const wrong = Math.abs(psi) > 1.7; if (wrong) kc = -Math.sign(psi) * 0.2;
    this.steer = this.#steerFor(kc, vv); inp.steer = clamp(this.steer, -1, 1);

    // acelerador e travão
    if (offS > 1.5) vLim = Math.min(vLim, 46); if (wrong) vLim = Math.min(vLim, 9);
    const vN = Math.min(vLim, this.limit(me.s + v * 0.045 + 6, this.u) * (this.mistake ? 1 + this.mistake.k : 1)), aFF = v > 5 ? (vN * vN - vLim * vLim) / 12 : 0, aReq = clamp(aFF, -60, 0) + (vLim - v) * (vLim < v ? (this.follow > 0 ? 8 : 5) : 4); this.follow = Math.max(0, this.follow - h);
    let thr = 0, brk = 0; if (aReq >= 0) thr = clamp(aReq / Math.max(2, accel(v, this.stats)) + (vLim - v > 1 ? 0.3 : 0), 0, 1); else brk = clamp((-aReq - 1.2) / brakeDecel(v, this.stats), 0, 1);
    const slide = Math.abs(Math.atan2(st.lateralSpeed || 0, Math.max(5, Math.abs(st.forwardSpeed || v)))); if (slide > 0.12) thr *= clamp(1 - (slide - 0.12) * 6, 0.15, 1);
    this.thr += clamp(thr - this.thr, -14 * h, 7 * h); this.brk += clamp(brk - this.brk, -16 * h, 16 * h);
    inp.throttle = this.thr; inp.brake = this.brk > 0.02 ? Math.min(this.brk, v < 1.5 ? 0.25 : 1) : 0; inp.boost = this.boost; // parado: não engrenar a marcha-atrás
  }
  /** Velocidade máxima em s com a bandeira que estiver: nas curvas mais lentas não desce abaixo de 14 m/s, para não haver carros quase parados. */
  capa(s) { const v = this.track.at(this.lines.Vref, s); return Math.min(Math.max(v * this.flagK, Math.min(v, 14)), this.teto); }
  /** Amarela ou safety car: fica atrás de quem vai à frente, em qualquer faixa. Não vale para carros parados, avariados ou muito lentos, para ninguém ficar preso. */
  #emFila(vLim) {
    const o = this.ahead; if (!o || o.perigo || o.finished || o.state.pit > 1 || o.state.broken || o.v < vLim * 0.55) return vLim;
    const rel = this.track.deltaS(o.s, this.info.s); if (rel < 0 || rel > 60) return vLim;
    return Math.min(vLim, Math.max(vLim * 0.5, o.v + clamp((rel - LEN - 4 - o.v * 0.08) * 0.8, -5, 30)));
  }
  #kLimit(v) { return (0.97 * maxLatAccel(v, this.stats)) / (v * v); }

  /** Converte curvatura pedida em volante. */
  #steerFor(kc, v) {
    // a travar ou a acelerar em apoio a frente perde força lateral: pede-se um pouco mais de volante
    const use = clamp(this.brk * 0.75, 0, 0.8); return steerFor(kc, v, this.stats) / Math.sqrt(1 - use * use * 0.8);
  }

  /** Curvatura de um caminho paralelo à pista em (s, d). */
  #roadK(s, d) { const k = this.track.at(this.track.curvature, s); return k / Math.max(0.4, 1 - k * d); }
  /**
   * Barreira lateral com quem vai ao lado: a folga entre as duas caixas, medida ao longo do troço em que se sobrepõem e com a inclinação
   * de cada carro, só pode fechar tão depressa quanto ainda dê para a travar. Limita a curvatura pedida (kLo, kHi); não mexe na velocidade.
   */
  #guard(o, rel, perto, v, am, k0) {
    const me = this.info, ao = clamp(o.vd / Math.max(6, o.v), -0.4, 0.4), dd = o.d - me.d, a = Math.max(-2.5, Math.min(rel - 2.5, 3)), b = Math.min(3, Math.max(rel + 3, -2.5));
    const ya = dd + ao * (a - rel) - am * a, yb = dd + ao * (b - rel) - am * b, sg = ya + yb > 0 ? 1 : -1, near = Math.min(sg * ya, sg * yb); if (near < 0.9 && Math.abs(rel) > LEN - 0.6) return; // atrás ou à frente, não ao lado
    const gap = near - (o.human ? 2.45 : 2.2) + 0.25 * Math.max(0, perto - 5.5), rate = (sg * (ao - am) * (v + o.v)) / 2, kO = o.vehicle.yawRate / Math.max(6, o.v) - this.#roadK(o.s, o.d), k = k0 + kO + (sg * (2 * GUARD * rate + GUARD * GUARD * gap)) / (v * v);
    if (sg > 0) this.kHi = Math.min(this.kHi, k); else this.kLo = Math.max(this.kLo, k);
  }

  // bateria: atacar em reta, defender, ou gastar o excesso
  #balanceBoost(v, vLim, world) {
    const b = this.state.battery; if (b < 0.12 || v < 30 || vLim < v + 9 || this.cooldown || world.time < 6) { this.boostOn = false; return; }
    const attack = this.ahead && this.gapA < v * 1.1, defend = this.behind && this.gapB < v * 0.6, full = b > 0.93;
    if (!this.boostOn) { if (b > 0.3 && (attack || defend || full)) this.boostOn = this.basePace > 0.9 || full || this.rng() < 0.01; } else if (!attack && !defend && b < 0.55) this.boostOn = false;
    this.boost = !!this.boostOn;
  }
}
