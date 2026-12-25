// Qualificação: duas voltas lançadas por pessoa e conta a melhor. Tempos simulados dos adversários e luta de cada pessoa pelo lugar na grelha.
import { accel } from './vehicle.js';
import { PIT } from '../core/carState.js';
import { DIFFICULTY } from '../core/config.js';

export const TENTATIVAS = 2;
const M = 48, G = 9.81; // M = troços por volta em que cada pessoa é comparada com a pole
// Tempo de cada lugar da grelha dos adversários, em % do que o piloto automático desse nível faz neste circuito com o carro da primeira pessoa.
// Fácil: quem segura o acelerador com a ajuda "só acelerar" anda 4 a 5% mais depressa e chega à pole; largando-o meio segundo em cada cinco anda à volta do 3.º.
// Médio: a mesma ajuda, sempre a fundo, discute a pole por décimos. Difícil: nem o piloto automático lá chega. Tabela medida por tools/tempos_quali.mjs.
const LUTA = {
  facil: [-3.3, -1.5, 0.5, 1.2, 1.9, 2.6, 3.4, 4.3, 5.3], medio: [-3, -2.2, -1.5, -0.8, -0.3, 0.2, 0.8, 1.4, 2.1], dificil: [-1.3, -1, -0.75, -0.45, -0.15, 0.2, 0.5, 0.9, 1.3],
};

/** Volta lançada do piloto d (ritmo p, potência forca), a partir do mesmo sítio que as pessoas: { time, curva (tempo no fim de cada troço), set (tempo no fim de cada setor) }. */
function voltaSimulada(track, d, p = d.pace, forca = d.power) {
  const V = d.V[0], D = d.lines.D[0], n = track.n, ds = track.ds, curva = new Float64Array(M + 1), set = [0, 0, 0]; let v = 58, T = 0, k = 1, z = 0;
  for (let q = -Math.round(430 / ds); q < n; q++) {
    const i = (q + n) % n, dl = ds * (1 - track.curvature[i] * D[i]), uso = Math.min(1, (v / (V[i] * p)) ** 2);
    const a = accel(v, d.stats) * forca * Math.sqrt(Math.max(0.25, 1 - uso * uso)) - G * track.slope[i], w = Math.min(V[(i + 1) % n] * p, Math.sqrt(Math.max(9, v * v + 2 * a * dl)));
    if (q >= 0) { T += (2 * dl) / (v + w); while (k <= M && (q + 1) * M >= k * n) curva[k++] = T; if (z < 2 && (q + 1) * ds >= track.sectors[z]) set[z++] = T; }
    v = w;
  }
  set[2] = T; return { time: T, curva, set };
}
const naCurva = (c, f) => { const x = Math.min(M - 1e-6, Math.max(0, f * M)), i = Math.floor(x); return c[i] + (c[i + 1] - c[i]) * (x - i); };

