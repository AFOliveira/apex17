// Sistema de som do jogo. Web Audio puro, tudo gerado por código.
// Grafo: vozes dos carros + público + choques → corrida ─┐
//        eco ao ar livre (bancadas e pontes) ────────────┤
//        interface, música ──────────────────────────────┴→ compressor → limitador → volume → saída
import vozSrc from './dsp/voz.js?raw';
import { VozCore, LimiteCore, PARAMS, P } from './dsp/voz.js';
import { SOUNDS, crash, crowd, paddock, outdoorIR, rng } from './synth.js';
import synthSrc from './synth.js?raw';
import musicSrc from './music.js?raw';
import { renderMusic } from './music.js';
import { getTrack, SURFACE } from '../core/track.js';
import { getZones } from '../core/zones.js';
import { APARELHO } from '../core/aparelho.js';
import { vigia } from './ios.js';

const WORKLET = `
class VozProc extends AudioWorkletProcessor {
  static get parameterDescriptors() { return PARAMS.map(([name, defaultValue, minValue, maxValue]) => ({ name, defaultValue, minValue, maxValue, automationRate: 'k-rate' })); }
  constructor(o) { super(); this.c = new VozCore(sampleRate, o.processorOptions); this.vivo = true; this.port.onmessage = () => { this.vivo = false; }; }
  process(_, out, p) { const c = this.c, o = out[0]; for (let i = 0; i < PARAMS.length; i++) c.p[i] = p[PARAMS[i][0]][0]; c.process(o[0], o[1], o[0].length); return this.vivo; }
}
class LimiteProc extends AudioWorkletProcessor {
  constructor() { super(); this.c = new LimiteCore(sampleRate); this.vivo = true; this.port.onmessage = () => { this.vivo = false; }; }
  process(inp, out) { const i = inp[0], o = out[0]; this.c.process(i[0], i[1], o[0], o[1], o[0].length); return this.vivo; }
}
registerProcessor('apex-voz', VozProc); registerProcessor('apex-limite', LimiteProc);
`;

// Nomes aceites por ui(): os principais e sinónimos, para a interface poder pedir com naturalidade
const ALIAS = {
  hover: 'mover', move: 'mover', focus: 'mover', foco: 'mover', navegar: 'mover', nav: 'mover', tick: 'mover', tecla: 'mover', type: 'mover', key: 'mover',
  change: 'mudar', toggle: 'mudar', slider: 'mudar', alternar: 'mudar', opcao: 'mudar', option: 'mudar', swap: 'mudar', left: 'mudar', right: 'mudar', camera: 'mudar',
  select: 'escolher', confirm: 'escolher', confirmar: 'escolher', ok: 'escolher', click: 'escolher', clique: 'escolher', enter: 'escolher', next: 'escolher', avancar: 'escolher', selecionar: 'escolher', open: 'escolher', abrir: 'escolher',
  back: 'voltar', cancel: 'voltar', cancelar: 'voltar', escape: 'voltar', close: 'voltar', fechar: 'voltar', prev: 'voltar', recuar: 'voltar', error: 'erro', denied: 'erro', invalido: 'erro',
  start: 'iniciar', correr: 'iniciar', race: 'iniciar', corrida: 'iniciar', pause: 'pausa', resume: 'retomar', continuar: 'retomar', light: 'luz', beep: 'luz', lights: 'luz', go: 'partida', lightsOut: 'partida', apagar: 'partida',
  best: 'recorde', fastest: 'recorde', fastestLap: 'recorde', voltaRapida: 'recorde', purple: 'recorde', roxo: 'recorde', personal: 'pessoal', melhor: 'pessoal', green: 'pessoal', lap: 'pessoal', volta: 'pessoal',
  sector: 'setor', lastLap: 'ultima', ultimaVolta: 'ultima', bell: 'ultima', overtake: 'passar', ultrapassagem: 'passar', finish: 'meta', chegada: 'meta', win: 'meta', results: 'meta', resultados: 'meta', podio: 'meta', gear: 'caixa', drs: 'asa',
};
const FAST = ['mover', 'mudar', 'escolher', 'voltar', 'erro', 'pausa', 'retomar', 'luz', 'partida', 'setor', 'passar', 'caixa', 'asa', 'furo', 'pistola', 'bum', 'rolha', 'espuma'], SLOW = ['iniciar', 'recorde', 'pessoal', 'ultima', 'meta'], HEAVY = [0.15, 0.3, 0.6, 0.8, 1]; // rápidos: logo no arranque; lentos: no Worker
const UI_GAIN = { mover: 1.5, mudar: 1.5, escolher: 1.1, voltar: 1.5, erro: 1.4, pausa: 1.6, retomar: 1.6, luz: 1.15, partida: 0.8, recorde: 1.05, pessoal: 1.4, setor: 1.8, passar: 1.4, ultima: 1.4, meta: 0.95 };
const DUCK = { luz: 0.25, partida: 0.6, recorde: 1.2, pessoal: 0.6, ultima: 0.9, meta: 2 }; // s em que a corrida recua para se ouvir o sinal
// Gera um som pesado num Worker para não prender o jogo; sem Worker, faz no próprio fio
function background(src, call, local) {
  return new Promise((done) => { let w = null, url = ''; const end = (v) => { w?.terminate(); if (url) URL.revokeObjectURL(url); done(v); }; const here = () => end(local());
    try { url = URL.createObjectURL(new Blob([src, `\npostMessage(${call});`], { type: 'text/javascript' })); w = new Worker(url, { type: 'module' }); w.onmessage = (e) => end(e.data); w.onerror = (e) => { e.preventDefault?.(); here(); }; } catch { here(); } });
}
// Variação mínima (absoluta, relativa) que vale a pena mandar para a voz: abaixo disto não se ouve, e cada valor é um evento na fila do motor de som
const MIN = Object.fromEntries(PARAMS.map((q, i) => [i, [0, 0]])); for (const [k, a, r] of [['rpm', 2, 0], ['load', 0.01, 0], ['aspect', 0.015, 0], ['speed', 0.1, 0], ['slipF', 0.01, 0], ['slipR', 0.01, 0], ['brake', 0.01, 0], ['gl', 0.0004, 0.006], ['gr', 0.0004, 0.006], ['delay', 8e-6, 0], ['ddelay', 1.5e-4, 0], ['lp', 0, 0.01], ['refl', 0, 0.01]]) MIN[P[k]] = [a, r];
const MAXV = 5, C_SOM = 343, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), num = (x, d = 0) => (Number.isFinite(x) ? x : d);

