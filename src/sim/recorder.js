// Gravador da corrida para a repetição: blocos de arrays tipados a 30 Hz e leitura com interpolação suave.
import { CAR } from '../core/config.js';

const BLOCK = 30; // fotogramas por bloco (1 s): pequenos, para que abrir um não se sinta a meio da corrida
const F32 = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'spin0', 'spin1', 'spin2', 'spin3', 'progress'], NF = F32.length;
// Guardados em 16 bits: 26 campos contínuos (com escala), 12 discretos (sem interpolação) e 10 por roda. As funções grava() e le() têm os campos
// por extenso e pela mesma ordem: percorrer listas com estado[nome] saía várias vezes mais caro e deixava megabytes de lixo por segundo.
const Q = 30000, HQ = Q / 2, Q4 = Q * 4, NS = 26, ND = 12, NW = 10, QUAT = 4, NI = QUAT + NS + ND + NW * 4;
const q16 = (v, k) => { const x = Math.round(v * k); return x > 32767 ? 32767 : x < -32768 ? -32768 : x || 0; };
function grava(s, g, p) { // estado -> bloco g a partir de p (depois do quaternião)
  g[p] = q16(s.speed, 200); g[p + 1] = q16(s.forwardSpeed, 200); g[p + 2] = q16(s.lateralSpeed, 200); g[p + 3] = q16(s.yawRate, 3000); g[p + 4] = q16(s.accLong, 3000);
  g[p + 5] = q16(s.accLat, 3000); g[p + 6] = q16(s.steer, Q); g[p + 7] = q16(s.steerAngle, Q); g[p + 8] = q16(s.throttle, Q); g[p + 9] = q16(s.brake, Q);
  g[p + 10] = q16(s.rpm, 2); g[p + 11] = q16(s.rpmNorm, HQ); g[p + 12] = q16(s.shifting, Q); g[p + 13] = q16(s.drsOpen, Q); g[p + 14] = q16(s.battery, Q);
  g[p + 15] = q16(s.slipstream, Q); g[p + 16] = q16(s.scrape, Q); g[p + 17] = q16(s.bottoming, Q); g[p + 18] = q16(s.impact, Q); g[p + 19] = q16(s.pitch, 9000);
  g[p + 20] = q16(s.roll, 9000); g[p + 21] = q16(s.heave, 9000); g[p + 22] = q16(s.d, 300); g[p + 23] = q16(s.gapAhead, 60); g[p + 24] = q16(s.gapBehind, 60);
  g[p + 25] = q16(s.gapLeader, 60);
  g[p + 26] = s.gear; g[p + 27] = +s.boosting; g[p + 28] = +s.drsAvailable; g[p + 29] = s.lap; g[p + 30] = s.position; g[p + 31] = s.sector;
  g[p + 32] = +s.onTrack; g[p + 33] = +s.wrongWay; g[p + 34] = +s.finished; g[p + 35] = +s.retired; g[p + 36] = s.broken; g[p + 37] = s.pit;
  p += NS + ND; for (let w = 0; w < 4; w++, p += NW) {
    const h = s.wheels[w]; g[p] = q16(h.steer, Q); g[p + 1] = q16(h.omega, 60); g[p + 2] = q16(h.compression, Q4); g[p + 3] = q16(h.load, 1.2);
    g[p + 4] = q16(h.slip, Q); g[p + 5] = q16(h.slipLong, 9000); g[p + 6] = q16(h.slipLat, 9000); g[p + 7] = q16(h.brakeTemp, Q); g[p + 8] = h.surface; g[p + 9] = +h.contact;
  }
}
function le(s, x, p, y, q, u) { // blocos x (p) e y (q) -> estado, interpolado por u
  s.speed = (x[p] + (y[q] - x[p]) * u) / 200; s.forwardSpeed = (x[p + 1] + (y[q + 1] - x[p + 1]) * u) / 200; s.lateralSpeed = (x[p + 2] + (y[q + 2] - x[p + 2]) * u) / 200;
  s.yawRate = (x[p + 3] + (y[q + 3] - x[p + 3]) * u) / 3000; s.accLong = (x[p + 4] + (y[q + 4] - x[p + 4]) * u) / 3000; s.accLat = (x[p + 5] + (y[q + 5] - x[p + 5]) * u) / 3000;
  s.steer = (x[p + 6] + (y[q + 6] - x[p + 6]) * u) / Q; s.steerAngle = (x[p + 7] + (y[q + 7] - x[p + 7]) * u) / Q; s.throttle = (x[p + 8] + (y[q + 8] - x[p + 8]) * u) / Q;
  s.brake = (x[p + 9] + (y[q + 9] - x[p + 9]) * u) / Q; s.rpm = (x[p + 10] + (y[q + 10] - x[p + 10]) * u) / 2; s.rpmNorm = (x[p + 11] + (y[q + 11] - x[p + 11]) * u) / HQ;
  s.shifting = (x[p + 12] + (y[q + 12] - x[p + 12]) * u) / Q; s.drsOpen = (x[p + 13] + (y[q + 13] - x[p + 13]) * u) / Q; s.battery = (x[p + 14] + (y[q + 14] - x[p + 14]) * u) / Q;
  s.slipstream = (x[p + 15] + (y[q + 15] - x[p + 15]) * u) / Q; s.scrape = (x[p + 16] + (y[q + 16] - x[p + 16]) * u) / Q; s.bottoming = (x[p + 17] + (y[q + 17] - x[p + 17]) * u) / Q;
  s.impact = (x[p + 18] + (y[q + 18] - x[p + 18]) * u) / Q; s.pitch = (x[p + 19] + (y[q + 19] - x[p + 19]) * u) / 9000; s.roll = (x[p + 20] + (y[q + 20] - x[p + 20]) * u) / 9000;
  s.heave = (x[p + 21] + (y[q + 21] - x[p + 21]) * u) / 9000; s.d = (x[p + 22] + (y[q + 22] - x[p + 22]) * u) / 300; s.gapAhead = (x[p + 23] + (y[q + 23] - x[p + 23]) * u) / 60;
  s.gapBehind = (x[p + 24] + (y[q + 24] - x[p + 24]) * u) / 60; s.gapLeader = (x[p + 25] + (y[q + 25] - x[p + 25]) * u) / 60;
  const Z = u < 0.5 ? x : y; let z = (u < 0.5 ? p : q) + NS;
  s.gear = Z[z]; s.boosting = Z[z + 1] === 1; s.drsAvailable = Z[z + 2] === 1; s.lap = Z[z + 3]; s.position = Z[z + 4]; s.sector = Z[z + 5];
  s.onTrack = Z[z + 6] === 1; s.wrongWay = Z[z + 7] === 1; s.finished = Z[z + 8] === 1; s.retired = Z[z + 9] === 1; s.broken = Z[z + 10]; s.pit = Z[z + 11];
  p += NS + ND; q += NS + ND; z += ND; for (let w = 0; w < 4; w++, p += NW, q += NW, z += NW) {
    const h = s.wheels[w];
    h.steer = (x[p] + (y[q] - x[p]) * u) / Q; h.omega = (x[p + 1] + (y[q + 1] - x[p + 1]) * u) / 60; h.compression = (x[p + 2] + (y[q + 2] - x[p + 2]) * u) / Q4;
    h.load = (x[p + 3] + (y[q + 3] - x[p + 3]) * u) / 1.2; h.slip = (x[p + 4] + (y[q + 4] - x[p + 4]) * u) / Q; h.slipLong = (x[p + 5] + (y[q + 5] - x[p + 5]) * u) / 9000;
    h.slipLat = (x[p + 6] + (y[q + 6] - x[p + 6]) * u) / 9000; h.brakeTemp = (x[p + 7] + (y[q + 7] - x[p + 7]) * u) / Q;
    h.surface = Z[z + 8]; h.contact = Z[z + 9] === 1;
  }
}

