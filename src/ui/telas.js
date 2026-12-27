// Ecrãs fora do menu: carregamento, apresentação do circuito, pausa, resultados e barra da repetição.
import { TEAMS, KEYS, GAME } from '../core/config.js';
import { h, svg, setText, fmtTime, ord, codeOf, key, clamp, decimal } from './util.js';
import { PLAYER_COLORS } from './minimap.js';
import { APARELHO } from '../core/aparelho.js';
import { diz } from '../core/lingua.js';

export const plate = (t, cls = '') => h('span', { class: 'chapa ' + cls, style: { '--c1': TEAMS[t].primary, '--c2': TEAMS[t].secondary, '--c3': TEAMS[t].accent } }, h('b', {}, String(TEAMS[t].number)));
export const km = (m) => decimal((m / 1000).toFixed(3)) + ' km';

/** Traçado do menu (um ponto a cada 40 m) em curvas, para não se verem os cantos num ecrã grande. */
function suave(d) {
  const p = [...d.matchAll(/[ML]\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]), n = p.length, meio = (a, b) => `${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}`; if (n < 3) return d;
  let s = `M${p[0].join(' ')}L${meio(p[0], p[1])}`; for (let i = 1; i < n; i++) s += `Q${p[i].join(' ')} ${meio(p[i], p[(i + 1) % n])}`; return s + 'Z';
}
export function loadingScreen(spec) { // a barra de carregamento é uma volta ao circuito. spec: elemento de CIRCUITOS, com o traçado já calculado (a pista a sério ainda pode não existir)
  const d = suave(spec.mapa.d), [x, y, w, H] = spec.mapa.box, pad = 60; let line, car, pct, txt;
  const root = h('section', { class: 'tela carregar', role: 'progressbar', 'aria-label': diz('A carregar') },
    svg('svg', { class: 'volta-svg', viewBox: `${x - pad} ${y - pad} ${w + 2 * pad} ${H + 2 * pad}` }, svg('path', { d, class: 'fundo' }), (line = svg('path', { d, class: 'feito', pathLength: 1 })), (car = svg('circle', { r: 17, class: 'carro' }))),
    h('div', { class: 'carregar-txt' }, (pct = h('b', {}, '0')), h('div', {}, h('strong', {}, spec.nome), (txt = h('span', {}, diz('A preparar')))))) ;
  const total = line.getTotalLength(), set = (p, t) => { p = clamp(p, 0, 1); line.style.strokeDashoffset = 1 - p; const i = line.getPointAtLength(p * total); car.setAttribute('cx', i.x); car.setAttribute('cy', i.y); setText(pct, String(Math.round(p * 100))); root.setAttribute('aria-valuenow', Math.round(p * 100)); if (t) setText(txt, t); };
  set(0); return { root, set };
}

export function introScreen(track, info = {}) {
  const cars = info.cars || info.sim?.cars || [], order = info.order || info.sim?.order || cars.map((c) => c.id), laps = info.laps;
  return h('section', { class: 'tela intro' },
    h('div', { class: 'intro-nome' }, h('p', {}, info.subtitle || (track.id === 'cabo' ? GAME.subtitle : track.spec.local)), h('h2', {}, info.name || track.name),
      h('dl', {}, h('div', {}, h('dt', {}, diz('Volta')), h('dd', {}, km(track.length))), h('div', {}, h('dt', {}, diz('Curvas')), h('dd', {}, String(track.corners.length))), laps ? h('div', {}, h('dt', {}, diz('Corrida')), h('dd', {}, diz`${laps} voltas`)) : null)),
    order.length ? h('div', { class: 'grelha' }, h('h3', {}, diz('Grelha de partida')), h('ol', {}, order.map((id, k) => { const c = cars[id]; return c && h('li', { class: c.isPlayer ? 'jog' : '', style: { '--k': k, '--cj': PLAYER_COLORS[c.playerIndex] || '#fff' } }, h('em', {}, String(k + 1)), plate(c.teamIndex), h('div', {}, h('b', {}, c.name || TEAMS[c.teamIndex].driver), h('span', {}, TEAMS[c.teamIndex].name))); }))) : null,
    info.skip === false ? null : h('p', { class: 'saltar' }, APARELHO.movel ? diz('Toca para ir para a grelha') : [KEYS.map((K) => key(K.boost)), diz(' saltar para a grelha')]));
}

