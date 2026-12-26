// Comissários da corrida: limites de pista, falsa partida, culpa nas batidas e penalizações de tempo.
// Segue o regulamento desportivo da FIA de 2026 (B1.8.6, B1.9.5, B1.9.6, B5.11) e a tabela oficial de penalizações, simplificados para corridas curtas:
//   limites de pista  1.ª e 2.ª vez = aviso, 3.ª = bandeira preta e branca, 4.ª e seguintes = 5 s; a volta fica sem tempo
//   falsa partida     5 s, ou 10 s se o carro andar mais de 2,5 m
//   causar uma batida 10 s, ou 5 s com atenuantes (toque médio, primeira curva, nível com ajudas)
// A penalização cumpre-se parado na box, antes de tocarem no carro; quem não parar soma-a ao tempo final.
import { PIT } from '../core/carState.js';

export const PONTOS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const FORA = 1.0; // m além da linha branca com que o carro já não tem nenhuma roda na pista
const MAX = 30; // s: teto por corrida, para um azar não estragar a tarde

export class Regras {
  constructor({ track, cars, control, drivers, guided, helps, emit, timed = false, on = true }) {
    Object.assign(this, { track, cars, control, drivers, guided, helps, emit, timed, on }); this.time = 0; this.par = new Float64Array(cars.length * cars.length).fill(-99);
    this.m = cars.map(() => ({ fora: 0, v0: 0, bateu: -99, conta: false, s0: null, partida: 0 }));
  }
  #pessoa(i) { return this.cars[i].isPlayer && !this.drivers[i].active && !this.guided[i]; }
  #ajuda(i) { return this.cars[i].isPlayer && this.helps[i] === 'linha'; }

  penaliza(i, s, why, other = -1) {
    const c = this.cars[i]; if (!this.on || this.timed || c.finished || (this.meu && !this.meu[i])) return; s = Math.min(s, MAX - c.penTotal); if (s <= 0) return;
    c.pen += s; c.penTotal += s; this.emit({ type: 'penalty', car: i, time: s, why, other, total: c.pen });
  }

  /** Quem não respeita as bandeiras: 5 s por não abrandar ou não deixar passar, 10 s por ultrapassar. Só para quem está mesmo a conduzir. */
  bandeira(e) { if (this.#pessoa(e.car)) this.penaliza(e.car, e.why === 'pass' && !this.#ajuda(e.car) ? 10 : 5, e.why === 'pass' ? 'flagPass' : e.why === 'hold' ? 'blue' : 'flagSpeed', e.other ?? -1); }

  /** Limites de pista: chamado para cada carro 15 vezes por segundo. */
  limites(h, i) {
    if (!this.on) return; const c = this.cars[i], m = this.m[i], t = this.track;
    if (c.finished || c.pit >= PIT.IN || c.wreckT > 0 || c.lap < 1 || this.guided[i]) { m.fora = 0; m.conta = false; return; }
    const fora = Math.abs(c.d) - t.at(t.halfWidth, c.s) > FORA + (this.#ajuda(i) ? 0.7 : 0);
    if (fora) { if (m.fora === 0) { m.v0 = c.speed; m.conta = c.speed > 18 && !c.wrongWay; } m.fora += h; if (c.speed < m.v0 * 0.62) m.conta = false; return; } // perdeu o controlo ou travou: já pagou com tempo
    if (m.fora > 0.12 && m.conta && this.time - m.bateu > 2.5) this.#saiu(i, c);
    m.fora = 0; m.conta = false;
  }
  #saiu(i, c) {
    this.control.data[i].suja = true; if (this.timed) { this.emit({ type: 'limits', car: i, n: 0 }); return; }
    c.strikes++; this.emit({ type: 'limits', car: i, n: c.strikes }); if (c.strikes > 3) this.penaliza(i, 5, 'limites');
  }

  /** Com pelo menos três luzes acesas, quem carrega no acelerador larga mesmo. Devolve true se o carro pode andar. */
  partida(i, lights, throttle) {
    if (!this.on || this.timed || lights < 3 || this.helps[i] !== 'nao' || !this.#pessoa(i)) return false;
    const c = this.cars[i], m = this.m[i]; if (m.s0 === null) m.s0 = c.progress; const andou = c.progress - m.s0; if (m.partida === 2) return false;
    if (andou > 0.25 && m.partida < 1) { m.partida = 1; this.penaliza(i, 5, 'partida'); } else if (andou > 2.5) { m.partida = 2; this.penaliza(i, 5, 'partida'); return false; }
    return throttle > 0.3;
  }

  /** Recebe cada toque entre carros, ainda com as velocidades de antes do choque. */
  toque(e) {
    const { a, b } = e, A = this.m[a], B = this.m[b], n = this.cars.length, antes = Math.max(A.bateu, B.bateu); A.bateu = B.bateu = this.time; if (!this.on || this.timed) return;
    if (e.intensity < 0.25 || this.time - this.par[a * n + b] < 5) return; this.par[a * n + b] = this.par[b * n + a] = this.time;
    if (this.time - antes < 1.2 && antes !== this.time) return; // já vinha empurrado de outro toque
    const ca = this.cars[a], cb = this.cars[b]; if (ca.wreckT > 0 || cb.wreckT > 0 || ca.wrongWay || cb.wrongWay || ca.pit >= PIT.IN || cb.pit >= PIT.IN) return;
    const qa = this.control.data[a], qb = this.control.data[b], r = this.track.deltaS(qb.s, qa.s), dl = cb.d - ca.d; let culpado = -1; // r > 0: b vai à frente
    if (Math.abs(r) > 2.6) { const tras = r > 0 ? a : b, frente = r > 0 ? b : a; if (this.control.data[tras].vs > this.control.data[frente].vs + 2) culpado = tras; }
    else { const va = qa.vd * Math.sign(dl), vb = -qb.vd * Math.sign(dl); if (va > 2.2 && va > vb * 2 + 0.6) culpado = a; else if (vb > 2.2 && vb > va * 2 + 0.6) culpado = b; } // quem se atirou para cima do outro
    if (culpado < 0 || this.guided[culpado]) { this.emit({ type: 'incident', car: a, other: b }); return; }
    const forte = e.intensity >= 0.45, cedo = this.time < 14; if (cedo && !forte) return;
    this.penaliza(culpado, forte && !cedo && !this.#ajuda(culpado) ? 10 : 5, 'batida', culpado === a ? b : a);
  }
}
