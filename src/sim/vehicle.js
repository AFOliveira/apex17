// Dinâmica do monolugar: corpo rígido no plano (x, z, guinada) com 4 rodas, elipse de aderência,
// motor + bateria, caixa automática, aerodinâmica, ajudas de condução e suspensão. Corre em Node, sem DOM.
//
// steer = pedido de força lateral normalizado: ±1 dá o máximo que a frente aguenta à velocidade atual
// (as rodas seguem sozinhas a direção do movimento, logo 0 endireita o carro e corrige derrapagens).
import { hipot } from '../core/track.js';
import { CAR } from '../core/config.js';
import { SURFACE } from '../core/track.js';
import { piao } from './pioes.js';

const G = 9.81, SUB = 4, R = 0.36, TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapA = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const MIN = 1e-30; // abaixo disto um resto a decair passa a zero: os números denormais fazem as contas dezenas de vezes mais lentas

export const PHY = {
  mass: 800, inertia: 1080, hcg: 0.29, wheelbase: 3.6,
  frontStatic: 0.465, frontAero: 0.462, // fração do peso e do apoio no eixo da frente
  kL: 2.62, kD: 0.715, //                   apoio e resistência: F = k v² (N)
  drsDrag: 0.19, slipDrag: 0.22, //        redução de resistência com DRS e no cone de aspiração
  power: 566e3, boost: 70e3, //            W na roda
  brakeForce: 19700, brakeBias: 0.565, //  N no total, fração à frente
  muY: 2.15, muX: 1.9, loadSens: 0.035, fz0: 3000,
  slipX: 0.105, slipYF: 0.12, slipYR: 0.105, // deslizamento no pico
  wheelI: 1.35, roll: 0.012,
};
// Velocidade (km/h) de cada mudança às 12500 rpm
const TOP = [100, 134, 169, 204, 239, 274, 310, 354];
const RATIO = TOP.map((k) => (CAR.maxRpm * TAU) / 60 / (k / 3.6 / R)); // rpm motor / rpm roda
const RPM = 60 / TAU, UP_RPM = 12000;

// Superfícies: aderência, resistência ao rolamento (fração do peso) parada e em velocidade, vibração (m)
const SURF = [];
SURF[SURFACE.ASPHALT] = { mu: 1.0, r0: 0, r1: 0, vib: 0 };
SURF[SURFACE.KERB] = { mu: 0.94, r0: 0, r1: 0.01, vib: 0.009 };
SURF[SURFACE.GRASS] = { mu: 0.5, r0: 0.05, r1: 0.29, vib: 0.007 };
SURF[SURFACE.GRAVEL] = { mu: 0.52, r0: 0.1, r1: 0.62, vib: 0.011 };
SURF[SURFACE.RUNOFF] = { mu: 0.96, r0: 0, r1: 0.01, vib: 0.001 };

// Curva do pneu normalizada (tipo Pacejka): pico 1 em rho = 1, cede devagar até ~0.76
const TC = 1.45, TB = Math.tan(Math.PI / (2 * TC)), KSTAB = TC * TB;
const tyreInv = (y) => Math.tan(Math.asin(y) / TC) / TB;
const STEER_Y = 0.985; // fração do pico pedida à frente com o volante no máximo

const X = CAR.wheels.map((w) => w.z), Y = CAR.wheels.map((w) => w.x); // X = para a frente, Y = para a esquerda
const TRACK_W = (Y[0] - Y[1] + Y[2] - Y[3]) / 2, HALF = PHY.wheelbase / 2;
const INTEIROS = new Set(['id', 'teamIndex', 'playerIndex', 'gear', 'lap', 'position', 'sector', 'surface', 'broken', 'pit', 'pits',
  'corner', 'defended', 'passId', 'passSide', 'errors', 'lapsDone', 'count', 'grid', 'passes', 'gar', 'still']); // estes são contagens, índices e códigos
/** Reserva já os campos numéricos como decimais. O V8 guarda um campo iniciado a 0 como inteiro e, na primeira vez que ele recebe um decimal
 *  (primeiro toque num muro, primeira asa partida, primeiro desgaste), deita fora o código compilado de tudo o que usa o objeto: dezenas de quadros lentos a meio da corrida. */
export function decimais(o) { for (const k in o) if (typeof o[k] === 'number' && !INTEIROS.has(k)) { const v = o[k]; o[k] = 0.5; o[k] = v; } return o; }
const ONE = { power: 1, downforce: 1, drag: 1, grip: 1 };
const BOTTOM = 0.0235; // m de abaixamento a partir dos quais a prancha toca no asfalto
const DEF_ENV = { slipstream: 0, drsAllowed: false, locked: false, assist: 1, power: 1 };