export class Quali {
  constructor(sim) {
    this.sim = sim; const control = (this.control = sim.control), rng = sim.rng, n = sim.cars.length; this.tempos = []; this.ref = sim.cars.map(() => null); // ref: melhor volta conhecida de cada carro
    // a ordem sai do andamento de cada piloto e carro; as distâncias entre lugares saem de LUTA, com um pouco de acaso
    for (let i = sim.humans; i < n; i++) { const r = voltaSimulada(sim.track, sim.drivers[i]); r.time *= 0.997 + rng() * 0.006; this.tempos.push({ car: i, time: r.time, r, at: 0, feito: false }); }
    if (this.tempos.length) { // base: volta do piloto automático deste nível; a correção pela velocidade média foi ajustada a voltas dele em 13 circuitos (erro até ~1%)
      const nivel = 1 - (1 - DIFFICULTY[sim.difficulty].pace) * 1.5, t0 = voltaSimulada(sim.track, sim.drivers[0], nivel, nivel).time, base = sim.difficulty === 'facil' ? t0 : t0 * (1.003 - 0.0007 * (sim.track.length / t0 - 59)), luta = LUTA[sim.difficulty] || LUTA.medio; this.tempos.sort((a, b) => a.time - b.time);
      this.tempos.forEach((q, j) => { const { r } = q, T = base * (1 + (luta[Math.min(j, luta.length - 1)] + (rng() - 0.5) * 0.24) / 100), k = T / r.curva[M]; q.time = r.time = T; for (let m = 0; m <= M; m++) r.curva[m] *= k; for (let m = 0; m < 3; m++) r.set[m] *= k; });
    }
    // há tempos para bater desde o início; até três adversários ainda vêm a caminho e acabam na primeira meia volta das pessoas
    for (let j = 0; j < 3 && this.tempos.length > 3; j++) this.tempos[Math.floor(rng() * this.tempos.length)].at = 8 + rng() * 22;
    this.vistas = sim.cars.slice(0, sim.humans).map(() => ({ lugar: 0, oficial: 0, meu: 0, previsto: false, dif: 0, frente: -1, difFrente: 0, tras: -1, difTras: 0, set: [NaN, NaN, NaN], soma: 0, setores: 0, voltas: 0, k: -1, pole: null, proj: 0 }));
    const emite = control.emit; control.emit = (e) => { emite(e); if (e.car < sim.humans) { if (e.type === 'sector') this.#setor(e); else if (e.type === 'lap') this.#volta(e); } };
    this.passo(0);
  }

  /** Publica os tempos dos adversários que já acabaram a volta até ao instante t. */
  passo(t = this.sim.raceTime) {
    for (const q of this.tempos) {
      if (q.feito || t < q.at) continue; q.feito = true; const c = this.sim.cars[q.car], b = this.control.best, s = q.r.set; c.bestLap = c.lastLap = q.time; this.ref[q.car] = q.r;
      if (q.time < b.lap) { b.lap = q.time; b.car = q.car; } for (let j = 0; j < 3; j++) b.sectors[j] = Math.min(b.sectors[j], s[j] - (j ? s[j - 1] : 0));
    }
  }

  // diferença para a pole no fim do setor, medida antes de a própria volta poder passar a ser a pole
  #setor(e) { const o = this.vistas[e.car], k = e.sector - 1, p = this.ref[this.control.best.car]; if (k === 0) { o.soma = 0; o.set.fill(NaN); } o.soma += e.time; o.set[k] = p ? o.soma - p.set[k] : NaN; o.setores++; o.k = -1; }
  #volta(e) {
    const i = e.car, c = this.sim.cars[i], q = this.control.data[i], o = this.vistas[i], L = this.control.L; o.voltas++; o.k = -1;
    if (e.personal) { const ini = q.lapStart - e.time, p0 = (q.lapsDone - 1) * L, curva = new Float64Array(M + 1); for (let k = 1; k < M; k++) curva[k] = this.control.timeAt(i, p0 + (k / M) * L) - ini; curva[M] = e.time; this.ref[i] = { time: e.time, curva, set: [c.sectors[0], c.sectors[0] + c.sectors[1], e.time] }; }
    if (q.lapsDone >= this.control.laps) return; c.battery = 1; // segunda tentativa em pé de igualdade: bateria cheia e carro reparado
    if (c.wreckT <= 0 && c.pit === PIT.NO) { const mau = c.broken; this.sim.danos?.repair(i); if (mau) this.sim.emit({ type: 'newCar', car: i }); }
  }

  /** A pessoa fica com o tempo que já tem e acaba aqui a sua qualificação. */
  fica(p) { const c = this.sim.cars[p]; if (!c?.isPlayer || c.finished || !(c.bestLap > 0)) return false; this.control.encerra(p); return true; }

  /**
   * Como está a luta da pessoa p. lugar: em que fica na grelha se mantiver o andamento (0 = ainda não se sabe); oficial: só com os tempos feitos;
   * previsto: há comparação ao vivo; dif: segundos para a pole neste ponto da volta (negativo = a ganhar); set: a mesma diferença no fim de cada setor;
   * frente, tras: carros entre os quais fica, com as diferenças. Muda no máximo 48 vezes por volta, para os números se conseguirem ler.
   */
  olha(p) {
    const { cars } = this.sim, c = cars[p], q = this.control.data[p], o = this.vistas[p], L = this.control.L, pole = this.ref[this.control.best.car], f = c.lap > 0 && !c.finished ? (q.progress - q.lapsDone * L) / L : 0;
    o.previsto = !!pole && f > 0.04 && q.suja !== true; // suja = volta que não vai contar
    if (!o.previsto) { o.k = -1; o.proj = Infinity; } else { const k = Math.floor(f * M); if (k !== o.k || pole !== o.pole) { o.k = k; o.pole = pole; o.dif = c.lapTime - naCurva(pole.curva, f); o.proj = pole.time + o.dif; } }
    const best = c.bestLap || Infinity, meu = (o.meu = Math.min(o.proj, best)); let a = -Infinity, b = Infinity; o.frente = o.tras = -1; o.lugar = meu < Infinity ? 1 : 0; o.oficial = best < Infinity ? 1 : 0;
    for (const x of cars) { const t = x.bestLap; if (x === c || !(t > 0)) continue; if (t < best && o.oficial) o.oficial++; if (!o.lugar) continue; if (t <= meu) { o.lugar++; if (t > a) { a = t; o.frente = x.id; } } else if (t < b) { b = t; o.tras = x.id; } }
    o.difFrente = meu - a; o.difTras = b - meu; return o;
  }
}
