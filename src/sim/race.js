// Regras da corrida: voltas, setores, posições, diferenças, aspiração, DRS, sentido contrário e bandeira de xadrez.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
import { PONTOS } from './regras.js';
const STAMP = 10; // m entre registos de tempo de passagem

export class RaceControl {
  constructor({ track, cars, laps, emit }) {
    Object.assign(this, { track, cars, laps, emit }); this.L = track.length;
    this.order = cars.map((c) => c.id); this.checkered = false; this.finishedCount = 0; this.arrivals = []; this.time = 0;
    this.best = { lap: Infinity, car: -1, sectors: [Infinity, Infinity, Infinity] }; this.overtakes = 0; this.swapT = new Float64Array(cars.length * cars.length).fill(-9);
    const size = Math.ceil(((laps + 2) * this.L) / STAMP) + 40;
    this.data = cars.map(() => ({ s: 0, progress: 0, lapsDone: 0, sector: 0, lapStart: 0, secStart: 0, best: [Infinity, Infinity, Infinity], stamps: new Float32Array(size), count: 0, x: 0, z: 0, vs: 0, vd: 0, wrongT: 0, drsOk: false, drsWas: false, slip: 0, grid: 0, top: 0, passes: 0, bound: [], lapTimes: [] }));
    this.bounds = [track.sectors[0], track.sectors[1], this.L]; this.tmp = {};
  }

  /** Estado inicial na grelha; `s` é a posição na pista (antes da meta). */
  place(id, s, grid) {
    const q = this.data[id], c = this.cars[id]; q.s = s; q.progress = s - this.L; q.grid = grid; q.count = Math.max(0, Math.floor((q.progress + 200) / STAMP) + 1); q.stamps.fill(0, 0, q.count);
    c.s = s; c.d = this.track.gridSlot(grid - 1).d; c.progress = q.progress; c.lap = 0; c.position = grid; this.order[grid - 1] = id;
  }
  /** Depois de um transporte (recolocação): acerta a posição sem perder nem ganhar voltas. */
  relocate(id, s) { const q = this.data[id]; q.progress += this.track.deltaS(s, q.s); q.s = s; this.cars[id].s = s; this.cars[id].progress = q.progress; }

  /** Metros percorridos contados noutro aparelho. A posição na pista vai atrás: as duas têm de bater certo, ou a meta ficava fora do sítio. */
  acerta(id, progress) { const q = this.data[id], c = this.cars[id]; q.progress = c.progress = progress; q.s = c.s = this.track.wrap(progress); }

  /**
   * Volta à grelha depois de uma bandeira vermelha, em s (antes da meta), com `voltas` completas ao passar a linha. As voltas e os tempos ficam:
   * quem já tinha passado a meta recomeça a volta em que ia; quem ainda não tinha, acaba-a ao passá-la. O relógio da corrida continua.
   */
  regrelha(id, s, voltas) {
    const q = this.data[id], c = this.cars[id]; q.s = c.s = s; q.progress = c.progress = (voltas - 1) * this.L + s; q.count = Math.min(q.count, Math.max(0, Math.floor((q.progress + 200) / STAMP) + 1)); q.vs = q.vd = q.wrongT = q.slip = 0; q.drsOk = false; c.slipstream = 0; c.wrongWay = false;
    if (q.lapsDone >= voltas) { q.sector = c.sector = 0; q.secStart = q.lapStart; q.suja = false; }
  }