/** Teclas de um jogador, na posição em que estão no teclado. */
export function keyboardFor(p, name, small = false) {
  const K = KEYS[p], cap = (code, txt, cls) => h('div', { class: 'cap ' + cls }, key(code), h('span', {}, txt));
  return h('div', { class: 'teclado ' + (small ? 'peq' : ''), style: { '--cj': PLAYER_COLORS[p] } }, h('h3', {}, name),
    h('div', { class: 'direcao' }, cap(K.up, diz('Acelerar'), 'cima'), cap(K.left, diz('Esquerda'), 'esq'), cap(K.down, diz('Travar'), 'baixo'), cap(K.right, diz('Direita'), 'dir')),
    h('div', { class: 'extra' }, cap(K.boost, diz('Boost: mais força enquanto houver bateria'), 'forca'), cap(K.camera, diz('Mudar de câmara'), ''), cap(K.look, diz('Olhar para trás'), ''), cap(K.reset, diz('Voltar à pista'), ''), cap(K.pit, diz('Ir às boxes'), '')));
}

/** Lista de botões com navegação por teclado (as duas mãos: WASD e setas). */
export function buttonList(items, cls = '') { return h('div', { class: 'botoes ' + cls }, items.map(([id, label, extra]) => h('button', { type: 'button', 'data-id': id, class: 'botao' }, label, extra || null))); }

const SESSAO = { treino: [diz('o treino'), [['quali', diz('Ir para a qualificação')], ['corrida', diz('Ir para a corrida')]]], quali: [diz('a qualificação'), [['corrida', diz('Saltar para a corrida')]]], corrida: [diz('a corrida'), []] };
export function pauseScreen(names, session = 'corrida', juntos = false) {
  const [nome, extra] = SESSAO[session] || SESSAO.corrida;
  return h('section', { class: 'tela pausa', role: 'dialog', 'aria-label': diz('Pausa') }, h('div', { class: 'pausa-esq' }, h('h2', {}, juntos ? 'Menu' : diz('Pausa')), juntos ? h('p', { class: 'segue' }, diz('A corrida continua. O computador conduz por ti.')) : null, buttonList(juntos ? [['resume', diz('Voltar a conduzir')], ['pista', diz('Voltar à pista')], ['menu', diz('Sair da corrida')]] : [['resume', diz('Continuar')], ['restart', diz`Recomeçar ${nome}`], ...extra, ['menu', diz('Sair para o menu')]])), h('div', { class: 'pausa-dir' }, names.map((n, i) => keyboardFor(i, n, true))));
}

export function resultsScreen(rows, info, track, record) {
  const norm = rows.map((r, i) => { const T = r.teamIndex ?? 0; return { ...r, position: r.position ?? i + 1, teamIndex: T, name: r.name || TEAMS[T].driver, time: r.time ?? r.finishTime ?? r.totalTime ?? 0, bestLap: r.bestLap || 0, laps: r.laps ?? 0 }; }).sort((a, b) => a.position - b.position);
  const w = norm[0], fast = norm.reduce((m, r) => (r.bestLap > 0 && (!m || r.bestLap < m.bestLap) ? r : m), null), you = norm.filter((r) => r.isPlayer && r.playerIndex < (info?.locais ?? 2)); // com amigos, o título é sobre quem está neste ecrã
  const gap = (r) => (r.retired ? diz('Desistiu') : r === w ? fmtTime(r.time) : r.gapLaps > 0 ? `+${r.gapLaps} ${r.gapLaps > 1 ? diz('voltas') : diz('volta')}` : '+' + ((r.gap ?? r.time - w.time) || 0).toFixed(3));
  const title = you.length === 1 ? (you[0].position === 1 ? diz('Vitória!') : diz`${ord(you[0].position)} lugar`) : you.length === 2 ? (you[0].position < 4 && you[1].position < 4 ? diz('Os dois no pódio!') : diz`${you[0].name} ganha o duelo`) : diz('Resultado');
  const step = (r, n) => r && h('div', { class: `degrau d${n} ${r.isPlayer ? 'jog' : ''}`, style: { '--cj': PLAYER_COLORS[r.playerIndex] || '#fff', '--c1': TEAMS[r.teamIndex].primary, '--c2': TEAMS[r.teamIndex].secondary, '--c3': TEAMS[r.teamIndex].accent } }, h('b', {}, r.name), h('span', {}, TEAMS[r.teamIndex].name), h('div', { class: 'bloco' }, h('i', {}, String(n))));
  const quali = info?.session === 'quali', V = info?.mundo, novo = V?.regras && V.lista.some((v) => v.tempo && !v.letras), mundo = V?.regras && V.lista.some((v) => v.tempo) ? ['mundo', novo ? diz('Entrar no quadro') : diz('Quadro mundial')] : null; if (quali) return qualiScreen(norm, record, APARELHO.movel ? null : mundo); // no telemóvel não cabe: a volta da qualificação fica para o fim da corrida
  const rep = info?.canReplay === false ? null : ['replay', diz('Repetição')], btn = (info?.juntos ? [novo && mundo, rep, info.juntos === 'lider' ? ['outra', diz('Correr outra vez')] : null, !novo && mundo, ['menu', diz('Voltar à sala')]] : [novo && mundo, rep, ['restart', diz('Correr outra vez')], !novo && mundo, ['menu', 'Menu']]).filter(Boolean);
  return h('section', { class: 'tela resultados', role: 'dialog', 'aria-label': diz('Resultados') },
    h('div', { class: 'res-esq' }, h('h2', {}, title), record ? h('p', { class: 'recorde' }, diz`Novo recorde da pista: ${fmtTime(record.time)}, ${record.name}`) : null, h('div', { class: 'no-mundo' }), h('div', { class: 'podio' }, step(norm[1], 2), step(w, 1), step(norm[2], 3))),
    h('div', { class: 'res-dir' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', { colspan: 2 }, diz('Piloto')), h('th', { class: 'n' }, diz('Tempo')), h('th', { class: 'n' }, diz('Melhor volta')), h('th', { class: 'n' }, diz('Pontos')))),
      h('tbody', {}, norm.map((r) => h('tr', { class: r.isPlayer ? 'jog' : '', style: { '--cj': PLAYER_COLORS[r.playerIndex] || '#fff' } }, h('td', { class: 'p' }, String(r.position)), h('td', { class: 'c' }, plate(r.teamIndex)), h('td', { class: 'q' }, h('b', {}, r.name), h('span', {}, TEAMS[r.teamIndex].name)), h('td', { class: 'n' }, gap(r), r.pen ? h('small', { class: 'castigo' }, ` +${r.pen} s`) : null), h('td', { class: 'n ' + (r === fast ? 'roxo' : '') }, fmtTime(r.bestLap)), h('td', { class: 'n' }, r.points ? String(r.points) : '')))))),
    buttonList(btn, 'deitados'));
}