// Um carro audível: nó do worklet ou, sem worklet, ScriptProcessor com o mesmo núcleo
class Voz {
  constructor(sys, full, seed) {
    this.sys = sys; this.full = full; this.car = -1; this.key = 0; this.gear = 0; this.up = 0; this.down = 0; this.lastShift = -1; this.offAt = 0; this.want = -1; this.lis = 0; this.last = new Float64Array(PARAMS.length).fill(NaN);
    if (sys.worklet) { this.node = new AudioWorkletNode(sys.ctx, 'apex-voz', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { full, seed } }); this.par = PARAMS.map((q) => this.node.parameters.get(q[0])); }
    else { this.core = new VozCore(sys.ctx.sampleRate, { full, seed }); this.node = sys.ctx.createScriptProcessor(1024, 0, 2); this.node.onaudioprocess = (e) => { const b = e.outputBuffer; this.core.process(b.getChannelData(0), b.getChannelData(1), b.length); }; }
    this.node.connect(sys.carBus); this.node.connect(sys.echoIn);
  }
  set(i, v) { const u = this.last[i], m = MIN[i]; if (v === u || !(v === v) || (v !== 0 && Math.abs(v - u) < m[0] + m[1] * Math.abs(u))) return; this.last[i] = v; if (this.par) this.par[i].value = v; else this.core.p[i] = v; }
  dispose() { this.node.disconnect(); if (this.par) this.node.port.postMessage(0); else this.node.onaudioprocess = null; }
}