  /** Um passo fixo: projeta o carro na pista e trata voltas e setores com o instante exato da passagem. */
  step(h, time, racing, vehicles) {
    this.time = time; const t = this.track, L = this.L;
    for (let id = 0; id < this.cars.length; id++) {
      const c = this.cars[id], q = this.data[id], v = vehicles[id], p = t.project(v.x, v.z, q.s, this.tmp), ds = t.deltaS(p.s, q.s), before = q.progress;
      q.s = p.s; q.progress += ds; c.s = p.s; c.d = p.d; c.progress = q.progress;
      const i = p.i, l = Math.hypot(t.tx[i], t.tz[i]) || 1; q.vs = (v.vx * t.tx[i] + v.vz * t.tz[i]) / l; q.vd = v.vx * t.lx[i] + v.vz * t.lz[i];
      if (!racing) continue;
      if (q.vs > q.top) q.top = q.vs;
      const at = (mark) => time - h * clamp((q.progress - mark) / Math.max(1e-6, q.progress - before), 0, 1);
      while (q.count < q.stamps.length && q.progress + 200 >= q.count * STAMP) { q.stamps[q.count] = at(q.count * STAMP - 200); q.count++; }
      // sentido contrário: velocidade para trás durante algum tempo
      const back = q.vs < -2.5 || (Math.cos(v.heading - t.heading[i]) < -0.35 && c.speed > 4); q.wrongT = clamp(q.wrongT + (back ? h : -2 * h), 0, 1); c.wrongWay = c.wrongWay ? q.wrongT > 0.05 : q.wrongT > 0.65;
      if (c.finished) continue;
      c.lapTime = q.lapsDone + 1 > 1 || c.lap > 0 ? time - q.lapStart : this.timed ? 0 : time;
      // próximo marco: início da corrida (meta), fim de setor ou fim de volta. Só conta em frente, por progresso máximo: marcha-atrás não conta voltas
      if (c.lap === 0) { if (q.progress >= 0) { c.lap = 1; q.lapStart = q.secStart = this.timed ? at(0) : 0; q.sector = 0; c.sector = 0; } else continue; }
      const mark = q.lapsDone * L + this.bounds[q.sector];
      if (q.progress >= mark && (!this.meu || this.meu[id])) this.#mark(c, q, at(mark)); // os carros dos outros marcam quando quem os conduz disser (marca)
    }
    if (this.arrivals.length) { // chegadas no mesmo passo: ordena pelo instante exato antes de anunciar
      this.sort(false); const a = this.arrivals.sort((x, y) => this.cars[x].position - this.cars[y].position); this.arrivals = []; for (const id of a) this.emit({ type: 'finish', car: id, position: this.cars[id].position });
    }
  }

