// HUD de uma vista: posição e torre (em cima à esquerda), tempos (em cima à direita), mapa (em baixo à esquerda), condução (em baixo à direita).
import { Vector3 } from 'three';
import { TEAMS, KEYS } from '../core/config.js';
import { FLAG } from '../sim/bandeiras.js';
import { BROKEN, PIT } from '../core/carState.js';
import { h, svg, setText, setClass, setVar, fmtTime, fmtSector, fmtGap, ord, clamp, codeOf, key } from './util.js';
import { Tacho } from './tacho.js';
import { Minimap, PLAYER_COLORS } from './minimap.js';
import { Luta } from './quali.js';
import { diz } from '../core/lingua.js';

const TAGS = 4, V = new Vector3();
const BANDEIRA = { [FLAG.GREEN]: ['verde', diz('Livre')], [FLAG.BLUE]: ['azul', diz('Desvia-te')], [FLAG.YELLOW]: ['amarela', diz('Cuidado')], [FLAG.VSC]: ['vsc', diz('Devagar')], [FLAG.CHEQUERED]: ['xadrez', diz('Meta')], [FLAG.SC]: ['sc', diz('Não passes')], [FLAG.RED]: ['vermelha', diz('Pára')] };
export const ROW = 27; // altura de uma linha da torre, em unidades da vista
export const teamBar = (t) => `linear-gradient(90deg, ${TEAMS[t].primary} 62%, ${TEAMS[t].secondary} 62%)`;

