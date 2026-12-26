// Texturas do pódio, todas desenhadas em canvas: atlas dos pilotos e degraus (redesenhado em start), painel de fundo, ruído e espuma.
import * as THREE from 'three';
import { TEAMS } from '../core/config.js';
import { LOGOS, STYLE, drawHelmet } from '../car/liveries.js';
import { url } from '../core/assets.js';
import { diz } from '../core/lingua.js';

export const AW = 2048, AH = 1024; // atlas
export const LARGA = 'Podio Larga', ESTREITA = 'Podio Estreita';
export async function carregaLetras() {
  await Promise.all([[LARGA, 'SpecialGothicExpandedOne'], [ESTREITA, 'SpecialGothicCondensedOne']].map(async ([n, f]) => { for (const x of document.fonts) if (x.family.replace(/"/g, '') === n) return; const l = new FontFace(n, `url("${url(`assets/fonts/${f}.woff2`)}")`); document.fonts.add(await l.load()); }));
}

// Amostras de cor lisa de cada piloto (quadrados de 32 px), pela ordem em que ficam no atlas
export const COR = ['pele', 'boca', 'cabelo', 'branco', 'preto', 'bota', 'luva', 'taca', 'base', 'vidro', 'folha', 'rolha', 'oculos', 'primaria', 'secundaria', 'destaque'].reduce((o, k, i) => (o[k] = i, o), {});
/** Retângulos no atlas (px, origem em cima à esquerda) */
export const ZONA = { tronco: [0, 0, 512, 224], cara: [0, 224, 256, 160], bone: [256, 224, 256, 96], rotulo: [256, 320, 128, 64], pala: [384, 320, 128, 64], manga: [0, 384, 128, 128], perna: [128, 384, 128, 128] };
export const DEGRAU = [[1.62, 1.12], [1.62, 0.8], [1.62, 0.56]]; // largura e altura (m) do 1.º, 2.º e 3.º
export const FRENTE = DEGRAU.map(([w, h], i) => [4 + i * 682, 516, 676, Math.round(676 * h / w)]);
export const zona = (i, k) => { const [x, y, w, h] = ZONA[k], x0 = 512 * i + x; return (u, v) => [(x0 + 2 + u * (w - 4)) / AW, 1 - (y + h - 2 - v * (h - 4)) / AH]; };
export const amostra = (i, k) => { const n = COR[k]; return [(512 * i + 256 + (n % 8) * 32 + 16) / AW, 1 - (448 + (n >> 3) * 32 + 16) / AH]; };
export const capacete = (i) => (u, v) => [(1537 + u * 254) / AW, 1 - (i * 128 + 1 + (1 - v) * 126) / AH];

const claro = (c) => { const n = parseInt(c.slice(1), 16), f = (x) => ((x & 255) / 255) ** 2.2; return 0.21 * f(n >> 16) + 0.72 * f(n >> 8) + 0.07 * f(n); };
export const contraste = (fundo, a = '#ffffff', b = '#101216') => (claro(fundo) > 0.36 ? b : a);
const distintas = (a, b) => Math.abs(claro(a) ** 0.45 - claro(b) ** 0.45) + 0.6 * Math.hypot(...[16, 8, 0].map((s) => ((parseInt(a.slice(1), 16) >> s & 255) - (parseInt(b.slice(1), 16) >> s & 255)) / 255));
const melhor = (fundo, ...cs) => cs.reduce((m, c) => (distintas(fundo, c) > distintas(fundo, m) + 0.12 ? c : m), cs[0]);

function texto(g, s, x, y, h, cor, { fonte = LARGA, max = 0, alinha = 'center', inclina = 0, contorno = null } = {}) { // y = meio das maiúsculas; h = altura das maiúsculas
  g.save(); g.font = `100px "${fonte}"`; g.textAlign = alinha; g.textBaseline = 'alphabetic'; const cap = g.measureText('H').actualBoundingBoxAscent || 70, w = g.measureText(s).width; let k = h / cap; if (max && w * k > max) k = max / w;
  g.translate(x, y); g.scale(k, k); if (inclina) g.transform(1, 0, -inclina, 1, 0, 0); if (contorno) { g.strokeStyle = contorno; g.lineWidth = cap * 0.22; g.lineJoin = 'round'; g.strokeText(s, 0, cap / 2); } g.fillStyle = cor; g.fillText(s, 0, cap / 2); g.restore(); return w * k;
}
const rascunho = typeof document === 'undefined' ? null : document.createElement('canvas');
/** Logótipo inventado centrado em (x, y): passa por um canvas à parte porque alguns ícones apagam o que está por baixo. */
function logo(g, id, x, y, h, cor, max = 0) {
  const L = LOGOS[id], c = rascunho, K = 2; let q = c.getContext('2d'); q.font = `100px "${L.font}"`; q.letterSpacing = '0px'; const cap = q.measureText('H').actualBoundingBoxAscent || 70, tk = (L.th || 0.62) * 100 / cap, sp = (L.sp || 0) * 100; q.letterSpacing = sp + 'px';
  const tw = L.t ? (q.measureText(L.t).width - sp) * tk : 0, iw = L.icon ? (L.iw || 100) + (L.t ? L.gap ?? 16 : 0) : 0, w = iw + tw; c.width = Math.ceil((w + 30) * K); c.height = 150 * K; q = c.getContext('2d'); q.scale(K, K); q.translate(15, 25); q.fillStyle = q.strokeStyle = cor;
  if (L.icon) { q.save(); L.icon(q, cor, cor); q.restore(); }
  if (L.t) { q.fillStyle = cor; q.translate(iw, L.sub ? (L.ty || 0) + 8 + (L.th || 0.62) * 100 : 50 + (L.th || 0.62) * 50 + (L.ty || 0)); q.scale(tk, tk); q.font = `100px "${L.font}"`; q.letterSpacing = sp + 'px'; q.textAlign = 'left'; q.textBaseline = 'alphabetic'; q.fillText(L.t, 0, 0); }
  let k = h / 100; if (max && w * k > max) k = max / w; g.drawImage(c, x - (w / 2 + 15) * k, y - 75 * k, c.width / K * k, 150 * k); return w * k;
}

const PATRO = Object.keys(LOGOS), METAL = [['#ffcf4a', '#7a5410'], ['#e9eef3', '#59636e'], ['#e49a62', '#6e3c1c']];
const CABELOS = ['#2a1c14', '#5b3a1e', '#15110f', '#8a6234', '#3b2a20'];

/** Fato, boné, cara e amostras de um piloto. */
function piloto(g, i, r) {
  const ox = 512 * i, t = TEAMS[r.teamIndex] || TEAMS[0], st = STYLE[t.id], fato = st.suit, fecho = melhor(fato, t.secondary, t.accent, '#ffffff', '#15171b'), fio = melhor(fato, t.accent, st.ring, '#ffffff', '#15171b'), tinta = contraste(fato), R = (z, c, x = 0, y = 0, w = 1, h = 1) => { const [a, b, d, e] = ZONA[z]; g.fillStyle = c; g.fillRect(ox + a + x * d, b + y * e, w * d, h * e); };
  const dentro = (z, f) => { const [a, b, w, h] = ZONA[z]; g.save(); g.beginPath(); g.rect(ox + a, b, w, h); g.clip(); g.translate(ox + a, b); f(w, h); g.restore(); };
  // tronco: frente ao centro, costas nas pontas
  dentro('tronco', (w, h) => {
    g.fillStyle = fato; g.fillRect(0, 0, w, h); g.fillStyle = fecho; for (const s of [0.25, 0.75]) { const x = w * s; g.beginPath(); g.moveTo(x - 30, h); g.lineTo(x + 30, h); g.quadraticCurveTo(x + 8, h * 0.55, x + 34, h * 0.2); g.lineTo(x - 34, h * 0.2); g.quadraticCurveTo(x - 8, h * 0.55, x - 30, h); g.fill(); }
    g.fillRect(0, 0, w, h * 0.13); g.fillStyle = fio; g.fillRect(0, h * 0.13, w, 4); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(w / 2 - 1.5, h * 0.05, 3, h * 0.95); g.fillStyle = '#17191d'; g.fillRect(0, h * 0.655, w, 13); g.fillStyle = METAL[0][0]; g.fillRect(w / 2 - 9, h * 0.655 + 1, 18, 11);
    logo(g, PATRO[(r.teamIndex * 5 + 3) % PATRO.length], w / 2 + 44, h * 0.3, 15, tinta, 62); logo(g, PATRO[(r.teamIndex * 5 + 9) % PATRO.length], w / 2 - 44, h * 0.3, 15, tinta, 62); logo(g, PATRO[(r.teamIndex * 5 + 13) % PATRO.length], w / 2, h * 0.47, 24, tinta, 124); texto(g, t.code, w / 2 + 40, h * 0.58, 9, tinta, { max: 40 }); texto(g, 'APEX 17', w / 2 - 40, h * 0.58, 8, tinta, { max: 46 });
    const nome = String(r.name || t.driver || '').toUpperCase(); for (const x of [0, w]) { texto(g, nome.slice(0, 14), x, h * 0.3, 16, tinta, { max: 120 }); texto(g, String(r.number ?? t.number), x, h * 0.48, 44, fecho, { max: 110 }); }
  });
  dentro('manga', (w, h) => { g.fillStyle = fato; g.fillRect(0, 0, w, h); g.fillStyle = fecho; g.fillRect(0, 0, w, h * 0.12); g.fillRect(0, h * 0.42, w, h * 0.1); g.fillStyle = fio; g.fillRect(0, h * 0.12, w, 3); g.fillRect(0, h * 0.52, w, 3); g.fillRect(0, h * 0.95, w, h * 0.05); for (const x of [w * 0.25, w * 0.75]) logo(g, PATRO[(r.teamIndex * 3 + 1) % PATRO.length], x, h * 0.3, 14, tinta, 46); });
  dentro('perna', (w, h) => { g.fillStyle = fato; g.fillRect(0, 0, w, h); g.fillStyle = fecho; for (const x of [0.25, 0.75]) g.fillRect(w * x - 11, 0, 22, h); g.fillStyle = fio; for (const x of [0.25, 0.75]) { g.fillRect(w * x - 14, 0, 3, h); g.fillRect(w * x + 11, 0, 3, h); } g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h * 0.94, w, h * 0.06); });
  // cara: projeção equiretangular, frente ao centro
  const pele = '#d39a72'; dentro('cara', (w, h) => {
    g.fillStyle = pele; g.fillRect(0, 0, w, h); const m = w / 2; let q = g.createRadialGradient(m, h * 0.62, 6, m, h * 0.6, 60); q.addColorStop(0, 'rgba(255,196,160,.35)'); q.addColorStop(1, 'rgba(120,60,30,.22)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
    for (const s of [-1, 1]) { q = g.createRadialGradient(m + s * 27, h * 0.6, 1, m + s * 27, h * 0.6, 15); q.addColorStop(0, 'rgba(226,96,70,.5)'); q.addColorStop(1, 'rgba(226,96,70,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.strokeStyle = CABELOS[(r.teamIndex * 3 + i) % CABELOS.length]; g.lineWidth = 4.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(m + s * 8, h * 0.385); g.quadraticCurveTo(m + s * 18, h * 0.345, m + s * 31, h * 0.39); g.stroke(); }
    g.beginPath(); g.moveTo(m - 23, h * 0.655); g.quadraticCurveTo(m, h * 0.685, m + 23, h * 0.655); g.quadraticCurveTo(m + 17, h * 0.79, m, h * 0.795); g.quadraticCurveTo(m - 17, h * 0.79, m - 23, h * 0.655); g.closePath(); g.fillStyle = '#5e1a1c'; g.fill(); g.save(); g.clip(); g.fillStyle = '#ffffff'; g.fillRect(m - 24, h * 0.64, 48, h * 0.068); g.fillStyle = '#d8605c'; g.beginPath(); g.ellipse(m, h * 0.805, 12, 8, 0, 0, 7); g.fill(); g.restore(); g.strokeStyle = 'rgba(110,40,30,.7)'; g.lineWidth = 2; g.stroke();
  });
  const bone = melhor(fato, t.primary, t.secondary, st.halo, '#15171b'), tb = contraste(bone);
  dentro('bone', (w, h) => { g.fillStyle = bone; g.fillRect(0, 0, w, h); g.fillStyle = fio === bone ? '#ffffff' : fio; g.fillRect(0, h * 0.94, w, h * 0.06); g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 6; k++) g.fillRect(k * w / 6 - 0.7, 0, 1.4, h); texto(g, String(r.number ?? t.number), w / 2, h * 0.62, 30, tb, { max: 60 }); texto(g, 'APEX 17', w * 0.25, h * 0.75, 10, tb, { max: 44 }); texto(g, t.code, w * 0.75, h * 0.75, 11, tb, { max: 44 }); });
  R('pala', bone); R('pala', fio === bone ? '#ffffff' : fio, 0, 0, 1, 0.12);
  dentro('rotulo', (w, h) => { g.fillStyle = '#f6efdc'; g.fillRect(0, 0, w, h); g.fillStyle = METAL[0][1]; g.fillRect(0, 3, w, 2); g.fillRect(0, h - 5, w, 2); texto(g, 'APEX', w / 2, h * 0.38, 17, '#1b1b1f', { max: 60 }); texto(g, 'BRUTO 17', w / 2, h * 0.72, 9, '#8a1420', { max: 60 }); });
  const cores = { pele, boca: '#5e1a1c', cabelo: CABELOS[(r.teamIndex * 3 + i) % CABELOS.length], branco: '#f2f2f0', preto: '#0d0e10', bota: contraste(fato, '#f1f1ef', '#17181b'), luva: st.glove, taca: METAL[r.lugar][0], base: '#15161a', vidro: '#12321f', folha: '#d9a93a', rolha: '#c9a06a', oculos: '#0b0c10', primaria: t.primary, secundaria: t.secondary, destaque: t.accent };
  for (const k in COR) { const n = COR[k]; g.fillStyle = cores[k]; g.fillRect(ox + 256 + (n % 8) * 32, 448 + (n >> 3) * 32, 32, 32); }
}

/** Frente de um degrau: número enorme, cores da equipa e nome por baixo. */
function frente(g, k, r) {
  const [x, y, w, h] = FRENTE[k], t = r ? TEAMS[r.teamIndex] || TEAMS[0] : null, a = t ? t.primary : '#2a2f38', b = t ? melhor(a, t.secondary, t.accent, '#ffffff', '#101216') : '#59626f', c = t ? t.accent : '#7d8794';
  g.save(); g.beginPath(); g.rect(x - 4, y - 4, w + 8, h + 8); g.clip(); g.fillStyle = a; g.fillRect(x - 4, y - 4, w + 8, h + 8); g.translate(x, y);
  const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(255,255,255,.16)'); l.addColorStop(1, 'rgba(0,0,0,.32)'); g.fillStyle = l; g.fillRect(-4, -4, w + 8, h + 8);
  for (const s of [0, 1]) { g.save(); if (s) { g.translate(w, 0); g.scale(-1, 1); } g.fillStyle = b; g.beginPath(); g.moveTo(0, 0); g.lineTo(96, 0); g.lineTo(30, h); g.lineTo(0, h); g.fill(); g.fillStyle = c; g.beginPath(); g.moveTo(108, 0); g.lineTo(124, 0); g.lineTo(58, h); g.lineTo(42, h); g.fill(); g.restore(); }
  const nome = r ? String(r.name || t.driver || '').toUpperCase() : '', faixa = r ? Math.min(92, h * 0.27) : 0; if (r) { g.fillStyle = '#0c0e12'; g.fillRect(-4, h - faixa, w + 8, faixa + 4); g.fillStyle = METAL[k][0]; g.fillRect(-4, h - faixa - 6, w + 8, 6); texto(g, nome, w / 2, h - faixa / 2 + 1, faixa * 0.56, '#ffffff', { max: w - 60 }); }
  texto(g, String(k + 1), w / 2, (h - faixa) * 0.5, (h - faixa) * 0.74, METAL[k][0], { contorno: '#0c0e12' }); g.restore();
}

export function criaAtlas(kd = 1) { // kd: escala do canvas (as contas ficam nas medidas grandes)
  const cv = document.createElement('canvas'); cv.width = AW * kd; cv.height = AH * kd; const g = cv.getContext('2d'); if (kd !== 1) g.scale(kd, kd); const t = new THREE.CanvasTexture(cv), cap = document.createElement('canvas'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { textura: t, desenha(rows) { g.fillStyle = '#777'; g.fillRect(0, 0, AW, AH); for (let k = 0; k < 3; k++) { const r = rows[k]; if (r) { piloto(g, k, r); drawHelmet(r.teamIndex, 256, cap); g.drawImage(cap, 1536, k * 128); } frente(g, k, r); } t.needsUpdate = true; } };
}

/** Painel de fundo como máscara: R = branco, G = cor de destaque, B = relevo dos módulos. Os 128 px de baixo são a frente do palco. */
export async function criaPainel(cede, kd = 1) {
  const W = 2048, H = 1024, U = 896, cv = document.createElement('canvas'); cv.width = W * kd; cv.height = H * kd; const g = cv.getContext('2d'); if (kd !== 1) g.scale(kd, kd); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#00f'; for (let x = 0; x < W; x += 128) g.fillRect(x, 0, 2, U); for (let y = 0; y < U; y += 128) g.fillRect(0, y, W, 2); g.globalCompositeOperation = 'lighter';
  const w = texto(g, 'APEX', W / 2 - 130, 170, 176, '#f00', { inclina: 0.2 }); texto(g, '17', W / 2 + w / 2 + 40, 170, 176, '#0f0', { inclina: 0.2 }); texto(g, diz('GRANDE PRÉMIO'), W / 2, 312, 40, '#f00', { max: 1000 }); for (const s of [-1, 1]) { g.fillStyle = '#0f0'; g.save(); g.translate(W / 2 + s * 700, 312); g.transform(1, 0, -0.2, 1, 0, 0); for (let i = 0; i < 6; i++) g.fillRect(s * i * 34 - 11, -20, 22, 40); g.restore(); }
  const ids = ['octana', 'pipoca', 'faisca', 'trevo', 'galo', 'nimbo', 'verniz', 'vaga', 'sardinha', 'lince', 'bica', 'atrito', 'gelo', 'nortada', 'mola', 'orvalho', 'bussola', 'pixelar'].filter((k) => LOGOS[k]); let n = 0;
  for (let l = 0; l < 5; l++) for (let c = 0; c < 7; c++) { await cede(); const x = (c + (l % 2 ? 0.5 : 1)) * W / 7 - W / 14 + (l % 2 ? 0 : 0); if (x < 100 || x > W - 100) continue; logo(g, ids[(n++ * 5 + l * 3) % ids.length], x, 415 + l * 100, 46, (n + l) % 4 ? '#e00' : '#0e0', 215); }
  await cede(); for (let c = 0; c < 6; c++) logo(g, ids[(c * 7 + 2) % ids.length], (c + 0.5) * W / 6, U + 66, 62, c % 2 ? '#0f0' : '#f00', 270);
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t;
}

/** Ruído repetível: R e G = nuvens a duas escalas, B = grão, A = bolhas. */
export async function criaRuido(cede, S = 128) {
  let sd = 9241; const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) | 0; return (sd >>> 0) / 4294967296; }, d = new Uint8Array(S * S * 4), T = [4, 8, 16, 32, 64].map((n) => ({ n, v: Float32Array.from({ length: n * n * 2 }, rnd) })), s = (t) => t * t * (3 - 2 * t);
  const am = (o, x, y, k) => { const { n, v } = o, a = x * n, b = y * n, i = a | 0, j = b | 0, f = s(a - i), h = s(b - j), q = (p, r) => v[((r % n) * n + (p % n)) * 2 + k]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h; };
  const B = Array.from({ length: 150 }, () => [rnd(), rnd(), 0.015 + rnd() * 0.045]);
  for (let j = 0; j < S; j++, await cede()) for (let i = 0; i < S; i++) { const x = i / S, y = j / S, o = (j * S + i) * 4; d[o] = 255 * (am(T[0], x, y, 0) * 0.5 + am(T[1], x, y, 0) * 0.3 + am(T[2], x, y, 0) * 0.2); d[o + 1] = 255 * (am(T[2], x, y, 1) * 0.5 + am(T[3], x, y, 1) * 0.3 + am(T[4], x, y, 1) * 0.2); d[o + 2] = 255 * rnd(); let b = 0; for (const [p, q, r] of B) { const dx = Math.abs(x - p), dy = Math.abs(y - q), l = Math.hypot(Math.min(dx, 1 - dx), Math.min(dy, 1 - dy)) / r; if (l < 1) b = Math.max(b, Math.sqrt(1 - l * l)); } d[o + 3] = 255 * b; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Quatro tufos de espuma (2 x 2), macios e com bolhinhas: RG = normal, B = densidade (corrói com a idade), A = máscara. */
export async function criaFlocos(cede, S = 256) {
  const h = S / 2, d = new Uint8Array(S * S * 4), N = 30, b = new Float32Array(N * 4); let sd = 77; const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) | 0; return (sd >>> 0) / 4294967296; };
  for (let q = 0; q < 4; q++) {
    const H = new Float32Array(h * h); for (let k = 0; k < N; k++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * (k < 9 ? 0.34 : 0.66), R = k < 9 ? 0.22 + rnd() * 0.14 : 0.06 + rnd() * 0.11; b[k * 4] = Math.cos(a) * r; b[k * 4 + 1] = Math.sin(a) * r; b[k * 4 + 2] = 1 / (R * R); b[k * 4 + 3] = 0.45 + R; }
    for (let j = 0; j < h; j++, await cede()) for (let i = 0; i < h; i++) { const x = (i + 0.5) / h * 2 - 1, y = (j + 0.5) / h * 2 - 1; let m = 0; for (let k = 0; k < N * 4; k += 4) { const e = ((x - b[k]) ** 2 + (y - b[k + 1]) ** 2) * b[k + 2]; if (e < 5) m += Math.exp(-e) * b[k + 3]; } const r = Math.hypot(x, y), t = Math.min(1, Math.max(0, (0.98 - r) / 0.35)); H[j * h + i] = (1 - Math.exp(-m * 1.5)) * t * t * (3 - 2 * t); }
    const at = (i, j) => H[Math.min(h - 1, Math.max(0, j)) * h + Math.min(h - 1, Math.max(0, i))];
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) { const g = (rnd() - 0.5) * 0.22, nx = (at(i - 3, j) - at(i + 3, j)) * 5 + g, ny = (at(i, j - 3) - at(i, j + 3)) * 5 + (rnd() - 0.5) * 0.22, l = Math.hypot(nx, ny, 1), m = at(i, j), o = (((q >> 1) * h + j) * S + (q & 1) * h + i) * 4; d[o] = 127.5 + nx / l * 127; d[o + 1] = 127.5 + ny / l * 127; d[o + 2] = Math.min(255, m * (0.92 + 0.16 * rnd()) * 255); d[o + 3] = Math.min(255, m * 1.25 * 255); }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
