// Atlas de publicidade, equipas e sinalética (4096x2048), desenhado em canvas. Marcas todas inventadas.
import * as THREE from 'three';
import { soltaCanvas } from '../../render/memoria.js';
import { TEAMS } from '../../core/config.js';
import { diz } from '../../core/lingua.js';

const W = 4096, H = 2048, TAU = Math.PI * 2;
const F = '"Arial Black", "Liberation Sans", Arial, sans-serif', FN = '"Liberation Sans Narrow", "Arial Narrow", Arial, sans-serif';

// símbolos: desenhados num quadrado unitário centrado em (0,0), raio ~0.5
const G = {
  pneu(c, a, b) { c.fillStyle = a; c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.fill(); c.fillStyle = b; for (let i = 0; i < 9; i++) { c.save(); c.rotate((i / 9) * TAU); c.beginPath(); c.moveTo(0.2, -0.05); c.lineTo(0.42, 0.02); c.lineTo(0.42, 0.13); c.lineTo(0.2, 0.06); c.fill(); c.restore(); } c.beginPath(); c.arc(0, 0, 0.12, 0, TAU); c.fill(); },
  nuvem(c, a, b) { c.fillStyle = a; c.beginPath(); c.arc(-0.2, 0.08, 0.2, 0, TAU); c.arc(0.04, -0.1, 0.27, 0, TAU); c.arc(0.28, 0.08, 0.19, 0, TAU); c.fill(); c.fillRect(-0.22, 0.05, 0.5, 0.225); c.strokeStyle = b; c.lineWidth = 0.07; c.beginPath(); c.arc(0.04, 0.02, 0.13, 0.9, 5.4); c.stroke(); },
  gota(c, a, b) { c.fillStyle = a; c.beginPath(); c.moveTo(0, -0.52); c.bezierCurveTo(0.14, -0.2, 0.4, 0, 0.36, 0.24); c.arc(0, 0.2, 0.36, 0.1, Math.PI - 0.1); c.bezierCurveTo(-0.4, 0, -0.14, -0.2, 0, -0.52); c.fill(); c.fillStyle = b; c.beginPath(); c.moveTo(0.06, -0.2); c.lineTo(-0.16, 0.16); c.lineTo(0, 0.16); c.lineTo(-0.06, 0.44); c.lineTo(0.18, 0.06); c.lineTo(0.02, 0.06); c.fill(); },
  relogio(c, a, b) { c.strokeStyle = a; c.lineWidth = 0.09; c.beginPath(); c.arc(0, 0, 0.44, 0, TAU); c.stroke(); c.fillStyle = a; for (let i = 0; i < 12; i++) { c.save(); c.rotate((i / 12) * TAU); c.fillRect(-0.018, -0.36, 0.036, i % 3 ? 0.06 : 0.12); c.restore(); } c.strokeStyle = b; c.lineWidth = 0.06; c.lineCap = 'round'; c.beginPath(); c.moveTo(0.16, -0.18); c.lineTo(0, 0); c.lineTo(-0.2, -0.12); c.stroke(); },
  ave(c, a, b) { c.fillStyle = a; c.beginPath(); c.moveTo(-0.55, 0.05); c.quadraticCurveTo(-0.1, -0.02, 0.12, -0.42); c.quadraticCurveTo(0.2, -0.1, 0.55, -0.08); c.quadraticCurveTo(0.2, 0.04, 0.08, 0.3); c.quadraticCurveTo(0, 0.1, -0.55, 0.05); c.fill(); c.fillStyle = b; c.beginPath(); c.moveTo(-0.36, 0.16); c.quadraticCurveTo(0, 0.16, 0.04, 0.42); c.quadraticCurveTo(-0.1, 0.26, -0.36, 0.16); c.fill(); },
  sol(c, a, b) { c.fillStyle = a; for (let i = 0; i < 12; i++) { c.save(); c.rotate((i / 12) * TAU); c.beginPath(); c.moveTo(-0.055, -0.3); c.lineTo(0, i % 2 ? -0.42 : -0.52); c.lineTo(0.055, -0.3); c.fill(); c.restore(); } c.beginPath(); c.arc(0, 0, 0.26, 0, TAU); c.fill(); c.fillStyle = b; c.beginPath(); c.arc(0, 0.02, 0.17, 0, Math.PI); c.fill(); },
  batata(c, a, b) { c.save(); c.rotate(-0.4); c.fillStyle = a; c.beginPath(); c.ellipse(0, 0, 0.5, 0.36, 0, 0, TAU); c.fill(); c.strokeStyle = b; c.lineWidth = 0.05; for (let i = -2; i <= 2; i++) { c.beginPath(); c.ellipse(i * 0.15, 0, 0.05, 0.28 - Math.abs(i) * 0.05, 0, -1.4, 1.4); c.stroke(); } c.restore(); },
  foguete(c, a, b) { c.save(); c.rotate(0.6); c.fillStyle = a; c.beginPath(); c.moveTo(0, -0.55); c.quadraticCurveTo(0.24, -0.25, 0.17, 0.24); c.lineTo(-0.17, 0.24); c.quadraticCurveTo(-0.24, -0.25, 0, -0.55); c.fill(); c.fillStyle = b; c.beginPath(); c.moveTo(0.17, 0.02); c.lineTo(0.36, 0.34); c.lineTo(0.15, 0.24); c.moveTo(-0.17, 0.02); c.lineTo(-0.36, 0.34); c.lineTo(-0.15, 0.24); c.fill(); c.beginPath(); c.arc(0, -0.16, 0.085, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-0.1, 0.27); c.lineTo(0, 0.55); c.lineTo(0.1, 0.27); c.fill(); c.restore(); },
  orbita(c, a, b) { c.fillStyle = a; c.beginPath(); c.arc(0, 0, 0.24, 0, TAU); c.fill(); c.strokeStyle = b; c.lineWidth = 0.055; for (const r of [0.5, -0.5]) { c.beginPath(); c.ellipse(0, 0, 0.5, 0.17, r, 0, TAU); c.stroke(); } },
  pixel(c, a, b) { const m = ['01110', '11111', '10101', '11111', '01010']; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (m[y][x] === '1') { c.fillStyle = (x + y) % 2 ? a : b; c.fillRect(-0.45 + x * 0.18, -0.45 + y * 0.18, 0.165, 0.165); } },
  losango(c, a, b) { c.fillStyle = a; for (let i = 0; i < 3; i++) { c.beginPath(); const y = -0.2 + i * 0.2; c.moveTo(-0.45, y); c.lineTo(0, y - 0.24); c.lineTo(0.45, y); c.lineTo(0, y + 0.24); c.fill(); c.fillStyle = i ? a : b; } },
  onda(c, a, b) { c.strokeStyle = a; c.lineWidth = 0.13; c.lineCap = 'round'; for (let k = 0; k < 3; k++) { if (k === 2) c.strokeStyle = b; c.beginPath(); for (let i = 0; i <= 20; i++) { const x = -0.45 + i * 0.045, y = -0.24 + k * 0.24 + Math.sin(i * 0.63) * 0.08; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); } },
  bandeira(c, a, b) { for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) { c.fillStyle = (x + y) % 2 ? a : b; c.fillRect(-0.45 + x * 0.18, -0.36 + y * 0.18 + Math.sin(x) * 0.04, 0.182, 0.182); } },
  folha(c, a, b) { c.fillStyle = a; c.beginPath(); c.moveTo(-0.4, 0.42); c.quadraticCurveTo(-0.5, -0.42, 0.45, -0.45); c.quadraticCurveTo(0.45, 0.42, -0.4, 0.42); c.fill(); c.strokeStyle = b; c.lineWidth = 0.05; c.beginPath(); c.moveTo(-0.42, 0.46); c.quadraticCurveTo(-0.1, 0.05, 0.3, -0.28); c.stroke(); },
  hexa(c, a, b) { c.fillStyle = a; c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(Math.cos(i * TAU / 6) * 0.5, Math.sin(i * TAU / 6) * 0.5); c.fill(); c.fillStyle = b; c.beginPath(); c.moveTo(-0.22, 0.24); c.lineTo(-0.02, -0.28); c.lineTo(0.06, -0.06); c.lineTo(0.24, -0.06); c.lineTo(-0.02, 0.3); c.lineTo(-0.06, 0.04); c.fill(); },
  mola(c, a, b) { c.strokeStyle = a; c.lineWidth = 0.1; c.beginPath(); for (let i = 0; i <= 60; i++) { const t = i / 60, r = 0.08 + t * 0.4, g = t * 13; c.lineTo(Math.cos(g) * r, Math.sin(g) * r); } c.stroke(); c.fillStyle = b; c.beginPath(); c.arc(0, 0, 0.1, 0, TAU); c.fill(); },
};
// nome, lema, fundo, texto, símbolo, cor do símbolo, cor secundária, itálico
export const SPONSORS = [
  ['KORVEX', diz('PNEUS'), '#f2c200', '#111111', 'pneu', '#111111', '#f2c200', 1], ['NIMBRA', 'CLOUD', '#0b3fd1', '#ffffff', 'nuvem', '#ffffff', '#0b3fd1', 0],
  ['TARVO', diz('LUBRIFICANTES'), '#c8141e', '#ffffff', 'gota', '#ffffff', '#c8141e', 1], ['OQUANA', diz('RELÓGIOS'), '#0d3b2c', '#efe3bd', 'relogio', '#d9b45a', '#ffffff', 0],
  ['ZEFIRA', diz('LINHAS AÉREAS'), '#f4f6f8', '#14285f', 'ave', '#e4262f', '#14285f', 1], ['LUMENA', diz('ENERGIA'), '#ff6a00', '#ffffff', 'sol', '#ffffff', '#ff6a00', 0],
  ['BATATOLA', 'SNACKS', '#e3122b', '#ffd91a', 'batata', '#ffd91a', '#c26a00', 0], ['FOGUETÃO', diz('GELADOS'), '#17a7e0', '#ffffff', 'foguete', '#ffffff', '#ff2f6d', 1],
  ['QUASARIS', 'TELECOM', '#2a1160', '#ffffff', 'orbita', '#ff3fb4', '#3fe6ff', 0], ['PIXELUME', diz('JOGOS'), '#101418', '#6dff5a', 'pixel', '#6dff5a', '#ffffff', 0],
  ['ARDOSA', diz('BANCO'), '#28323c', '#ffffff', 'losango', '#e0b64c', '#ffffff', 0], ['MAREJA', diz('SURF & MAR'), '#ffffff', '#00758f', 'onda', '#00a7c4', '#ff8a3c', 1],
  ['VERDELHO', diz('SUMOS'), '#5fb11f', '#ffffff', 'folha', '#ffffff', '#2f6b0a', 0], ['TRONIX', diz('BATERIAS'), '#1a1a1c', '#ffcc00', 'hexa', '#ffcc00', '#1a1a1c', 1],
  ['ESPIRAL', diz('CAFÉ'), '#5b2c16', '#f6e3c5', 'mola', '#f6e3c5', '#e07a2f', 0], [diz('GP DO CABO'), diz('CIRCUITO DO CABO · 2026'), '#0e1726', '#ffffff', 'bandeira', '#ffffff', '#e4262f', 1],
];

