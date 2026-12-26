// Menus do telemóvel: título → carro → corrida, tudo com o dedo e um só jogador. Os dados e as escolhas são os do menu do computador (menu.js).
import { TEAMS, DIFFICULTY, SKY_PRESETS, GAME } from '../core/config.js';
import { CIRCUITOS } from '../core/circuits.js';
import { h, svg, setText, clamp, store } from './util.js';
import { Menu } from './menu.js';
import { plate } from './telas.js';

// em iOS o sensor de inclinação só se pode pedir dentro de um toque: é ao escolher "Inclinar"
const toque = import.meta.glob('../sim/toque.js', { eager: true })['../sim/toque.js'], pedeSensor = (k, v) => { if (k === 'volante' && v === 'inclinar') toque?.pedeInclinar?.(); };
const PASSOS = { carros: 'O teu carro', corrida: 'A corrida', sala: 'Corrida com amigos', controlos: 'Como se conduz' };
const GRAFICOS = [['auto', 'Automáticos'], ['movel', 'Leves'], ['baixa', 'Bonitos']];
export const VOLANTE = [['polegar', 'Polegar'], ['inclinar', 'Inclinar']], ACELERA = [['pedal', 'Pedal'], ['sozinho', 'Sozinho']];
const divisa = (d) => svg('svg', { viewBox: '0 0 24 24', class: 'divisa', 'aria-hidden': true }, svg('path', { d: d < 0 ? 'M15 4 7 12l8 8' : 'm9 4 8 8-8 8' }));
const lapis = () => svg('svg', { viewBox: '0 0 20 20', class: 'lapis', 'aria-hidden': true }, svg('path', { d: 'M3 17v-3.6L13.2 3.2a1.4 1.4 0 0 1 2 0l1.6 1.6a1.4 1.4 0 0 1 0 2L6.6 17Z', fill: 'currentColor' }));

/** Uma linha com o nome e os botões lado a lado. muda(valor) só é chamado quando a escolha é outra. */
export function escolha(rotulo, opcoes, valor, muda) {
  const caixa = h('div', { class: 'ops', role: 'radiogroup', 'aria-label': rotulo }), pinta = () => [...caixa.children].forEach((b) => b.setAttribute('aria-checked', b._v === valor));
  for (const [v, t] of opcoes) { const b = h('button', { type: 'button', role: 'radio', onclick: () => { if (v === valor) return; valor = v; pinta(); muda(v); } }, h('span', {}, t)); b._v = v; caixa.append(b); }
  pinta(); return h('div', { class: 'op' }, h('span', { class: 'rot' }, rotulo), caixa);
}
/** Barra que se arrasta com o dedo, de 0 a 10. */
export function barra(rotulo, valor, muda) {
  const riscos = Array.from({ length: 10 }, () => h('i')), num = h('output'), cx = h('div', { class: 'vol', role: 'slider', tabindex: 0, 'aria-label': rotulo, 'aria-valuemin': 0, 'aria-valuemax': 10 }, riscos);
  const pinta = () => { riscos.forEach((r, k) => r.classList.toggle('on', k < valor)); setText(num, valor ? `${valor * 10}%` : 'Sem som'); cx.setAttribute('aria-valuenow', valor); };
  const poe = (e) => { const r = cx.getBoundingClientRect(), v = clamp(Math.ceil(((e.clientX - r.left) / r.width) * 10.5 - 0.5), 0, 10); if (v === valor) return; valor = v; pinta(); muda(v); };
  cx.addEventListener('pointerdown', (e) => { cx.setPointerCapture(e.pointerId); poe(e); }); cx.addEventListener('pointermove', (e) => { if (cx.hasPointerCapture(e.pointerId)) poe(e); });
  pinta(); return h('div', { class: 'op' }, h('span', { class: 'rot' }, rotulo), h('div', { class: 'ops som' }, cx, num));
}
/** Passar o dedo para o lado: passa(1) para a frente (dedo para a esquerda), passa(-1) para trás. */
function desliza(el, passa) {
  let x = 0, y = 0, id = -1;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('input, .vol, .lista')) return; id = e.pointerId; x = e.clientX; y = e.clientY; });
  addEventListener('pointerup', function solta(e) { if (!el.isConnected) return removeEventListener('pointerup', solta); if (e.pointerId !== id) return; id = -1; const dx = e.clientX - x, dy = e.clientY - y; if (Math.abs(dx) > 36 && Math.abs(dx) > 1.4 * Math.abs(dy)) passa(dx < 0 ? 1 : -1); });
  return el;
}

