// Quadro mundial: os dez melhores de cada circuito e, no fim de uma corrida, as três letras de quem quer lá ficar. Aberto do menu (menu.js) e dos resultados (index.js).
import { h, setText, fmtTime, ord, key, store } from './util.js';
import { NAV } from './nav.js';
import { CIRCUITOS } from '../core/circuits.js';
import { KEYS } from '../core/config.js';
import { plate } from './telas.js';
import { quadro, entra } from '../rede/mundo.js';
import { APARELHO } from '../core/aparelho.js';
import { diz, semNome, LINGUA } from '../core/lingua.js';

const MOVEL = APARELHO.movel, ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', MODOS = [['v', diz('Médio e difícil')], ['f', diz('Fácil')]];
const paises = (() => { try { return new Intl.DisplayNames([LINGUA === 'en' ? 'en' : 'pt-PT'], { type: 'region' }); } catch { return null; } })(), pais = (c) => { try { return (c && paises?.of(c)) || ''; } catch { return ''; } };
/** As letras que se propõem: as da última vez, senão as do nome que a pessoa escreveu. */
const proposta = (i, nome) => { const n = semNome(nome) ? '' : String(nome || '').normalize('NFD').replace(/[^a-z]/gi, '').toUpperCase().slice(0, 3); return (store.get('letras-' + i, '') || n).padEnd(3, 'A').slice(0, 3).split(''); };

export class QuadroMundial {
  /** meus: voltas desta corrida (rede/mundo.js, Voltas.lista); as que ainda não têm letras pedem-nas, uma pessoa de cada vez. fim: promessa cumprida ao fechar. */
  constructor({ som, circuito, modo = 'v', meus = [] }) {
    this.som = som; this.meus = meus.filter((m) => m.tempo > 0); this.falta = this.meus.filter((m) => !m.letras); this.circuito = circuito; this.modo = this.falta[0]?.modo || this.meus[0]?.modo || modo; this.pedidos = 0; this.t0 = performance.now(); this.fim = new Promise((r) => (this.feito = r));
    const passa = (d) => h('button', { type: 'button', class: 'seta', 'aria-label': d < 0 ? diz('Circuito anterior') : diz('Circuito seguinte'), onclick: () => this.pista(d) }, d < 0 ? '‹' : '›');
    this.nome = h('b'); this.modos = MODOS.map(([v, t]) => { const b = h('button', { type: 'button', role: 'radio', onclick: () => this.troca(v) }, t); b._v = v; return b; });
    this.corpo = h('tbody'); this.nota = h('p', { class: 'mundo-nota', role: 'status' }); this.conta = h('span'); this.entrada = h('div', { class: 'entradas' }); this.fecha = h('button', { type: 'button', class: 'botao foco', onclick: () => { if (performance.now() - this.t0 > 350) this.sai(); } }, diz('Voltar')); this.teclas = h('p', { class: 'mundo-teclas' });
    this.root = h('section', { class: 'tela mundo', role: 'dialog', 'aria-label': diz('Quadro mundial') },
      h('div', { class: 'mundo-esq' }, h('h2', {}, diz('Os mais rápidos do mundo')), h('div', { class: 'passa' }, passa(-1), this.nome, passa(1)), h('div', { class: 'ops', role: 'radiogroup', 'aria-label': diz('Quadro') }, this.modos), this.entrada),
      h('div', { class: 'mundo-dir' }, h('table', {}, this.corpo), this.nota), h('div', { class: 'botoes deitados' }, this.fecha, this.teclas));
    this.tecla = this.tecla.bind(this); addEventListener('keydown', this.tecla, true); this.pede(); this.pinta(); this.ve();
  }
  larga() { removeEventListener('keydown', this.tecla, true); this.pedidos = -1e9; this.root.remove(); }
  sai() { this.som('voltar'); this.larga(); this.feito(); }