export class Recorder {
  constructor(sim, { hz = 30 } = {}) {
    this.sim = sim; this.n = sim.cars.length; this.dt = 1 / hz; this.blocks = []; this.count = 0; this.time = 0; this.next = 0; this.events = [];
    this.laps = sim.cars.map(() => []); // tempos por volta: [{ t, lapStart, lastLap, bestLap }]
    const prev = sim.onEvent; sim.onEvent = (e) => { this.events.push({ t: this.time, e }); if (prev) prev(e); };
  }
  get duration() { return this.count ? this.#t(this.count - 1) : 0; }
  get bytes() { return this.blocks.length * BLOCK * (4 + this.n * (NF * 4 + NI * 2)); }
  #t(i) { return this.blocks[(i / BLOCK) | 0].t[i % BLOCK]; }

  /** Chamar uma vez por frame, depois de sim.update(dt). */
  capture(dt) {
    this.time += dt; if (this.count && this.time < this.next - 0.004) return; this.next = Math.max(this.next + this.dt, this.time + this.dt * 0.5);
    const i = this.count % BLOCK; if (i === 0) this.blocks.push({ t: new Float32Array(BLOCK), f: new Float32Array(BLOCK * this.n * NF), i: new Int16Array(BLOCK * this.n * NI) });
    const b = this.blocks[this.blocks.length - 1]; b.t[i] = this.time;
    for (let c = 0; c < this.n; c++) {
      const s = this.sim.cars[c], f = b.f, g = b.i; let o = (i * this.n + c) * NF, p = (i * this.n + c) * NI;
      f[o++] = s.pos.x; f[o++] = s.pos.y; f[o++] = s.pos.z; f[o++] = s.vel.x; f[o++] = s.vel.y; f[o++] = s.vel.z; for (let w = 0; w < 4; w++) f[o++] = s.wheels[w].spin; f[o] = s.progress;
      g[p++] = q16(s.quat.x, 32767); g[p++] = q16(s.quat.y, 32767); g[p++] = q16(s.quat.z, 32767); g[p++] = q16(s.quat.w, 32767);
      grava(s, g, p);
      const L = this.laps[c], last = L[L.length - 1]; if (last && L.length === 1 && s.lapTime === 0) last.lapStart = this.time; if (!last || last.lastLap !== s.lastLap || last.bestLap !== s.bestLap) L.push({ t: this.time, lapStart: this.time - s.lapTime, lastLap: s.lastLap, bestLap: s.bestLap, fixed: s.finished ? s.lapTime : -1 });
    }
    this.count++;
  }

  #find(t) { let a = 0, b = this.count - 1; const g = Math.min(b, Math.max(0, this.hint || 0)); if (this.#t(g) <= t) { a = g; if (g + 2 <= b && this.#t(g + 2) > t) b = g + 2; } while (b - a > 1) { const m = (a + b) >> 1; if (this.#t(m) <= t) a = m; else b = m; } return (this.hint = a); }

  /** Escreve em `states` (CarState[]) o instante `t` (s desde o início da gravação). */
  applyTo(states, t) {
    if (!this.count) return; const last = this.count - 1; t = Math.min(Math.max(t, this.#t(0)), this.#t(last));
    const i0 = this.#find(t), i1 = Math.min(last, i0 + 1), A = this.blocks[(i0 / BLOCK) | 0], B = this.blocks[(i1 / BLOCK) | 0], t0 = this.#t(i0), h = Math.max(1e-6, this.#t(i1) - t0), u = i1 === i0 ? 0 : Math.min(1, (t - t0) / h);
    const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * h, h01 = 3 * u2 - 2 * u3, h11 = (u3 - u2) * h;
    const d00 = (6 * u2 - 6 * u) / h, d10 = 3 * u2 - 4 * u + 1, d11 = 3 * u2 - 2 * u;
    for (let c = 0; c < this.n; c++) {
      const s = states[c]; if (!s) continue; const ka = (i0 % BLOCK) * this.n + c, kb = (i1 % BLOCK) * this.n + c, f = A.f, g = B.f, a = ka * NF, b = kb * NF;
      // transporte (recolocação): salta em vez de deslizar pela pista
      const dx = g[b] - f[a], dz = g[b + 2] - f[a + 2], reach = (Math.hypot(f[a + 3], f[a + 5]) + Math.hypot(g[b + 3], g[b + 5])) * 0.5 * h * 1.6 + 1.2, jump = dx * dx + dz * dz > reach * reach, L = (x, y) => x + (y - x) * u;
      if (jump) { const F = u < 0.5 ? f : g, k = u < 0.5 ? a : b; s.pos.set(F[k], F[k + 1], F[k + 2]); s.vel.set(F[k + 3], F[k + 4], F[k + 5]); }
      else {
        s.pos.set(h00 * f[a] + h10 * f[a + 3] + h01 * g[b] + h11 * g[b + 3], h00 * f[a + 1] + h10 * f[a + 4] + h01 * g[b + 1] + h11 * g[b + 4], h00 * f[a + 2] + h10 * f[a + 5] + h01 * g[b + 2] + h11 * g[b + 5]);
        s.vel.set(d00 * (f[a] - g[b]) + d10 * f[a + 3] + d11 * g[b + 3], L(f[a + 4], g[b + 4]), d00 * (f[a + 2] - g[b + 2]) + d10 * f[a + 5] + d11 * g[b + 5]);
      }
      const near = jump ? (u < 0.5 ? 0 : 1) : u, M = (x, y) => x + (y - x) * near; for (let w = 0; w < 4; w++) s.wheels[w].spin = M(f[a + 6 + w], g[b + 6 + w]);
      s.progress = M(f[a + 10], g[b + 10]); const tl = this.sim.track.length; s.s = ((s.progress % tl) + tl) % tl;
      const x = A.i, y = B.i; let p = ka * NI, q = kb * NI, qx = x[p], qy = x[p + 1], qz = x[p + 2], qw = x[p + 3], rx = y[q], ry = y[q + 1], rz = y[q + 2], rw = y[q + 3];
      if (qx * rx + qy * ry + qz * rz + qw * rw < 0) { rx = -rx; ry = -ry; rz = -rz; rw = -rw; } s.quat.set(M(qx, rx), M(qy, ry), M(qz, rz), M(qw, rw)).normalize();
      s.heading = Math.atan2(2 * (s.quat.w * s.quat.y + s.quat.x * s.quat.z), 1 - 2 * (s.quat.x * s.quat.x + s.quat.y * s.quat.y)); p += QUAT; q += QUAT;
      le(s, x, p, y, q, near);
      for (let w = 0; w < 4; w++) {
        const W = s.wheels[w], g0 = CAR.wheels[w];
        W.pos.set(g0.x, 0, g0.z).applyQuaternion(s.quat).add(s.pos); // ponto de contacto: recalculado a partir da pose
      }
      const L0 = this.laps[c]; let e = L0[0]; for (const r of L0) { if (r.t <= t + 1e-3) e = r; else break; } s.lastLap = e.lastLap; s.bestLap = e.bestLap; s.lapTime = e.fixed >= 0 ? e.fixed : Math.max(0, t - e.lapStart);
    }
  }
  /** Eventos gravados no intervalo ]t0, t1] (mudanças, toques, muros...) para dar som e efeitos à repetição. */
  eventsBetween(t0, t1) { const out = []; let a = 0, b = this.events.length; while (a < b) { const m = (a + b) >> 1; if (this.events[m].t <= t0) a = m + 1; else b = m; } for (; a < this.events.length && this.events[a].t <= t1; a++) out.push(this.events[a].e); return out; }
}
