// Safety car: o carro que sai à frente do líder, junta o pelotão e volta a sair da pista. Só movimento e pose; quem manda nele é bandeiras.js.
// Não é um Vehicle: não tem colisões. Nunca trava para cima de quem o segue: se alguém se chega demais, acelera.
import { PITLANE } from './pit.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class SafetyCar {
  /** vref: velocidade normal em cada ponto; pit: PitLane. Campos para desenhar: on, phase ('sai' | 'pista' | 'entra'), s, d, x, y, z, heading, speed, luzes, alfa (1 = opaco; desce a 0 ao desaparecer). */
  constructor({ track, vref, pit }) {
    this.track = track; this.vref = vref; this.pit = pit; this.on = false; this.phase = ''; this.s = 0; this.d = 0; this.x = 0; this.y = 0; this.z = 0; this.heading = 0; this.speed = 0; this.luzes = false; this.alfa = 0;
    this.t = 0; this.lado = 1; this.box = null; this.a = { x: 0, y: 0, z: 0, h: 0 }; this.b = { x: 0, y: 0, z: 0, h: 0 }; this.o = {};
  }
  #berma(s, l) { const t = this.track; return l * Math.min(t.at(l > 0 ? t.wallL : t.wallR, s) - 1.5, t.at(t.halfWidth, s) + 3); }
  /** Entra na pista em s, vindo da berma do lado `lado` (1 = esquerda). */
  sai(s, lado) { const t = this.track; this.on = true; this.phase = 'sai'; this.luzes = true; this.alfa = 0; this.t = 0; this.box = null; this.lado = lado; this.s = t.wrap(s); this.d = this.#berma(this.s, lado); this.speed = 30; this.#pose(0); Object.assign(this.a, this.b); this.pinta(1); }
  /** Apaga as luzes, foge ao pelotão e sai da pista: pelas boxes, se vierem a caminho, ou para a berma. */
  entra() { this.phase = 'entra'; this.luzes = false; this.t = 0; this.lado = this.d >= 0 ? 1 : -1; }
  tira() { this.on = false; this.luzes = false; this.alfa = 0; this.phase = ''; }

  /** Um passo. tras: info do carro que o segue (ou null), a `gap` metros; perigos: infos, para se desviar dos carros parados. */
  step(h, tras, gap, infos) {
    const t = this.track, r = t.deltaS(this.s, 0), foge = this.phase === 'entra', vr = t.at(this.vref, this.s + this.speed * 0.12); this.t += h;
    let v = Math.min(vr * 0.95, foge ? 82 : Math.max(16, Math.min(46, vr * 0.55))), alvo = t.at(t.raceD, this.s + 8), rapidez = 3.2;
    if (tras && gap < 20) v = Math.max(v, tras.v + (20 - gap) * 1.2);
    if (foge && !this.box && r > PITLANE.from && r < PITLANE.last) this.box = { r0: r, d0: this.d, rB: 1e5, direct: false, gar: 0 };
    if (this.box) { v = Math.min(v, r < PITLANE.r0 ? Math.sqrt(PITLANE.limit ** 2 + 42 * (PITLANE.r0 - r)) : PITLANE.limit); this.d = this.pit.d(r, this.box); if (r > -130) this.alfa -= h * 2; }
    else {
      if (foge && this.t > 3) { alvo = this.#berma(this.s, this.lado); rapidez = 5; if (this.t > 5.2) this.alfa -= h * 2; }
      else for (const o of infos) if (o.perigo) { const q = t.deltaS(o.s, this.s); if (q > -8 && q < 90 && Math.abs(alvo - o.d) < 3.4) { const hw = t.at(t.halfWidth, this.s) - 1.2, k = o.d > 0 ? -1 : 1; alvo = clamp(o.d + k * 3.6, -hw, hw); } }
      this.d += clamp(alvo - this.d, -rapidez * h, rapidez * h);
    }
    if (!foge) { this.alfa = Math.min(1, this.alfa + h * 3); if (this.phase === 'sai' && this.t > 2.5) this.phase = 'pista'; } else if (this.alfa <= 0) return this.tira();
    this.speed = Math.max(0, this.speed + clamp(v - this.speed, -16 * h, (tras && gap < 20 ? 22 : 10) * h)); this.s = t.wrap(this.s + this.speed * h); Object.assign(this.a, this.b); this.#pose(h);
  }
  #pose(h) {
    const t = this.track, o = t.toWorld(this.s, this.d, this.o), b = this.b, dx = o.x - b.x, dz = o.z - b.z; b.x = o.x; b.z = o.z; b.y = this.box ? this.pit.floor(this.s, this.d, o.x, o.z) : o.y;
    b.h = h && this.speed > 2 ? Math.atan2(dx, dz) : t.headingAt(this.s);
  }
  /** Pose para desenhar, entre o passo anterior e o atual (a = 0..1), como nos carros. */
  pinta(a) { const p = this.a, q = this.b; let dh = q.h - p.h; if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI; this.x = p.x + (q.x - p.x) * a; this.y = p.y + (q.y - p.y) * a; this.z = p.z + (q.z - p.z) * a; this.heading = p.h + dh * a; }
}