  // ---------- escolher pista e quadro ----------
  pista(d) { const n = CIRCUITOS.length, i = CIRCUITOS.findIndex((c) => c.id === this.circuito); this.circuito = CIRCUITOS[(i + d + n) % n].id; this.som('mover'); this.pinta(); this.ve(); }
  troca(m) { if (m === this.modo) return; this.modo = m; this.som('mover'); this.pinta(); this.ve(); }
  pinta() { setText(this.nome, CIRCUITOS.find((c) => c.id === this.circuito)?.nome || ''); for (const b of this.modos) b.setAttribute('aria-checked', b._v === this.modo); }
  /** Vai buscar o quadro que está escolhido; se entretanto se escolher outro, este já não se mostra. */
  async ve(calado = false) { // calado: a tabela que lá está serve até chegar a nova
    const n = ++this.pedidos, daqui = this.meus.filter((m) => m.circuito === this.circuito && m.modo === this.modo), espera = setTimeout(() => { if (n === this.pedidos && !calado) { this.corpo.replaceChildren(); setText(this.nota, diz('A ver os tempos')); } }, 250);
    try { const q = await quadro(this.circuito, this.modo, daqui.map((m) => m.guardado || m.tempo)); if (n !== this.pedidos) return; daqui.forEach((m, i) => { m.lugar = q.lugares[i]; m.total = q.total; }); this.mostra(q); } // o tempo de um pode ter feito descer o do outro
    catch { if (n === this.pedidos && !calado) { this.corpo.replaceChildren(); setText(this.nota, diz('Não foi possível ver o quadro. Confirma se tens internet.')); } } finally { clearTimeout(espera); }
  }
  mostra(q) {
    const eu = (l) => this.meus.some((m) => m.letras === l[0] && m.guardado === l[3] && m.circuito === this.circuito && m.modo === this.modo);
    this.corpo.replaceChildren(...q.topo.map((l, i) => h('tr', { class: eu(l) ? 'jog' : '' }, h('td', { class: 'p' }, String(i + 1)), h('td', { class: 'c' }, plate(l[2])), h('td', { class: 'l' }, l[0]), h('td', { class: 'w' }, pais(l[1])), h('td', { class: 'n' }, fmtTime(l[3] / 1000)))));
    setText(this.nota, !q.total ? diz('Ainda ninguém tem um tempo aqui. Podes ser tu o primeiro.') : q.total > 10 ? diz`${q.total} pessoas neste quadro` : ''); this.painel();
  }

