// Simulação da corrida: junta física, pilotos automáticos e regras em passos fixos. Corre igual no browser e em Node.
import { Regras } from './regras.js';
import { TEAMS, DIFFICULTY, GAME } from '../core/config.js';
import { getTrack } from '../core/track.js';
import { createCarState, BROKEN, PIT } from '../core/carState.js';
import { Bandeiras, SINAIS } from './bandeiras.js';
import { Vehicle, accel } from './vehicle.js';
import { resolveCollisions } from './collisions.js';
import { RacingLines, Driver, PILOTS, makeRng, predict, speedProfile, PRED_N } from './ai.js';
import { RaceControl } from './race.js';
import { Quali, TENTATIVAS } from './quali.js';
import { PitLane, PITLANE } from './pit.js';
import { Danos, RULES } from './danos.js';
import { festa } from './pioes.js';
import { diz } from '../core/lingua.js';

const H = GAME.fixedStep, NEUTRAL = { power: 1, downforce: 1, drag: 1, grip: 1 };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const PLANO = [1, 2, 2, 3, 4, 4, 5, 6, 6, 7]; // passo (em 8) em que cada carro decide: nenhum no das previsões, nunca mais de três por quadro
const PLAYER_SLOTS = [6, 7]; // partem a meio da grelha (posições 7 e 8)
const linesCache = new WeakMap();
function sharedLines(track) {
  let l = linesCache.get(track); if (!l) { l = new RacingLines(track); l.Vref = speedProfile(track, l.D[0], l.K[0], NEUTRAL, { corner: 0.93, brake: 0.84, power: 0.95, drive: true }); l.Vguia = speedProfile(track, l.D[0], l.K[0], NEUTRAL, { corner: 0.9, brake: 0.7 }); linesCache.set(track, l); } return l;
}

const PRESO = { slipstream: 0, drsAllowed: false, locked: true, assist: 1, power: 0 };
/** rede (rede/ponte.js): corrida partilhada com outros aparelhos; os jogadores de fora vêm no fim da lista, com remoto: true.
 *  session: 'corrida', 'treino' (sem fim, toda a gente sai das boxes) ou 'quali' (duas voltas lançadas, conta a melhor). grid: teamIndex por ordem de partida. */