export class ViewHUD {
  constructor(view, sim, { track, laps, layer, records }) {
    Object.assign(this, { view, track, laps, records }); this.time = 0; this.slow = this.mid = 0; this.queue = []; this.flashEnd = 0; this.prev = null; this.started = 0;
    const p = view.playerIndex ?? 0, K = KEYS[p] || KEYS[0], car = sim.cars[view.carId]; this.p = p; this.id = view.carId; this.K = K; this.nivel = sim.helps?.[p] || 'nao';
    this.monta(sim, car, p, K); const { el } = this;
    if (sim.session === 'quali') { this.luta = new Luta(this, sim, ROW); this.table = (s, c) => this.luta.passo(s, c); this.watch = () => {}; } // na qualificação, a torre e as mensagens são outras
    layer.append(this.root); this.tacho = this.contaRotacoes(el); this.map = new Minimap(el.mapa, track); this.layout(); this.update(0, sim, true);
  }
  // o painel do telemóvel (hudMovel.js) muda só isto e o desenho
  get maxTags() { return TAGS; } get tagCima() { return 0.95; } get tagBaixo() { return -0.6; }
  tapada() { return false; } // uma etiqueta neste ponto ficava por baixo de alguma coisa?
  contaRotacoes(el) { return new Tacho(el.tacho); }
  chamaBoxes() { return key(this.K.pit, 'mini-t'); }
  pedeBoxes() { return [diz('Carrega '), this.chamaBoxes(), diz(' para ir às boxes')]; }
  /** Desenha a vista: cria this.root, this.el, this.rows, this.sec, this.pneus, this.lamps e this.tags. */
  monta(sim, car, p, K) {
    const { laps } = this;
    const seta = (g) => svg('svg', { viewBox: '0 0 40 40', style: `transform:rotate(${g}deg)` }, svg('path', { d: 'M20 3 37 23H27V37H13V23H3Z', fill: 'currentColor' }));
    const el = (this.el = {}); this.tags = Array.from({ length: this.maxTags }, () => { const t = { id: -1, on: false }; t.root = h('div', { class: 'etiqueta' }, h('i'), (t.pos = h('span')), (t.name = h('b'))); return t; });
    const line = (id, label) => h('div', { class: 'linha' }, h('span', {}, label), (el[id] = h('b', {}, '-:--.---')));
    const gap = (id, label) => h('div', { class: 'dif ' + id }, svg('svg', { viewBox: '0 0 10 10' }, svg('path', { d: id === 'frente' ? 'M5 1 9.5 8.5H.5Z' : 'M5 9 .5 1.5H9.5Z' })), h('span', {}, label), (el[id + 'Cor'] = h('i')), (el[id + 'Nome'] = h('em')), (el[id] = h('b')));
    this.root = h('div', { class: 'vista', 'data-p': p, style: { '--cj': PLAYER_COLORS[p] || '#fff' } },
      this.tags.map((t) => t.root), h('div', { class: 'canto-te' },
        h('div', { class: 'lugar' }, h('div', { class: 'pos' }, (el.pos = h('b', {}, '-')), h('span', {}, `/${sim.cars.length}`)), h('div', { class: 'volta' }, (el.nome = h('span', {}, car.name || '')), (el.pen = h('em', { class: 'pen' })), sim.timed ? h('div', { class: 'sessao' }, (el.volta = h('b', {}, '')), sim.session === 'treino' ? diz('Treino livre') : diz('Qualificação')) : h('div', {}, diz('Volta '), (el.volta = h('b', {}, '1')), h('span', {}, `/${laps}`)))),
        (el.torre = h('div', { class: 'torre', style: { '--n': sim.cars.length } }, h('ol', {}, sim.cars.map((_, i) => h('li', {}, String(i + 1)))), (this.rows = sim.cars.map((c) => this.row(c))).map((r) => r.root)))),
      h('div', { class: 'canto-td' },
        h('div', { class: 'tempos' }, (el.atual = h('div', { class: 'atual' }, '0:00.000')), h('div', { class: 'setores' }, (this.sec = [0, 1, 2].map(() => h('div', { class: 'setor' }, h('i'), h('span'))))), line('ultima', diz('Última')), line('melhor', diz('Melhor'))),
        (el.difs = h('div', { class: 'difs' }, gap('frente', diz('À frente')), gap('tras', diz('Atrás'))))),
      (el.mapa = h('canvas', { class: 'mini' })),
      h('div', { class: 'conducao' },
        (el.saude = h('div', { class: 'saude' }, h('div', { class: 'pneus' }, (this.pneus = [0, 1, 2, 3].map(() => h('i')))), (el.bx = h('div', { class: 'bx' }, key(K.pit, 'mini-t'), (el.bxT = h('span', {}, diz('Boxes'))))))),
        (el.asp = h('div', { class: 'aspiracao' }, h('i'), h('i'), h('i'), h('span', {}, diz('Aspiração')))),
        h('div', { class: 'painel' }, (el.tacho = h('canvas')), (el.vel = h('div', { class: 'vel' }, '0')), h('div', { class: 'kmh' }, 'km/h'), (el.mud = h('div', { class: 'mud' }, '1'))),
        h('div', { class: 'energia' }, (el.drs = h('div', { class: 'drs' }, 'DRS')), (el.boost = h('div', { class: 'boost' }, h('span', {}, 'Boost'), h('div', { class: 'barra' }, (el.bat = h('i'))), key(K.boost, 'mini-t'))))),
      (el.luzes = h('div', { class: 'luzes' }, (this.lamps = [0, 1, 2, 3, 4].map(() => h('div', { class: 'poste' }, h('i'), h('i')))))),
      (el.partida = h('div', { class: 'partida' }, diz('Partida!'))), (el.oficina = h('div', { class: 'oficina' }, (el.ofT = h('b')), (el.ofS = h('span')))),
      (el.band = h('div', { class: 'bandeira' }, (el.bandN = h('i')), (el.bandT = h('b')))),
      (el.flash = h('div', { class: 'flash' }, (el.flashIco = h('i')), (el.flashTxt = h('b')), (el.flashSub = h('span')))),
      (el.aviso = h('div', { class: 'contrario' }, svg('svg', { viewBox: '0 0 48 48' }, svg('path', { d: 'M12 42V20a11 11 0 0 1 22 0v9', fill: 'none', stroke: 'currentColor', 'stroke-width': 7 }), svg('path', { d: 'M21 27h26L34 43Z', fill: 'currentColor' })), h('div', {}, h('b', {}, diz('Sentido contrário')), h('span', {}, diz('Dá a volta. '), key(K.reset, 'mini-t'), diz(' põe-te na pista'))))),
      this.nivel === 'linha' ? (el.dica = h('div', { class: 'dica' }, (el.dE = h('div', { class: 'vira' }, seta(-90), key(K.left))), (el.dP = h('div', { class: 'pedal' }, (el.dI = h('i', {}, seta(0))), (el.dT = h('b', {}, diz('Acelera'))), (el.dK = h('span', {}, key(K.up))))), (el.dD = h('div', { class: 'vira' }, key(K.right), seta(90))))) : null,
      this.nivel === 'w' ? (el.so = h('div', { class: 'so-w' }, key(K.up), h('b', {}, diz('Carrega para andar!')))) : null,
      (el.ajuda = this.nivel === 'w' ? h('div', { class: 'ajuda off' }) : this.help(K)));
  }
  row(c) { const o = { car: c }; o.root = h('div', { class: `fila ${c.id === this.id ? 'eu' : ''} ${c.isPlayer && c.id !== this.id ? 'rival' : ''}`, style: { '--eq': teamBar(c.teamIndex), '--cr': PLAYER_COLORS[c.playerIndex] || '#fff' } }, h('i'), h('b', {}, codeOf(c)), (o.gap = h('span'))); return o; }
  help(K) {
    const k = (code, txt, cls) => h('div', { class: 'aj ' + cls }, key(code), h('span', {}, txt));
    return h('div', { class: 'ajuda' }, h('div', { class: 'cruz' }, k(K.up, diz('Acelerar'), 'c'), k(K.left, '', 'e'), k(K.down, diz('Travar'), 'b'), k(K.right, '', 'd')), h('div', { class: 'outras' }, k(K.boost, 'Boost', 'l'), k(K.camera, diz('Câmara'), 'l'), k(K.pit, diz('Ir às boxes'), 'l'), k(K.look, diz('Olhar para trás'), 'l'), k(K.reset, diz('Voltar à pista'), 'l')));
  }
  layout() {
    const r = this.view.rect || { x: 0, y: 0, w: 1, h: 1 }, W = innerWidth * r.w, H = innerHeight * r.h, s = this.root.style;
    s.left = r.x * 100 + '%'; s.top = r.y * 100 + '%'; s.width = r.w * 100 + '%'; s.height = r.h * 100 + '%';
    this.w = W; this.h = H; const u = (this.u = Math.min(W / 1130, H / 668, innerHeight / 960)); s.setProperty('--u', u + 'px'); this.root.classList.toggle('alta', W / H < 1.15); this.root.classList.toggle('larga', W / H > 2.4);
    this.tacho.resize(u); this.map.resize(u);
  }