  // ---------- três letras ----------
  pede() { const m = (this.vez = this.falta[0] || null); this.sitio = 0; this.erro = ''; if (m) { this.i = this.meus.indexOf(m); this.letras = proposta(this.i, m.nome); this.modo = m.modo; this.circuito = m.circuito; } this.painel(); }
  roda(k, d) { this.sitio = k; this.letras[k] = ABC[(ABC.indexOf(this.letras[k]) + d + 26) % 26]; this.erro = ''; this.som('mover'); this.painel(); }
  painel() {
    const m = this.vez, feitas = this.meus.filter((x) => x.letras).map((x) => h('p', { class: 'entrou' }, h('b', {}, x.letras), h('span', {}, x.lugar ? diz`${ord(x.lugar)} de ${x.total} no mundo` : ''), x.guardado < x.tempo ? h('small', {}, diz`O teu melhor continua a ser ${fmtTime(x.guardado / 1000)}`) : null)); this.root?.classList.toggle('escreve', !!m);
    const coluna = (k) => h('div', { class: k === this.sitio && !MOVEL ? 'aqui' : '' }, h('button', { type: 'button', 'aria-label': diz('Letra seguinte'), onclick: () => this.roda(k, 1) }, '▲'), h('b', { onclick: () => { this.sitio = k; this.painel(); } }, this.letras[k]), h('button', { type: 'button', 'aria-label': diz('Letra anterior'), onclick: () => this.roda(k, -1) }, '▼'));
    this.entrada?.replaceChildren(...feitas, ...(!m ? [] : [h('p', { class: 'volta-feita' }, h('b', {}, m.lugar ? ord(m.lugar) : ''), h('span', {}, m.lugar ? diz`do mundo, com ${fmtTime(m.tempo / 1000)}` : fmtTime(m.tempo / 1000), h('small', {}, m.nome))),
      h('div', { class: 'letras' }, [0, 1, 2].map(coluna), h('button', { type: 'button', class: 'guarda', disabled: !!this.aEnviar, onclick: () => this.guarda() }, this.aEnviar ? diz('A guardar') : diz('Guardar'))), h('p', { class: 'dica-letras' + (this.erro ? ' erro' : '') }, this.erro || (MOVEL ? diz('Escolhe três letras. Aparecem no quadro com o teu país.') : diz('Escreve três letras. Aparecem no quadro com o teu país.')))]));
    const t = (...l) => l.map((c) => key(c, 'mini-t')); this.teclas?.replaceChildren(...(MOVEL ? [] : m ? [h('span', {}, t('Enter'), diz('guardar')), h('span', {}, t('Escape'), diz('agora não'))] : [h('span', {}, t(KEYS[0].left, KEYS[0].right), diz('circuito')), h('span', {}, t(KEYS[0].up, KEYS[0].down), diz('quadro')), h('span', {}, t('Escape'), diz('voltar'))]));
  }
  async guarda() {
    const m = this.vez, letras = this.letras.join(''); if (!m || this.aEnviar) return; this.aEnviar = true; this.erro = ''; this.som('confirmar'); this.painel(); let q = null;
    try { q = await entra(m, letras, MOVEL); } catch (e) { this.erro = e.message === 'iniciais' ? diz('Essas letras não podem ser. Escolhe outras.') : e.message === 'tempo' ? diz('Este tempo não foi aceite.') : e.message === 'cheio' ? diz('Já puseste muitos tempos hoje. Volta amanhã.') : diz('Não foi possível guardar. Confirma se tens internet.'); }
    this.aEnviar = false; if (!q) { this.som('erro'); return this.painel(); }
    store.set('letras-' + this.i, letras); Object.assign(m, { letras, guardado: q.meu, lugar: q.lugares[0], total: q.total }); this.som('recorde'); this.falta.shift(); if (this.pedidos < 0) return; // já se fechou
    this.pedidos++; const o = this.falta[0]; if (o) { this.pede(); this.pinta(); this.ve(); } else { this.vez = null; this.modo = m.modo; this.circuito = m.circuito; this.pinta(); this.mostra(q); if (this.meus.length > 1) this.ve(true); }
  }

  tecla(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || /^(Tab|Shift|CapsLock|F\d)/.test(e.code) || (!this.vez && e.code === 'KeyF')) return; e.stopImmediatePropagation(); const cedo = e.timeStamp < this.t0 || performance.now() - this.t0 < 450, n = NAV[e.code]?.[0]; // as teclas de conduzir ainda podem vir carregadas
    if (this.vez) {
      e.preventDefault(); if (cedo) return; const letra = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : '';
      if (letra) { if (e.repeat) return; this.letras[this.sitio] = letra; this.sitio = Math.min(2, this.sitio + 1); this.erro = ''; this.som('mover'); this.painel(); }
      else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') this.roda(this.sitio, e.code === 'ArrowUp' ? 1 : -1); else if (e.code === 'ArrowLeft' || e.code === 'Backspace') { this.sitio = Math.max(0, this.sitio - 1); this.painel(); } else if (e.code === 'ArrowRight') { this.sitio = Math.min(2, this.sitio + 1); this.painel(); }
      else if (!e.repeat && /^(Enter|NumpadEnter|Space)$/.test(e.code)) this.guarda(); else if (!e.repeat && e.code === 'Escape') { this.som('voltar'); this.falta.shift(); this.pede(); this.pinta(); this.ve(); } return;
    }
    if (!n) return; e.preventDefault(); if (cedo) return;
    if (n === 'left' || n === 'right') this.pista(n === 'left' ? -1 : 1); else if (n === 'up' || n === 'down') this.troca(n === 'up' ? 'v' : 'f'); else if (!e.repeat) this.sai();
  }
}
