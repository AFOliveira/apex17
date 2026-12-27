// Menu principal: título → jogadores → carros → corrida. Os dois jogadores escolhem o carro ao mesmo tempo, cada um com as suas teclas.
import { TEAMS, KEYS, DIFFICULTY, SKY_PRESETS, GAME, setDriver } from '../core/config.js';
import { h, svg, setText, fmtTime, clamp, key, trackOutline, trackPart, store, chaveRecorde, decimal } from './util.js';
import { CIRCUITOS } from '../core/circuits.js';
import { diz, semNome, mudaLingua, EN } from '../core/lingua.js';
import { plate, keyboardFor, km } from './telas.js';
import { PLAYER_COLORS } from './minimap.js';
import { ERROS, nomeDe } from '../rede/amigos.js';
import { qrTraco } from '../rede/qr.js';
import { NAV } from './nav.js';
import { QuadroMundial } from './mundo.js';
import { modoDe } from '../rede/mundo.js';

const STEPS = [['jogadores', diz('Jogadores')], ['carros', diz('Carros')], ['corrida', diz('Corrida')]], STEPS_AMIGOS = [...STEPS.slice(0, 2), ['sala', diz('Sala')]];
const telemovel = () => svg('svg', { viewBox: '0 0 20 20', class: 'aparelho', role: 'img', 'aria-label': diz('No telemóvel') }, svg('path', { d: 'M6 1h8a1.6 1.6 0 0 1 1.6 1.6v14.8A1.6 1.6 0 0 1 14 19H6a1.6 1.6 0 0 1-1.6-1.6V2.6A1.6 1.6 0 0 1 6 1Zm.4 2.4v11.4h7.2V3.4Z', fill: 'currentColor', 'fill-rule': 'evenodd' }));
const QUALITY = { auto: diz('Automáticos'), alta: diz('Altos'), media: diz('Médios'), baixa: diz('Baixos') };
const BARS = [['vel', diz('Velocidade')], ['acel', diz('Aceleração')], ['curva', diz('Curvas#carro')]];
const pencil = () => svg('svg', { viewBox: '0 0 20 20', class: 'lapis', 'aria-hidden': true }, svg('path', { d: 'M3 17v-3.6L13.2 3.2a1.4 1.4 0 0 1 2 0l1.6 1.6a1.4 1.4 0 0 1 0 2L6.6 17Z', fill: 'currentColor' }));

export function circuitMap(track, { names = true } = {}) { // mapa com as 17 curvas numeradas, setores, DRS e meta
  const o = trackOutline(track), [x, y, w, H] = o.box, px = names ? 318 : 90, py = 120, at = (s, off) => { const p = o.at(s); return [p[0] + p[2] * off, p[1] + p[3] * off]; }, meta = o.at(0);
  return svg('svg', { class: 'mapa', viewBox: `${x - px} ${y - py} ${w + 2 * px} ${H + 2 * py}`, role: 'img', 'aria-label': diz`${track.name}, ${track.corners.length} curvas` },
    svg('path', { d: o.d, class: 'm-orla' }), svg('path', { d: o.d, class: 'm-pista' }), track.drsZones.map((z) => svg('path', { d: trackPart(track, z.sStart, z.sEnd, 24), class: 'm-drs' })),
    svg('line', { x1: meta[0] - meta[2] * 26, y1: meta[1] - meta[3] * 26, x2: meta[0] + meta[2] * 26, y2: meta[1] + meta[3] * 26, class: 'm-meta' }), svg('text', { x: meta[0], y: meta[1] + 72, class: 'm-t', 'text-anchor': 'middle' }, diz('Meta')),
    track.corners.map((c) => { const [cx, cy] = at(c.sApex, -c.dir * 58), p = o.at(c.sApex), nx = -c.dir * p[2], ny = -c.dir * p[3], side = Math.abs(nx) < 0.45 || c.number === 11 ? 'middle' : nx > 0 ? 'start' : 'end'; return svg('g', { class: 'm-curva' }, svg('circle', { cx, cy, r: 31 }), svg('text', { x: cx, y: cy + 13, 'text-anchor': 'middle', class: 'm-n' }, String(c.number)), names ? svg('text', { x: cx + (side === 'middle' ? 0 : Math.sign(nx) * 43), y: cy + (side === 'middle' ? (ny > 0 ? 72 : -44) : 13), 'text-anchor': side, class: 'm-t' }, c.name) : null); }),
    svg('circle', { r: 13, class: 'm-carro' }, svg('animateMotion', { path: o.d, dur: '38s', repeatCount: 'indefinite', rotate: 'auto' })));
}