  // ---------- mensagens ----------
  flash(text, type = 'info', sub = '', dur = 0) {
    if (type === 'camera') { this.queue = this.queue.filter((q) => q.type !== 'camera'); if (this.cur?.type === 'camera') this.flashEnd = 0; }
    if (this.cur?.text === text || this.queue.some((q) => q.text === text)) return;
    if (/^(meta|lugar|ganha|perde)/.test(type)) { this.queue.length = 0; this.flashEnd = 0; }
    if (this.queue.length < 3) this.queue.push({ text, type, sub, dur });
  }
  stepFlash() {
    if (this.time < this.flashEnd) return; const e = this.el.flash;
    if (this.cur) { this.cur = null; e.classList.remove('on'); this.flashEnd = this.time + 0.22; return; }
    const f = this.queue.shift(); if (!f) return; this.cur = f;
    e.className = 'flash t-' + f.type; setText(this.el.flashTxt, f.text); setText(this.el.flashSub, f.sub || ''); void e.offsetWidth; e.classList.add('on');
    this.flashEnd = this.time + (f.dur ? f.dur : f.type === 'camera' ? 1.1 : f.type === 'meta' ? 6 : f.type === 'ultrapassagem' || f.type === 'perdido' ? 1.5 : 2.8);
  }
  lights(n) {
    const { luzes, partida } = this.el;
    if (n < 0) { this.lamps.forEach((l) => l.classList.remove('on')); luzes.classList.remove('on'); partida.classList.remove('on'); void partida.offsetWidth; partida.classList.add('on'); this.goAt = this.time; return; }
    luzes.classList.add('on'); this.lamps.forEach((l, i) => l.classList.toggle('on', i < n));
  }

