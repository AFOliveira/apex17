// Estado mecânico dos carros: batidas, asa partida, furos, desgaste dos pneus, carro destruído e reparação.
import { BROKEN, PIT } from '../core/carState.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const RULES = {
  wear: 2.2e-5, //     desgaste por metro: 5 voltas a este circuito gastam ~70% do pneu
  slip: 1.6e-4, //     desgaste extra por metro com o pneu todo a escorregar
  luck: 5e-6, //       furos por azar, por metro e por carro (~3% por volta)
  wreckTime: 30, //    s de fora, desqualificado, até chegar um carro novo
  towAfter: 4, //      s até os comissários começarem a puxar o carro para a berma
  care: { w: 0.35, linha: 0.75, nao: 1, ia: 0.55 }, // quanto da pancada conta, por nível do jogador
};

export class Danos {
  constructor({ cars, vehicles, drivers, helps, rng, emit, luck = true }) { Object.assign(this, { cars, vehicles, drivers, rng, emit, luck }); this.care = cars.map((c) => RULES.care[c.isPlayer ? helps[c.playerIndex] : 'ia'] ?? 1); }
  has(i, bit) { return (this.cars[i].broken & bit) !== 0; }
  flat(i) { return (this.cars[i].broken & 15) !== 0; }
  wrecked(i) { return this.has(i, BROKEN.WRECK); }

  /** Pancada de intensidade k (0..1) no ponto (x, z) do mundo. */
  hit(i, k, x, z) {
    const c = this.cars[i], v = this.vehicles[i]; if ((this.meu && !this.meu[i]) || this.wrecked(i) || c.pit >= PIT.IN || c.finished) return;
    k *= this.care[i]; if (k < 0.16) return; c.damage = Math.min(1, c.damage + (k - 0.14) * 0.75);
    const dx = x - v.x, dz = z - v.z, s = Math.sin(v.heading), q = Math.cos(v.heading), f = dx * s + dz * q, l = dx * q - dz * s, w = (f > 0 ? 0 : 2) + (l > 0 ? 0 : 1);
    if (k > 0.78 || c.damage >= 1) return this.wreck(i, w);
    if (f > 0.8 && k > 0.28 && !this.has(i, BROKEN.WING)) { c.broken |= BROKEN.WING; this.emit({ type: 'wing', car: i, x, y: c.pos.y + 0.3, z }); }
    if (k > 0.32 && this.rng() < (k - 0.15) * 1.2) this.puncture(i, w); this.apply(i);
  }
  puncture(i, w) {
    const c = this.cars[i]; if (c.broken & (BROKEN.FLAT << w) || c.finished || c.pit >= PIT.IN) return; c.broken |= BROKEN.FLAT << w; this.vehicles[i].flat[w] = 1; const p = c.wheels[w].pos;
    this.emit({ type: 'puncture', car: i, wheel: w, x: p.x, y: p.y + 0.3, z: p.z }); this.apply(i);
  }
  wreck(i, w = 0) {
    const c = this.cars[i], v = this.vehicles[i], outra = this.rng() < 0.6 ? w ^ 2 : w ^ 1; c.broken |= BROKEN.WRECK | BROKEN.WING | (BROKEN.WHEEL << w) | (this.rng() < 0.55 ? BROKEN.WHEEL << outra : 0); c.damage = 1; c.wreckT = RULES.wreckTime; if (c.pit === PIT.ASKED) c.pit = PIT.NO;
    v.flat[w] = 1; v.spinOut((this.rng() < 0.5 ? -1 : 1) * (1.5 + this.rng() * 3) * Math.min(1, c.speed / 20)); this.apply(i); this.emit({ type: 'wreck', car: i, x: v.x, y: c.pos.y + 0.4, z: v.z });
  }
  repair(i) { const c = this.cars[i]; c.broken = 0; c.damage = 0; c.wreckT = 0; c.wear.fill(0); this.vehicles[i].flat.fill(0); this.apply(i); }
  /** Segundos de paragem: quatro rodas e asa da frente. Uma asa partida custa mais a tirar. */
  serviceTime(i) { return 2.5 + this.rng() * 0.6 + (this.has(i, BROKEN.WING) ? 1.2 : 0); }

  /** Leva o estado mecânico para a física e para o piloto automático. */
  apply(i) {
    const c = this.cars[i], v = this.vehicles[i], B = v.base, S = v.stats, wing = this.has(i, BROKEN.WING), furo = this.flat(i), g = (c.wear[0] + c.wear[1] + c.wear[2] + c.wear[3]) / 4, d = c.damage;
    S.grip = B.grip * (1 - 0.07 * g * g); S.downforce = B.downforce * (wing ? 0.72 : 1) * (1 - 0.08 * d); S.drag = B.drag * (1 + 0.12 * d); S.power = B.power * (1 - 0.1 * d) * (furo ? 0.72 : 1); v.frontK = wing ? 0.9 : 1;
    this.drivers[i].saude = (furo ? 0.64 : 1) * (wing ? 0.86 : 1) * (1 - 0.035 * g * g) * (1 - 0.04 * d);
  }
  /** A cada oito passos: desgaste, rebentamentos e azares. dt = tempo dos oito passos. */
  step(dt, i) {
    const c = this.cars[i]; if (c.pit >= PIT.IN || this.wrecked(i) || c.finished) return; const m = Math.abs(c.speed) * dt; if (m < 0.01) return; let max = 0;
    for (let w = 0; w < 4; w++) { const q = c.wheels[w], solto = q.surface === 3 ? 2 : 1; c.wear[w] = Math.min(1, c.wear[w] + m * (RULES.wear * solto + RULES.slip * q.slip * q.slip)); if (c.wear[w] > c.wear[max]) max = w; }
    const g = c.wear[max]; if (g >= 1 || (g > 0.9 && this.rng() < m * 4e-4 * ((g - 0.9) / 0.1))) this.puncture(i, max);
    else if (this.luck && c.speed > 40 && this.rng() < m * RULES.luck) this.puncture(i, Math.floor(this.rng() * 4));
    this.apply(i);
  }
}