export class Menu {
  /** amigos (rede/amigos.js): sala em uso ou convite por aceitar. */
  constructor({ layer, track, settings, onPreview, sound, first, amigos = null }) {
    const s = JSON.parse(JSON.stringify(settings || {})), mem = store.get('escolhas', {}), pl = s.players?.length ? s.players : [{ name: diz('Jogador 1'), teamIndex: 0 }];
    Object.assign(s, { laps: 3, difficulty: 'facil', sky: 'tarde', split: 'horizontal', quality: 'auto', volume: 0.8, ...s }); for (const k of ['laps', 'difficulty', 'sky', 'split', 'quality', 'volume', 'session', 'circuito', 'regras', 'volante', 'acelera']) if (mem[k] !== undefined) s[k] = mem[k];
    if (!GAME.laps.includes(s.laps)) s.laps = GAME.laps[0]; if (!DIFFICULTY[s.difficulty]) s.difficulty = 'facil'; if (!SKY_PRESETS[s.sky]) s.sky = 'tarde'; if (!QUALITY[s.quality]) s.quality = 'auto'; if (s.split !== 'vertical') s.split = 'horizontal'; if (!['treino', 'quali'].includes(s.session)) s.session = 'corrida'; if (!CIRCUITOS.some((c) => c.id === s.circuito)) s.circuito = 'cabo'; if (s.regras !== 'livre') s.regras = 'fia'; if (s.volante !== 'inclinar') s.volante = 'polegar'; if (s.acelera !== 'sozinho') s.acelera = 'pedal'; s.volume = clamp(+s.volume || 0, 0, 1);
    this.pool = [0, 1].map((i) => ({ name: diz`Jogador ${i + 1}`, teamIndex: i, ...(pl[i] || {}), ...(mem.players?.[i] || {}) })); this.pool.forEach((q, i) => { if (semNome(q.name)) q.name = diz`Jogador ${i + 1}`; if (!['w', 'linha', 'nao'].includes(q.help)) q.help = 'linha'; }); for (const q of this.pool) { if (!TEAMS[q.teamIndex]) q.teamIndex = 0; if (!TEAMS[q.teamIndex].drivers[q.pilot]) q.pilot = 0; setDriver(q.teamIndex, q.pilot); } if (this.pool[0].teamIndex === this.pool[1].teamIndex) this.pool[1].teamIndex = (this.pool[0].teamIndex + 1) % TEAMS.length;
    this.count = mem.count || pl.length || 1; this.s = s; this.track = track; this.sound = sound; this.onPreview = onPreview; this.layer = layer; this.ready = [false, false]; this.amigos = amigos; this.juntos = !!amigos?.codigo; // juntos: a caminho de uma corrida com amigos
    this.key = this.key.bind(this); addEventListener('keydown', this.key, true); this.promise = new Promise((r) => (this.done = r)); if (amigos?.sala) this.count = amigos.sala.pilotos.length; else if (this.juntos) this.count = amigos.regressa || 1; this.go(amigos?.sala || amigos?.regressa ? 'sala' : this.juntos ? 'carros' : first ? 'titulo' : 'jogadores');
  }
  get players() { return this.pool.slice(0, this.count); }
  save() { store.set('escolhas', { ...this.s, players: this.pool, count: this.count }); }
  preview() { const solo = this.screen === 'titulo' || this.screen === 'jogadores', teams = (solo ? this.pool.slice(0, 1) : this.players).map((p) => p.teamIndex); const S = this.screen === 'sala' ? this.amigos.sala : null; if (S?.souLider) this.mandaOpcoes(S); try { this.onPreview?.({ screen: this.screen, teams, settings: { ...this.s, ...(S && !S.souLider ? S.estado?.def : null), players: this.players } }); } catch (e) { console.error(e); } }
  close(result) { removeEventListener('keydown', this.key, true); clearTimeout(this.timer); this.mundo?.larga(); this.mundo = null; this.larga?.(); this.larga = null; this.root?.remove(); this.root = null; if (result) this.done(result); }

