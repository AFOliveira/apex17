// Utilitários da interface: criação de DOM, formatação de tempos, teclas desenhadas e contorno do circuito.
import { TEAMS } from '../core/config.js';
import { diz, EN } from '../core/lingua.js';

const SVG = 'http://www.w3.org/2000/svg';
function build(node, attrs, kids) {
  for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else if (k === 'style' && typeof v === 'object') for (const s in v) node.style.setProperty(s, v[s]); else node.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) node.append(c.nodeType ? c : String(c));
  return node;
}
export const h = (tag, attrs = {}, ...kids) => build(document.createElement(tag), attrs, kids);
export const svg = (tag, attrs = {}, ...kids) => build(document.createElementNS(SVG, tag), attrs, kids);

/** Só escrevem no DOM quando o valor muda. */
export function setText(node, v) { if (node._t !== v) { node._t = v; node.textContent = v; } }
export function setClass(node, name, on) { const k = '_c' + name; on = !!on; if (node[k] !== on) { node[k] = on; node.classList.toggle(name, on); } }
export function setVar(node, prop, v) { const k = '_s' + prop; if (node[k] !== v) { node[k] = v; node.style.setProperty(prop, v); } }

const p2 = (n) => (n < 10 ? '0' + n : '' + n), p3 = (n) => (n < 10 ? '00' + n : n < 100 ? '0' + n : '' + n);
export function fmtTime(t, empty = '-:--.---') { if (!(t > 0) || !isFinite(t)) return empty; const ms = Math.round(t * 1000), m = Math.floor(ms / 60000); return `${m}:${p2(Math.floor(ms / 1000) % 60)}.${p3(ms % 1000)}`; }
export function fmtSector(t) { return t > 0 && isFinite(t) ? (t >= 60 ? fmtTime(t) : t.toFixed(3)) : ''; }
export function fmtGap(g, dec = 1) { return g > 0 && isFinite(g) ? (g >= 100 ? '+' + Math.round(g) : '+' + g.toFixed(dec)) : ''; }
export const ord = (n) => (EN ? n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th') : `${n}.º`);
/** Números com vírgula em português e ponto em inglês. */
export const decimal = (t) => (EN ? t : t.replace('.', ','));
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Código de três letras: equipa para a IA, nome para os jogadores (Jogador 1 → JG1). */
export function codeOf(car) {
  if (!car.isPlayer) return TEAMS[car.teamIndex].sigla || TEAMS[car.teamIndex].code;
  const m = /^\s*(?:jogador|player)\s*(\d)/i.exec(car.name || ''); if (m) return (EN ? 'PL' : 'JG') + m[1];
  const n = (car.name || '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toUpperCase(); return n ? n.slice(0, 3) : TEAMS[car.teamIndex].code;
}

// ---------- teclas desenhadas ----------
const LABEL = { Space: diz('Espaço'), Enter: 'Enter', Escape: 'Esc', Period: '.', Comma: ',', Backspace: 'Backspace' };
const ROT = { ArrowUp: 0, ArrowRight: 90, ArrowDown: 180, ArrowLeft: 270 };
const NAME = { ArrowUp: diz('Seta para cima'), ArrowDown: diz('Seta para baixo'), ArrowLeft: diz('Seta para a esquerda'), ArrowRight: diz('Seta para a direita'), Period: diz('Ponto'), Comma: diz('Vírgula') };
export const keyLabel = (code) => LABEL[code] || code.replace(/^Key|^Digit/, '');
export function key(code, cls = '') {
  const wide = code === 'Space' || code === 'Enter' || code === 'Backspace';
  const inner = code in ROT ? svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': true, style: `transform:rotate(${ROT[code]}deg)` }, svg('path', { d: 'M10 3 16.5 10.5H12.2V17H7.8V10.5H3.5Z', fill: 'currentColor' })) : keyLabel(code);
  return h('kbd', { class: `tecla ${wide ? 'larga' : ''} ${cls}`, 'data-code': code, 'aria-label': NAME[code] || keyLabel(code) }, inner);
}

// ---------- circuito ----------
let outline = null;
/** Contorno do circuito em SVG: { d, box:[x,y,w,h], at(s) }. Mundo x → x, z → y. */
/** Cada circuito tem o seu recorde (o primeiro mantém a chave antiga). */
export const chaveRecorde = (id) => (!id || id === 'cabo' ? 'recorde' : 'recorde-' + id);
export function trackOutline(track) {
  if (outline?.track === track) return outline;
  const n = track.n, st = 6; let d = '', x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < n; i += st) { const x = track.px[i], y = track.pz[i]; d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return (outline = { track, d: d + 'Z', box: [x0, y0, x1 - x0, y1 - y0], at: (s) => { const i = track.index(s); return [track.px[i], track.pz[i], track.lx[i], track.lz[i], track.tx[i], track.tz[i]]; } });
}
/** Troço [a, b] em metros, deslocado off metros para a esquerda. */
export function trackPart(track, a, b, off = 0) {
  const L = track.wrap(b - a) || track.length, m = Math.max(1, Math.ceil(L / 8)); let d = '';
  for (let k = 0; k <= m; k++) { const i = track.index(a + (L * k) / m); d += (k ? 'L' : 'M') + (track.px[i] + track.lx[i] * off).toFixed(1) + ' ' + (track.pz[i] + track.lz[i] * off).toFixed(1); }
  return d;
}

// ---------- memória local ----------
export const store = {
  get(k, def = null) { try { const v = localStorage.getItem('apex17.' + k); return v ? JSON.parse(v) : def; } catch { return def; } },
  set(k, v) { try { localStorage.setItem('apex17.' + k, JSON.stringify(v)); } catch { /* sem armazenamento: segue sem lembrar */ } },
};