export class AudioSystem {
  /** opts.context: contexto alternativo (exportação offline). opts.noWorklet: força a alternativa. */
  constructor(opts = {}) {
    this.opts = opts; this.ctx = null; this.ready = false; this.volume = 0.8; this.paused = false; this.racing = false; this.voices = []; this.players = []; this.buffers = {}; this.t = 0; this.last = 0; this._disposed = false;
    this.cheer = 0; this.phase = 'menu'; this._musicOn = false; this._L = [0, 1].map(() => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ok: false, rx: 1, ry: 0, rz: 0, stand: 0, pan: 0, pad: 0 })); this._tmp = { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } }; this._impact = new Map(); this._oneShots = 0; this._pre = this._prepare();
  }

  async init() {
    if (this._initing) return this._initing;
    return (this._initing = this._init());
  }
  async _init() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    const ctx = this.ctx = this.opts.context || new AC({ latencyHint: 'interactive' });
    this.offline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
    if (APARELHO.movel && !this.offline) this._larga = vigia(ctx, APARELHO); // já, e não no fim: o primeiro toque ainda está a decorrer
    this.worklet = false;
    if (ctx.audioWorklet && !this.opts.noWorklet) {
      const url = URL.createObjectURL(new Blob([vozSrc, WORKLET], { type: 'text/javascript' }));
      try { await ctx.audioWorklet.addModule(url); this.worklet = true; } catch (e) { console.warn('[som] sem AudioWorklet, uso a alternativa', e?.message); } finally { URL.revokeObjectURL(url); }
    }
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    // saída: compressor suave → limitador com antecipação → volume
    this.out = G(this._vol(this.volume), ctx.destination);
    if (this.worklet) { this.limiter = new AudioWorkletNode(ctx, 'apex-limite', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' }); this.limiter.connect(this.out); }
    else { const sh = this.limiter = ctx.createWaveShaper(), N = 2049, c = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1; c[i] = Math.abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.33 * Math.tanh((Math.abs(x) - 0.6) / 0.33)); } sh.curve = c; sh.connect(this.out); }
    const comp = this.comp = ctx.createDynamicsCompressor(); comp.threshold.value = -15; comp.knee.value = 14; comp.ratio.value = this.worklet ? 2.6 : 6; comp.attack.value = 0.006; comp.release.value = 0.18; comp.connect(this.limiter);
    this.mix = G(0.56, comp); // compensa o ganho automático do compressor
    this.duck = G(1, this.mix); this.race = G(0, this.duck); this.uiBus = G(2.4, this.mix); this.musicBus = G(0, this.mix);
    this.carBus = G(1, this.race); this.fxBus = G(1, this.race); this.ambBus = G(1, this.race);
    this.echoIn = G(0.06); this.conv = ctx.createConvolver(); this.conv.normalize = false; this.echoIn.connect(this.conv); this.conv.connect(G(1, this.race));
    this.fxBus.connect(this.echoIn);
    const buf = this._buf = (a, fs = ctx.sampleRate) => { const b = ctx.createBuffer(a.length, a[0].length, fs); a.forEach((c, i) => b.copyToChannel(c, i)); return b; };
    const { fast, F } = this._pre, [curtos, eco] = await fast; FAST.forEach((k, i) => { this.buffers[k] = buf(curtos[i], F); }); this.crashes = [];
    this.conv.buffer = buf(ctx.sampleRate === F ? eco : outdoorIR(ctx.sampleRate));
    this._emitters();
    if (!this.offline) this._hooks();
    this.ready = true;
    // ambientes e música: gerados a seguir, sem atrasar o arranque
    this.later = this._later(); if (this.offline) await this.later;
    if (this._pendingRace) { const [c, o] = this._pendingRace; this._pendingRace = null; this.startRace(c, o); }
    return this;
  }
  // Sons pesados: começam a ser gerados em Workers logo no construtor, para estarem prontos no primeiro gesto
  _prepare() {
    const A = 24000, F = 48000, slow = JSON.stringify(SLOW), heavy = JSON.stringify(HEAVY); return {
      fast: background(synthSrc, `(() => { const r = rng(42); return [${JSON.stringify(FAST)}.map((k) => SOUNDS[k](${F}, r)), outdoorIR(${F})]; })()`, () => { const r = rng(42); return [FAST.map((k) => SOUNDS[k](F, r)), outdoorIR(F)]; }),
      slow: background(synthSrc, `[${slow}.map((k, i) => SOUNDS[k](${F}, rng(50 + i))), ${heavy}.map((h, i) => crash(${F}, 11 + i * 7, h))]`, () => [SLOW.map((k, i) => SOUNDS[k](F, rng(50 + i))), HEAVY.map((h, i) => crash(F, 11 + i * 7, h))]),
      amb: Promise.all([background(synthSrc, `crowd(${A}, false)`, () => crowd(A, false)), background(synthSrc, `crowd(${A}, true)`, () => crowd(A, true)), background(synthSrc, `paddock(${A})`, () => paddock(A))]),
      mus: this.opts.noMusic ? null : background(musicSrc, `renderMusic(${F})`, () => renderMusic(F)), A, F };
  }
  async _later() {
    const { slow, amb, mus, A, F } = this._pre, ok = () => !this._disposed; this._pre = null;
    await Promise.all([slow.then(([a, b]) => { if (!ok()) return; SLOW.forEach((k, i) => { this.buffers[k] = this._buf(a[i], F); }); this.crashes = b.map((x) => this._buf(x, F)); }),
      amb.then((l) => { if (!ok()) return; ['publico', 'festa', 'paddock'].forEach((k, i) => { this.buffers[k] = this._buf(l[i], A); }); if (this.racing) this._startAmbience(); }),
      mus?.then((m) => { if (!ok()) return; this.buffers.musica = this._buf(m, F); if (this._musicOn) this._startMusic(); })]).catch((e) => console.warn('[som] ambientes indisponíveis', e?.message));
  }

  _vol(v) { return v * v; }
  _ramp(param, v, tau) { const t = this.ctx.currentTime; param.cancelScheduledValues(t); param.setTargetAtTime(v, t, tau); }

  _hooks() {
    this._gesture = () => this.resume(); for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, this._gesture, { passive: true });
    this._vis = () => this._gate(); document.addEventListener('visibilitychange', this._vis);
    // se o jogo deixar de atualizar (separador escondido, carregamento), a corrida cala-se em vez de ficar presa numa nota
    this._dog = setInterval(() => { if (this.racing) this._gate(); }, 200);
  }
  _gate() { if (!this.ready) return; const hidden = !this.offline && (document.hidden || performance.now() - this.last > 350); const v = this.racing && !this.paused && !hidden ? 1 : 0; if (v !== this._gateV) { this._gateV = v; this._ramp(this.race.gain, v, v ? 0.06 : 0.035); } if (!this.offline) { const h = document.hidden ? 0 : 1; if (h !== this._hid) { this._hid = h; this._ramp(this.out.gain, h * this._vol(this.volume), 0.08); } } }

  resume() { if (!this.ctx || this.offline || this._disposed) return Promise.resolve(); return this.ctx.state === 'suspended' || this.ctx.state === 'interrupted' ? this.ctx.resume().catch(() => {}) : Promise.resolve(); }
  setVolume(v) { this.volume = clamp(num(v, 0.8), 0, 1); if (this.out) this._ramp(this.out.gain, this._vol(this.volume), 0.03); }
  setPaused(b) { this.paused = !!b; for (const v of this.voices) if (v.car >= 0 && v.want < 0) v.set(P.on, b ? 0 : 1); this._gate(); } // em pausa as vozes param de ser calculadas

  // ───────── corrida ─────────
  startRace(cars, { players } = {}) {
    if (!this.ready) { this._pendingRace = [cars, { players }]; return; }
    this._clearVoices(); this.menuMusic(false); this.phase = 'grid'; this.cheer = 0.25; this.paused = false; this._impact.clear();
    this.players = Array.isArray(players) ? players.map((p) => (typeof p === 'object' ? num(p.id ?? p.carId, 0) : p)) : cars.filter((c) => c.isPlayer).map((c) => c.id); if (Number.isFinite(players)) this.players = this.players.slice(0, players);
    const total = this.worklet ? MAXV : 3; for (let i = 0; i < Math.max(total, this.players.length); i++) this.voices.push(new Voz(this, i < this.players.length || i === 0, i + 1));
    this.players.forEach((id, i) => { this.voices[i].fixed = true; this._assign(this.voices[i], cars[id]); });
    this._L.forEach((l) => { l.ok = false; }); this._pf = 0; this._pi = {}; this.racing = true; this.last = this._now(); this._gate(); if (this.buffers.paddock) this._startAmbience();
  }
  stopRace() {
    this._pendingRace = null; if (!this.racing) return; this.racing = false; this._gate(); this.phase = 'menu'; const vs = this.voices, amb = this.amb; this.voices = []; this.amb = null;
    for (const v of vs) v.set(P.on, 0); const kill = () => { vs.forEach((v) => v.dispose()); amb?.stop(); }; if (this.offline) kill(); else setTimeout(kill, 260);
  }
  _clearVoices() { this.voices.forEach((v) => v.dispose()); this.voices = []; this.amb?.stop(); this.amb = null; }
  _now() { return typeof performance !== 'undefined' ? performance.now() : 0; }

  _startAmbience() {
    if (this.amb) return; const ctx = this.ctx, ch = {}; const nodes = [];
    for (const [k, b] of [['crowd', 'publico'], ['cheer', 'festa'], ['pad', 'paddock']]) { const s = ctx.createBufferSource(); s.buffer = this.buffers[b]; s.loop = true; const g = ctx.createGain(); g.gain.value = 0; const p = ctx.createStereoPanner(); s.connect(g); g.connect(p); p.connect(this.ambBus); if (k !== 'pad') p.connect(this.echoIn); s.start(0, k === 'cheer' ? 2 : 0); ch[k] = { g: g.gain, p: p.pan }; nodes.push(s, g, p); }
    this.amb = { ch, stop() { nodes.forEach((n) => { try { n.stop?.(); } catch { /* já parado */ } n.disconnect(); }); } };
  }
  // Pontos sonoros das bancadas e pontes, tirados do plano do circuito
  /** O circuito mudou: refaz os pontos sonoros. */
  novaPista() { if (this.ready) this._emitters(); }
  _emitters() {
    this.stands = []; this.bridges = []; this.pits = []; try {
      const track = this.track = getTrack(), z = getZones(track), v = this._tmp;
      const put = (list, s, d, w) => { const q = track.toWorld(track.wrap(s), d, v) || v; list.push({ x: q.x, y: q.y, z: q.z, w }); };
      for (const q of z) if (q.kind === 'grandstand') { const n = Math.max(1, Math.round(q.len / 55)); for (let i = 0; i < n; i++) put(this.stands, q.s0 + (i + 0.5) * q.len / n, q.side * (q.d0 + 6), Math.min(1, q.rows / 20)); } else if (q.kind === 'pit') for (let i = 0; i < 6; i++) put(this.pits, q.s0 + (i + 0.5) * q.len / 6, q.side * (q.d0 + 10), 1);
      for (const b of z.spans || []) put(this.bridges, b.s, 0, b.kind === 'footbridge' ? 1 : 0.6);
    } catch (e) { console.warn('[som] sem plano do circuito', e?.message); }
  }

  _assign(v, car) { v.car = car.id; v.key++; v.gear = car.gear; v.lis = 0; v.set(P.key, v.key); v.set(P.team, num(car.teamIndex)); v.set(P.rpm, num(car.rpm, 4500)); v.set(P.up, v.up); v.set(P.down, v.down); v.set(P.on, 1); v.lastShift = -1; }

  update(dt, cars, listeners) {
    if (!this.ready || !this.racing || this.paused) return;
    this.last = this._now(); this._gate(); if (!cars?.length || !listeners?.length) return; if (this.phase === 'grid' && cars.some((c) => c.speed > 18)) this.phase = 'race'; dt = clamp(num(dt, 1 / 60), 0.001, 0.1); this.t += dt;
    const nl = Math.min(2, listeners.length);
    for (let k = 0; k < nl; k++) this._listener(this._L[k], listeners[k], dt, k);
    if ((this._pf = (this._pf | 0) + 1) % 5 === 1) this._pick(cars, nl);
    for (const v of this.voices) if (v.car >= 0 && cars[v.car]) this._voice(v, cars[v.car], listeners, nl, dt, cars);
    this._ambience(nl, dt); this._impacts(cars, listeners, nl);
  }

  _listener(l, src, dt, k) {
    const p = src.position, f = src.forward, u = src.up; if (!p) return;
    if (l.ok) { const ax = (p.x - l.x) / dt, ay = (p.y - l.y) / dt, az = (p.z - l.z) / dt; if (ax * ax + ay * ay + az * az > 160 * 160) l.cut = true; else { const c = 1 - Math.exp(-dt / 0.05); l.vx += (ax - l.vx) * c; l.vy += (ay - l.vy) * c; l.vz += (az - l.vz) * c; } } else { l.vx = l.vy = l.vz = 0; l.ok = true; l.cut = true; }
    if (l.cut) { l.vx = l.vy = l.vz = 0; l.cut = false; l.stand = -1; }
    l.x = p.x; l.y = p.y; l.z = p.z; const fx = f?.x ?? 0, fy = f?.y ?? 0, fz = f?.z ?? -1, ux = u?.x ?? 0, uy = u?.y ?? 1, uz = u?.z ?? 0; let rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux; const m = Math.hypot(rx, ry, rz) || 1; l.rx = rx / m; l.ry = ry / m; l.rz = rz / m; l.k = k;
  }

  // Escolhe os adversários mais audíveis. A troca só acontece com a voz já em silêncio.
  _pick(cars, nl) {
    const sc = (this._sc ||= []); sc.length = 0; const L = this._L;
    for (const c of cars) { if (!c || c.retired || (this.players.includes(c.id) && this.voices.some((v) => v.fixed && v.car === c.id))) continue; let best = 1e9; for (let k = 0; k < nl; k++) best = Math.min(best, Math.hypot(c.pos.x - L[k].x, c.pos.y - L[k].y, c.pos.z - L[k].z)); const held = this.voices.some((v) => v.car === c.id && !v.fixed && v.want < 0); sc.push({ c, d: held ? best * 0.8 - 4 : best }); }
    sc.sort((a, b) => a.d - b.d); const free = this.voices.filter((v) => !v.fixed), top = sc.slice(0, free.length).filter((q) => q.d < 420), t = this.t;
    for (const v of free) { if (v.car >= 0 && !top.some((q) => q.c.id === v.car)) { if (v.want < 0) { v.want = 1; v.offAt = t; v.set(P.on, 0); } else if (t - v.offAt > 0.22) { v.car = -1; v.want = -1; } } else if (v.want >= 0) { v.want = -1; v.set(P.on, 1); } }
    for (const q of top) if (!free.some((v) => v.car === q.c.id)) { const v = free.find((x) => x.car < 0); if (v) this._assign(v, q.c); }
  }

  _voice(v, c, lis, nl, dt, cars) {
    const L = this._L; let bp = 0, bk = 0, sum = 0, pan = 0, own = -1;
    for (let k = 0; k < nl; k++) { const l = L[k], dx = c.pos.x - l.x, dy = c.pos.y + 0.5 - l.y, dz = c.pos.z - l.z, d = Math.hypot(dx, dy, dz) || 0.01, mine = lis[k].carId === c.id; let g = Math.pow(19 / (19 + d), 1.3); if (mine && d < 30) { g = lis[k].interior ? 0.92 : g * 1.22; own = k; } else if (lis[k].interior) g *= 0.72; else if (!(lis[k].carId >= 0)) g *= 1.55;
      const pw = g * g, side = (dx * l.rx + dy * l.ry + dz * l.rz) / Math.max(d, 4), q = nl > 1 ? (k ? 0.5 : -0.5) + (mine ? 0 : side * 0.45) : mine ? side * 0.3 : side * 0.82; pan += q * pw; sum += pw; l._g = g; l._d = d; if (g > bp) { bp = g; bk = k; } }
    if (v.lis !== bk && v.lis < nl && L[v.lis]._g * 1.25 > bp) bk = v.lis; v.lis = bk; pan = clamp(pan / (sum || 1), -1, 1);
    const l = L[bk], d = l._d, inside = own >= 0 && !!lis[own].interior, vx = c.vel.x - l.vx, vy = c.vel.y - l.vy, vz = c.vel.z - l.vz, dx = c.pos.x - l.x, dy = c.pos.y + 0.5 - l.y, dz = c.pos.z - l.z, vr = (dx * vx + dy * vy + dz * vz) / d;
    // direção: atrás do carro ouve-se mais escape e mais agudo; à frente, mais surdo
    const h = num(c.heading), fw = -(dx * Math.sin(h) + dz * Math.cos(h)) / d, rear = -fw; // rear > 0: ouvinte atrás do carro
    const amp = bp * (nl > 1 ? 0.80 : 0.92) * (inside ? 1 : 1 + 0.22 * rear), th = (pan + 1) * Math.PI / 4;
    v.set(P.gl, amp * Math.cos(th) * 1.414); v.set(P.gr, amp * Math.sin(th) * 1.414); v.set(P.inside, inside ? 1 : 0); v.set(P.aspect, clamp(rear, -1, 1));
    v.set(P.delay, inside ? 0 : Math.min(1.28, d / C_SOM)); v.set(P.ddelay, inside ? 0 : clamp(vr / C_SOM, -0.45, 0.45)); v.set(P.lp, clamp(19000 * Math.exp(-d / 210) * (1 + 0.18 * rear), 900, 19500)); v.set(P.refl, inside || d < 5 ? 0 : clamp(2 * 0.45 * Math.max(0.6, l.y - c.pos.y) / d / C_SOM, 0.00004, 0.006));
    // motor
    const spd = Math.abs(num(c.speed)), sh = num(c.shifting);
    if (c.gear !== v.gear) { if (this.t - v.lastShift > 0.09 && c.gear > 0 && v.gear > 0) { if (c.gear > v.gear) v.set(P.up, ++v.up); else v.set(P.down, ++v.down); v.lastShift = this.t; } v.gear = c.gear; }
    const drag = sh > 0.02 ? 0.35 : 1; v.set(P.rpm, clamp(num(c.rpm, 4500), 3200, 13500)); v.set(P.load, clamp(num(c.throttle) * drag * (1 - 0.8 * num(c.brake)), 0, 1)); v.set(P.boost, c.boosting ? 1 : 0); v.set(P.speed, spd);
    // pneus e pisos
    const w = c.wheels; if (!w) return; let kerb = 0, grass = 0, gravel = 0, lock = 0; for (let i = 0; i < 4; i++) { const q = w[i]; if (q.contact === false) continue; const s = q.surface; if (s === SURFACE.KERB) kerb += 0.45; else if (s === SURFACE.GRASS) grass += 0.32; else if (s === SURFACE.GRAVEL) gravel += 0.32; if (q.slipLong < -0.5) lock = Math.max(lock, Math.min(1, -q.slipLong)); }
    const loose = clamp(1 - (grass + gravel), 0, 1); v.set(P.slipF, Math.max(num(w[0].slip), num(w[1].slip)) * loose); v.set(P.slipR, Math.max(num(w[2].slip), num(w[3].slip)) * loose); v.set(P.lock, lock);
    if (v.full) { v.set(P.kerb, Math.min(1, kerb)); v.set(P.grass, Math.min(1, grass)); v.set(P.gravel, Math.min(1, gravel)); v.set(P.scrape, clamp(num(c.scrape), 0, 1)); v.set(P.bottom, clamp(num(c.bottoming), 0, 1)); v.set(P.brake, clamp(num(c.brake), 0, 1)); }
  }

  _near(list, l, R) { let s = 0, p = 0; for (const e of list) { const dx = e.x - l.x, dy = e.y - l.y, dz = e.z - l.z, d2 = dx * dx + dy * dy + dz * dz, g = e.w / (1 + d2 / (R * R)); s += g; p += g * (dx * l.rx + dz * l.rz) / Math.sqrt(d2 + 25); } this._p = s > 0 ? p / s : 0; return s; }
  _ambience(nl, dt) {
    const c = 1 - Math.exp(-dt / 0.15); let st = 0, pn = 0, pd = 0, br = 0;
    for (let k = 0; k < nl; k++) { const l = this._L[k]; if (((this._fr = (this._fr | 0) + 1) % 4 < nl) || l.stand < 0) { const s = Math.min(1.2, this._near(this.stands, l, 42)); l.pan = this._p; l.stand = l.stand < 0 ? s : l.stand + (s - l.stand) * Math.min(1, c * 2.5); l.pad = Math.min(1, this._near(this.pits, l, 40)); }
      if (l.stand > st) { st = l.stand; pn = l.pan * 0.6 + (nl > 1 ? (k ? 0.3 : -0.3) : 0); } pd = Math.max(pd, l.pad); let b = 0; for (const e of this.bridges) { const d2 = (e.x - l.x) ** 2 + (e.z - l.z) ** 2; if (d2 < 900) b = Math.max(b, e.w * (1 - Math.sqrt(d2) / 30)); } br = Math.max(br, b); }
    this.cheer *= Math.exp(-dt / 3.2); const grid = this.phase === 'grid', set = (p, v, t) => p.setTargetAtTime(v, this.ctx.currentTime, t);
    if ((this._af = (this._af | 0) + 1) % 3) return; set(this.echoIn.gain, 0.06 + 0.22 * Math.min(1, st) + 0.42 * br, br > 0.1 ? 0.03 : 0.12);
    if (!this.amb) return; const a = this.amb.ch, ex = Math.min(1, this.cheer); set(a.crowd.g, st * (grid ? 0.34 : 0.07) + 0.004, 0.2); set(a.cheer.g, (0.08 + st) * ex * 0.5, ex > this._ex ? 0.12 : 0.4); this._ex = ex; set(a.pad.g, pd * (grid ? 0.55 : 0.12), 0.4); set(a.crowd.p, clamp(pn, -1, 1), 0.2); set(a.cheer.p, clamp(pn * 0.7, -1, 1), 0.2); set(a.pad.p, clamp(-pn * 0.8, -1, 1), 0.2);
  }

  /** Som posicionado no mundo, misturado para os dois ouvintes sem duplicar volume. */
  _at(buffer, x, y, z, gain, rate = 1) {
    if (!buffer || this._oneShots > 10) return; let sum = 0, pan = 0, best = 0; const nl = this._nl || 1; for (let k = 0; k < nl; k++) { const l = this._L[k]; if (!l.ok) continue; const dx = x - l.x, dy = y - l.y, dz = z - l.z, d = Math.hypot(dx, dy, dz), g = Math.pow(16 / (16 + d), 1.4), q = (dx * l.rx + dy * l.ry + dz * l.rz) / Math.max(d, 4); pan += g * g * (nl > 1 ? (k ? 0.45 : -0.45) + q * 0.4 : q * 0.7); sum += g * g; best = Math.max(best, g); }
    const v = gain * best; if (v < 0.004) return; this._shot(buffer, v, sum ? pan / sum : 0, rate, this.fxBus);
  }
  _shot(buffer, gain, pan, rate, bus, when = 0) {
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = clamp(pan, -1, 1); s.connect(g); g.connect(p); p.connect(bus); this._oneShots++; s.onended = () => { this._oneShots--; s.disconnect(); g.disconnect(); p.disconnect(); }; s.start(when ? ctx.currentTime + when : 0); return s;
  }
  _hit(id, x, y, z, k) { const t = this.t, a = this._impact.get(id); if (a && t - a.t < 0.13 && k < a.k * 1.5) return; this._impact.set(id, { t, k }); k = clamp(k, 0, 1); if (k < 0.03) return; this._at(this.crashes[Math.min(4, (k * 5) | 0)], x, y, z, 0.35 + 0.85 * Math.pow(k, 0.7), 0.9 + 0.2 * ((this.t * 7.13) % 1)); }
  _impacts(cars, lis, nl) { this._nl = nl; for (const c of cars) { const a = num(c.impact), b = c.id in (this._pi ||= {}) ? this._pi[c.id] : 0; if (a > b + 0.12) this._hit(c.id, c.pos.x, c.pos.y, c.pos.z, a); this._pi[c.id] = a; } }

  event(ev) {
    if (!this.ready || !ev) return; const mine = this.players.indexOf(ev.car), pl = mine >= 0, pan = this.players.length > 1 && pl ? (mine ? 0.5 : -0.5) : 0, near = Math.min(1, Math.max(this._L[0].stand, this._L[1].stand, 0));
    switch (ev.type) {
      case 'light': this.ui('luz'); break;
      case 'go': this.ui('partida'); this.phase = 'race'; this.cheer = 1.25; break;
      case 'lap': if (pl && ev.lap > 0 && ev.time > 0) { if (ev.best) this._ui('recorde', 1, pan); else if (ev.personal) this._ui('pessoal', 1, pan); } if (pl) this.cheer = Math.max(this.cheer, 0.7); break;
      case 'sector': if (pl && (ev.color === 'purple' || ev.color === 'roxo' || ev.color === 'green' || ev.color === 'verde')) this._ui('setor', 1, pan, /purple|roxo/.test(ev.color) ? 1.19 : 1); break;
      case 'overtake': if (pl) this._ui('passar', 0.8, pan); this.cheer = Math.max(this.cheer, (pl ? 0.9 : 0.5) * (0.35 + near)); break;
      case 'lastLap': if (pl) this._ui('ultima', 1, pan); break;
      case 'finish': if (pl) this._ui('meta', num(ev.position, 9) <= 3 ? 1.1 : 0.85, pan * 0.6); this.cheer = Math.max(this.cheer, pl ? 1.3 : ev.position === 1 ? 1.1 : 0.6); break;
      case 'raceOver': this.cheer = 1.2; break;
      case 'safetyCar': this._ui(ev.phase === 'green' ? 'partida' : 'ultima', 0.9, 0); if (ev.phase === 'green') this.cheer = Math.max(this.cheer, 0.9); break;
      case 'redFlag': if (ev.phase === 'out') { this._ui('ultima', 1, 0); this._ui('luz', 1, 0); } break;
      case 'collision': this._hit(ev.a, ev.x, ev.y, ev.z, num(ev.intensity, 0.3)); this._impact.set(ev.b, { t: this.t, k: num(ev.intensity, 0.3) }); if (ev.intensity > 0.5) this.cheer = Math.max(this.cheer, 0.55); break;
      case 'wall': this._hit(ev.car, ev.x, ev.y, ev.z, num(ev.intensity, 0.3)); break;
      case 'puncture': this._at(this.buffers.furo, ev.x, ev.y, ev.z, 1.1); break;
      case 'wing': this._hit(ev.car, ev.x, ev.y, ev.z, 0.7); break;
      case 'wreck': this._at(this.buffers.bum, ev.x, ev.y, ev.z, 1.35); this._at(this.crashes[4], ev.x, ev.y, ev.z, 1.1); this.cheer = Math.max(this.cheer, 1); break;
      case 'pitStop': if (pl) { this._shot(this.buffers.pistola, 0.6, pan, 1, this.fxBus); this._shot(this.buffers.pistola, 0.55, pan, 1.07, this.fxBus, Math.max(0.6, num(ev.time, 2.6) - 1.1)); } break;
      case 'pitGo': if (pl) this._ui('partida', 0.6, pan, 1.2); break;
      case 'pitAsk': if (pl) this._ui(ev.on ? 'escolher' : 'voltar', 0.8, pan); break;
      case 'drs': if (pl) this._shot(this.buffers.asa, 0.35, pan, ev.open ? 1 : 0.86, this.fxBus); break;
      default:
    }
  }

  /** Momentos do pódio: 'entrada', 'trofeus', 'confetes', 'rolha', 'champanhe'. */
  podio(n) {
    if (n === 'saida') { this.stopRace(); if (this.ready && this.buffers.festa) this._shot(this.buffers.festa, 0.35, 0, 1, this.fxBus); } else if (n === 'entrada') { this.stopRace(); this._ui('iniciar', 0.8); } else if (n === 'trofeus') this._ui('recorde', 1.2); else if (n === 'rolha') this._ui('rolha', 1.3); else if (n === 'champanhe') this._ui('espuma', 1.1);
    if ((n === 'entrada' || n === 'rolha') && this.ready && this.buffers.festa) this._shot(this.buffers.festa, n === 'rolha' ? 0.5 : 0.35, 0, 1, this.fxBus);
  }
  ui(nome) { this._ui(nome); }
  _ui(nome, k = 1, pan = 0, rate = 1) { if (!this.ready) return; const id = SOUNDS[nome] ? nome : ALIAS[nome] || 'mover'; if (!this.buffers[id]) return; const t = this._now(); if (!this.offline && this._lastUi === id && t - this._lastUiT < 28) return; this._lastUi = id; this._lastUiT = t; this.resume(); this._shot(this.buffers[id], k * (UI_GAIN[id] || 1), pan, rate, this.uiBus);
    if (this.racing && DUCK[id]) { const g = this.duck.gain, n = this.ctx.currentTime; g.cancelScheduledValues(n); g.setTargetAtTime(0.58, n, 0.025); g.setTargetAtTime(1, n + DUCK[id], 0.3); } }

  menuMusic(on) {
    this._musicOn = !!on; if (!this.ready) return; if (on) { if (this.buffers.musica) this._startMusic(); return; }
    const m = this._music; if (!m) return; this._music = null; this._ramp(this.musicBus.gain, 0, 0.35); m.stop(this.ctx.currentTime + 2.2); m.onended = () => m.disconnect();
  }
  _startMusic() { if (this._music) { this._ramp(this.musicBus.gain, 0.8, 0.5); return; } const s = this._music = this.ctx.createBufferSource(); s.buffer = this.buffers.musica; s.loop = true; s.connect(this.musicBus); s.start(); this._ramp(this.musicBus.gain, 0.8, 0.6); }

  dispose() {
    if (this._disposed) return; this._disposed = true; this.racing = false; this._larga?.(); clearInterval(this._dog); if (this._gesture) for (const e of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(e, this._gesture); if (this._vis) document.removeEventListener('visibilitychange', this._vis);
    this._clearVoices(); try { this._music?.stop(); } catch { /* já parada */ } if (this.worklet) this.limiter?.port.postMessage(0); this.ready = false; if (this.ctx && !this.offline && this.ctx.state !== 'closed') return this.ctx.close().catch(() => {});
  }
}