// ---------- envelope de desempenho (coerente com o modelo; usado pela IA) ----------
/** Aceleração lateral máxima sustentável em plano (m/s²). */
export function maxLatAccel(speed, stats = ONE) {
  const v2 = speed * speed, n = G + (PHY.kL * stats.downforce * v2) / PHY.mass; // carga por kg
  const mu = PHY.muY * stats.grip * (1 - PHY.loadSens * ((n * PHY.mass) / 4 / PHY.fz0 - 1)) * LAT_EFF;
  return mu * n;
}
const LAT_EFF = 0.872;
/** Velocidade máxima (m/s) numa curva de curvatura |k| (1/m); bank em rad, positivo = inclinada para dentro. */
export function cornerSpeed(curvatureAbs, bank = 0, stats = ONE) {
  const k = Math.max(1e-5, Math.abs(curvatureAbs)); let v = 60;
  if (maxLatAccel(98, stats) + G * bank > 98 * 98 * k) return 98;
  for (let i = 0; i < 12; i++) v = 0.5 * (v + Math.sqrt((maxLatAccel(v, stats) + G * bank) / k));
  return Math.min(98, v);
}
/** Desaceleração máxima a travar a fundo em linha reta (m/s²), com resistência do ar incluída. */
export function brakeDecel(speed, stats = ONE) {
  const v2 = speed * speed, n = G + (PHY.kL * stats.downforce * v2) / PHY.mass;
  return Math.min(PHY.brakeForce / PHY.mass, PHY.muX * stats.grip * 0.9 * n) + (PHY.kD * stats.drag * v2) / PHY.mass;
}
/** Aceleração média a fundo em linha reta (m/s²), sem bateria nem DRS, já com as passagens de caixa. */
export function accel(speed, stats = ONE) {
  const v2 = speed * speed, df = PHY.kL * stats.downforce * v2, m = PHY.mass;
  const fz = m * G * (1 - PHY.frontStatic) + df * (1 - PHY.frontAero) + 900;
  const f = Math.min(PHY.muX * stats.grip * 0.9 * fz, (PHY.power * stats.power * 0.93) / Math.max(speed, 5));
  return (f - PHY.kD * stats.drag * v2 - PHY.roll * (m * G + df)) / m;
}
/** steer (-1..1) que produz a curvatura k (1/m, + = esquerda) à velocidade dada. */
export function steerFor(k, speed, stats = ONE) { return clamp((k * speed * speed) / maxLatAccel(speed, stats), -1, 1); }

export class Vehicle {
  constructor(track, state, stats = ONE) {
    this.track = track; this.state = state; this.stats = { ...ONE, ...stats };
    this.input = { throttle: 0, brake: 0, steer: 0, boost: false };
    this._x = 0; this._z = 0; this._h = 0; this._vx = 0; this._vz = 0; this._r = 0; // mundo
    this.om = new Float64Array(4); this.spin = new Float64Array(4); this.fz = new Float64Array(4).fill(2000);
    this.gy = new Float64Array(4); this.mu = new Float64Array(4).fill(1); this.res = new Float64Array(4); this.vib = new Float64Array(4);
    this.sigY = new Float64Array(4); this.sx = new Float64Array(4); this.sy = new Float64Array(4); this.rho = new Float64Array(4); this.temp = new Float64Array(4);
    this.delta = 0; this.ax = 0; this.ay = 0; this.s = 0; this.d = 0; this.gear = 1; this.shiftT = 0; this.shiftDur = 0.05; this.sinceShift = 1; this.rpm = CAR.idleRpm;
    this.rev = false; this.revT = 0; this.phase = 0; this.offroad = 0;
    this.yb = 0; this.vyb = 0; this.th = 0; this.vth = 0; this.ph = 0; this.vph = 0; this.yg = 0; this.thg = 0; this.phg = 0; this.thg0 = 0; this.phg0 = 0;
    this.hv = 0; this.tr = 0; this.rr = 0; // altura, arfagem e rolamento relativos ao chão
    this.vy = 0; this.vr = 0; this.prev = { vy: 0, vr: 0, x: 0, z: 0, h: 0, y: 0, th: 0, ph: 0, hv: 0, delta: 0, g: new Float64Array(4), spin: new Float64Array(4) };
    this.base = { ...this.stats }; this.flat = new Uint8Array(4); this.frontK = 1; this.ghost = false; this.floor = null; // furos, aderência da frente, sem colisões com carros, chão imposto (boxes)
    this.memo = null; // memória das colisões (collisions.js)
    this.fantoche = null; // carro conduzido noutro aparelho: o que se sabe dele (rede/ponte.js)
    this._p = { s: 0, d: 0, i: 0 }; this.touch = 0; // contacto recente com muro
    this.pioes = 0; this.piao = 0; this.abana = 0; // piões: 1 pode, -1 pediu mas não há espaço; sentido do pião em curso; traseira a abanar (rad)
    this.place({ s: state.s || 0, d: state.d || 0 });
    decimais(this); decimais(this.prev); decimais(this.stats); decimais(this.base); decimais(this.input); decimais(state); decimais(state.wear); decimais(state.sectors); state.wheels.forEach(decimais);
  }