  /** Fim de setor n (contado desde a partida) de um carro conduzido noutro aparelho, no instante exato que ele mediu. */
  marca(id, n, tm, suja) {
    const q = this.data[id], c = this.cars[id], eu = q.lapsDone * 3 + q.sector; if (c.finished || n < eu) return; if (n > eu) { q.lapsDone = Math.floor(n / 3); q.sector = n % 3; } if (c.lap === 0) { c.lap = 1; q.lapStart = q.secStart = 0; } q.suja = suja; this.#mark(c, q, tm);
  }
  #mark(c, q, tm) {
    const n = q.lapsDone * 3 + q.sector, k = q.sector, dt = tm - q.secStart; let color = 'yellow';
    if (dt < this.best.sectors[k]) { color = 'purple'; this.best.sectors[k] = dt; q.best[k] = dt; } else if (dt < q.best[k]) { color = 'green'; q.best[k] = dt; }
    c.sectors[k] = dt; q.secStart = tm; q.sector = (k + 1) % 3; c.sector = q.sector; this.emit({ type: 'sector', car: c.id, sector: k + 1, time: dt, color, n, tm, suja: q.suja === true });
    if (k < 2) return;
    const lapT = tm - q.lapStart, suja = q.suja === true, personal = !suja && (!c.bestLap || lapT < c.bestLap), best = !suja && lapT < this.best.lap; q.suja = false; c.lastDel = suja; q.lapStart = tm; q.lapsDone++; q.lapTimes.push(lapT); c.lastLap = lapT; if (personal) c.bestLap = lapT; if (best) { this.best.lap = lapT; this.best.car = c.id; }
    this.emit({ type: 'lap', car: c.id, lap: q.lapsDone, time: lapT, best, personal, deleted: suja });
    if (q.lapsDone >= this.laps || this.checkered) { // bandeira de xadrez: cada carro acaba na sua próxima passagem
      this.checkered = !this.timed; // na qualificação não há bandeira: cada pessoa faz as suas voltas
      c.finished = true; c.finishTime = tm; this.finishedCount++; this.arrivals.push(c.id);
    } else { c.lap = q.lapsDone + 1; if (c.lap === this.laps) this.emit({ type: 'lastLap', car: c.id }); }
  }

  /** Acaba já, com o tempo que tem (qualificação). */
  encerra(id) { const c = this.cars[id]; if (c.finished) return; c.finished = true; c.finishTime = this.time; c.lapTime = c.bestLap; this.finishedCount++; this.arrivals.push(id); }

  /** Chave de classificação: voltas completas e tempo para quem acabou, metros para os outros. */
  #ahead(a, b) { // quanto é que `a` está à frente de `b` (m)
    const ca = this.cars[a], cb = this.cars[b], qa = this.data[a], qb = this.data[b]; if (this.timed) return ((cb.bestLap || 9e5) - (ca.bestLap || 9e5)) * 1000; // treino e qualificação: conta a melhor volta
    if (ca.finished && cb.finished) return qa.lapsDone !== qb.lapsDone ? (qa.lapsDone - qb.lapsDone) * this.L : (cb.finishTime + cb.pen - ca.finishTime - ca.pen) * 60;
    const pa = ca.finished ? qa.lapsDone * this.L : qa.progress, pb = cb.finished ? qb.lapsDone * this.L : qb.progress; return pa - pb;
  }
  sort(events) {
    const o = this.order; let moved = true, guard = 0;
    while (moved && guard++ < 12) { moved = false; for (let i = 1; i < o.length; i++) { const a = o[i - 1], b = o[i], lead = this.#ahead(b, a); if (lead > (this.cars[a].finished || this.cars[b].finished ? 1e-6 : 0.4)) {
      o[i - 1] = b; o[i] = a; moved = true;
      if (events && !this.timed && !this.cars[a].finished && !this.cars[b].finished) { const n = this.cars.length; if (this.time - this.swapT[b * n + a] > 3) { this.emit({ type: 'overtake', car: b, passed: a }); this.data[b].passes++; if (this.time > 15) this.overtakes++; } this.swapT[b * n + a] = this.time; }
    } } }
    for (let i = 0; i < o.length; i++) this.cars[o[i]].position = i + 1;
  }

  timeAt(id, progress) { // instante em que o carro passou neste ponto
    const q = this.data[id], u = (progress + 200) / STAMP, i = Math.floor(u); if (i < 0) return 0; if (i + 1 >= q.count) return this.time; return q.stamps[i] + (q.stamps[i + 1] - q.stamps[i]) * (u - i);
  }
  #gap(front, back) {
    const f = this.cars[front], b = this.cars[back]; if (f.finished && b.finished) return Math.max(0, b.finishTime - f.finishTime);
    const p = this.data[back].progress, d = this.data[front].progress - p; if (d <= 0) return 0; return Math.max(0, Math.min(this.time - this.timeAt(front, p), d / Math.max(4, this.data[back].vs)));
  }

  /** Cerca de 30 vezes por segundo: posições, diferenças, aspiração e DRS. */
  slow(dt, racing) {
    if (!racing) return; this.sort(true); const o = this.order, t = this.track, n = o.length;
    for (let i = 0; i < n; i++) { const c = this.cars[o[i]]; c.gapAhead = i ? this.#gap(o[i - 1], o[i]) : 0; c.gapLeader = i ? this.#gap(o[0], o[i]) : 0; if (i) this.cars[o[i - 1]].gapBehind = c.gapAhead; if (i === n - 1) c.gapBehind = 0; }
    for (let i = 0; i < n; i++) {
      const c = this.cars[i], q = this.data[i]; let slip = 0, near = 1e9;
      for (let j = 0; j < n; j++) { if (j === i) continue; const r = t.deltaS(this.data[j].s, q.s); if (r <= 0 || r > 120) continue; if (r < near) near = r; if (r < 5 || r > 75) continue;
        const lat = Math.abs(this.cars[j].d - c.d), wide = 1.1 + r * 0.035, f = clamp(1.4 - lat / wide, 0, 1) * clamp((75 - r) / 55, 0, 1) * clamp((this.data[j].vs - 25) / 30, 0, 1); if (f > slip) slip = f; }
      q.slip += (slip - q.slip) * Math.min(1, dt * 5); c.slipstream = q.slip;
      // DRS: conta a diferença na linha de deteção; abre sozinho dentro da zona, a partir da volta 2
      let inside = false; for (const z of t.drsZones) {
        const toDet = t.wrap(q.s - z.sDetect); if (toDet < 25) q.drsOk = c.lap >= 2 && !c.finished && near < Math.max(12, q.vs);
        if (t.wrap(q.s - z.sStart) < t.wrap(z.sEnd - z.sStart)) inside = true;
      }
      c.drsAvailable = inside && q.drsOk && c.onTrack; if (c.drsAvailable !== q.drsWas) { q.drsWas = c.drsAvailable; this.emit({ type: 'drs', car: i, open: c.drsAvailable }); }
    }
  }
  /** Treino e qualificação: pela melhor volta; quem não tem tempo fica no fim. */
  timedResults() {
    this.sort(false); const w = this.cars[this.order[0]].bestLap || 0;
    return this.order.map((id, i) => { const c = this.cars[id], q = this.data[id]; return { carId: id, id, name: c.name, teamIndex: c.teamIndex, isPlayer: c.isPlayer, playerIndex: c.playerIndex, grid: q.grid, laps: 0, time: c.bestLap || 0, bestLap: c.bestLap || 0, lapTimes: q.lapTimes.slice(), semTempo: !c.bestLap, position: i + 1, gap: c.bestLap ? c.bestLap - w : 0, gapLaps: 0, fastest: i === 0, topSpeed: q.top }; });
  }
  /** Classificação completa; quem ainda não acabou é estimado pelo ritmo que trazia. */
  results(players) {
    const L = this.L, t = this.time, rows = this.order.map((id) => {
      const c = this.cars[id], q = this.data[id], done = c.finished; let laps = q.lapsDone, time = c.finishTime;
      if (!done) { const target = this.checkered ? Math.floor(Math.max(0, q.progress) / L + 1) : this.laps, avg = c.bestLap ? L / (c.bestLap * 1.015) : clamp(q.progress / Math.max(20, t), 25, 75); laps = Math.min(target, this.laps); time = t + Math.max(0, target * L - q.progress) / avg; }
      time += c.pen; return { carId: id, id, name: c.name, teamIndex: c.teamIndex, isPlayer: c.isPlayer, playerIndex: c.playerIndex, grid: q.grid, laps, time, pen: c.pen, penTotal: c.penTotal, bestLap: c.bestLap || 0, lapTimes: q.lapTimes.slice(), estimated: !done, overtakes: q.passes, topSpeed: q.top };
    });
    rows.sort((a, b) => b.laps - a.laps || a.time - b.time); const w = rows[0]; let fast = null; for (const r of rows) if (r.bestLap && (!fast || r.bestLap < fast.bestLap)) fast = r;
    rows.forEach((r, i) => { r.position = i + 1; r.points = PONTOS[i] || 0; r.gap = r.laps === w.laps ? r.time - w.time : 0; r.gapLaps = w.laps - r.laps; r.fastest = r === fast; }); return rows;
  }
}