export class MenuMovel extends Menu {
  go(ecra, foco) { this.count = 1; if (this.juntos && ecra === 'jogadores') ecra = 'titulo'; super.go(ecra === 'jogadores' ? 'carros' : ecra, foco); }
  back() { const para = { carros: 'titulo', corrida: 'carros', sala: 'carros', controlos: this.juntos ? 'sala' : 'corrida' }[this.screen]; if (para) { this.sound('voltar'); this.go(para); } }
  focus() { this.at = 0; } // sem teclas não há seleção a andar pelo ecrã
  hover(el) { return el; }
  topo(...extra) { return h('header', { class: 'topo' }, h('button', { type: 'button', class: 'voltar', 'aria-label': 'Voltar', onclick: () => this.back() }, divisa(-1)), extra.length ? extra : h('b', { class: 'marca' }, PASSOS[this.screen])); }

  titulo() { return [h('h1', {}, GAME.title), h('p', { class: 'carrega' }, 'Toca para começar'), h('p', { class: 'premio' }, GAME.subtitle), h('button', { type: 'button', class: 'tudo', 'aria-label': 'Começar', onclick: () => { this.sound('confirmar'); this.go('carros'); } })]; }

  // ---------- carro ----------
  carros() {
    const p = this.pool[0], o = { i: 0 }, sem = /^\s*jogador\s*\d\s*$/i, seta = (d, t) => h('button', { type: 'button', class: 'lado-seta ' + (d < 0 ? 'e' : 'd'), 'aria-label': t, onclick: () => this.move(0, d) }, divisa(d));
    o.name = h('input', { type: 'text', maxlength: 12, value: sem.test(p.name) ? '' : p.name, placeholder: 'O teu nome', spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'words', enterkeyhint: 'done', 'aria-label': 'O teu nome', oninput: () => { p.name = o.name.value.trim() || 'Jogador 1'; this.save(); }, onfocus: () => this.root.classList.add('escreve'), onblur: () => { this.root?.classList.remove('escreve'); scrollTo(0, 0); } });
    o.root = h('div', { class: 'lado' },
      h('div', { class: 'ficha' }, (o.num = h('div', { class: 'num' })), h('div', { class: 'equipa' }, (o.team = h('h2')), (o.full = h('p')))),
      (o.par = h('button', { type: 'button', class: 'par', onclick: () => this.swap(0) }, h('span', {}, 'Outro piloto'), (o.parT = h('b')))),
      h('dl', { class: 'barras' }, [['vel', 'Velocidade'], ['acel', 'Aceleração'], ['curva', 'Curvas']].map(([k, t]) => h('div', {}, h('dt', {}, t), h('dd', {}, h('i', { 'data-b': k }))))),
      (o.ok = h('button', { type: 'button', class: 'pronto', onclick: () => this.toggle(0) }, (o.okT = h('b')))));
    this.sides = [o]; this.strip = h('div', { class: 'faixa', role: 'listbox', 'aria-label': 'Equipas' }, TEAMS.map((t, k) => h('button', { type: 'button', role: 'option', 'aria-label': t.full, onclick: () => this.pick(0, k) }, plate(k), h('i'))));
    queueMicrotask(() => this.paintCars());
    return [this.topo(h('form', { class: 'nome', onsubmit: (e) => { e.preventDefault(); o.name.blur(); } }, h('label', {}, o.name, lapis())), h('b', { class: 'marca' }, this.juntos && this.amigos?.convidado ? 'Convite para correr' : GAME.title)), desliza(h('div', { class: 'palco' }, seta(-1, 'Carro anterior'), seta(1, 'Carro seguinte')), (d) => this.move(0, d)), o.root, this.strip];
  }
  paintCars() { super.paintCars(); if (this.screen !== 'carros' || !this.root) return; const o = this.sides[0], T = TEAMS[this.pool[0].teamIndex]; setText(o.okT, this.ready[0] ? 'Pronto!' : this.juntos ? 'Entrar' : 'Escolher'); setText(o.parT, T.drivers[1] ? T.drivers[1 - (this.pool[0].pilot || 0)].short : ''); }