export class RaceSim {
  constructor({ track = getTrack(), laps = 3, difficulty = 'medio', players = [], seed = 1, session = 'corrida', grid = null, danos = true, regras = true, rede = null } = {}) {
    this.session = session; const timed = (this.timed = session !== 'corrida'); if (timed) laps = session === 'quali' ? 1 : 60;
    if (session === 'quali') laps *= TENTATIVAS; // uma volta lançada em cada tentativa
    this.track = track; this.laps = laps; this.difficulty = DIFFICULTY[difficulty] ? difficulty : 'medio'; this.seed = seed; this.rng = makeRng(seed * 7919 + 17);
    const rng = this.rng, lines = (this.lines = sharedLines(track)), pace = DIFFICULTY[this.difficulty].pace, sozinho = !!DIFFICULTY[this.difficulty].sozinho && players.length > 0, n = sozinho ? players.length : GAME.cars, LUGARES = sozinho ? [0, 1] : PLAYER_SLOTS, used = new Set(players.map((p) => p.teamIndex));
    this.phase = 'grid'; this.lights = 0; this.raceTime = 0; this.events = []; this.onEvent = null; this.acc = 0; this.tick = 0; this.lightT = 0; this.hold = 0; this.humanDone = -1; this.over = false; this.festa = null; this.resets = 0; this.resetLog = [];
    const emit = (this.emit = (e) => { this.events.push(e); if (this.onEvent) this.onEvent(e); if (e.type === 'finish') this.#onFinish(e.car); else if (e.type === 'flagIgnored') this.regras?.bandeira(e); else if (e.type === 'wall') this.danos?.hit(e.car, e.intensity, e.x, e.z); else if (e.type === 'collision') { this.regras?.toque(e); this.danos?.hit(e.a, e.intensity * 0.85, e.x, e.z); this.danos?.hit(e.b, e.intensity * 0.85, e.x, e.z); } });
    const free = TEAMS.map((_, i) => i).filter((i) => !used.has(i)).sort((a, b) => PILOTS[b].ritmo - PILOTS[a].ritmo + (rng() - 0.5) * 0.012);
    const teams = players.map((p) => p.teamIndex ?? 0); while (teams.length < n) teams.push(free.length ? free.shift() : teams.length % TEAMS.length);
    this.cars = teams.map((t, id) => createCarState(id, t, id < players.length ? { name: players[id].name || diz`Jogador ${id + 1}`, isPlayer: true, playerIndex: id } : { name: TEAMS[t].driver }));
    this.vehicles = this.cars.map((c) => new Vehicle(track, c, TEAMS[c.teamIndex].stats)); this.humans = players.length; this.locais = players.filter((p) => !p.remoto).length;
    this.rede = rede; this.meu = new Uint8Array(n).fill(1); this.saiu = new Uint8Array(n); this.t0 = 0; this.novaGrelha = null; // meu: carros calculados aqui; saiu: gente que já não está; t0: hora da sala (ms) a que acendem as luzes
    this.control = new RaceControl({ track, cars: this.cars, laps, emit }); this.order = this.control.order; this.control.timed = timed; this.control.meu = this.meu; this.pit = new PitLane(track);
    // grelha: os mais rápidos à frente (com algum acaso), jogadores nos seus lugares
    const slots = [], lugar = (t) => (grid ? grid.indexOf(t) : -1), dados = this.cars.map((c) => lugar(c.teamIndex)); for (let k = 0; k < n; k++) if (grid ? !dados.includes(k) : !LUGARES.slice(0, players.length).includes(k)) slots.push(k);
    this.info = this.cars.map((state, id) => ({ id, state, vehicle: this.vehicles[id], human: id < players.length, finished: false, s: 0, d: 0, v: 0, vd: 0, rel: 0, driver: null, predX: new Float64Array(PRED_N), predD: new Float64Array(PRED_N), predV: new Float64Array(PRED_N), predA: new Float64Array(PRED_N) }));
    this.cars.forEach((c, id) => { const k = grid ? (dados[id] >= 0 && dados[id] < n ? dados[id] : slots.shift()) : id < players.length ? LUGARES[id] ?? slots.shift() : slots.shift(), g = track.gridSlot(k); this.vehicles[id].place({ s: g.s, d: g.d, speed: 0 }); this.control.place(id, g.s, k + 1); });
    this.drivers = this.info.map((info) => (info.driver = new Driver({ track, lines, info, vehicle: info.vehicle, stats: TEAMS[info.state.teamIndex].stats, traits: PILOTS[info.state.teamIndex], rng: makeRng(Math.floor(rng() * 4e9)), pace })));
    for (let i = 0; i < players.length; i++) { this.drivers[i].active = false; this.drivers[i].traits = { ...this.drivers[i].traits, ritmo: 1 }; }
    // nível "só acelerar": o piloto automático guia e trava; o jogador só decide quando anda
    this.guided = this.cars.map((_, i) => players[i]?.help === 'w'); this.helps = players.map((p) => p.help || 'nao'); this.tips = players.map(() => ({ pedal: 1, turn: 0, t: 0 }));
    this.guided.forEach((g, i) => { if (!g) return; const d = this.drivers[i]; d.active = true; d.basePace = Math.min(0.985, pace + 0.035); d.traits = { ...d.traits, con: 1, part: 0.05 }; });
    this.inputs = players.map(() => ({ throttle: 0, brake: 0, steer: 0, boost: false }));
    this.env = this.cars.map(() => ({ slipstream: 0, drsAllowed: false, locked: true, assist: 1, power: 1 })); this.stuck = new Float64Array(n); this.lastGear = this.cars.map((c) => c.gear);
    this.danos = danos ? new Danos({ cars: this.cars, vehicles: this.vehicles, drivers: this.drivers, helps: this.helps, rng: makeRng(seed * 31 + 5), emit, luck: session === 'corrida' }) : null;
    this.regras = new Regras({ track, cars: this.cars, control: this.control, drivers: this.drivers, guided: this.guided, helps: this.helps, emit, timed, on: regras });
    this.stops = this.cars.map((c) => ({ on: false, r: 0, v: 0, r0: 0, d0: 0, rB: this.pit.boxR(c.teamIndex), hold: false, still: 0, larga: 9 })); this.ghostT = new Float64Array(n); if (timed) this.#park();
    this.bandeiras = new Bandeiras({ cars: this.cars, track, emit, info: this.info, control: this.control, vref: lines.Vref, laps, session, rng: makeRng(seed * 53 + 11), pit: this.pit, on: regras }); this.sc = this.bandeiras.sc; this.relogio = 0; this.espera = 0;
    if (this.danos) this.danos.meu = this.meu; this.regras.meu = this.meu;
    this.world = { time: 0, phase: this.phase, lights: 0, cars: this.info }; this.#sense(); this.drivers.forEach((d) => d.sync()); this.vehicles.forEach((v) => v.saveRender(1));
    if (rede) { this.hold = rede.hold; this.t0 = rede.t0; rede.liga(this); }
  }

  // ---------- corrida partilhada ----------
  /** O carro i passa a ser calculado aqui, a partir de onde está. */
  assume(i) {
    if (this.meu[i]) return; const c = this.cars[i], v = this.vehicles[i], d = this.drivers[i], j = this.stops[i], eu = i < this.locais; this.meu[i] = 1; v.fantoche = null; this.guided[i] = eu && this.helps[i] === 'w'; d.active = !eu || this.guided[i] || c.finished; d.cooldown = c.finished;
    const dentro = c.pit >= PIT.IN; Object.assign(j, dentro ? { on: true, r: this.pit.r(c.s), r0: PITLANE.from, d0: c.d, v: c.speed, direct: false, hold: false, stopped: c.pit === PIT.STOP, still: 0, gar: 0, novo: false } : { on: false }); v.floor = dentro ? this.pit.floor : null;
    this.danos?.apply(i); this.stuck[i] = 0; if (this.phase === 'race' || this.phase === 'finished') { v.ghost = true; this.ghostT[i] = 1; } this.#sense(); d.sync();
  }
  /** O carro i passa a ser calculado noutro aparelho; f é o que se vai sabendo dele. */
  larga(i, f) { this.meu[i] = 0; this.vehicles[i].fantoche = f; this.vehicles[i].pioes = 0; this.drivers[i].active = false; this.stops[i].on = false; if (this.festa?.i === i) this.festa = null; }
  /** Luzes e relógio da corrida pela hora da sala, iguais em todos os aparelhos. */
  #horario(t) {
    const q = (t - this.t0) / 1000; if (!this.t0 || !(q >= 0)) return; if (this.phase === 'grid') { this.phase = 'lights'; this.lights = 0; } if (this.phase === 'lights') { this.lightT = q - H; return; }
    const erro = this.relogio + q - 5 - this.hold - H - this.raceTime; this.raceTime += Math.abs(erro) > 0.25 ? erro : clamp(erro * 0.05, -H * 0.1, H * 0.1);
  }

  setInput(p, input) { const i = this.inputs[p]; if (!i || !input) return; i.throttle = input.throttle || 0; i.brake = input.brake || 0; i.steer = input.steer || 0; i.boost = !!input.boost; }
  startLights() {
    if (this.phase !== 'grid') return; if (this.timed) return this.#open(); this.phase = 'lights'; this.lightT = 0; this.lights = 0; this.hold = 0.8 + this.rng() * 1.7;
  }
  drainEvents() { const e = this.events; this.events = []; return e; }
  /** Entrega (ou devolve) o carro de um jogador ao piloto automático. */
  autopilot(p, on = true) { const d = this.drivers[p]; if (this.rede && !this.meu[p]) return; this.guided[p] = !on && !!this.rede && this.helps[p] === 'w'; if (this.guided[p]) on = true; if (!d || d.active === on) return; d.active = on; if (on) { this.#sense(); d.sync(); } }
  resetCar(p) { const c = this.cars[p]; if (c && c.pit < PIT.IN && !(c.broken & BROKEN.WRECK) && (this.phase === 'race' || this.phase === 'finished')) this.#relocate(p); }
  /** O jogador pede para ir às boxes (ou desiste do pedido). Entra na próxima passagem pela entrada, antes da meta. Na qualificação, fica com o tempo que já tem. */
  askPit(p) { if (this.quali) return this.quali.fica(p); const c = this.cars[p]; if (!c || c.finished || this.phase !== 'race' || c.pit >= PIT.IN || c.broken & BROKEN.WRECK) return c?.pit; c.pit = c.pit === PIT.ASKED ? PIT.NO : PIT.ASKED; this.emit({ type: 'pitAsk', car: p, on: c.pit === PIT.ASKED }); return c.pit; }
  /** Conselho para o jogador p: pedal 1 = acelera, 0 = levanta o pé, -1 = trava; turn 1 = curva à esquerda, -1 = à direita. */
  tip(p) {
    const c = this.cars[p], o = this.tips[p], t = this.track, v = Math.max(0, c.speed), r = v / Math.max(5, t.at(this.lines.Vguia, c.s + 3 + v * 0.35)), novo = r > 1.03 ? -1 : r > 0.985 ? 0 : 1;
    if (novo !== o.pedal && (novo === -1 || this.raceTime - o.t > 0.3)) { o.pedal = novo; o.t = this.raceTime; }
    this.bandeiras.conselho(o, p, r);
    let g = 0; for (let k = 1; k <= 6; k++) g += t.at(this.lines.K[0], c.s + (k / 6) * Math.max(14, v * 0.9)); g = (g / 6) * Math.max(14, v * 0.9); const lim = o.turn ? 0.09 : 0.15; o.turn = Math.abs(g) > lim ? Math.sign(g) : 0; return o;
  }
  results() { this.quali?.passo(Infinity); return this.timed ? this.control.timedResults() : this.control.results(); }
  get fastestLap() { const b = this.control.best; return b.car < 0 ? null : { car: b.car, time: b.lap }; }

  /** Avança o tempo real `dt` em passos fixos e interpola a pose de render. */
  update(dt) {
    this.acc += clamp(dt || 0, 0, 0.1); const t = this.rede ? this.rede.agora() : 0; while (this.acc >= H) { this.acc -= H; this.#step(t - this.acc * 1000); }
    const a = clamp(this.acc / H, 0, 1); for (let i = 0; i < this.vehicles.length; i++) this.vehicles[i].saveRender(a);
    if (this.sc.on) this.sc.pinta(a);
  }

  #sense() {
    for (let i = 0; i < this.info.length; i++) { const f = this.info[i], q = this.control.data[i]; f.s = f.state.s; f.d = f.state.d; f.v = q.vs; f.vd = q.vd; f.finished = f.state.finished; f.auto = f.driver ? f.driver.active && (!this.guided[i] || this.inputs[i].throttle > 0.3) : true; f.human = f.state.isPlayer && !f.auto; }
  }

  #step(hora) {
    if (this.rede) { if (this.novaGrelha) { const g = this.novaGrelha; this.novaGrelha = null; this.#recomeca(g); } this.#horario(hora); }
    if (this.bandeiras.grelha && this.bandeiras.mestre) this.#recomeca(); if (this.espera > 0 && (this.espera -= H) <= 0) this.startLights();
    const n = this.cars.length, w = this.world, tk = this.tick++, racing = this.phase === 'race' || this.phase === 'finished';
    if (this.phase === 'lights') this.#lights(); if (racing) this.raceTime += H;
    w.time = this.raceTime - this.relogio; w.phase = this.phase; w.lights = this.lights; this.#sense();
    if (racing) {
      if (tk % 8 === 0) for (const d of this.drivers) d.paceNow = d.pace;
      this.bandeiras.step(H, tk, this.raceTime);
      if (tk % 4 === 0) { this.control.time = this.raceTime; this.control.slow(4 * H, true); }
      if (tk % 60 === 0) { if (!this.timed) this.#balance(); this.#strategy(); } this.quali?.passo();
      if (tk % 8 === 0) for (const f of this.info) predict(f, this.lines, this.lines.Vref);
      for (let i = 0; i < n; i++) if (PLANO[i] === tk % 8 && this.drivers[i].active) this.drivers[i].plan(w);
    }
    for (let i = 0; i < n; i++) {
      const c = this.cars[i], v = this.vehicles[i], d = this.drivers[i], e = this.env[i], inp = v.input, j = this.stops[i];
      if (!this.meu[i]) { if (!this.rede.leva(i, H, hora)) { inp.throttle = inp.brake = inp.steer = 0; v.step(H, PRESO); } continue; }
      if (j.on) { this.#pitStep(i, c, v, j); continue; } if (racing && c.pit !== PIT.IN) this.#pitGate(i, c, v, j);
      if (d.active) { d.control(H, w); if (this.guided[i] && racing && !c.finished) { const p = this.inputs[i]; if (p.throttle < 0.3) { inp.throttle = 0; inp.brake = Math.max(inp.brake, 0.3); } inp.boost = p.boost; } } else { const p = this.inputs[i]; inp.throttle = p.throttle; inp.brake = p.brake; inp.steer = p.steer; inp.boost = p.boost; }
      v.pioes = d.active || inp.throttle < 0.6 || inp.brake < 0.6 ? 0 : this.#livre(i) ? 1 : -1; if (this.festa?.i === i) this.#festejo(i, c, v, d);
      if (!racing) inp.boost = false;
      e.slipstream = c.slipstream; e.drsAllowed = c.drsAvailable; e.locked = !racing && !(this.phase === 'lights' && i < this.humans && this.regras.partida(i, this.lights, inp.throttle)); e.power = d.active ? d.power : 1;
      if (c.wreckT > 0) { inp.throttle = 0; inp.brake = 0.5; inp.boost = false; e.power = 0; if (c.speed < 2.5) { inp.brake = 0; e.locked = true; } /* parado: travar mais engatava a marcha-atrás */ e.drsAllowed = false; this.#reboque(i, c, v); if ((c.wreckT -= H) <= 0) { this.danos.repair(i); this.emit({ type: 'newCar', car: i }); this.#relocate(i); continue; } }
      if (racing && this.danos && (tk + i) % 8 === 0) this.danos.step(8 * H, i);
      if (racing && (tk + i) % 8 === 0) { this.regras.time = this.raceTime; this.regras.limites(8 * H, i); }
      if (this.ghostT[i] > 0 && (this.ghostT[i] -= H) <= 0) { if (this.#overlap(i)) this.ghostT[i] = 0.2; else v.ghost = this.session === 'quali'; }
      v.step(H, e);
    }
    resolveCollisions(this.vehicles, this.track, H, this.emit);
    this.control.step(H, this.raceTime, racing, this.vehicles);
    for (let i = 0; i < n; i++) {
      const c = this.cars[i]; if (racing && this.meu[i]) this.#watch(i, c);
      if (c.gear !== this.lastGear[i]) { this.emit({ type: 'gear', car: i, gear: c.gear, up: c.gear > this.lastGear[i] }); this.lastGear[i] = c.gear; }
    }
    if (racing && !this.over && this.session !== 'treino') this.#checkOver();
  }

  #lights() {
    this.lightT += H; const n = Math.min(5, Math.floor(this.lightT)); if (n > this.lights) { this.lights = n; this.emit({ type: 'light', n }); }
    if (this.lightT >= 5 + this.hold) { this.phase = 'race'; this.lights = -1; this.raceTime = this.relogio; this.emit({ type: 'go' }); }
  }

  /** Bandeira vermelha: todos de volta à grelha pela ordem atual, reparados, com as voltas e os tempos que tinham. A seguir há nova partida com semáforos. */
  #recomeca(dada = null) {
    const C = this.control, t = this.track; if (!dada) C.sort(false); const ordem = dada?.ordem || C.order.slice(), l = C.data[ordem[0]], p0 = l.progress, n0 = l.lapsDone, voltas = dada?.voltas || ordem.map((id) => n0 - Math.floor((p0 - C.data[id].progress) / t.length));
    ordem.forEach((id, k) => {
      const c = this.cars[id], v = this.vehicles[id], d = this.drivers[id], g = t.gridSlot(k), novo = c.broken & BROKEN.WRECK; Object.assign(this.stops[id], { on: false, hold: false, stopped: false, gar: 0 }); c.pit = PIT.NO; c.pitT = c.pitN = 0; v.floor = null; v.ghost = false; this.ghostT[id] = this.stuck[id] = 0;
      this.danos?.repair(id); if (this.rede) this.rede.pousa(id); if (novo) this.emit({ type: 'newCar', car: id }); v.place({ s: g.s, d: g.d, speed: 0 }); C.regrelha(id, g.s, voltas[k]); c.d = g.d; const m = this.regras.m[id]; m.s0 = null; m.partida = m.fora = 0; m.conta = false;
      d.formT = d.yieldT = d.blockT = d.backT = d.follow = 0; d.passT = -9; d.passId = d.corner = d.defended = -1; d.defendU = 0;
    });
    this.bandeiras.naGrelha(); this.phase = 'grid'; this.lights = 0; this.relogio = this.raceTime = dada?.relogio ?? this.raceTime; if (!this.rede) this.espera = SINAIS.espera; else if (!dada) this.rede.novaGrelha(ordem, voltas, this.relogio, SINAIS.espera); this.#sense(); this.drivers.forEach((d) => d.sync());
  }

  /** Equilíbrio discreto: quem foge dos jogadores alivia um pouco, quem ficou para trás aperta. */
  #balance() {
    const k = this.difficulty === 'dificil' ? 0.018 : this.difficulty === 'medio' ? 0.03 : 0.038;
    for (let i = 0; i < this.cars.length; i++) {
      const d = this.drivers[i]; if (!d.active || this.guided[i]) continue; let b = 0, m = 0;
      for (let p = 0; p < this.humans; p++) { if (p === i || (this.drivers[p].active && !this.guided[p])) continue; b += clamp((this.cars[p].progress - this.cars[i].progress) / 60 / 8, -1, 1); m++; }
      d.balance += ((m ? (b / m) * k : 0) - d.balance) * 0.15;
    }
  }

  /** Carro parado, preso ou perdido durante ~4 s volta à pista. Um jogador parado de propósito na pista não é incomodado. */
  #watch(i, c) {
    const v = this.vehicles[i], human = !this.drivers[i].active || this.guided[i], x = v.x; if (this.stops[i].on || c.wreckT > 0) { this.stuck[i] = 0; return; } if (!Number.isFinite(x)) { this.#relocate(i); return; }
    if (v.piao) { this.stuck[i] = 0; this.control.data[i].wrongT = 0; c.wrongWay = false; return; } // a fazer piões: nem preso nem em sentido contrário
    const q = this.control.data[i], slow = c.speed < 2.2, trying = !human || this.inputs[i].throttle > 0.3 || !c.onTrack; const lost = !human && Math.abs(q.vs) < 7 && c.wrongWay;
    if (this.raceTime > 5 && ((slow && trying) || lost)) this.stuck[i] += H; else this.stuck[i] = Math.max(0, this.stuck[i] - H * 3);
    if (this.stuck[i] > 4) this.#relocate(i);
  }
  /** Carro destruído: passados uns segundos, desliza para junto do muro mais próximo e deixa de estorvar quem passa. */
  #reboque(i, c, v) {
    if (RULES.wreckTime - c.wreckT < RULES.towAfter || c.speed > 3) return; v.ghost = true; this.ghostT[i] = 0;
    const t = this.track, l = c.d >= 0 ? 1 : -1, hw = t.at(t.halfWidth, c.s), alvo = Math.max(0, Math.min(t.at(l > 0 ? t.wallL : t.wallR, c.s) - 3, hw + 4)), falta = alvo - Math.abs(c.d); if (falta < 0.05) return;
    const h = t.headingAt(c.s), p = l * Math.min(falta, 3 * H); v.puxa(Math.cos(h) * p, -Math.sin(h) * p);
  }
  /** Há espaço para um pião: nenhum carro a menos de 8 m, agora ou daqui a um instante. */
  #livre(i) {
    const a = this.vehicles[i]; if (a.ghost) return true;
    for (let j = 0; j < this.vehicles.length; j++) { const b = this.vehicles[j]; if (j === i || b.ghost) continue; const x = b.x - a.x, z = b.z - a.z, fx = x + b.vx * 0.35, fz = z + b.vz * 0.35; if (x * x + z * z < 64 || fx * fx + fz * fz < 64) return false; } return true;
  }
  /** Piões do vencedor na volta de abrandamento. Ninguém lhe pode bater enquanto duram. */
  #festejo(i, c, v, d) { v.ghost = true; this.ghostT[i] = 1; if (festa(this.festa, v, this.pit.r(c.s), H)) { this.festa = null; v.pioes = 0; d.sync(); } }
  #relocate(i) {
    const t = this.track, c = this.cars[i]; let best = null, bc = 1e9;
    for (let back = 0; back <= 60; back += 6) { const s = t.wrap(c.s - back), hw = t.at(t.halfWidth, s) - 1.8, ideal = t.at(t.raceD, s);
      for (const d of [ideal, 0, hw, -hw]) { let cost = back * 0.05 + Math.abs(d - ideal) * 0.02; for (let j = 0; j < this.cars.length; j++) { if (j === i) continue; const o = this.cars[j], r = t.deltaS(o.s, s), l = Math.abs(o.d - d); if (Math.abs(r) < 10 && l < 3) cost += 50; else if (r < 0 && r > -o.speed * 2.2 && l < 3) cost += 6; } if (cost < bc) { bc = cost; best = { s, d }; } } }
    this.vehicles[i].place({ s: best.s, d: clamp(best.d, -6, 6), speed: 14 }); this.control.relocate(i, best.s); c.d = best.d; c.wrongWay = false; this.control.data[i].wrongT = 0; this.control.data[i].vs = 14; this.stuck[i] = 0; this.vehicles[i].ghost = true; this.ghostT[i] = 1.5; this.resets = this.resetLog.push({ t: this.raceTime, car: i, s: c.s, d: c.d }); this.#sense(); this.drivers[i].sync();
  }

  // ---------- boxes ----------
  #pitGate(i, c, v, j) {
    const r = this.pit.r(c.s); if (r < PITLANE.from || r > PITLANE.r0 || c.finished || c.wreckT > 0 || c.speed < 3 || c.wrongWay || v.piao) return;
    if (c.pit === PIT.ASKED && r < PITLANE.last) this.#pitIn(i, c, v, j, r, false);
    else if (r > -300 && r < -245 && !this.drivers[i].active && c.d < -(this.track.at(this.track.wallR, c.s) - 2.4)) this.#pitIn(i, c, v, j, r, true); // entrou a conduzir pela abertura do muro
  }
  #pitIn(i, c, v, j, r, direct) { Object.assign(j, { on: true, r, r0: r, d0: c.d, v: c.speed, direct, hold: false, stopped: false, gar: 0, novo: false }); c.pit = PIT.IN; v.floor = this.pit.floor; v.ghost = true; this.emit({ type: 'pitIn', car: i }); }
  #pitStep(i, c, v, j) {
    if (j.hold && j.still > 90) return; j.still = c.pit === PIT.STOP ? j.still + 1 : 0; const ev = this.pit.step(H, c, v, j, this.stops);
    if (c.pit === PIT.STOP && c.pitN > 0 && !j.novo && c.pitT < c.pitN * 0.55) { j.novo = true; this.danos?.repair(i); } // rodas e asa novas a meio da paragem
    if (!ev) return;
    if (ev === 'stop') { c.pitT = this.danos ? this.danos.serviceTime(i) : 2.6; j.total = c.pitN = c.pitT; if (c.pen > 0) { c.pitT += c.pen; this.emit({ type: 'penServed', car: i, time: c.pen }); c.pen = 0; } this.emit({ type: 'pitStop', car: i, time: c.pitT }); }
    else if (ev === 'go') { this.danos?.repair(i); c.pitN = 0; c.pits++; this.emit({ type: 'pitGo', car: i, time: j.total || 0 }); }
    else { j.on = false; c.pit = PIT.NO; v.floor = null; this.ghostT[i] = 0.8; this.stuck[i] = 0; this.drivers[i].sync(); this.emit({ type: 'pitOut', car: i }); }
  }
  /** Os automáticos param quando têm um furo, a asa partida ou os pneus no fim. */
  #strategy() {
    if (!this.danos || this.quali) return;
    for (let i = 0; i < this.cars.length; i++) { const c = this.cars[i], d = this.drivers[i]; if (!d.active || c.finished || c.pit !== PIT.NO || c.wreckT > 0 || this.stops[i].on) continue; const falta = this.laps - c.lap, g = Math.max(...c.wear); if (falta >= 1 && (this.danos.flat(i) || c.broken & BROKEN.WING || (g > 0.7 && falta >= 2) || g > 0.86)) c.pit = PIT.ASKED; }
  }
  #overlap(i) { const c = this.cars[i], t = this.track; for (let j = 0; j < this.cars.length; j++) { if (j === i || this.vehicles[j].ghost) continue; const o = this.cars[j]; if (Math.abs(t.deltaS(o.s, c.s)) < 6.2 && Math.abs(o.d - c.d) < 2.4) return true; } return false; }

  // ---------- treino e qualificação ----------
  /** Toda a gente dentro da sua garagem, de frente para a via. */
  #park() { this.cars.forEach((c, i) => { const j = this.stops[i], v = this.vehicles[i], s = this.track.wrap(j.rB); Object.assign(j, { on: true, r: j.rB, r0: PITLANE.from, d0: 0, v: 0, hold: true, stopped: true, still: 0, gar: 1, u: 0 }); c.pit = PIT.STOP; v.place({ s, d: this.pit.garage, speed: 0 }); v.floor = this.pit.floor; v.ghost = true; this.control.place(i, s, c.position); c.d = this.pit.garage; for (let k = 0; k < 60; k++) this.pit.step(H, c, v, j, []); }); }
  #open() {
    this.phase = 'race'; this.raceTime = 0; this.lights = -1; const t = this.track;
    if (this.session === 'treino') for (let i = 0; i < this.humans; i++) { this.stops[i].hold = false; this.cars[i].pitT = 2 + i * 1.6; }
    else { // volta lançada: um atrás do outro, à mesma velocidade no mesmo sítio, sem se poderem tocar
      let v2 = 58; const gap = this.humans > 1 ? 200 : 0; for (let x = 0; x < gap; x += 5) v2 += (accel(v2, NEUTRAL) * 5) / v2;
      for (let i = 0; i < this.humans; i++) { const last = i === this.humans - 1, s = t.wrap(last ? -430 : -430 + gap), c = this.cars[i], v = this.vehicles[i], d = t.at(t.raceD, s); this.stops[i].on = false; c.pit = PIT.NO; v.floor = null; v.place({ s, d, speed: last ? 58 : v2 }); this.control.place(i, s, c.position); c.d = d; v.ghost = true; }
      this.quali = new Quali(this); this.world.cars = []; // cada um tem a pista só para si: os pilotos automáticos não se desviam de quem não lhes pode tocar
    }
    this.#sense(); this.drivers.forEach((d) => d.sync()); this.emit({ type: 'go', session: this.session });
  }