const uv = (x, y, w, h, p = 1.5) => [(x + p) / W, 1 - (y + h - p) / H, (x + w - p) / W, 1 - (y + p) / H];
export const R = { strip: [], panel: [], team: [], sign: {}, flag: [], white: null, screen: null };

function fit(c, txt, font, size, maxW) { c.font = font.replace('$', size); const w = c.measureText(txt).width; if (w > maxW) { size *= maxW / w; c.font = font.replace('$', size); } return Math.min(w, maxW); }
function logo(c, sp, x, y, w, h, stack) {
  const [name, tag, , fg, sym, a, b, it] = sp; c.save(); c.translate(x, y); c.textBaseline = 'middle';
  if (stack) { // símbolo em cima, nome em baixo
    const s = h * 0.44; c.save(); c.translate(w / 2, h * 0.32); c.scale(s, s); G[sym](c, a, b); c.restore(); c.fillStyle = fg; c.textAlign = 'center'; fit(c, name, `${it ? 'italic ' : ''}900 $px ${F}`, h * 0.27, w * 0.9); c.fillText(name, w / 2, h * 0.7); fit(c, tag, `bold $px ${FN}`, h * 0.1, w * 0.8); c.fillText(tag, w / 2, h * 0.89);
  } else {
    const s = h * 0.74; c.fillStyle = fg; const tw = fit(c, name, `${it ? 'italic ' : ''}900 $px ${F}`, h * 0.62, w - s * 1.6), x0 = (w - tw - s * 1.22) / 2; c.save(); c.translate(x0 + s / 2, h / 2); c.scale(s, s); G[sym](c, a, b); c.restore();
    c.textAlign = 'left'; c.fillStyle = fg; c.fillText(name, x0 + s * 1.22, h * 0.45); fit(c, tag, `bold $px ${FN}`, h * 0.16, tw); c.fillText(tag, x0 + s * 1.24, h * 0.84);
  }
  c.restore();
}
const lum = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };

/** Nome do grande prémio que aparece nos arcos e nos ecrãs. */
const premio = (t) => (!t || t.id === 'cabo' ? diz('DO CABO') : t.name.split('-')[0].toUpperCase());

export function createAtlas({ aniso = 16, half = false, direto = false, track = null } = {}) { // direto: desenha logo a metade do tamanho, sem um canvas de 33 MB pelo meio
  const PUB = SPONSORS.slice(); if (track) { PUB[15] = PUB[15].slice(); PUB[15][0] = diz`GP ${premio(track)}`; PUB[15][1] = `${track.spec?.local ?? ''} · 2026`.toUpperCase(); }
  const cv = document.createElement('canvas'), kd = direto ? 0.5 : 1; cv.width = W * kd; cv.height = H * kd; const c = cv.getContext('2d'); if (direto) c.scale(kd, kd); c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  // 8 faixas de muro 8:1 (8 m x 1 m) com dois logótipos cada
  for (let i = 0; i < 8; i++) { const sp = SPONSORS[i], y = i * 256; c.save(); c.beginPath(); c.rect(0, y, 2048, 256); c.clip(); c.fillStyle = sp[2]; c.fillRect(0, y, 2048, 256); logo(c, sp, 20, y + 8, 984, 240, false); logo(c, sp, 1044, y + 8, 984, 240, false); c.restore(); R.strip.push(uv(0, y, 2048, 256)); }
  // 16 painéis 2:1
  for (let i = 0; i < 16; i++) { const sp = PUB[i], x = 2048 + (i % 4) * 512, y = (i >> 2) * 256; c.save(); c.beginPath(); c.rect(x, y, 512, 256); c.clip(); c.fillStyle = sp[2]; c.fillRect(x, y, 512, 256); logo(c, sp, x + 14, y + 8, 484, 240, true); c.restore(); R.panel.push(uv(x, y, 512, 256)); }
  // 10 placas de equipa 8:1
  TEAMS.forEach((t, i) => { const x = 2048 + (i % 2) * 1024, y = 1024 + (i >> 1) * 128; c.save(); c.beginPath(); c.rect(x, y, 1024, 128); c.clip(); c.fillStyle = t.primary; c.fillRect(x, y, 1024, 128); c.fillStyle = t.secondary; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 170, y); c.lineTo(x + 120, y + 128); c.lineTo(x, y + 128); c.fill(); c.fillStyle = t.accent; c.beginPath(); c.moveTo(x + 178, y); c.lineTo(x + 192, y); c.lineTo(x + 142, y + 128); c.lineTo(x + 128, y + 128); c.fill();
    c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = lum(t.secondary) > 0.5 ? '#111111' : '#ffffff'; c.font = `italic 900 84px ${F}`; c.fillText(t.number, x + 72, y + 68); c.textAlign = 'left'; c.fillStyle = lum(t.primary) > 0.5 ? '#111111' : '#ffffff'; fit(c, t.full.toUpperCase(), `italic 900 $px ${F}`, 76, 790); c.fillText(t.full.toUpperCase(), x + 212, y + 68); c.restore(); R.team.push(uv(x, y, 1024, 128)); });
  // sinalética 128x128
  const cell = (i, f) => { const x = 2048 + (i % 16) * 128, y = 1664 + ((i / 16) | 0) * 128; c.save(); c.beginPath(); c.rect(x, y, 128, 128); c.clip(); c.translate(x, y); f(c); c.restore(); return uv(x, y, 128, 128); };
  const txt = (s, bg, fg, size = 58) => (k) => { k.fillStyle = bg; k.fillRect(0, 0, 128, 128); k.fillStyle = fg; k.textAlign = 'center'; k.textBaseline = 'middle'; fit(k, s, `900 $px ${F}`, size, 112); k.fillText(s, 64, 68); };
  let q = 0; for (const n of ['200', '150', '100', '50']) R.sign[n] = cell(q++, (k) => { k.fillStyle = '#ffffff'; k.fillRect(0, 0, 128, 128); k.strokeStyle = '#111'; k.lineWidth = 6; k.strokeRect(5, 5, 118, 118); k.fillStyle = '#111'; k.textAlign = 'center'; k.textBaseline = 'middle'; fit(k, n, `900 $px ${F}`, 70, 104); k.fillText(n, 64, 69); });
  R.sign.drs = cell(q++, txt('DRS', '#0d9b45', '#ffffff')); R.sign.green = cell(q++, (k) => { k.fillStyle = '#0a0f0b'; k.fillRect(0, 0, 128, 128); for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) { k.fillStyle = '#25ff6a'; k.beginPath(); k.arc(9 + x * 10, 9 + y * 10, 3.7, 0, TAU); k.fill(); } });
  R.sign.black = cell(q++, txt('', '#0c0d0f', '#fff')); R.sign.check = cell(q++, (k) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { k.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; k.fillRect(x * 16, y * 16, 16, 16); } });
  R.sign.belt = cell(q++, (k) => { for (let x = 0; x < 2; x++) { k.fillStyle = x ? '#f1f1ef' : '#d01522'; k.fillRect(x * 64, 0, 64, 128); } }); R.sign.beltBlue = cell(q++, (k) => { for (let x = 0; x < 2; x++) { k.fillStyle = x ? '#f1f1ef' : '#1b4fc0'; k.fillRect(x * 64, 0, 64, 128); } });
  R.sign.exit = cell(q++, txt(diz('SAÍDA'), '#0b7a3b', '#fff', 40)); R.sign.p1 = cell(q++, txt('1', '#e8b923', '#111', 90)); R.sign.p2 = cell(q++, txt('2', '#b9c0c6', '#111', 90)); R.sign.p3 = cell(q++, txt('3', '#b0703a', '#111', 90)); R.sign.fia = cell(q++, txt(diz('BOXES'), '#0e1726', '#fff', 40));
  R.sign.led = cell(q++, (k) => { k.fillStyle = '#fff'; k.fillRect(0, 0, 128, 128); });
  // bandeiras das equipas 128x128 + bandeira de xadrez
  TEAMS.forEach((t, i) => R.flag.push(cell(16 + i, (k) => { k.fillStyle = t.primary; k.fillRect(0, 0, 128, 128); k.fillStyle = t.secondary; k.beginPath(); k.moveTo(0, 128); k.lineTo(128, 30); k.lineTo(128, 74); k.lineTo(50, 128); k.fill(); k.fillStyle = t.accent; k.beginPath(); k.moveTo(56, 128); k.lineTo(128, 80); k.lineTo(128, 92); k.lineTo(74, 128); k.fill(); k.fillStyle = lum(t.primary) > 0.5 ? '#111' : '#fff'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = `italic 900 40px ${F}`; k.fillText(t.code, 56, 36); })));
  R.flag.push(R.sign.check);
  for (let n = 1; n <= 20; n++) R.sign['c' + n] = cell(n < 18 ? 26 + n : [46, 47, 26][n - 18], txt(String(n), '#ffffff', '#c8141e', 78)); // número da curva
  R.sign.clock = cell(44, (k) => { k.fillStyle = '#f7f7f4'; k.fillRect(0, 0, 128, 128); k.translate(64, 64); k.scale(118, 118); G.relogio(k, '#111', '#c8141e'); });
  R.sign.tower = cell(45, (k) => { k.fillStyle = '#07080a'; k.fillRect(0, 0, 128, 128); }); R.white = R.sign.led;
  const tex = new THREE.CanvasTexture(half ? shrink(cv) : cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; tex.needsUpdate = true; if (direto) soltaCanvas(tex); return tex;
}
function shrink(cv) { const h = document.createElement('canvas'); h.width = cv.width / 2; h.height = cv.height / 2; const c = h.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(cv, 0, 0, h.width, h.height); return h; }