  // ---------- atualização ----------
  watch(car, sim) { // deteta sozinho os momentos que merecem mensagem
    const p = this.prev || (this.prev = { lap: car.lap, last: car.lastLap, best: car.bestLap, pos: car.position, cand: car.position, since: 0, fin: car.finished }), racing = sim.phase === undefined || sim.phase === 'race' || sim.phase === 'finished';
    if (!racing) { p.pos = p.cand = car.position; return; }
    if (car.finished && !p.fin && sim.timed) { p.fin = true; this.flash(fmtTime(car.bestLap), 'meta', diz`${ord(car.position)} lugar na grelha`); return; }
    if (car.finished && !p.fin) { p.fin = true; this.flash(car.position === 1 ? diz('Vitória!') : diz`${ord(car.position)} lugar`, 'meta', car.pen > 0 ? diz`Mais ${car.pen} s de penalização` : diz('Cortaste a meta')); return; }
    if (car.finished) return;
    if (car.lastLap !== p.last && car.lastLap > 0) {
      const t = car.lastLap; let best = true; for (const c of sim.cars) if (c !== car && c.bestLap > 0 && c.bestLap < t) best = false;
      if (car.lastDel) this.flash(diz('Volta sem tempo'), 'perdido', diz('Saíste da pista')); else if (best && (!p.best || t <= p.best)) this.flash(diz('Volta mais rápida'), 'recorde', fmtTime(t)); else if (p.best > 0 && t < p.best) this.flash(diz('A tua melhor volta'), 'pessoal', fmtTime(t));
      p.last = t; p.best = car.bestLap || t;
    }
    if (car.lap !== p.lap) { p.lap = car.lap; if (car.lap === this.laps && this.laps > 1 && !sim.timed) this.flash(diz('Última volta'), 'ultima'); }
    if (car.position !== p.cand) { p.cand = car.position; p.since = this.time; }
    else if (p.cand !== p.pos && this.time - p.since > 0.55) { const up = p.cand < p.pos; if (this.time - this.started > 5) this.flash(up ? diz`Subiste para ${ord(p.cand)}` : diz`Desceste para ${ord(p.cand)}`, up ? 'ultrapassagem' : 'perdido'); p.pos = p.cand; }
  }
  /** Etiquetas por cima dos carros mais próximos que a câmara vê. */
  tag(sim, camera) {
    if (!camera?.isCamera) return; camera.updateMatrixWorld(); const W = this.w, H = this.h, pick = (this.pick ||= sim.cars.map(() => ({ k: 0, c: null, d: 0 }))); let m = 0; // lista reaproveitada, ordenada à medida que enche
    for (const c of sim.cars) { if (c.id === this.id || c.retired) continue; const d = V.copy(c.pos).sub(camera.position).length(); if (c.isPlayer ? d >= 420 : d <= 9 || d >= 130) continue; const o = pick[m]; let j = m++; o.k = c.isPlayer ? d * 0.3 : d; o.c = c; o.d = d; for (; j > 0 && pick[j - 1].k > o.k; j--) pick[j] = pick[j - 1]; pick[j] = o; }
    let k = 0;
    for (let n = 0; n < m; n++) {
      const c = pick[n].c, d = pick[n].d; if (k >= this.maxTags) break; V.copy(c.pos); V.y += 1.55 + d * 0.006; V.project(camera); if (V.z > 1 || Math.abs(V.x) > 0.97 || V.y > this.tagCima || V.y < this.tagBaixo) continue;
      const x = (V.x + 1) * W * 0.5, y = (1 - V.y) * H * 0.5; let hit = false; for (let j = 0; j < k; j++) if (Math.abs(this.tags[j].x - x) < 62 * this.u && Math.abs(this.tags[j].y - y) < 24 * this.u) hit = true; if (hit || this.tapada(x, y)) continue; // carros colados: fica o mais próximo
      let q = -1; for (let j = k; j < this.maxTags; j++) { const o = this.tags[j]; if (o.id === c.id) { q = j; break; } if (q < 0 && !o.on) q = j; } if (q > k) { const o = this.tags[q]; this.tags[q] = this.tags[k]; this.tags[k] = o; } // cada carro fica com a mesma etiqueta: não se reescreve nada quando dois trocam de ordem
      const t = this.tags[k++]; t.x = x; t.y = y; if (t.id !== c.id) { t.id = c.id; t.root.style.setProperty('--eq', teamBar(c.teamIndex)); t.root.style.setProperty('--cr', PLAYER_COLORS[c.playerIndex] || '#fff'); t.root.classList.toggle('jog', c.isPlayer); setText(t.name, c.isPlayer ? c.name : codeOf(c)); }
      setText(t.pos, String(c.position)); const s = clamp(1.12 - d / 260, 0.72, 1); t.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -130%) scale(${s.toFixed(2)})`; if (!t.on) { t.on = true; t.root.style.visibility = 'visible'; }
    }
    for (; k < this.maxTags; k++) { const t = this.tags[k]; if (t.on) { t.on = false; t.root.style.visibility = 'hidden'; } }
  }
  update(dt, sim, force = false, camera = null) {
    this.time += dt; const car = sim.cars[this.id], el = this.el; if (!car) return; this.fast = (this.fast || 0) + dt; this.mid += dt; this.slow += dt; this.stepFlash();
    const racing = sim.phase === undefined || sim.phase === 'race' || sim.phase === 'finished'; if (racing && !this.started) this.started = this.time || 0.001;
    // a 60 Hz: velocidade e conta-rotações 20 vezes por segundo, tempo e mapa 10, tabela 5. Os textos das duas vistas mudam nos mesmos quadros (a disposição refaz-se em 1 de cada 3); mapas e tabelas ficam desencontrados. O primeiro número de cada par é o prazo máximo com poucas imagens por segundo
    const q = (this.q = ((this.q ?? 0) + 1) % 12), meio = this.p & 1 ? 6 : 0; this.crono = (this.crono || 0) + dt;
    if (force || this.fast >= (q % 3 ? 0.07 : 0.03)) {
      this.fast = 0; const v = Math.round(Math.abs(car.forwardSpeed || car.speed) * 3.6); setText(el.vel, String(v));
      setText(el.mud, car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : String(car.gear)); this.tacho.draw(car.rpmNorm, this.time);
    }
    if (racing && (force || this.crono >= (q % 6 ? 0.14 : 0.05))) { this.crono = 0; setText(el.atual, car.lapTime > 0 ? fmtTime(car.lapTime) : '0:00.000'); }
    if (force || this.mid >= (q % 6 === (meio ? 4 : 1) ? 0.05 : 0.14)) {
      this.mid = 0; this.map.draw(sim.cars, this.id); setVar(el.bat, 'transform', `scaleX(${Math.round(clamp(car.battery, 0, 1) * 250) / 250})`);
      setClass(el.boost, 'usa', car.boosting); setClass(el.boost, 'vazio', car.battery < 0.06); setClass(el.drs, 'perto', car.drsOpen < 0.5 && (car.drsAvailable || this.drsSoon(sim, car))); setClass(el.drs, 'aberto', car.drsOpen >= 0.5);
      setClass(el.asp, 'on', car.slipstream > 0.22); setClass(el.aviso, 'on', car.wrongWay && racing); setClass(this.root, 'contramao', car.wrongWay && racing);
    }
    if (car.flag || this.sinal) this.bandeira(sim, car);
    this.tag(sim, camera); if (this.nivel !== 'nao') this.dicas(sim, car, racing && car.pit < PIT.IN && !(car.broken & BROKEN.WRECK) && !car.finished && !car.wrongWay && (this.nivel === 'w' || this.goAt === undefined));
    if (force || this.slow >= (q === 3 + meio ? 0.1 : 0.3)) { this.slow = 0; this.table(sim, car, racing); this.watch(car, sim); this.mecanica(sim, car, racing); }
    setClass(el.ajuda, 'off', this.started > 0 && this.time - this.started > 7);
    if (this.goAt !== undefined && this.time - this.goAt > 1.7) { el.partida.classList.remove('on'); this.goAt = undefined; }
  }
  /** Painel luminoso: a cor da bandeira e uma palavra. No safety car virtual conta os segundos que faltam e pisca a quem ainda vai depressa. */
  bandeira(sim, car) {
    const el = this.el, B = sim.bandeiras, f = car.flag, neutra = f === FLAG.VSC || f === FLAG.SC, rapido = neutra && !!B?.depressa(this.id), id = f * 2 + rapido; if (neutra && B) { const s = f === FLAG.SC && !B.falta ? 'SC' : Math.max(1, Math.ceil(B.falta)); if (s !== this.falta) { this.falta = s; setText(el.bandN, String(s)); } } else this.falta = 0;
    if (id === this.sinal) return; this.sinal = id; const q = BANDEIRA[f]; el.band.className = q ? `bandeira on ${q[0]}${rapido || f === FLAG.YELLOW || f === FLAG.RED ? ' pisca' : ''}` : 'bandeira'; if (!neutra) setText(el.bandN, ''); if (q) setText(el.bandT, rapido ? diz('Abranda') : q[1]);
  }
  table(sim, car, racing) {
    const el = this.el; setText(el.pen, car.pen > 0 ? `+${car.pen} s` : car.strikes ? diz`Avisos ${Math.min(3, car.strikes)}/3` : ''); setClass(el.pen, 'mau', car.pen > 0); setText(el.pos, String(car.position)); setText(el.volta, sim.timed ? '' : String(clamp(car.lap, 1, this.laps)));
    for (const r of this.rows) {
      const c = r.car = sim.cars[r.car.id] || r.car; if (r.p !== c.position) { r.p = c.position; setVar(r.root, 'transform', `translateY(calc(${(c.position - 1) * ROW} * var(--u)))`); }
      setText(r.gap, sim.timed ? (!c.bestLap ? '' : c.position === 1 ? fmtTime(c.bestLap).slice(0, -2) : '+' + (c.bestLap - (sim.cars.find((x) => x.position === 1)?.bestLap || c.bestLap)).toFixed(1)) : c.pit >= PIT.IN ? diz('boxes') : c.retired ? diz('fora') : !racing ? '' : c.position === 1 ? (c.finished ? diz('meta') : diz('líder')) : fmtGap(c.gapLeader)); setClass(r.root, 'fim', c.finished); setClass(r.root, 'castigo', c.pen > 0);
    }
    const lado = racing && !sim.timed, ahead = lado && car.position > 1 ? sim.cars.find((c) => c.position === car.position - 1) : null, behind = lado ? sim.cars.find((c) => c.position === car.position + 1) : null;
    this.gap('frente', ahead, car.gapAhead); this.gap('tras', behind, car.gapBehind);
    setText(el.ultima, fmtTime(car.lastLap)); setText(el.melhor, fmtTime(car.bestLap)); let top = car.bestLap > 0; for (const c of sim.cars) if (c.bestLap > 0 && c.bestLap < car.bestLap) top = false; setClass(el.melhor, 'roxo', top); setClass(el.ultima, 'verde', car.lastLap > 0 && car.lastLap === car.bestLap && !top); setClass(el.ultima, 'roxo', car.lastLap > 0 && car.lastLap === car.bestLap && top);
    this.sectors(sim, car);
  }
  /** Pneus, avarias e boxes: o que se passa com o carro e o que fazer. */
  mecanica(sim, car, racing) {
    const el = this.el, B = car.broken, wreck = B & BROKEN.WRECK, furo = B & 15, g = Math.max(...car.wear);
    this.pneus.forEach((n, i) => { const f = B & ((BROKEN.FLAT | BROKEN.WHEEL) << i), k = f ? 'furo' : car.wear[i] > 0.8 ? 'mau' : car.wear[i] > 0.5 ? 'meio' : ''; if (n._k !== k) { n._k = k; n.className = k; } setVar(n, '--g', (1 - car.wear[i] * 0.85).toFixed(2)); });
    const pede = car.pit === PIT.ASKED, dentro = car.pit >= PIT.IN, util = racing && !car.finished; setClass(el.bx, 'pede', pede); setClass(el.saude, 'dentro', !util); setText(el.bxT, this.luta ? this.luta.tecla(sim, car) : pede ? diz('Boxes nesta volta') : dentro ? diz('Nas boxes') : diz('Boxes'));
    let t = '', s = '', k = '';
    if (util && wreck) { t = diz('Desqualificado!'); s = diz`Carro novo em ${Math.max(1, Math.ceil(car.wreckT))} s`; k = 'mau'; }
    else if (util && car.pit === PIT.IN) { t = diz('Boxes'); s = diz('A equipa está à tua espera'); k = 'bom'; }
    else if (util && car.pit === PIT.STOP) { t = car.pitT > 0 ? car.pitT.toFixed(1) : '0.0'; s = car.pitN ? diz('Rodas e asa novas') : diz('Prepara-te para sair'); k = 'bom'; if (car.pitN && car.pitT > car.pitN) { t = (car.pitT - car.pitN).toFixed(1); s = diz('Penalização: ninguém toca no carro'); k = 'mau'; } }
    else if (util && car.pit === PIT.OUT) { t = diz('Vai, vai, vai!'); k = 'bom'; }
    else if (util && this.luta) [t, s, k] = this.luta.aviso(sim, car, furo ? diz('Pneu furado!') : B & BROKEN.WING ? diz('Asa partida!') : '') || ['', '', ''];
    else if (util && !pede && (furo || B & BROKEN.WING || g > 0.82) && (sim.timed || car.lap < this.laps)) { t = furo ? diz('Pneu furado!') : B & BROKEN.WING ? diz('Asa partida!') : diz('Pneus gastos!'); s = 'boxes'; k = 'aviso'; }
    const id = t + '|' + s; if (el.oficina._v !== id) { el.oficina._v = id; setText(el.ofT, t); el.ofS.replaceChildren(...(k === 'aviso' && !this.luta ? this.pedeBoxes() : [s].flat())); el.oficina.className = 'oficina ' + (t ? 'on ' + k : ''); }
  }
  /** Nível intermédio: pedal e lado da curva. Nível "só acelerar": lembra a tecla quando está largada. */
  dicas(sim, car, on) {
    const el = this.el;
    if (this.nivel === 'w') return setClass(el.so, 'on', on && sim.inputs[this.p].throttle < 0.3);
    setClass(el.dica, 'on', on); if (!on) return; const t = sim.tip(this.p);
    if (t.pedal !== this.pedal) { this.pedal = t.pedal; el.dP.className = 'pedal ' + (t.pedal > 0 ? 'vai' : t.pedal < 0 ? 'trava' : 'calma'); setText(el.dT, t.pedal > 0 ? diz('Acelera') : t.pedal < 0 ? diz('Trava!') : diz('Levanta o pé')); el.dK.replaceChildren(...(t.pedal ? [key(t.pedal > 0 ? this.K.up : this.K.down)] : [])); }
    setClass(el.dE, 'on', t.turn > 0); setClass(el.dD, 'on', t.turn < 0);
  }
  drsSoon(sim, car) { // já tem direito ao DRS e a zona está mesmo à frente
    if (!sim.control?.data?.[this.id]?.drsOk) return false; for (const z of this.track.drsZones) if (this.track.wrap(z.sStart - car.s) < 220) return true; return false;
  }
  gap(id, c, g) { const el = this.el; setClass(el[id].parentNode, 'vazia', !c); if (!c) { setText(el[id], ''); setText(el[id + 'Nome'], ''); return; } setText(el[id + 'Nome'], codeOf(c)); setVar(el[id + 'Cor'], 'background', teamBar(c.teamIndex)); setText(el[id], (g > 0 ? g : 0).toFixed(g < 10 ? 2 : 1)); }
  sectors(sim, car) { // roxo = melhor de todos, verde = melhor pessoal, amarelo = mais lento
    const own = (this.best ||= [0, 0, 0]), all = sim.control?.best?.sectors || this.records.sector, now = car.sector, fresh = car.finished || (now === 0 && car.lap > 1 && car.lapTime < 8);
    for (let i = 0; i < 3; i++) {
      const t = car.sectors[i], n = this.sec[i];
      if (t > 0 && t !== n._v) { n._v = t; n._col = !(all[i] > 0) || t <= all[i] + 1e-6 ? 'roxo' : !own[i] || t <= own[i] ? 'verde' : 'amarelo'; if (!own[i] || t < own[i]) own[i] = t; if (all === this.records.sector && (!all[i] || t < all[i])) all[i] = t; }
      const show = t > 0 && (i < now || fresh), cls = 'setor ' + (show ? n._col : i === now && !car.finished ? 'agora' : ''); if (n._k !== cls) { n._k = cls; n.className = cls; } setText(n.lastChild, show ? fmtSector(t) : '');
    }
  }
  dispose() { this.root.remove(); }
}