  #onFinish(id) { const d = this.drivers[id]; d.cooldown = true; if (!this.meu[id]) { if (this.cars[id].isPlayer && this.humanDone < 0) this.humanDone = this.raceTime; return; } if (this.cars[id].isPlayer) { if (this.humanDone < 0) this.humanDone = this.raceTime; if (this.session === 'corrida' && !this.stops[id].on && this.cars[id].position === 1 && (!d.active || this.guided[id]) && !(this.cars[id].broken & ~BROKEN.WING)) this.festa = { i: id, t: 0, g: 0, lado: this.cars[id].d > 0 ? 1 : -1 }; if (!d.active) { d.active = true; d.sync(); } } }
  #checkOver() {
    let left = 0; if (this.humans) { for (let i = 0; i < this.humans; i++) if (!this.cars[i].finished && !this.saiu[i]) left++; } else for (const c of this.cars) if (!c.finished) left++;
    const espera = this.quali ? clamp(this.control.best.lap * 2.5 - this.humanDone, 60, 150) : 60; // s: na qualificação, quem fica com a primeira volta deixa tempo para o outro fazer a segunda
    if (!left || (this.humanDone >= 0 && this.raceTime - this.humanDone > espera)) { this.over = true; this.phase = 'finished'; this.quali?.passo(Infinity); this.emit({ type: 'raceOver' }); }
  }
}