  // ---------- corrida ----------
  linha(rotulo, prop, opcoes, alvo = this.s) { return escolha(rotulo, opcoes, alvo[prop], (v) => { alvo[prop] = v; pedeSensor(prop, v); this.sound('mover'); this.save(); this.preview(); }); }
  corrida() {
    const p = this.pool[0]; if (!GRAFICOS.some((g) => g[0] === this.s.quality)) this.s.quality = 'auto';
    this.painel = h('div', { class: 'circuito' }); const seta = (d, t) => h('button', { type: 'button', class: 'seta', 'aria-label': t, onclick: () => this.pista(d) }, divisa(d)), nome = (this.nomePista = h('div', { class: 'qual' }, h('b'), h('span')));
    const dir = desliza(h('div', { class: 'direita' }, h('div', { class: 'passa' }, seta(-1, 'Circuito anterior'), nome, seta(1, 'Circuito seguinte')), this.painel, this.amigos ? h('button', { type: 'button', class: 'pequeno com-amigos', onclick: () => { this.sound('confirmar'); this.juntos = true; this.go('sala'); } }, 'Correr com amigos', divisa(1)) : null, h('button', { type: 'button', class: 'arranque', onclick: () => this.finish() }, 'Ir para a grelha')), (d) => this.pista(d));
    const lista = h('div', { class: 'lista' },
      this.linha('O teu nível', 'help', [['w', 'Fácil: só acelerar'], ['linha', 'Médio: com setas'], ['nao', 'Difícil']], p),
      this.linha('Sessão', 'session', [['corrida', 'Corrida'], ['quali', 'Qualificação e corrida'], ['treino', 'Treino livre']]),
      this.linha('Voltas', 'laps', GAME.laps.map((n) => [n, String(n)])), this.linha('Adversários', 'difficulty', Object.entries(DIFFICULTY).map(([k, v]) => [k, v.label])),
      this.linha('Céu', 'sky', Object.entries(SKY_PRESETS).map(([k, v]) => [k, v.label])), this.linha('Regras', 'regras', [['fia', 'FIA, com penalizações'], ['livre', 'Sem penalizações']]),
      this.linha('Volante', 'volante', VOLANTE), this.linha('Acelerador', 'acelera', ACELERA), h('button', { type: 'button', class: 'pequeno', onclick: () => { this.sound('confirmar'); this.go('controlos'); } }, 'Como se conduz', divisa(1)),
      this.linha('Gráficos', 'quality', GRAFICOS), barra('Som', Math.round(this.s.volume * 10), (v) => { this.s.volume = v / 10; this.save(); this.preview(); this.sound('mover'); }));
    // a sombra em cima e em baixo só aparece quando há mais para ver desse lado
    const ve = () => { lista.classList.toggle('mais-cima', lista.scrollTop > 6); lista.classList.toggle('mais-baixo', lista.scrollTop + lista.clientHeight < lista.scrollHeight - 6); }; lista.addEventListener('scroll', ve, { passive: true }); requestAnimationFrame(ve);
    this.pintaPista(); return [this.topo(), lista, dir];
  }
  pista(d) { const n = CIRCUITOS.length, i = CIRCUITOS.findIndex((c) => c.id === this.s.circuito); this.s.circuito = CIRCUITOS[(i + d + n) % n].id; this.sound('mover'); this.save(); this.pintaPista(); this.preview(); }
  pintaPista() {
    const i = CIRCUITOS.findIndex((c) => c.id === this.s.circuito), c = CIRCUITOS[i], [cab, mapa] = this.mapa(c); setText(this.nomePista.firstChild, c.nome); setText(this.nomePista.lastChild, `${c.local} · ${i + 1} de ${CIRCUITOS.length}`);
    this.painel.replaceChildren(mapa, cab.querySelector('dl'));
  }

  // ---------- sala ----------
  sala() {
    this.ouveSala(); const p = this.pool[0], T = 'Convidar amigos'; this.eGente = h('ol', { class: 'gente' }); this.eConta = h('span'); this.eDica = h('p', { class: 'dica-sala' }); const convida = h('button', { type: 'button', class: 'convidar', onclick: () => this.partilha(convida, T) }, T);
    this.eArranca = h('button', { type: 'button', class: 'arranque', onclick: () => this.arranca() }); queueMicrotask(() => this.pintaSala());
    const seta = (d, t) => h('button', { type: 'button', class: 'seta', 'aria-label': t, onclick: () => this.pista(d) }, divisa(d)), circuito = () => h('div', { class: 'op' }, h('span', { class: 'rot' }, 'Circuito'), h('div', { class: 'passa' }, seta(-1, 'Circuito anterior'), (this.nomePista = h('div', { class: 'qual' }, h('b'), h('span'))), seta(1, 'Circuito seguinte')));
    const lista = h('div', { class: 'lista' }, h('div', { class: 'cab-gente' }, h('h3', {}, 'Na sala'), this.eConta), this.eGente, this.linha('O teu nível', 'help', [['w', 'Fácil: só acelerar'], ['linha', 'Médio: com setas'], ['nao', 'Difícil']], p), this.linhasDaSala((t, k, o) => this.linha(t, k, o), circuito),
      h('button', { type: 'button', class: 'pequeno', onclick: () => { this.sound('confirmar'); this.go('controlos'); } }, 'Como se conduz', divisa(1)));
    const ve = () => { lista.classList.toggle('mais-cima', lista.scrollTop > 6); lista.classList.toggle('mais-baixo', lista.scrollTop + lista.clientHeight < lista.scrollHeight - 6); }; lista.addEventListener('scroll', ve, { passive: true }); requestAnimationFrame(ve); if (this.lider) { this.painel = h('div'); this.pintaPista(); }
    return [this.topo(), lista, h('div', { class: 'direita' }, h('div', { class: 'convite' }, this.convite(), h('p', {}, 'Aponta a câmara de outro telemóvel, ou manda o link.')), convida, this.eArranca, this.eDica)];
  }