  // ---------- navegação ----------
  go(screen, focus) {
    clearTimeout(this.timer); this.larga?.(); this.larga = null; if (this.juntos && ['jogadores', 'titulo', 'corrida'].includes(screen)) { this.juntos = false; this.amigos.sai(); } const old = this.root; this.screen = screen; this.ready = [false, false]; this.preview();
    this.root = h('section', { class: `tela menu m-${screen}`, 'data-n': this.count }, this[screen]()); this.layer.append(this.root); old?.remove(); this.focus(focus ?? this.start ?? 0); this.start = undefined;
  }
  items() { return [...this.root.querySelectorAll('[data-nav]')]; }
  focus(i) { const l = this.items(); if (!l.length) return; const n = clamp(i, 0, l.length - 1); this.at = n; l.forEach((e, k) => e.classList.toggle('foco', k === n)); (l[n].matches('button') ? l[n] : l[n].querySelector('[aria-checked=true],button'))?.focus({ preventScroll: true }); }
  back() { const to = { jogadores: null, carros: 'jogadores', corrida: 'carros', sala: 'carros', controlos: this.from || 'jogadores' }[this.screen]; if (to) { this.sound('voltar'); this.go(to); } else if (this.screen === 'jogadores') this.go('titulo'); }
  key(e) {
    if (!this.root || this.mundo || e.ctrlKey || e.altKey || e.metaKey) return; const typing = e.target.tagName === 'INPUT' && e.target.type === 'text';
    if (typing) { e.stopPropagation(); if (['Enter', 'Escape', 'Tab', 'ArrowDown', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); e.target.blur(); this.sound('confirmar'); } return; }
    if (this.screen === 'titulo') { if (['KeyF', 'Tab', 'ShiftLeft', 'ShiftRight', 'CapsLock'].includes(e.code) || /^F\d/.test(e.code) || e.repeat) return; e.preventDefault(); this.sound('confirmar'); this.go('jogadores', this.count - 1); return; }
    const n = NAV[e.code]; if (!n) return; e.preventDefault(); const [a, who] = n; if (e.repeat && (a === 'ok' || a === 'back')) return;
    if (a === 'back') return this.back(); if (this.screen === 'carros') return this.carKey(a, this.count === 1 ? 0 : who);
    const l = this.items(), it = l[this.at];
    if (a === 'up' || a === 'down') { const t = this.at + (a === 'up' ? -1 : 1); if (l[t]) { this.sound('mover'); this.focus(t); } }
    else if (a === 'ok') { if (it?.matches('button')) it.click(); else if (l[this.at + 1]) { this.sound('mover'); this.focus(this.at + 1); } }
    else it?.step?.(a === 'left' ? -1 : 1);
  }
  frame(...body) { // cabeçalho com as etapas + rodapé com as teclas
    const passos = this.juntos ? STEPS_AMIGOS : STEPS, cur = passos.findIndex((x) => x[0] === this.screen);
    return [h('header', { class: 'topo' }, h('b', { class: 'marca' }, GAME.title), cur < 0 ? null : h('nav', { 'aria-label': diz('Etapas') }, passos.map(([id, t], i) => h('button', { type: 'button', tabindex: -1, class: i === cur ? 'atual' : i < cur ? 'feita' : '', disabled: i > cur, 'aria-current': i === cur ? 'step' : null, onclick: () => i < cur && (this.sound('voltar'), this.go(id)) }, t)))), ...body];
  }
  foot(dirs, move, back = true) { // teclas dos dois jogadores, na ordem do teclado
    const set = (list) => KEYS.map((K, p) => [p ? diz('ou') : null, list.map((a) => key(K[a], 'mini-t'))]);
    return h('footer', { class: 'rodape' }, h('span', {}, set(dirs), move), h('span', {}, set(['boost']), diz('confirmar')), back ? h('span', {}, key('Escape', 'mini-t'), diz('voltar')) : null, h('span', {}, key('KeyF', 'mini-t'), diz('ecrã inteiro')));
  }
  hover(el, i) { el.addEventListener('pointerenter', () => { const k = this.items().indexOf(el); if (k >= 0 && k !== this.at) this.focus(k); }); return el; }

  /** Os mais rápidos do mundo, por cima do ecrã em que se está. */
  quadro() { this.sound('confirmar'); const q = (this.mundo = new QuadroMundial({ som: this.sound, circuito: this.s.circuito, modo: modoDe(this.pool[0].help) })); this.root.classList.add('atras'); this.layer.append(q.root); q.fim.then(() => { if (this.mundo !== q) return; this.mundo = null; this.root?.classList.remove('atras'); this.focus(this.at); }); }

  // ---------- título ----------
  titulo() { return [h('h1', {}, GAME.title), h('p', { class: 'carrega' }, diz('Carrega numa tecla')), h('p', { class: 'premio' }, GAME.subtitle), h('button', { type: 'button', class: 'tudo', 'aria-label': diz('Começar'), onclick: () => { this.sound('confirmar'); this.go('jogadores', this.count - 1); } }), this.lingua()]; }
  /** Troca entre português e inglês; o nome está sempre na outra língua, para quem não percebe esta. */
  lingua(extra = {}) { return h('button', { type: 'button', class: 'pequeno lingua', lang: EN ? 'pt' : 'en', ...extra, onclick: () => { this.sound('confirmar'); this.save(); mudaLingua(); } }, EN ? 'Português' : 'English'); }

  // ---------- jogadores ----------
  jogadores() {
    const opt = (n, t, d) => this.hover(h('button', { type: 'button', class: 'grande', 'data-nav': true, onclick: () => { this.juntos = !n; this.count = n || 1; if (n) this.save(); this.sound('confirmar'); this.go('carros'); } }, h('b', {}, t), h('span', {}, d))); this.start = this.count - 1;
    return this.frame(h('div', { class: 'quem' }, opt(1, diz('1 jogador'), diz('Tu contra nove pilotos')), opt(2, diz('2 jogadores'), diz('Ecrã dividido, os dois no mesmo teclado')), this.amigos ? opt(0, diz('Com amigos'), diz('Cada um no seu computador ou telemóvel, com um link')) : null, this.hover(h('button', { type: 'button', class: 'pequeno', 'data-nav': true, onclick: () => this.quadro() }, diz('Os mais rápidos do mundo'))), this.hover(h('button', { type: 'button', class: 'pequeno', 'data-nav': true, onclick: () => { this.from = 'jogadores'; this.sound('confirmar'); this.go('controlos'); } }, diz('Ver as teclas'))), this.hover(this.lingua({ 'data-nav': true }))),
      this.foot(['up', 'down'], diz('escolher'), false));
  }