  get x() { return this._x; } get z() { return this._z; } get heading() { return this._h; }
  /** Seno e cosseno do rumo, recalculados só quando ele muda. */
  get sinH() { if (this._h !== this.#hc) this.#rumo(); return this.#sh; } get cosH() { if (this._h !== this.#hc) this.#rumo(); return this.#ch; }
  #hc = NaN; #sh = 0; #ch = 1; #rumo() { this.#hc = this._h; this.#sh = Math.sin(this._h); this.#ch = Math.cos(this._h); }
  get vx() { return this._vx; } get vz() { return this._vz; } get yawRate() { return this._r; }

  /** Pousa o carro em (s, d), alinhado com a pista. */
  place({ s, d = 0, speed = 0 }) {
    const o = this.track.toWorld(s, d, {}), h = this.track.headingAt(s), st = this.state;
    this._x = o.x; this._z = o.z; this._h = h; this._vx = Math.sin(h) * speed; this._vz = Math.cos(h) * speed; this._r = speed * this.track.at(this.track.curvature, s);
    this.s = this.track.wrap(s); this.d = d; this.om.fill(speed / R); this.delta = 0; this.ax = 0; this.ay = 0; this.rev = false; this.revT = 0; this.shiftT = 0; this.sinceShift = 1; this.touch = 0; this.piao = 0; this.abana = 0;
    this.gear = 1; while (this.gear < 8 && (speed / R) * RATIO[this.gear - 1] * RPM > UP_RPM - 400) this.gear++;
    this.sx.fill(0); this.sy.fill(0); this.rho.fill(0); this.sigY.fill(0); this.res.fill(0); this.vib.fill(0); this.mu.fill(1);
    this.#ground(0); const df = PHY.kL * speed * speed;
    this.hv = -0.018 * (speed / 83) ** 2; this.tr = this.rr = 0; this.vyb = this.#sf * speed; this.vth = this.vph = 0; this.vy = this.vr = 0; this.thg0 = this.thg; this.phg0 = this.phg; this.yb = this.yg + this.hv; this.th = this.thg; this.ph = this.phg;
    for (let i = 0; i < 4; i++) this.fz[i] = (PHY.mass * G + df) / 4;
    st.battery = st.battery ?? 1; st.impact = 0; st.scrape = 0; st.bottoming = 0; st.drsOpen = 0; st.shifting = 0;
    this.#savePrev(); this.#writeState(1 / 120); this.saveRender(1);
  }

  #vyg = 0; #kv = 0; #sf = 0; #sl = 0;
  #savePrev() { const p = this.prev; p.x = this._x; p.z = this._z; p.h = this._h; p.y = this.yb; p.th = this.th; p.ph = this.ph; p.hv = this.hv; p.delta = this.delta; p.vy = this.vy; p.vr = this.vr; p.g.set(this.gy); p.spin.set(this.spin); }

  // Altura, superfície e inclinação do chão debaixo de cada roda
  #ground(h) {
    const t = this.track, p = this._p, sh = this.sinH, ch = this.cosH;
    t.project(this._x, this._z, this.s, p); this.s = p.s; this.d = p.d;
    const v = hipot(this._vx, this._vz), st = this.state, f = h ? 0.25 : 1, kv = sstep(2, 30, v), kr = sstep(3, 32, v); let off = 0; this.phase += h * (18 + v * 0.25) * TAU * 0.5; if (this.phase > 1e4) this.phase -= TAU * 1000;
    for (let i = 0; i < 4; i++) {
      const wx = this._x + sh * X[i] + ch * Y[i], wz = this._z + ch * X[i] - sh * Y[i]; t.project(wx, wz, this.s, p);
      this.gy[i] = this.floor ? this.floor(p.s, p.d, wx, wz) : Math.abs(p.d) <= t.at(p.d > 0 ? t.wallL : t.wallR, p.s) ? t.corridorY(p.s, p.d) : t.groundHeight(wx, wz, p.s);
      const k = this.floor ? SURFACE.ASPHALT : t.surfaceAt(p.s, p.d), S = SURF[k], furo = this.flat[i], mu = S.mu * (furo ? 0.5 : 1) * (i < 2 ? this.frontK : 1), r1 = S.r1 + (furo ? 0.07 : 0), r0 = S.r0 + (furo ? 0.03 : 0); st.wheels[i].surface = k;
      this.mu[i] += (mu - this.mu[i]) * f; const res = this.res[i] + (r0 + (r1 - r0) * kr - this.res[i]) * f; this.res[i] = res < MIN ? 0 : res;
      this.vib[i] = S.vib === 0 ? 0 : S.vib * kv * Math.sin(this.phase + i * 1.9) * (0.7 + 0.3 * Math.sin(this.phase * 0.37 + i));
      if (k === SURFACE.GRASS || k === SURFACE.GRAVEL) off += 0.25;
    }
    this.offroad = off;
    const g = this.gy, y0 = this.yg; this.yg = (g[0] + g[1] + g[2] + g[3]) / 4; this.#vyg = h ? (this.yg - y0) / h : 0;
    this.#sf = (g[0] + g[1] - g[2] - g[3]) / 2 / PHY.wheelbase; this.#sl = (g[0] + g[2] - g[1] - g[3]) / 2 / TRACK_W;
    this.thg = -Math.atan(this.#sf); this.phg = Math.atan(this.#sl);
    this.#kv = (t.at(t.slope, this.s + 4) - t.at(t.slope, this.s - 4)) / 8;
  }

  step(h, env = DEF_ENV) {
    const st = this.state, q = this.stats; this.#savePrev();
    let thr = clamp(this.input.throttle || 0, 0, 1), brk = clamp(this.input.brake || 0, 0, 1); const steer = clamp(this.input.steer || 0, -1, 1);
    const locked = !!env.locked, assist = env.assist ?? 1, sh0 = this.sinH, ch0 = this.cosH, u0 = this._vx * sh0 + this._vz * ch0;

    // piões: só quem conduz os pode pedir (pioes); sem espaço, o travão manda no acelerador
    if (!this.pioes) this.piao = 0;
    else if (this.pioes > 0 && !locked && piao(this, h, thr, brk, steer)) { this.#loads(0, 0); this.#ground(h); this.#suspension(h, u0); this.#writeState(h, 1, 0.2, steer); return; }
    else { this.piao = 0; if (thr > 0.9 && brk > 0.9) thr = 0; }

    // marcha-atrás: travão mantido com o carro parado
    if (!this.rev) { if (!locked && u0 < 0.8 && brk > 0.3 && thr < 0.1) { this.revT += h; if (this.revT > 0.35) this.rev = true; } else this.revT = 0; }
    else if (thr > 0.1 && u0 > -0.6 || locked || u0 > 3) { this.rev = false; this.revT = 0; }
    if (this.rev) { const a = thr; thr = brk * sstep(-9, -6, u0); brk = a; }
    if (thr < 0.04 && Math.abs(u0) < 0.6) brk = Math.max(brk, 0.4); // parado fica travado, não descai

    // DRS e bateria
    const open = env.drsAllowed && thr > 0.3 && brk < 0.05 && u0 > 28 && !this.rev; st.drsAvailable = !!env.drsAllowed;
    st.drsOpen = clamp(st.drsOpen + (open ? h / 0.22 : -h / 0.12), 0, 1);
    st.boosting = !!this.input.boost && st.battery > 0.004 && thr > 0.2 && !locked && !this.rev;
    st.battery = clamp(st.battery + (st.boosting ? -h / 14 : h / 90 + (brk > 0.1 && u0 > 15 ? (h / 16) * brk : 0)), 0, 1);

    // caixa automática
    const wr = (this.om[2] + this.om[3]) / 2; this.sinceShift += h; this.shiftT = Math.max(0, this.shiftT - h);
    let rw = Math.abs(wr) * RATIO[this.gear - 1] * RPM;
    if (this.rev) this.gear = 1;
    else if (this.shiftT <= 0 && !locked) {
      const down = this.gear > 1 ? Math.max(Math.abs(wr), Math.abs(u0) / R) * RATIO[this.gear - 2] * RPM : 1e9;
      if (rw > UP_RPM && this.gear < 8 && this.sinceShift > 0.12 && this.rho[2] + this.rho[3] < 4) { this.gear++; this.shiftT = this.shiftDur = 0.05; this.sinceShift = 0; }
      else if (down < (brk > 0.1 ? 11200 : thr > 0.5 ? 10500 : 9600) && this.sinceShift > 0.11) { this.gear--; this.shiftT = this.shiftDur = 0.07; this.sinceShift = 0; }
      rw = Math.abs(wr) * RATIO[this.gear - 1] * RPM;
    }
    const free = locked || rw < 7000 ? CAR.idleRpm + thr * (locked ? 6300 : 5200) : 0, target = clamp(Math.max(rw, free, CAR.idleRpm), CAR.idleRpm, CAR.maxRpm);
    this.rpm += (target - this.rpm) * Math.min(1, h / (rw >= free ? 0.012 : 0.09));

    // binário pedido (N na estrada, eixo traseiro) e forças aerodinâmicas
    const x = Math.min(1, Math.max(rw, 7500) / 11300), curve = 1 - 0.85 * (1 - x) ** 2, cut = this.shiftT > 0 ? 0.12 : 1;
    const pw = (PHY.power * q.power + (st.boosting ? PHY.boost : 0)) * curve * (env.power ?? 1), limiter = rw > CAR.maxRpm ? 0 : 1;
    const vw = Math.max(Math.abs(wr) * R, 8);
    let drive = this.rev ? -5200 * thr : Math.min((pw * thr) / vw, 24000) * cut * limiter;
    if (!this.rev && u0 > 1) drive -= (1 - sstep(0, 0.25, thr)) * 2300 * sstep(4500, 12000, this.rpm); // travão-motor
    const v2 = u0 * u0, slip = clamp(env.slipstream || 0, 0, 1); st.slipstream = slip;
    const kD = PHY.kD * q.drag * (1 - PHY.drsDrag * st.drsOpen) * (1 - PHY.slipDrag * slip), df = PHY.kL * q.downforce * v2;
    const dfF = df * PHY.frontAero, dfR = df * (1 - PHY.frontAero) * (1 - 0.14 * st.drsOpen);

    if (locked) { this._vx = this._vz = this._r = 0; this.om.fill(0); this.ax = this.ay = 0; this.delta += clamp(steer * CAR.maxSteer - this.delta, -3 * h, 3 * h); this.#loads(0, 0); }
    else {
      this.#loads(dfF, dfR);
      const dt = h / SUB, al = Math.sign(steer) * tyreInv(Math.min(1, Math.abs(steer)) * STEER_Y) * PHY.slipYF; for (let k = 0; k < SUB; k++) this.#sub(dt, steer, al, drive, brk, kD, assist);
    }
    this.#ground(h); this.#suspension(h, u0); this.#writeState(h, thr, brk, steer); // chão lido já na posição nova
  }

  // Carga vertical por roda: peso + apoio + transferências + curvatura vertical da pista
  #loads(dfF, dfR) {
    const m = PHY.mass, u = this._vx * this.sinH + this._vz * this.cosH;
    const W = m * clamp(G + u * u * this.#kv - this.ay * this.#sl, 3, 30), tl = (m * this.ax * PHY.hcg) / PHY.wheelbase, ty = (m * this.ay * PHY.hcg) / TRACK_W;
    const F = Math.max(400, W * PHY.frontStatic + dfF - tl), B = Math.max(400, W * (1 - PHY.frontStatic) + dfR + tl), a = clamp(ty * 0.52, -F * 0.46, F * 0.46), b = clamp(ty * 0.48, -B * 0.46, B * 0.46), z = this.fz;
    z[0] = F / 2 - a; z[1] = F / 2 + a; z[2] = B / 2 - b; z[3] = B / 2 + b;
    for (let i = 0; i < 4; i++) z[i] *= 1 + this.vib[i] * 14;
  }

  #sub(dt, steer, al, drive, brk, kD, assist) { // al = ângulo de deriva pedido à frente
    const sh = this.sinH, ch = this.cosH, u = this._vx * sh + this._vz * ch, v = this._vx * ch - this._vz * sh, r = this._r, m = PHY.mass, grip = this.stats.grip;
    // direção: segue a velocidade do eixo da frente e soma o ângulo de deriva pedido
    const w = sstep(2, 9, u), bf = clamp((v + HALF * r) / Math.max(u, 3), -1, 1);
    const dT = clamp(steer * CAR.maxSteer * (1 - w) + (bf - (bf * bf * bf) / 3 + al) * w, -CAR.maxSteer, CAR.maxSteer);
    this.delta += clamp(dT - this.delta, -7 * dt, 7 * dt);
    const cd = Math.cos(this.delta), sd = Math.sin(this.delta), fz = this.fz;
    const Fr = fz[2] + fz[3], need = clamp(Math.abs(m * this.ay * 0.5) / (PHY.muY * grip * Math.min(this.mu[2], this.mu[3]) * Fr), 0, 0.98); // quota lateral atrás
    const room = Math.sqrt(1 - need * need), slow = 1 - sstep(22, 48, u), sr = (this.sigY[2] + this.sigY[3]) / 2, over = Math.max(0, Math.abs(sr) - 1.05 - 0.45 * slow);
    const tc = (0.93 + slow * (0.13 + 0.3 * need)) * room * (1 - clamp(over * 0.9, 0, 0.75) * assist), rc = 0.9 * room;
    let fx = 0, fy = 0, mz = 0;
    for (let i = 0; i < 4; i++) {
      const front = i < 2, ui = u - r * Y[i], vi = v + r * X[i], vl = front ? ui * cd + vi * sd : ui, vs = front ? vi * cd - ui * sd : vi, avl = Math.abs(vl), om = this.om[i], wv = om * R;
      const den = Math.max(avl, Math.abs(wv), 3), sx = (wv - vl) / den, sy = -vs / Math.max(avl, 3), gx = sx / PHY.slipX, gy = sy / (front ? PHY.slipYF : PHY.slipYR), rho = Math.sqrt(gx * gx + gy * gy);
      const N = fz[i], mu = grip * this.mu[i] * (1 - PHY.loadSens * (N / PHY.fz0 - 1)), k = rho < 1e-4 ? KSTAB : Math.sin(TC * Math.atan(TB * rho)) / rho, cap = PHY.muX * mu * N;
      let Fx = cap * k * gx; const Fy = PHY.muY * mu * N * k * gy;
      // binário na roda com controlo de tração e ABS
      let T = 0, B = brk * PHY.brakeForce * 0.5 * (front ? PHY.brakeBias : 1 - PHY.brakeBias);
      if (!front) { const lim = cap * tc * clamp(1.5 - Math.abs(gx) * 0.35, 0.25, 1); T = clamp(drive * 0.5, -cap * rc * 0.6, lim) * R; }
      if (B > 0) { const lim = front ? (cap * 0.94) / Math.sqrt(0.9 + gy * gy) : cap * rc; B = Math.min(B, lim * clamp(1.6 - Math.abs(gx) * 0.45, 0.3, 1)) * R; }
      const den2 = 1 + (dt / PHY.wheelI) * R * ((cap / PHY.slipX) * k * R) / den; // passo implícito: estável com pneu rígido
      let o = om + ((dt / PHY.wheelI) * (T - R * Fx)) / den2; const db = ((dt / PHY.wheelI) * B) / den2; o = Math.abs(o) <= db ? 0 : o - Math.sign(o) * db; this.om[i] = o;
      const bx = front ? Fx * cd - Fy * sd : Fx, by = front ? Fx * sd + Fy * cd : Fy;
      const rr = -(PHY.roll + this.res[i]) * N * clamp(ui * 0.8, -1, 1); // rolamento, relva e gravilha
      fx += bx + rr; fy += by - this.res[i] * N * 0.5 * clamp(vi * 0.8, -1, 1); mz += X[i] * by - Y[i] * (bx + rr * 0.3);
      this.sigY[i] = gy; this.sx[i] = sx; this.sy[i] = sy; this.rho[i] = rho; this.spin[i] += o * dt;
    }
    const sp = Math.sqrt(u * u + v * v); fx -= kD * u * sp; fy -= kD * 1.6 * v * sp;
    const ax = fx / m, ay = fy / m, f = Math.min(1, dt / 0.05); this.ax += (ax - this.ax) * f; this.ay += (ay - this.ay) * f;
    // estabilidade: amortece a guinada em excesso e segura a traseira
    if (u > 5) { const g = assist * (1 - 0.65 * this.offroad); mz -= g * ((r - ay / u) * 3600 + Math.sign(sr) * Math.min(over, 1.4) * (5200 + 0.45 * Fr)); }
    this._r += (mz / PHY.inertia) * dt;
    const gx = ax - G * this.#sf, gy = ay - G * this.#sl;
    this._vx += (gx * sh + gy * ch) * dt; this._vz += (gx * ch - gy * sh) * dt;
    this._x += this._vx * dt; this._z += this._vz * dt; this._h += this._r * dt;
  }

  // Chassis sobre molas: altura, arfagem (+ = nariz para baixo) e rolamento (+ = lado esquerdo para cima)
  #suspension(h, u) { // tudo relativo ao chão debaixo das rodas, com velocidades absolutas: segue rampas sem atraso
    const w = 27, c = 2 * 0.72 * w, w2 = w * w, vb = (this.vib[0] + this.vib[1] + this.vib[2] + this.vib[3]) / 4, vy = this.#vyg, vt = (this.thg - this.thg0) / h, vp = (this.phg - this.phg0) / h;
    this.thg0 = this.thg; this.phg0 = this.phg;
    this.vyb += (w2 * (-0.018 * Math.min(1.5, (u / 83) ** 2) + vb * 0.3 - this.hv) - c * (this.vyb - vy)) * h; this.hv = clamp(this.hv + (this.vyb - vy) * h, -0.045, 0.05);
    this.vth += (w2 * (-this.ax * 3.1e-4 - this.tr) - c * (this.vth - vt)) * h; this.tr += (this.vth - vt) * h;
    this.vph += (w2 * (this.ay * 3.0e-4 - this.rr) - c * (this.vph - vp)) * h; this.rr += (this.vph - vp) * h;
    this.yb = this.yg + this.hv; this.th = this.thg + this.tr; this.ph = this.phg + this.rr;
    this.vy = vb * 0.55; this.vr = ((this.vib[0] + this.vib[2] - this.vib[1] - this.vib[3]) / 2 / TRACK_W) * 0.55; // corretor e relva sentem-se no chassis
    const st = this.state, lo = -this.hv + Math.abs(this.tr) * 1.2, hit = clamp((lo - BOTTOM) / 0.008, 0, 1) * sstep(50, 70, u); // fundo a raspar
    st.bottoming = Math.max(hit, st.bottoming - h / 0.12);
  }

  #writeState(h, thr = 0, brk = 0, steer = 0) {
    const st = this.state, sh = this.sinH, ch = this.cosH, u = this._vx * sh + this._vz * ch, v = this._vx * ch - this._vz * sh, sp = hipot(u, v);
    st.vel.set(this._vx, this.vyb, this._vz); st.speed = sp; st.forwardSpeed = u; st.lateralSpeed = v; st.yawRate = this._r; st.accLong = this.ax / G; st.accLat = this.ay / G;
    st.steer = steer; st.steerAngle = this.delta; st.throttle = thr; st.brake = brk; st.gear = this.rev ? -1 : this.gear; st.rpm = this.rpm; st.rpmNorm = clamp((this.rpm - CAR.idleRpm) / (CAR.maxRpm - CAR.idleRpm), 0, 1);
    st.shifting = this.shiftT > 0 ? this.shiftT / this.shiftDur : 0; st.s = this.s; st.d = this.d; st.onTrack = this.offroad < 0.99;
    if (st.impact) st.impact *= Math.exp(-h / 0.35); if (st.scrape) st.scrape *= Math.exp(-h / 0.06); if (st.scrape < 0.01) st.scrape = 0; if (st.impact < 0.005) st.impact = 0; this.touch = Math.max(0, this.touch - h);
    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i], fast = sstep(1.5, 9, Math.max(sp, Math.abs(this.om[i]) * R)); w.omega = this.om[i]; w.load = this.fz[i]; w.slipLong = this.sx[i]; w.slipLat = this.sy[i];
      w.slip += (clamp((this.rho[i] - 0.74) / 1.9, 0, 1) * fast - w.slip) * Math.min(1, h / 0.03); if (w.slip < MIN) w.slip = 0;
      const heat = (brk * sp * (i < 2 ? 0.0145 : 0.0115)); this.temp[i] = clamp(this.temp[i] + (heat - this.temp[i] * (0.16 + sp * 0.0045)) * h, 0, 1); w.brakeTemp = this.temp[i];
    }
  }

  /** Leva o carro por um caminho imposto (via das boxes): posição, rumo e velocidade dados; rodas, caixa e suspensão acompanham.
   *  queima 0..1 = rodas de trás a patinar; abana = rad que a traseira foge, à volta do eixo da frente. */
  rail(h, x, z, heading, speed, queima = 0, abana = 0) {
    this.#savePrev(); const u0 = Math.hypot(this._vx, this._vz), r = wrapA(heading + this.abana - this._h) / h, w = (abana - this.abana) / h; this._h += (r + w) * h; this._r = r + w; this._x = x; this._z = z; this._vx = Math.sin(this._h - abana) * speed; this._vz = Math.cos(this._h - abana) * speed; this.abana = abana; this.piao = 0;
    if (abana) { this._x += HALF * (Math.sin(heading) - Math.sin(this._h)); this._z += HALF * (Math.cos(heading) - Math.cos(this._h)); }
    this.ax += (clamp((speed - u0) / h, -30, 15) - this.ax) * 0.1; this.ay = 0; this.rev = false; this.revT = 0; this.shiftT = 0; this.sinceShift = 1; this.delta += clamp(clamp(Math.atan((PHY.wheelbase * r) / Math.max(speed, 2)) - abana, -0.3, 0.3) - this.delta, -2 * h, 2 * h);
    this.gear = 1; while (this.gear < 8 && (speed / R) * RATIO[this.gear - 1] * RPM > 9000) this.gear++;
    this.rpm += (Math.max(CAR.idleRpm, queima * 11400, (speed / R) * RATIO[this.gear - 1] * RPM) - this.rpm) * Math.min(1, h / 0.08);
    for (let i = 0; i < 4; i++) { this.om[i] = speed / R; this.spin[i] += this.om[i] * h; this.sx[i] = this.sy[i] = this.rho[i] = this.sigY[i] = 0; this.fz[i] = (PHY.mass * G) / 4; }
    if (queima > 0) this.#queima(h, queima);
    this.#ground(h); this.#suspension(h, speed); this.state.drsOpen = 0; this.state.boosting = false; this.state.drsAvailable = false; this.state.slipstream = 0;
    this.#writeState(h, Math.max(queima, this.ax > 1 ? 0.5 : 0), this.ax < -1 ? 0.6 : speed < 0.1 ? 1 : 0, clamp(this.delta / 0.3, -1, 1));
  }
  /** Carro conduzido noutro aparelho: pose e velocidades já calculadas (T); pedais, caixa, asa e derrapagem como vieram (f). Rodas e suspensão acompanham. */
  segue(h, T, f) {
    this.#savePrev(); this._x = T.x; this._z = T.z; this._h = T.h; this._vx = T.vx; this._vz = T.vz; this._r = T.r; const u = T.vx * this.sinH + T.vz * this.cosH, k = Math.min(1, h / 0.05), df = PHY.kL * u * u, antes = this.gear;
    this.ax += (f.al - this.ax) * k; this.ay += (f.at - this.ay) * k; this.delta += clamp(f.delta - this.delta, -4 * h, 4 * h); this.rev = f.marcha; this.gear = clamp(f.gear, 1, 8); this.shiftT = this.gear !== antes ? (this.shiftDur = 0.05) : Math.max(0, this.shiftT - h);
    const w = u / R, roda = w * (1 + 0.6 * f.sr), rw = Math.abs(roda) * RATIO[this.gear - 1] * RPM; this.rpm += (clamp(Math.max(rw, rw < 7000 ? CAR.idleRpm + f.thr * 5200 : 0), CAR.idleRpm, CAR.maxRpm) - this.rpm) * Math.min(1, h / 0.05);
    for (let i = 0; i < 4; i++) { const s = i < 2 ? f.sf : f.sr; this.om[i] = i < 2 ? w : roda; this.spin[i] += this.om[i] * h; this.sx[i] = i < 2 ? 0 : 0.4 * s; this.sy[i] = this.sigY[i] = 0; this.rho[i] = s > 0.02 ? 0.74 + 1.9 * s : 0; }
    this.#loads(df * PHY.frontAero, df * (1 - PHY.frontAero)); this.#ground(h); this.#suspension(h, u); this.#writeState(h, f.thr, f.brk, clamp(this.delta / 0.3, -1, 1));
  }
  /** Rodas de trás a patinar num caminho imposto: fumo, marcas, chiar e rotações saem daqui. */
  #queima(h, k) {
    for (let i = 2; i < 4; i++) { const o = k * 70; this.om[i] += o; this.spin[i] += o * h; this.sx[i] = 0.8 * k; this.rho[i] = 0.74 + 1.9 * k; }
  }
  /** Roda o carro sobre si próprio (despiste). */
  /** Arrasta o carro parado (reboque). */
  puxa(dx, dz) { this._x += dx; this._z += dz; this._vx = this._vz = this._r = 0; }
  spinOut(rate) { this._r += rate; }

  /** Escreve a pose de render, interpolada entre o passo anterior e o atual (alpha 0..1). */
  saveRender(alpha = 1) {
    const p = this.prev, st = this.state, a = alpha, x = p.x + (this._x - p.x) * a, z = p.z + (this._z - p.z) * a, h = p.h + wrapA(this._h - p.h) * a, y = p.y + p.vy + (this.yb + this.vy - p.y - p.vy) * a, th = p.th + (this.th - p.th) * a, ph = p.ph + p.vr + (this.ph + this.vr - p.ph - p.vr) * a;
    st.pos.set(x, y, z); st.heading = wrapA(h); st.pitch = th; st.roll = ph; st.heave = p.hv + (this.hv - p.hv) * a; st.steerAngle = p.delta + (this.delta - p.delta) * a;
    const c1 = Math.cos(th / 2), s1 = Math.sin(th / 2), c2 = Math.cos(h / 2), s2 = Math.sin(h / 2), c3 = Math.cos(ph / 2), s3 = Math.sin(ph / 2);
    st.quat.set(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3); // ordem YXZ
    const sh = Math.sin(h), ch = Math.cos(h), sp = Math.sin(ph) * Math.cos(th), sq = Math.sin(th);
    for (let i = 0; i < 4; i++) {
      const w = st.wheels[i], g = p.g[i] + (this.gy[i] - p.g[i]) * a; w.pos.set(x + sh * X[i] + ch * Y[i], g, z + ch * X[i] - sh * Y[i]);
      w.compression = clamp(g + this.vib[i] * 0.6 - (y + Y[i] * sp - X[i] * sq), -0.06, 0.09); w.spin = p.spin[i] + (this.spin[i] - p.spin[i]) * a; w.steer = i < 2 ? st.steerAngle : 0;
    }
  }

  // ---------- usado pelas colisões ----------
  move(dx, dz) { this._x += dx; this._z += dz; const f = this.fantoche; if (f) { f.ox += dx; f.oz += dz; } } // num fantoche o empurrão é só até chegar notícia de quem o conduz
  /** Solta o carro parado de nariz no muro: roda-o devagar para o sentido da pista e afasta-o ao longo da normal. */
  turnFree(rate, h, nx, nz) { this._h += rate * h; this._r = rate * 0.5; this._x += nx * 0.5 * h; this._z += nz * 0.5 * h; }
  /** Impulso (N·s, mundo) no ponto (px, pz); rot reduz a rotação induzida. */
  impulse(jx, jz, px, pz, rot = 1) { const m = PHY.mass, f = this.fantoche; this._vx += jx / m; this._vz += jz / m; if (f) { f.wx += jx / m; f.wz += jz / m; return; } this._r = clamp(this._r + (((pz - this._z) * jx - (px - this._x) * jz) / PHY.inertia) * rot, -4.5, 4.5); }
}