  // ---------- como se conduz ----------
  controlos() {
    const fig = h('div', { class: 'figura' }), pinta = () => { const { volante, acelera } = this.s; fig.className = `figura v-${volante} a-${acelera}`; }; pinta();
    fig.append(h('div', { class: 'f-caixa' }, h('div', { class: 'f-tel' }, h('div', { class: 'f-volante' }, h('i')), h('div', { class: 'f-pedais' }, h('i', { class: 'f-boost' }), h('i', { class: 'f-trava' }), h('i', { class: 'f-acel' })), h('div', { class: 'f-botoes' }, h('i'), h('i'), h('i')))),
      h('p', { class: 'l-esq' }, h('b', {}, 'Virar'), h('span', { class: 'so-polegar' }, 'Arrasta o polegar para o lado'), h('span', { class: 'so-inclinar' }, 'Inclina o telemóvel como um volante')),
      h('p', { class: 'l-dir' }, h('b', {}, 'Acelerar, travar e boost'), h('span', { class: 'so-pedal' }, 'O pedal verde anda, o vermelho trava'), h('span', { class: 'so-sozinho' }, 'O carro acelera sozinho, tu travas')),
      h('p', { class: 'l-topo' }, h('b', {}, 'Pausa, câmara e boxes')));
    const linha = (r, k, op) => escolha(r, op, this.s[k], (v) => { this.s[k] = v; pedeSensor(k, v); this.sound('mover'); this.save(); pinta(); });
    return [this.topo(), fig, h('div', { class: 'lista' }, linha('Volante', 'volante', VOLANTE), linha('Acelerador', 'acelera', ACELERA), h('p', { class: 'nota' }, 'As mudanças e o DRS são automáticos.'))];
  }
  finish() { this.sound('partida'); this.save(); const x = this.pool[0]; this.close({ ...this.s, players: [{ name: (x.name || '').trim() || 'Jogador 1', teamIndex: x.teamIndex, pilot: x.pilot || 0, help: x.help }] }); }
}

const FASE = { treino: ['o treino', [['quali', 'Ir para a qualificação'], ['corrida', 'Ir para a corrida']]], quali: ['a qualificação', [['corrida', 'Saltar para a corrida']]], corrida: ['a corrida', []] };
/** Pausa com os botões à esquerda e, à direita, o que faz falta mudar a meio: volante, acelerador e som. As definições mudam logo no objeto do jogo. */
export function pausaMovel(sessao, s, som, aoVolume, juntos = false) {
  const [nome, extra] = FASE[sessao] || FASE.corrida, guarda = (k, v) => { s[k] = v; pedeSensor(k, v); store.set('escolhas', { ...store.get('escolhas', {}), [k]: v }); som('mover'); };
  const b = ([id, t]) => h('button', { type: 'button', class: 'botao', 'data-id': id }, t), linha = (r, k, op) => escolha(r, op, s[k], (v) => guarda(k, v));
  return h('section', { class: 'tela pausa', role: 'dialog', 'aria-label': 'Pausa' }, h('div', { class: 'pausa-esq' }, h('h2', {}, juntos ? 'Menu' : 'Pausa'), juntos ? h('p', { class: 'segue' }, 'A corrida continua. O computador conduz por ti.') : null, h('div', { class: 'botoes' }, (juntos ? [['resume', 'Voltar a conduzir'], ['pista', 'Voltar à pista'], ['menu', 'Sair da corrida']] : [['resume', 'Continuar'], ['pista', 'Voltar à pista'], ['restart', `Recomeçar ${nome}`], ['menu', 'Sair para o menu']]).map(b))),
    h('div', { class: 'pausa-dir' }, linha('Volante', 'volante', VOLANTE), linha('Acelerador', 'acelera', ACELERA), barra('Som', Math.round((s.volume ?? 0.8) * 10), (v) => { guarda('volume', v / 10); aoVolume?.(v / 10); }), extra.length ? h('div', { class: 'botoes extra-b' }, extra.map(b)) : null));
}