/** Resultado da qualificação: os três primeiros, a grelha desenhada como na pista (pole à frente, à esquerda) e as voltas de cada pessoa. */
function qualiScreen(rows, record, mundo) {
  const you = rows.filter((r) => r.isPlayer), pole = rows[0], um = you.length === 1 ? you[0].position : 0, title = pole.isPlayer ? diz`${pole.name} na pole!` : um ? diz`Partes em ${ord(um)}` : diz('Grelha de partida');
  const tempo = (r) => (!r.bestLap ? diz('sem tempo') : r === pole ? fmtTime(r.bestLap) : '+' + (r.bestLap - pole.bestLap).toFixed(3)), li = (r, cls, ...kids) => h('li', { class: `${cls} ${r.isPlayer ? 'jog' : ''}`, style: { '--cj': PLAYER_COLORS[r.playerIndex] || '#fff' } }, h('em', {}, String(r.position)), plate(r.teamIndex), ...kids);
  return h('section', { class: 'tela resultados quali', role: 'dialog', 'aria-label': diz('Qualificação') },
    h('div', { class: 'res-esq' }, h('h2', {}, title), record ? h('p', { class: 'recorde' }, diz`Novo recorde da pista: ${fmtTime(record.time)}, ${record.name}`) : null,
      h('ol', { class: 'tres' }, rows.slice(0, 3).map((r) => li(r, 'm' + r.position, h('div', {}, h('b', {}, r.name), h('span', {}, TEAMS[r.teamIndex].name)), h('strong', {}, tempo(r))))),
      h('div', { class: 'tentativas' }, you.map((r) => h('p', {}, h('b', {}, r.name), (r.lapTimes || []).map((t, i) => h('span', { class: t === r.bestLap ? 'conta' : '' }, diz`${i + 1}.ª volta ${fmtTime(t)}`)))))),
    h('div', { class: 'res-dir' }, h('ol', { class: 'filas', 'aria-label': diz('Grelha de partida') }, rows.map((r) => li(r, '', h('div', {}, h('b', {}, r.name), h('span', {}, tempo(r))))))),
    buttonList([['corrida', um === 1 ? diz('Correr a partir da pole') : um ? diz`Correr a partir do ${ord(um)} lugar` : diz('Ir para a corrida')], ['restart', diz('Repetir a qualificação')], mundo, ['menu', 'Menu']].filter(Boolean), 'deitados'));
}

export function replayBar() { let bar, cap; const root = h('div', { class: 'repeticao' }, h('b', {}, diz('Repetição')), (cap = h('span', {}, '')), h('div', { class: 'fita' }, (bar = h('i'))), APARELHO.movel ? h('button', { type: 'button', class: 'sair' }, diz('Voltar aos resultados')) : h('span', { class: 'sair' }, key('Escape', 'mini-t'), diz('voltar aos resultados'))); return { root, set(f, t) { if (f != null) bar.style.transform = `scaleX(${clamp(f, 0, 1)})`; root.classList.toggle('comfita', f != null); if (t != null) setText(cap, t); } }; }