  // ---------- carros ----------
  carros() {
    this.sides = this.players.map((p, i) => this.side(p, i));
    this.strip = h('div', { class: 'faixa', role: 'listbox', 'aria-label': diz('Equipas') }, TEAMS.map((t, k) => h('button', { type: 'button', tabindex: -1, role: 'option', 'aria-label': t.full, onclick: () => this.pick(this.count === 1 ? 0 : this.ready[0] && !this.ready[1] ? 1 : this.lastSide || 0, k) }, plate(k), h('i'))));
    queueMicrotask(() => this.paintCars()); return this.frame(this.amigos?.convidado && this.juntos ? h('p', { class: 'convidado' }, diz('Tens um convite para correr com amigos. Escreve o teu nome e escolhe o carro.')) : null, h('div', { class: 'lados' }, this.sides.map((x) => x.root)), this.strip);
  }
  side(p, i) {
    const K = KEYS[i], o = { i }, one = this.count === 1;
    o.name = h('input', { type: 'text', maxlength: 12, value: p.name, spellcheck: 'false', autocomplete: 'off', 'aria-label': diz`Nome do jogador ${i + 1}`, oninput: () => { p.name = o.name.value; this.save(); }, onfocus: () => { o.name.select(); this.lastSide = i; }, onblur: () => { p.name = o.name.value.trim() || diz`Jogador ${i + 1}`; o.name.value = p.name; this.save(); } });
    o.root = h('div', { class: 'lado', 'data-p': i, style: { '--cj': PLAYER_COLORS[i] }, onpointerdown: () => (this.lastSide = i) },
      h('label', { class: 'nome' }, o.name, h('span', {}, pencil(), key(K.up, 'mini-t'), diz('mudar o nome'))),
      h('div', { class: 'trocar' }, h('button', { type: 'button', tabindex: -1, 'aria-label': diz('Carro anterior'), onclick: () => this.move(i, -1) }, key(K.left)), h('button', { type: 'button', tabindex: -1, 'aria-label': diz('Carro seguinte'), onclick: () => this.move(i, 1) }, key(K.right)), h('span', {}, diz('mudar de carro'))),
      h('div', { class: 'ficha' }, (o.num = h('div', { class: 'num' })), h('div', { class: 'equipa' }, (o.team = h('h2')), (o.full = h('p')), (o.par = h('button', { type: 'button', class: 'par', tabindex: -1, onclick: () => this.swap(i) }, key(K.down, 'mini-t'), (o.parT = h('span'))))) ),
      h('dl', { class: 'barras' }, BARS.map(([k, t]) => h('div', {}, h('dt', {}, t), h('dd', {}, h('i', { 'data-b': k }))))),
      (o.ok = h('button', { type: 'button', class: 'pronto', ...(one ? { 'data-nav': true } : {}), tabindex: one ? 0 : -1, onclick: () => this.toggle(i) }, key(K.boost, 'mini-t'), (o.okT = h('b', {}, diz('Escolher este carro'))))));
    return o;
  }
  paintCars() {
    if (this.screen !== 'carros' || !this.root) return;
    this.players.forEach((p, i) => {
      const o = this.sides[i], T = TEAMS[p.teamIndex]; const quem = p.teamIndex * 2 + (p.pilot || 0); if (o.t !== quem) { o.t = quem; const D = T.drivers[p.pilot || 0], outro = T.drivers[1 - (p.pilot || 0)]; o.num.replaceChildren(plate(p.teamIndex, 'gigante')); this.strip.children[p.teamIndex].firstChild.replaceWith(plate(p.teamIndex)); setText(o.team, D.full); setText(o.full, T.full); o.par.style.display = outro ? '' : 'none'; setText(o.parT, outro ? diz`trocar por ${outro.full}` : ''); o.root.querySelectorAll('[data-b]').forEach((b) => (b.style.transform = `scaleX(${clamp((T.bars[b.dataset.b] - 78) / 22, 0.05, 1)})`)); }
      o.root.classList.toggle('ok', this.ready[i]); setText(o.okT, this.ready[i] ? diz('Pronto!') : this.juntos && this.count === 1 ? diz('Entrar na sala') : diz('Escolher este carro'));
    });
    [...this.strip.children].forEach((b, k) => { const w = this.players.findIndex((p) => p.teamIndex === k); b.className = w < 0 ? '' : `de p${w} ${this.ready[w] ? 'ok' : ''}`; b.setAttribute('aria-selected', w >= 0); b.lastChild.textContent = w < 0 || this.count === 1 ? '' : this.players[w].name; b.style.setProperty('--cj', w < 0 ? '' : PLAYER_COLORS[w]); });
  }
  taken(i, t) { return this.players.some((p, k) => k !== i && p.teamIndex === t); }
  move(i, d) { if (this.ready[i]) return this.sound('erro'); const p = this.pool[i]; let t = p.teamIndex; do t = (t + d + TEAMS.length) % TEAMS.length; while (this.taken(i, t)); this.pick(i, t); }
  pick(i, t) { if (this.ready[i] || !this.pool[i]) return; if (this.taken(i, t)) return this.sound('erro'); if (this.pool[i].teamIndex === t) return; this.pool[i].teamIndex = t; this.pool[i].pilot = TEAMS[t].pilot || 0; if (this.count === 1 && this.pool[1].teamIndex === t) this.pool[1].teamIndex = (t + 1) % TEAMS.length; this.sound('mover'); this.save(); this.paintCars(); this.preview(); }
  /** Troca entre os dois pilotos da equipa. */
  swap(i) { const p = this.pool[i]; if (this.ready[i] || !TEAMS[p.teamIndex].drivers[1]) return this.sound('erro'); p.pilot = 1 - (p.pilot || 0); setDriver(p.teamIndex, p.pilot); this.sound('mover'); this.save(); this.paintCars(); this.preview(); }
  toggle(i) {
    this.ready[i] = !this.ready[i]; this.sound(this.ready[i] ? 'confirmar' : 'voltar'); this.paintCars(); clearTimeout(this.timer);
    if (this.players.every((_, k) => this.ready[k])) this.timer = setTimeout(() => this.go(this.juntos ? 'sala' : 'corrida'), this.count === 1 ? 260 : 700);
  }
  carKey(a, i) { if (a === 'left') this.move(i, -1); else if (a === 'right') this.move(i, 1); else if (a === 'down') this.swap(i); else if (a === 'ok') this.toggle(i); else if (a === 'up' && !this.ready[i]) this.sides[i].name.focus(); }

