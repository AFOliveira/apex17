// Via das boxes: o caminho de cada carro da reta até à sua box e de volta à pista, com limite de velocidade e paragem.
// r = metros ao longo da pista a contar da meta (negativo antes dela). A reta da meta é direita de r = -440 a 345 em todos os circuitos.
import { PIT } from '../core/carState.js';

export const PITLANE = { from: -430, last: -365, in0: -320, in1: -228, r0: -235, r1: 235, out0: 242, out1: 325, limit: 80 / 3.6, edge: 7 };
const FUNDO = 18.6, RAIO = 6.5, RETO = FUNDO - 4.4 - RAIO, SAIDA = RETO + RAIO * Math.PI / 2; // garagem: carro a 18,6 m do muro, sai em frente e vira para a via
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
/** Arranque a queimar pneu, t segundos depois de largar: quanto patinam as rodas de trás (0..1) e quanto foge a traseira (rad). */
const queima = (t) => ss(0, 0.08, t) * (1 - ss(0.6, 1.1, t)), abana = (t) => 0.06 * queima(t) * Math.sin(t * 10);

export class PitLane {
  constructor(track) {
    this.track = track; const w = (this.wall = track.at(track.wallR, 0)); this.lane = -(w + 4.4); this.box = -(w + 8.6); this.garage = -(w + FUNDO); this.o = {};
    /** Chão debaixo das rodas: o pavimento das boxes segue a cota do muro. */
    this.floor = (s, d, x, z) => { const ww = track.at(track.wallR, s); if (d > -ww) return track.corridorY(s, d); const r = track.deltaS(s, 0), k = ss(-262, -238, r) * (1 - ss(238, 262, r)); return lerp(track.groundHeight(x, z, s) + 0.03, track.corridorY(s, -ww) + 0.05 + 0.07 * ss(13.2, 14.2, -d - ww), k); };
  }
  r(s) { return this.track.deltaS(s, 0); }
  /** Metros da box da equipa (a ordem do edifício é a de TEAMS). */
  boxR(team) { return -112 + team * 15 + 7.5; }
  /** Da faixa onde o carro vinha até à via. direct = entrou a conduzir pela abertura do muro, sem pedir. */
  #entry(r, j) { if (j.direct) return lerp(j.d0, this.lane, ss(j.r0, j.r0 + 50, r)); const a = Math.max(j.r0 + 45, PITLANE.in0); return r < a ? lerp(j.d0, -PITLANE.edge, ss(j.r0, a, r)) : lerp(-PITLANE.edge, this.lane, ss(a, PITLANE.in1, r)); }
  /** Desvio lateral do caminho em r. j = { r0, d0, rB }: onde o carro entrou e a sua box. */
  d(r, j) {
    if (r > PITLANE.out0) return lerp(this.lane, -PITLANE.edge, ss(PITLANE.out0, PITLANE.out1, r));
    if (j.gar) return this.lane; return lerp(this.#entry(r, j), this.box, ss(j.rB - 12, j.rB - 2, r) * (1 - ss(j.rB + 1.5, j.rB + 12, r)));
  }
  /** Dentro da garagem e a sair dela: em frente até à porta e curva para a via, quando não vem ninguém. */
  #garagem(h, c, vehicle, j, others) {
    let ev = null;
    if (c.pit === PIT.STOP) { j.v = 0; j.u = 0; if (!j.hold) { c.pitT = Math.max(0, c.pitT - h); if (c.pitT <= 0 && !others.some((o) => o !== j && o.on && o.gar !== 1 && !o.stopped && o.r > j.rB - 45 && o.r < j.rB + 12)) { c.pit = PIT.OUT; ev = 'go'; } } }
    else { j.v += clamp(9 - j.v, -30 * h, 5 * h); j.u += j.v * h; }
    j.stopped = c.pit === PIT.STOP; j.larga = j.stopped ? 0 : j.larga + h; const t = this.track, a = clamp((j.u - RETO) / RAIO, 0, Math.PI / 2), r = (j.r = j.rB + RAIO * (1 - Math.cos(a))), s = t.wrap(r), o = t.toWorld(s, this.garage + Math.min(j.u, RETO) + RAIO * Math.sin(a), this.o);
    vehicle.rail(h, o.x, o.z, t.headingAt(s) + Math.PI / 2 - a, j.v, queima(j.larga), abana(j.larga)); if (j.u >= SAIDA) j.gar = 2;
    return ev;
  }
  /** Um passo. j: { r0, d0, rB, r, v, phase, t, hold }. Devolve 'stop' ao parar, 'go' ao arrancar e 'out' ao voltar à pista. */
  step(h, car, vehicle, j, others) {
    const c = car; let ev = null, vt; if (j.gar === 1) return this.#garagem(h, c, vehicle, j, others);
    if (c.pit === PIT.STOP) { j.v = 0; if (!j.hold) { c.pitT = Math.max(0, c.pitT - h); if (c.pitT <= 0) { c.pit = PIT.OUT; ev = 'go'; } } }
    else {
      if (c.pit === PIT.IN) { const left = j.rB - j.r; vt = Math.min(j.r < PITLANE.r0 ? Math.sqrt(PITLANE.limit ** 2 + 2 * 21 * (PITLANE.r0 - j.r)) : PITLANE.limit, Math.sqrt(2 * 9 * Math.max(0, left)) + 0.4); if (left < 0.12) { c.pit = PIT.STOP; j.v = vt = 0; ev = 'stop'; } }
      else vt = j.r < PITLANE.r1 + 4 ? PITLANE.limit : 90;
      for (const o of others) { if (o === j || !o.on || o.stopped) continue; const gap = o.r - j.r; if (gap > 0 && gap < 11) vt = Math.min(vt, Math.max(0, o.v + (gap - 8) * 1.5)); } // fila na via
      j.v += clamp(vt - j.v, -30 * h, Math.max(3, 13 - j.v * 0.09) * h); j.r += j.v * h;
    }
    j.stopped = c.pit === PIT.STOP; j.larga = j.stopped ? 0 : j.larga + h; const t = this.track, s = t.wrap(j.r), d = this.d(j.r, j), slope = (this.d(j.r + 0.5, j) - this.d(j.r - 0.5, j)), o = t.toWorld(s, d, this.o);
    vehicle.rail(h, o.x, o.z, t.headingAt(s) + Math.atan(slope), j.v, queima(j.larga), abana(j.larga));
    if (c.pit === PIT.OUT && j.r >= PITLANE.out1) ev = 'out';
    return ev;
  }
}