/** Imagem por omissão dos ecrãs gigantes. */
export function createScreenTexture(track, leve = false) {
  const cv = document.createElement('canvas'), kd = leve ? 0.5 : 1; cv.width = 1024 * kd; cv.height = 576 * kd; const c = cv.getContext('2d'); if (leve) c.scale(kd, kd); const g = c.createLinearGradient(0, 0, 1024, 576); g.addColorStop(0, '#0a1a3c'); g.addColorStop(0.6, '#13408f'); g.addColorStop(1, '#0c9db0'); c.fillStyle = g; c.fillRect(0, 0, 1024, 576);
  c.globalAlpha = 0.16; c.fillStyle = '#fff'; for (let i = -4; i < 12; i++) { c.beginPath(); c.moveTo(i * 120, 576); c.lineTo(i * 120 + 260, 0); c.lineTo(i * 120 + 300, 0); c.lineTo(i * 120 + 40, 576); c.fill(); } c.globalAlpha = 1;
  c.fillStyle = '#e4262f'; c.fillRect(0, 0, 1024, 74); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.font = `italic 900 40px ${F}`; c.fillText(diz`GRANDE PRÉMIO ${premio(track)}`, 28, 40); c.textAlign = 'right'; c.fillText(diz('DIRETO'), 996, 40); c.textAlign = 'left';
  TEAMS.forEach((t, i) => { const y = 92 + i * 46; c.fillStyle = i % 2 ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.6)'; c.fillRect(28, y, 470, 42); c.fillStyle = t.primary; c.fillRect(78, y + 4, 10, 34); c.fillStyle = '#fff'; c.font = `900 26px ${F}`; c.fillText(String(i + 1), 40, y + 22); c.font = `bold 26px ${FN}`; c.fillText(t.driver, 102, y + 22); c.textAlign = 'right'; c.fillText(i ? '+' + (i * 0.317 + (i * i * 7 % 10) / 90).toFixed(3) : diz('LÍDER'), 486, y + 22); c.textAlign = 'left'; });
  c.save(); c.translate(760, 300); c.scale(330, 330); G.bandeira(c, '#ffffff', '#111111'); c.restore(); c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = `italic 900 58px ${F}`; c.fillText('APEX 17', 760, 500);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