  // ---------- opções da corrida ----------
  row(label, prop, options, icon, alvo = this.s) {
    const box = h('div', { class: 'ops', role: 'radiogroup', 'aria-label': label }), el = this.hover(h('div', { class: 'op', 'data-nav': true }, h('span', { class: 'rot' }, label), box));
    const paint = () => [...box.children].forEach((b) => { const on = b._v === alvo[prop]; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
    const set = (v, foc) => { if (alvo[prop] === v) return; alvo[prop] = v; this.sound('mover'); this.save(); paint(); if (foc) box.querySelector('[aria-checked=true]').focus({ preventScroll: true }); this.preview(); };
    for (const [v, t] of options) { const b = h('button', { type: 'button', role: 'radio', onclick: () => set(v, true) }, icon ? icon(v) : null, t); b._v = v; box.append(b); }
    el.step = (d) => { const i = options.findIndex((x) => x[0] === alvo[prop]) + d; if (options[i]) set(options[i][0], true); }; paint(); return el;
  }
  /** Circuitos: setas para passar de um para outro; o mapa ao lado acompanha. */
  circuitos() {
    const nome = h('b'), conta = h('span'), seta = (d, t, r) => h('button', { type: 'button', tabindex: -1, class: 'seta', 'aria-label': r, onclick: () => anda(d) }, t), foc = h('button', { type: 'button', class: 'volfoco', role: 'slider', 'aria-label': diz('Circuito'), 'aria-valuemin': 1, 'aria-valuemax': CIRCUITOS.length });
    const paint = () => { const i = CIRCUITOS.findIndex((c) => c.id === this.s.circuito), c = CIRCUITOS[i]; setText(nome, c.nome); setText(conta, diz`${i + 1} de ${CIRCUITOS.length}`); foc.setAttribute('aria-valuenow', i + 1); foc.setAttribute('aria-valuetext', c.nome); this.painel?.replaceChildren(...this.mapa(c)); };
    const anda = (d) => { const n = CIRCUITOS.length, i = CIRCUITOS.findIndex((c) => c.id === this.s.circuito); this.s.circuito = CIRCUITOS[(i + d + n) % n].id; this.sound('mover'); this.save(); paint(); this.preview(); };
    const el = this.hover(h('div', { class: 'op', 'data-nav': true }, h('span', { class: 'rot' }, diz('Circuito')), h('div', { class: 'ops passa' }, foc, seta(-1, '‹', diz('Circuito anterior')), nome, seta(1, '›', diz('Circuito seguinte')), conta))); el.step = anda; this.painel = h('div', { class: 'circuito' }); paint(); return el;
  }
  mapa(c) {
    const rec = store.get(chaveRecorde(c.id)), [x, y, w, H] = c.mapa.box, e = Math.max(w / 1500, H / 900), p = 60 * e, [mx, my] = /M\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/.exec(c.mapa.d)?.slice(1).map(Number) || [x, y];
    return [h('div', { class: 'cab' }, h('div', {}, h('h2', {}, c.nome), h('p', { class: 'local' }, c.local)), h('dl', {}, h('div', {}, h('dt', {}, diz('Volta')), h('dd', {}, `${decimal(c.km.toFixed(3))} km`)), h('div', {}, h('dt', {}, diz('Curvas')), h('dd', {}, String(c.curvas))), rec ? h('div', {}, h('dt', {}, diz`Recorde, ${rec.name}`), h('dd', {}, fmtTime(rec.time))) : null)),
      svg('svg', { class: 'mapa', viewBox: `${x - p} ${y - p} ${w + 2 * p} ${H + 2 * p}`, role: 'img', 'aria-label': diz`Traçado de ${c.nome}` }, svg('path', { d: c.mapa.d, class: 'm-orla', style: `stroke-width:${26 * e}` }), svg('path', { d: c.mapa.d, class: 'm-pista', style: `stroke-width:${12 * e}` }), svg('circle', { cx: mx, cy: my, r: 15 * e, class: 'm-partida' })),
      h('p', { class: 'nota' }, h('i'), diz('O ponto vermelho é a meta. Nas retas maiores, o DRS abre sozinho se estiveres a menos de 1 segundo do carro da frente, a partir da 2.ª volta.'))];
  }
  volume() {
    const bar = h('div', { class: 'vol' }, Array.from({ length: 10 }, (_, k) => h('button', { type: 'button', tabindex: -1, 'aria-label': `${(k + 1) * 10} %`, onclick: () => set((k + 1) / 10) }))), out = h('output', {}), foc = h('button', { type: 'button', class: 'volfoco', role: 'slider', 'aria-label': 'Volume', 'aria-valuemin': 0, 'aria-valuemax': 100 });
    const paint = () => { const v = Math.round(this.s.volume * 10); [...bar.children].forEach((b, k) => b.classList.toggle('on', k < v)); setText(out, v ? `${v * 10}%` : diz('Sem som')); foc.setAttribute('aria-valuenow', v * 10); };
    const set = (v) => { v = clamp(Math.round(v * 10) / 10, 0, 1); if (v === this.s.volume) return; this.s.volume = v; this.save(); paint(); this.preview(); this.sound('mover'); };
    const el = this.hover(h('div', { class: 'op', 'data-nav': true }, h('span', { class: 'rot' }, 'Volume'), h('div', { class: 'ops' }, foc, bar, out))); el.step = (d) => set(this.s.volume + d / 10); paint(); return el;
  }
  corrida() {
    const split = (v) => h('i', { class: 'ico-split ' + v }, h('u'), h('u'));
    this.start = 99; // começa no botão de arranque: quem quer correr já, carrega uma vez
    return this.frame(h('div', { class: 'opcoes' }, this.circuitos(), this.players.map((p, i) => this.row(this.count > 1 ? diz`Nível de ${(p.name || '').trim() || diz`Jogador ${i + 1}`}` : diz('O teu nível'), 'help', [['w', diz`Fácil: só o ${i ? 'I' : 'W'}`], ['linha', diz('Médio: com setas')], ['nao', diz('Difícil')]], null, p)), this.row(diz('Sessão'), 'session', [['corrida', diz('Corrida')], ['quali', diz('Qualificação e corrida')], ['treino', diz('Treino livre')]]), this.row(diz('Regras'), 'regras', [['fia', diz('FIA, com penalizações')], ['livre', diz('Sem penalizações')]]), this.row(diz('Voltas'), 'laps', GAME.laps.map((n) => [n, String(n)])), this.row(diz('Adversários'), 'difficulty', Object.entries(DIFFICULTY).map(([k, v]) => [k, v.label])), this.row(diz('Céu'), 'sky', Object.entries(SKY_PRESETS).map(([k, v]) => [k, v.label])),
      this.count > 1 ? this.row(diz('Ecrã dividido'), 'split', [['horizontal', diz('Em cima e em baixo')], ['vertical', diz('Lado a lado')]], split) : null, this.row(diz('Gráficos'), 'quality', Object.entries(QUALITY)), this.volume(),
      this.hover(h('button', { type: 'button', class: 'pequeno', 'data-nav': true, onclick: () => { this.from = 'corrida'; this.sound('confirmar'); this.go('controlos'); } }, diz('Ver as teclas'))),
      this.hover(h('button', { type: 'button', class: 'arranque', 'data-nav': true, onclick: () => this.finish() }, diz('Ir para a grelha')))),
      this.painel, this.foot(['up', 'left', 'down', 'right'], diz('mudar')));
  }
  finish() { this.sound('partida'); this.save(); const p = this.players.map((x, i) => ({ name: (x.name || '').trim() || diz`Jogador ${i + 1}`, teamIndex: x.teamIndex, pilot: x.pilot || 0, help: x.help })); this.close({ ...this.s, players: p }); }

  // ---------- sala: corrida com amigos ----------
  meusPilotos() { return this.players.map((p) => ({ nome: semNome(p.name) || !p.name ? '' : p.name.trim(), eq: p.teamIndex, pi: p.pilot || 0 })); }
  opcoesDaSala() { const { circuito, sky, laps, difficulty, regras } = this.s; return { circuito, sky, laps, difficulty, regras }; }
  mandaOpcoes(S) { const o = this.opcoesDaSala(), k = JSON.stringify(o); if (k === this.mandadas) return; this.mandadas = k; S.definicoes(o); }
  /** Liga-se à sala e fica a ouvir. Chamado por cada desenho do ecrã. */
  ouveSala() {
    const A = this.amigos, novo = !A.sala || A.sala.fechada, S = A.entra(this.meusPilotos(), this.opcoesDaSala()); if (novo) this.mandadas = ''; this.lider = S.souLider; this.visto = ''; if (this.lider) this.mandaOpcoes(S);
    this.larga = S.ouve({ muda: () => this.pintaSala(), ligacao: () => this.pintaSala(), erro: () => this.pintaSala() }); return S;
  }
  /** Linhas de opções: o líder escolhe, os outros veem. */
  linhasDaSala(linha, circuito) {
    const op = { sky: Object.entries(SKY_PRESETS).map(([k, v]) => [k, v.label]), laps: GAME.laps.map((n) => [n, String(n)]), difficulty: Object.entries(DIFFICULTY).map(([k, v]) => [k, v.label]), regras: [['fia', diz('FIA, com penalizações')], ['livre', diz('Sem penalizações')]] }, l = [[diz('Voltas'), 'laps'], [diz('Adversários'), 'difficulty'], [diz('Céu'), 'sky'], [diz('Regras'), 'regras']]; this.fixas = [];
    if (this.lider) return [circuito(), ...l.map(([t, k]) => linha(t, k, op[k]))];
    return [[diz('Circuito'), 'circuito'], ...l].map(([t, k]) => { const b = h('b'); this.fixas.push([b, (d) => (k === 'circuito' ? CIRCUITOS.find((c) => c.id === d.circuito)?.nome : op[k].find((o) => o[0] === d[k])?.[1]) || '']); return h('div', { class: 'op fixa' }, h('span', { class: 'rot' }, t), h('div', { class: 'ops' }, b)); });
  }
  convite() { return svg('svg', { class: 'qr', viewBox: '0 0 37 37', role: 'img', 'aria-label': diz('Código para apontar a câmara do telemóvel'), 'shape-rendering': 'crispEdges' }, svg('path', { d: 'M0 0h37v37H0z', fill: '#fff' }), svg('path', { d: qrTraco(this.amigos.link), fill: '#000' })); }
  async partilha(b, texto) { this.sound('confirmar'); const r = await this.amigos.convida(); if (!b.isConnected) return; setText(b, r === 'copiado' ? diz('Link copiado!') : r ? diz('Convite enviado!') : texto); clearTimeout(b._t); b._t = setTimeout(() => setText(b, texto), 2500); }
  /** Quem está na sala, um por piloto. */
  gente(e, eu) { return e.membros.flatMap((m) => m.pilotos.map((p, k) => h('li', { class: `${m.id === eu ? 'eu' : ''} ${m.ligado ? '' : 'fora'}` }, plate(p.eq), h('div', {}, h('b', {}, nomeDe(p), m.movel ? telemovel() : null), h('span', {}, TEAMS[p.eq].full)), h('em', {}, !m.ligado ? diz('Sem ligação') : m.pista ? diz('Em corrida') : m.id === eu ? (k || m.pilotos.length > 1 ? diz('Neste computador') : diz('Tu')) : m.id === e.lider ? diz('Líder') : '')))); }
  pintaSala() {
    const A = this.amigos, S = A.sala, e = S?.estado; if (this.screen !== 'sala' || !this.root || !S) return; if (A.chamada) return this.partida(A.chamada); if (S.ligada && S.souLider !== this.lider) return this.go('sala');
    const erro = ERROS[A.erro], parou = S.fechada, k = JSON.stringify([e?.membros, e?.lider, e?.partida?.n, e?.def, S.ligada, A.erro]); if (k === this.visto) return; this.visto = k;
    if (S.membro) S.membro.pilotos.forEach((p, i) => { const q = this.pool[i]; if (q && q.teamIndex !== p.eq) { q.teamIndex = p.eq; q.pilot = TEAMS[p.eq].drivers[p.pi] ? p.pi : 0; if (this.pool[1 - i]?.teamIndex === p.eq) this.pool[1 - i].teamIndex = (p.eq + 1) % TEAMS.length; this.preview(); } });
    const n = e ? e.membros.flatMap((m) => m.pilotos).length : 0, aCorrer = !!e?.partida, chefe = e?.membros.find((m) => m.id === e.lider), sozinho = e && e.membros.length < 2;
    this.eGente.replaceChildren(...(erro ? [h('li', { class: 'erro' }, h('div', {}, h('b', {}, erro[0]), h('span', {}, erro[1])))] : !e ? [h('li', { class: 'erro' }, h('div', {}, h('b', {}, diz('A abrir a sala')), h('span', {}, diz('É só um instante.'))))] : this.gente(e, S.eu))); setText(this.eConta, e && !erro ? diz`${n} de 10 carros` : '');
    if (e) for (const [b, f] of this.fixas) setText(b, f(e.def));
    const pode = S.ligada && this.lider && !aCorrer, texto = parou ? diz('Tentar outra vez') : !e || !S.ligada ? diz('A ligar') : aCorrer ? diz('Corrida a decorrer') : this.lider ? (sozinho ? diz('Começar já') : diz('Começar a corrida')) : diz`À espera de ${chefe ? nomeDe(chefe.pilotos[0]) : diz('quem abriu a sala')}`;
    this.eArranca.disabled = !pode && !parou; this.eArranca.classList.toggle('espera', !pode && !parou); setText(this.eArranca, texto); setText(this.eDica, parou || !e ? '' : aCorrer ? diz('Entras na próxima, assim que esta acabar.') : this.lider ? (sozinho ? diz('Os carros que faltam são guiados pelo computador.') : '') : diz('A corrida abre sozinha quando o líder começar.'));
    const d = JSON.stringify(e?.def); if (e && !this.lider && d !== this.previsto) { this.previsto = d; this.preview(); }
  }
  arranca() { const S = this.amigos.sala; if (S.fechada) { this.sound('confirmar'); return this.go('sala'); } if (!S.souLider || S.estado.partida) return this.sound('erro'); this.sound('partida'); this.mandaOpcoes(S); S.comeca(); }
  /** A sala abriu a corrida: todos saem do menu ao mesmo tempo. */
  partida(p) { const S = this.amigos.sala, meus = p.lista.filter((q) => q.m === S.eu); this.save(); if (!S.souLider) this.sound('partida'); this.close({ ...this.s, ...p.def, session: 'corrida', partida: p, players: meus.map((q, i) => ({ name: q.nome || diz`Jogador ${i + 1}`, teamIndex: q.eq, pilot: q.pi, help: this.pool[i]?.help || 'linha' })) }); }
  sala() {
    this.ouveSala(); this.eGente = h('ol', { class: 'gente' }); this.eConta = h('span'); this.eDica = h('p', { class: 'dica-sala' }); this.start = this.lider ? 99 : 0; const copiar = h('button', { type: 'button', class: 'copiar', 'data-nav': true, onclick: () => this.partilha(copiar, diz('Copiar o link')) }, diz('Copiar o link'));
    this.eArranca = this.hover(h('button', { type: 'button', class: 'arranque', 'data-nav': true, onclick: () => this.arranca() })); queueMicrotask(() => this.pintaSala());
    const dois = this.hover(h('button', { type: 'button', class: 'pequeno', 'data-nav': true, onclick: () => { this.count = this.count === 1 ? 2 : 1; this.sound('confirmar'); if (this.count === 2) this.go('carros'); else { this.amigos.sala.carros(this.meusPilotos()); this.go('sala'); } } }, this.count === 1 ? diz('Juntar outra pessoa neste computador') : diz('Voltar a uma pessoa neste computador')));
    return this.frame(h('div', { class: 'opcoes' }, this.linhasDaSala((t, k, o) => this.row(t, k, o), () => this.circuitos()), this.players.map((p, i) => this.row(this.count > 1 ? diz`Nível de ${(p.name || '').trim() || diz`Jogador ${i + 1}`}` : diz('O teu nível'), 'help', [['w', diz`Fácil: só o ${i ? 'I' : 'W'}`], ['linha', diz('Médio: com setas')], ['nao', diz('Difícil')]], null, p)), dois, this.eArranca, this.eDica),
      h('div', { class: 'lado-sala' }, h('div', { class: 'convite' }, this.convite(), h('div', {}, h('h2', {}, diz('Convida os teus amigos')), h('p', {}, diz('Manda-lhes o link, ou apontam a câmara do telemóvel ao código.')), h('p', { class: 'link' }, this.amigos.link.replace(/^https?:\/\//, '')), this.hover(copiar))), h('div', { class: 'cab-gente' }, h('h3', {}, diz('Na sala')), this.eConta), this.eGente),
      this.foot(['up', 'left', 'down', 'right'], diz('mudar')));
  }

  // ---------- teclas ----------
  controlos() { return this.frame(h('div', { class: 'controlos' }, [0, 1].map((i) => keyboardFor(i, this.pool[i].name))), h('div', { class: 'geral' }, h('p', {}, key('Escape'), key('KeyP'), diz('pausa')), h('p', {}, key('KeyF'), diz('ecrã inteiro')), h('p', {}, diz('As mudanças e o DRS são automáticos.')), this.hover(h('button', { type: 'button', class: 'pequeno', 'data-nav': true, onclick: () => this.back() }, diz('Voltar'))))); }
}
