// Os três pilotos: corpo articulado numa só malha (um desenho para os três, com taças e garrafas), pose por alvos e cinemática inversa.
// Cada valor da pose passa por uma mola amortecida: é ela que dá peso, atraso e balanço aos movimentos. Sem alocações por quadro.
// Espaço do piloto: origem no topo do degrau, +Z para o público, +X = esquerda dele.
import * as THREE from 'three';
import { Malha } from './malha.js';
import { zona, amostra, capacete, DEGRAU } from './texturas.js';
import { carro } from './carro.js';

const NB = 21, O = { bacia: 0, cintura: 1, peito: 2, cabeca: 3, bracoE: 4, antebracoE: 5, maoE: 6, bracoD: 7, antebracoD: 8, maoD: 9, coxaE: 10, pernaE: 11, peE: 12, coxaD: 13, pernaD: 14, peD: 15, taca: 16, garrafa: 17, rolha: 18, capacete: 19, carro: 20 };
const BRACO = 0.285, ANTE = 0.262, COXA = 0.425, CANELA = 0.405, ALTO = 0.925, OMBRO = [0.176, 0.205];
export const LUGAR = [[0, DEGRAU[0][1]], [-1.66, DEGRAU[1][1]], [1.66, DEGRAU[2][1]]]; // x e altura do 1.º, 2.º, 3.º
// Parque fechado: carros em baixo, à frente dos degraus, de frente para o público. lado = para onde cada piloto salta (o corredor livre entre carros)
export const PARQUE = { x: [0, -3.3, 3.3], y: -0.6, z: 4.75, lado: [-1, 1, -1] };
export const T = { taca: 2.66, erguer: 2.92, pousar: 3.82, agita: 4.14, rolha: 4.48, jorro: 4.54, fim: 7.7, ciclo: 8.3, PER: 5.0 };

// ------------------------------------------------------------------ corpo
function corpo(m, i) {
  const B = i * NB, C = (k) => amostra(i, k), tr = zona(i, 'tronco'), mg = zona(i, 'manga'), pr = zona(i, 'perna'), pano = () => m.material(0.78, 0), pele = () => m.material(0.52, 0); m.grupo(i);
  // tronco contínuo com pesos entre bacia, cintura e peito
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  pano(); m.pesos = (x, y, z, si, sw) => { const a = ss(0.02, 0.14, y), b = ss(0.13, 0.26, y); si.push(B, B + 1, B + 2, 0); sw.push(1 - a, a * (1 - b), a * b, 0); };
  m.tubo([[-0.13, 0.02, 0.02], [-0.105, 0.115, 0.09], [-0.03, 0.166, 0.122], [0.05, 0.160, 0.114], [0.13, 0.146, 0.104], [0.21, 0.150, 0.108, 0, 0.003], [0.30, 0.170, 0.120, 0, 0.008], [0.385, 0.184, 0.120, 0, 0.004], [0.45, 0.158, 0.100], [0.495, 0.100, 0.076], [0.525, 0.066, 0.066], [0.56, 0.064, 0.064, 0, 0.004]], 24, tr, { q: 2.35 }); m.pesos = null;
  // cabeça
  m.em(B + O.cabeca); pele(); m.tubo([[-0.07, 0.036, 0.036, 0, -0.008], [-0.01, 0.045, 0.047, 0, -0.004], [0.07, 0.050, 0.056, 0, 0.002]], 12, C('pele'));
  const rx = 0.088, ry = 0.122, rz = 0.104, cy = 0.142, cz = 0.016;
  m.sup(22, 16, (u, v, o) => { const a = (u - 0.5) * Math.PI * 2, f = v * Math.PI, s = Math.sin(f), c = -Math.cos(f), q = Math.max(0, -c), fr = Math.max(0, Math.cos(a)); o[0] = Math.sin(a) * s * rx * (1 - 0.26 * q ** 1.6); o[1] = cy + c * ry; o[2] = cz + Math.cos(a) * s * rz * (1 - 0.10 * q) + 0.012 * q * fr * s; }, zona(i, 'cara'));
  m.sup(8, 8, (u, v, o) => { const a = (u - 0.5) * Math.PI * 2, f = v * Math.PI, s = Math.sin(f), y = -Math.cos(f); o[0] = Math.sin(a) * s * 0.017 * (1.15 - 0.5 * v); o[1] = 0.132 + y * 0.028; o[2] = 0.118 + Math.cos(a) * s * (0.020 - 0.012 * v); }, C('pele')); // nariz
  for (const s of [-1, 1]) m.esfera(s * 0.090, 0.140, 0.008, 0.012, 0.030, 0.020, 8, 6, C('pele'));
  m.material(0.7); m.sup(16, 7, (u, v, o) => { const a = Math.PI + (u - 0.5) * Math.PI * 1.32, f = 0.36 + v * 0.35, s = Math.sin(f * Math.PI); o[0] = Math.sin(a) * s * (rx + 0.009); o[1] = cy - Math.cos(f * Math.PI) * (ry + 0.004); o[2] = cz + Math.cos(a) * s * (rz + 0.010); }, C('cabelo'));
  m.material(0.07, 0); m.sup(20, 4, (u, v, o) => { const a = (u - 0.5) * 2.5, w = 0.019 * (1 - 0.30 * Math.abs(a / 1.25) ** 3) - 0.005 * Math.exp(-a * a * 60); o[0] = Math.sin(a) * (rx + 0.008 + 0.004 * Math.sin(v * Math.PI)); o[1] = 0.158 + (v - 0.5) * 2 * w; o[2] = cz + Math.cos(a) * (rz + 0.010 + 0.005 * Math.sin(v * Math.PI)); }, C('oculos')); // óculos escuros
  // boné e pala
  pano(); m.sup(22, 7, (u, v, o) => { const a = (u - 0.5) * Math.PI * 2, f = v * Math.PI / 2, s = Math.cos(f) ** 0.8; o[0] = Math.sin(a) * s * (rx + 0.013); o[1] = 0.188 + Math.sin(f) * 0.092 - 0.010 * Math.cos(a) * s; o[2] = cz - 0.002 + Math.cos(a) * s * (rz + 0.014); }, zona(i, 'bone'));
  for (const k of [0, 1]) m.sup(12, 4, (u, v, o) => { const a = (u - 0.5) * 2.1, l = 0.082 * Math.sqrt(Math.max(0, 1 - (a / 1.1) ** 2)); o[0] = Math.sin(a) * (rx + 0.013) * (1 + v * 0.10); o[1] = 0.181 - k * 0.006 - v * 0.016 - 0.030 * (a / 1.1) ** 2 + 0.006 * (1 - v); o[2] = cz + Math.cos(a) * (rz + 0.014) + l * v; }, zona(i, 'pala'), k === 0);
  // braços
  for (const [s, b] of [[1, O.bracoE], [-1, O.bracoD]]) {
    pano(); m.em(B + b); m.esfera(0, 0, 0, 0.076, 0.076, 0.072, 14, 9, (u) => mg(u, 0.97)); m.tubo([[0.02, 0.070, 0.066], [-0.07, 0.066, 0.063], [-0.17, 0.057, 0.056], [-BRACO, 0.050, 0.050]], 14, (u, h) => mg(u, 1 - h * 0.5));
    m.em(B + b + 1); m.esfera(0, 0, 0, 0.0515, 0.0515, 0.0515, 12, 8, (u) => mg(u, 0.5)); m.tubo([[0, 0.050, 0.050], [-0.08, 0.053, 0.051], [-0.18, 0.044, 0.043], [-0.25, 0.037, 0.036], [-0.262, 0.030, 0.028]], 14, (u, h) => mg(u, 0.5 - h * 0.5));
    // mão meio fechada: palma (+Z), dedos em arco e polegar do lado s
    pele(); m.em(B + b + 2); m.esfera(0, 0.004, 0, 0.026, 0.03, 0.024, 8, 6, C('pele')); m.esfera(0, -0.046, -0.002, 0.041, 0.052, 0.021, 12, 8, C('pele'));
    m.sup(16, 10, (u, v, o) => { const a = u * Math.PI * 2, f = v * 2.95, r = 0.034, x = Math.cos(a), g = (0.013 - 0.003 * v) * Math.sqrt(Math.max(0, 1 - Math.max(0, v * 1.06 - 0.94) * 14)) * (0.80 + 0.20 * Math.abs(Math.sin(x * 6.0))), rr = r + Math.sin(a) * g; o[0] = x * 0.041 * (1 - 0.12 * v); o[1] = -0.072 - Math.sin(f) * rr; o[2] = 0.026 - Math.cos(f) * rr; }, C('pele'));
    m.sup(8, 8, (u, v, o) => { const a = u * Math.PI * 2, f = v * Math.PI, w = Math.sin(f) * 0.0155, l = -Math.cos(f); o[0] = s * (0.036 + 0.010 * l) + Math.cos(a) * w * s; o[1] = -0.046 - 0.028 * l; o[2] = 0.020 + 0.020 * l + Math.sin(a) * w; }, C('pele'), s < 0);
  }
  // pernas e botas
  for (const b of [O.coxaE, O.coxaD]) {
    pano(); m.em(B + b); m.esfera(0, 0, 0, 0.099, 0.09, 0.104, 14, 8, (u) => pr(u, 0.97)); m.tubo([[0.02, 0.098, 0.103], [-0.10, 0.094, 0.099, 0, 0.004], [-0.27, 0.080, 0.084, 0, 0.006], [-COXA, 0.066, 0.068]], 14, (u, h) => pr(u, 1 - h * 0.5));
    m.em(B + b + 1); m.esfera(0, 0, 0.002, 0.067, 0.067, 0.069, 12, 8, (u) => pr(u, 0.5)); m.tubo([[0, 0.066, 0.068], [-0.11, 0.067, 0.073, 0, -0.012], [-0.24, 0.058, 0.061, 0, -0.008], [-0.36, 0.052, 0.055], [-CANELA, 0.054, 0.058]], 14, (u, h) => pr(u, 0.5 - h * 0.5));
    m.material(0.45); m.em(B + b + 2); m.tubo([[0.06, 0.047, 0.050], [0, 0.046, 0.052], [-0.05, 0.044, 0.056]], 12, C('bota'));
    m.sup(16, 10, (u, v, o) => { const a = (u - 0.5) * Math.PI * 2, f = v * Math.PI, s = Math.sin(f) ** 0.7, z = Math.cos(a) * s; o[0] = Math.sin(a) * s * (0.047 + 0.006 * Math.max(0, z)); o[2] = 0.052 + z * 0.142; o[1] = Math.max(-0.088, -0.052 - Math.cos(f) * 0.044 - 0.016 * Math.max(0, z)); }, C('bota')); m.material(0.8); m.sup(14, 2, (u, v, o) => { const a = (u - 0.5) * Math.PI * 2; o[0] = Math.sin(a) * 0.052; o[2] = 0.052 + Math.cos(a) * 0.147; o[1] = -0.09 + v * 0.018; }, C('preto'));
  }
  // taça: a do vencedor é a maior
  const k = [1, 0.76, 0.70][i], P = (l, seg, uv, q) => m.tubo(l.map(([y, r]) => [y * k, r * k, r * k]), seg, uv, q); m.em(B + O.taca);
  m.material(0.22, 0); P([[0, 0.001], [0.001, 0.098], [0.045, 0.094], [0.05, 0.086], [0.105, 0.082], [0.106, 0.001]], 20, C('base'), { suave: false, nv: 10 }); m.material(0.16, 1); P([[0.03, 0.0955], [0.066, 0.0885]], 20, C('taca'), { suave: false });
  P([[0.10, 0.060], [0.115, 0.050], [0.14, 0.022], [0.17, 0.017], [0.19, 0.030], [0.205, 0.020], [0.225, 0.034], [0.27, 0.090], [0.34, 0.122], [0.43, 0.130], [0.52, 0.136], [0.575, 0.158], [0.585, 0.160]], 24, C('taca')); m.material(0.28, 1); P([[0.585, 0.158], [0.56, 0.140], [0.40, 0.110], [0.30, 0.02]], 20, C('taca'));
  m.material(0.16, 1); P([[0.392, 0.1315], [0.40, 0.139], [0.408, 0.1325]], 24, C('taca')); for (const s of [-1, 1]) m.sup(8, 14, (u, v, o) => { const a = u * Math.PI * 2, f = -1.9 + v * 3.9, r = 0.092 + Math.cos(a) * 0.0115; o[0] = s * (0.128 + Math.cos(f) * r * 0.72) * k; o[1] = (0.425 + Math.sin(f) * r) * k; o[2] = Math.sin(a) * 0.0115 * k; }, C('taca'), s > 0);
  // garrafa (3 litros), rótulo, folha dourada e rolha
  m.em(B + O.garrafa).material(0.08, 0); m.tubo([[0, 0.02, 0.02], [0.002, 0.056, 0.056], [0.02, 0.064, 0.064], [0.19, 0.064, 0.064], [0.245, 0.054, 0.054], [0.30, 0.028, 0.028], [0.345, 0.020, 0.020], [0.44, 0.0185, 0.0185]], 18, C('vidro')); m.material(0.5); m.tubo([[0.055, 0.0652, 0.0652], [0.165, 0.0652, 0.0652]], 18, (u, h) => zona(i, 'rotulo')((u * 2) % 1.0001, h), { suave: false });
  m.material(0.3, 1); m.tubo([[0.30, 0.0292, 0.0292], [0.345, 0.0215, 0.0215], [0.425, 0.0205, 0.0205], [0.43, 0.0235, 0.0235], [0.447, 0.0235, 0.0235], [0.45, 0.012, 0.012]], 14, C('folha')); m.em(B + O.rolha).material(0.8); m.tubo([[-0.03, 0.002, 0.002], [-0.029, 0.017, 0.017], [0.0, 0.017, 0.017], [0.012, 0.028, 0.028], [0.030, 0.024, 0.024], [0.036, 0.002, 0.002]], 12, C('rolha'));
  m.em(B + O.carro); carro(m, i);
  // capacete pousado no carro
  m.em(B + O.capacete).material(0.16, 0.05); m.sup(22, 14, (u, v, o) => { const a = (u - 0.5) * Math.PI * 2, f = 0.14 * Math.PI + v * 0.86 * Math.PI, s = Math.sin(f), q = Math.max(0, Math.cos(a)); o[0] = Math.sin(a) * s * 0.124; o[1] = 0.132 - Math.cos(f) * 0.142; o[2] = Math.cos(a) * s * 0.146 + 0.020 * q * Math.max(0, Math.cos(f)); }, capacete(i));
  m.material(0.05, 0.2); m.sup(18, 4, (u, v, o) => { const a = (u - 0.5) * 2.5; o[0] = Math.sin(a) * 0.1275; o[1] = 0.128 + v * 0.068; const s = Math.sqrt(1 - ((o[1] - 0.132) / 0.15) ** 2); o[0] *= s; o[2] = Math.cos(a) * 0.1505 * s; }, C('oculos'));
}

// ------------------------------------------------------------------ contas sem alocações
const _S = new THREE.Vector3(), _T = new THREE.Vector3(), _E = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _f = new THREE.Vector3(), _th = new THREE.Vector3(), _G = new THREE.Vector3(), CIMA = new THREE.Vector3(0, 1, 0);
const base = (M, o, X, Y, Z) => { const e = M.elements; e[0] = X.x; e[1] = X.y; e[2] = X.z; e[3] = 0; e[4] = Y.x; e[5] = Y.y; e[6] = Y.z; e[7] = 0; e[8] = Z.x; e[9] = Z.y; e[10] = Z.z; e[11] = 0; e[12] = o.x; e[13] = o.y; e[14] = o.z; e[15] = 1; };
const roda = (M, x, y, z, rx, ry, rz) => { _e.set(rx, ry, rz, 'YXZ'); M.makeRotationFromEuler(_e); M.setPosition(x, y, z); return M; };
/** Dois ossos de S até T, com o joelho/cotovelo para o lado `polo`. Deixa o cotovelo em _E e ajusta T se não chegar. */
function membro(A, B, S, D, a, b, polo) {
  _d.subVectors(D, S); let l = _d.length() || 1e-4; const L = Math.min(a + b - 0.003, Math.max(0.1, l)); _d.divideScalar(l); if (l !== L) D.copy(S).addScaledVector(_d, L);
  const c = (a * a + L * L - b * b) / (2 * a * L), h = a * Math.sqrt(Math.max(0, 1 - c * c)); _p.copy(polo).addScaledVector(_d, -polo.dot(_d)); if (_p.lengthSq() < 1e-6) _p.set(0, 0, 1); _p.normalize(); _E.copy(S).addScaledVector(_d, a * c).addScaledVector(_p, h);
  _y.subVectors(S, _E).normalize(); _x.crossVectors(_y, _p).normalize(); _z.crossVectors(_x, _y); base(A, S, _x, _y, _z); _y.subVectors(_E, D).normalize(); _z.crossVectors(_x, _y).normalize(); base(B, _E, _x, _y, _z);
}
const sm = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/** Curva por pontos [t0, v0, t1, v1, ...] com entrada e saída suaves. */
function K(k, t) { const n = k.length; if (t <= k[0]) return k[1]; for (let i = 2; i < n; i += 2) if (t < k[i]) { const u = (t - k[i - 2]) / (k[i] - k[i - 2]); return k[i - 1] + (k[i + 1] - k[i - 1]) * u * u * (3 - 2 * u); } return k[n - 1]; }

// índices da pose; [rigidez, amortecimento] da mola de cada um
const V = 'agacha,bx,bz,bp,br,by,pp,py,pr,cp,cy,cr,lx,ly,lz,rx,ry,rz,tx,ty,tz,tp,tr,gx,gy,gz,gp,gyaw,abre,gira,pe,encE,encD,pzE,pzD'.split(','), I = V.reduce((o, k, i) => (o[k] = i, o), {}), NP = V.length;
const RIG = new Float32Array(NP).fill(1500), AMO = new Float32Array(NP).fill(48); for (const k of ['agacha', 'bx', 'bz']) { RIG[I[k]] = 900; AMO[I[k]] = 33; } for (const k of ['pp', 'py', 'pr', 'bp', 'br', 'by', 'gira']) { RIG[I[k]] = 700; AMO[I[k]] = 31; } for (const k of ['cp', 'cy', 'cr']) { RIG[I[k]] = 420; AMO[I[k]] = 23; } for (const k of ['tx', 'ty', 'tz', 'tp', 'tr']) { RIG[I[k]] = 1300; AMO[I[k]] = 46; }

const G = 14; // gravidade dos saltos: um pouco mais viva do que a real
class Piloto {
  constructor(i, ossos) {
    this.i = i; this.o = ossos; this.P = new Float32Array(NP); this.X = new Float32Array(NP); this.W = new Float32Array(NP); this.x0 = LUGAR[i][0]; this.y0 = LUGAR[i][1]; this.raiz = new THREE.Vector3(); this.F = new THREE.Matrix4(); this.ativo = false; this.peso = [0, 0, 0, 0]; // mãos: taça E/D, garrafa E/D
    this.boca = new THREE.Vector3(); this.eixo = new THREE.Vector3(0, 1, 0); this.bocaAnt = new THREE.Vector3(); this.peito = new THREE.Vector3(); this.cabeca = new THREE.Vector3(); this.jorro = 0; this.alvo = -1; this.d = [0, 0.07, 0.13][i]; this.sem = i * 2.4 + 1;
    // entrada: a = levanta-se, b = de pé em cima do carro, c = salta para o chão, d = chão, e = salta para o degrau, L = em cima dele
    const [a, b, c, e] = [[0.04, 0.38, 0.78, 1.70], [0.05, 0.40, 0.45, 1.37], [0.0, 0.34, 0.38, 1.27]][i], h = this.y0, ap = [0.28, 0.22, 0.22][i], v1 = Math.sqrt(2 * G * 0.16), v2 = Math.sqrt(2 * G * (h + ap)), s = PARQUE.lado[i], cx = PARQUE.x[i], gx = cx + s * 1.36, x0 = this.x0; this.L = e + v2 / G + Math.sqrt(2 * ap / G);
    this.ent = { a, b, c, e, h, v1, v2, d: c + v1 / G + Math.sqrt(2 * 0.76 / G), cx, gx, gz: 3.72, ex: x0 + (gx - x0) * 0.25, ez: 1.2, s }; { const q = this.ent; q.vira = s * Math.PI - Math.atan2(q.ex - gx, q.gz - q.ez); }
    this.saltos = [[3.30, 0.14, 5.52, 0.10, 6.20, 0.16, 7.05, 0.12, 7.95, 0.16], [3.44, 0.10, 5.80, 0.12, 6.70, 0.12, 8.02, 0.13], [3.38, 0.12, 5.25, 0.10, 6.40, 0.13, 7.98, 0.15]][i]; this.rolha = { t: -1, p: new THREE.Vector3(), v: new THREE.Vector3() };
  }
  comeca(ativo, outros) { this.t = 0; this.ativo = ativo; this.outros = outros; this.W.fill(0); this.rolha.t = -1; this.jorro = 0; this.pose(0); this.X.set(this.P); }
  /** Alvo do jato: -1 = câmara, -2 = público/ar, 0..2 = outro piloto. */
  mira(t) { const s = this.sem, o = this.outros, k = t < T.ciclo ? (this.i === 0 ? (t < 4.92 ? -1 : t < 5.55 ? 1 : t < 6.16 ? 2 : -1) : t < 6.25 ? 0 : t < 6.95 ? -1 : 0) : [[-2, 1, 2], [0, -2, 0], [0, -2, 0]][this.i][Math.floor((t - T.ciclo) * 0.9 + s) % 3]; if (k >= 0 && !o[k]) return this.i === 0 ? (Math.floor(t * 1.4) % 2 ? -2 : -1) : -1; return k; }
  /** Escreve em P a pose desejada no instante t. */
  pose(t) {
    const P = this.P, i = this.i, s = this.salto, sd = this.sem, R = this.raiz, w = this.peso; let u = t; P.fill(0);
    // entrada: levanta-se do carro, salta para o chão, corre e pula para o degrau
    const q = this.ent, X0 = this.x0, Y0 = this.y0, cy = PARQUE.y, cz = PARQUE.z; R.set(0, 0, 0); P[I.abre] = 0.13; let ciclo = t >= T.ciclo; const wv = Math.sin(t * 13 + sd), up = sm(this.L - 0.42, this.L - 0.12, t), dl = t - this.L;
    if (t < q.c) {
      const e = sm(q.a, q.b, t), s0 = 1 - e, em = sm(q.a + 0.12, q.b + 0.04, t), pre = i === 0 ? sm(q.c - 0.13, q.c - 0.02, t) : 0; R.set(q.cx - X0, cy - 0.265 + e * 0.865 + 0.10 * Math.sin(e * Math.PI) - Y0, cz + 0.10 + 0.10 * e);
      P[I.agacha] = 0.5 * s0 + 0.16 * Math.sin(e * Math.PI) + 0.20 * pre + 0.03; P[I.bp] = -0.22 * s0 + 0.35 * Math.sin(e * Math.PI); P[I.cp] = 0.1 * s0 - 0.15 * em; P[I.pzE] = P[I.pzD] = 0.98 * s0; P[I.encE] = P[I.encD] = 0.43 * s0 + 0.12 * Math.sin(e * Math.PI); P[I.abre] = 0.10 + 0.17 * e;
      const alto = i === 0 ? 0.99 + 0.07 * wv : 0.45; P[I.lx] = 0.31 + 0.10 * em; P[I.ly] = 0.90 - 0.08 * e + em * alto + em * 0.1; P[I.lz] = 0.12; P[I.rx] = -P[I.lx]; P[I.ry] = P[I.ly]; P[I.rz] = 0.12; if (i === 0) P[I.br] = 0.05 * Math.sin(t * 11) * em;
    } else if (t < q.d) {
      const g = t - q.c, u1 = g / (q.d - q.c), v = Math.sin(Math.PI * u1); R.set(q.cx + (q.gx - q.cx) * u1 - X0, cy + 0.60 + q.v1 * g - G / 2 * g * g - Y0, cz + 0.20 + (q.gz - cz - 0.20) * u1); P[I.gira] = q.vira * sm(0, 0.85, u1); P[I.abre] = 0.27 - 0.13 * u1; P[I.encE] = 0.20 * v; P[I.encD] = 0.12 * v; P[I.pe] = 0.5 * v;
      P[I.lx] = 0.42 + 0.16 * v; P[I.ly] = 1.0 + 0.6 * v; P[I.lz] = 0.05; P[I.rx] = -P[I.lx]; P[I.ry] = P[I.ly]; P[I.rz] = 0.05; P[I.agacha] = 0.10 * u1; P[I.bp] = 0.2 * u1;
    } else if (t < q.e) {
      const g = t - q.d, D = q.e - q.d, u1 = g / D, k = u1 * (0.75 + 0.25 * u1), z = q.gz + (q.ez - q.gz) * k, f = g * 17.5 + (q.s > 0 ? 0 : Math.PI), ce = Math.cos(f), se = Math.sin(f), pre = sm(q.e - 0.09, q.e, t); R.set(q.gx + (q.ex - q.gx) * k - X0, cy * sm(1.25, 2.15, z) - Y0, z);
      P[I.gira] = q.vira; P[I.agacha] = 0.17 * Math.exp(-g * 11) + 0.055 + 0.13 * pre + 0.02 * Math.cos(f * 2); P[I.bp] = 0.24; P[I.cp] = -0.2; P[I.abre] = 0.10; P[I.pzE] = 0.33 * ce; P[I.pzD] = -0.33 * ce; P[I.encE] = 0.27 * Math.max(0, -se); P[I.encD] = 0.27 * Math.max(0, se); P[I.pe] = 0.35; P[I.py] = 0.22 * ce;
      P[I.lx] = 0.27; P[I.ly] = 1.10 - 0.12 * ce; P[I.lz] = 0.12 - 0.34 * ce; P[I.rx] = -0.27; P[I.ry] = 1.10 + 0.12 * ce; P[I.rz] = 0.12 + 0.34 * ce;
    } else {
      let voo = 0; if (t < this.L) { const g = t - q.e, ar = g / (this.L - q.e), e = ar ** 1.3; voo = Math.sin(Math.PI * ar); R.set((q.ex - X0) * (1 - e), q.v2 * g - G / 2 * g * g - Y0, q.ez * (1 - e)); P[I.gira] = q.vira * (1 - sm(0.08, 0.80, ar)); } else P[I.agacha] = dl < 0.8 ? 0.24 * Math.exp(-dl * 7) : 0;
      P[I.encE] = voo * (i === 0 ? 0.24 : 0.26); P[I.encD] = voo * (i === 0 ? 0.10 : 0.12); P[I.pe] = voo * 0.6;
      P[I.lx] = 0.34 + voo * 0.14; P[I.ly] = 0.92 + voo * 0.35 + up * (i === 1 ? 0.22 : 1.04 + 0.06 * wv); P[I.lz] = 0.10 + up * 0.04; P[I.rx] = -P[I.lx]; P[I.ry] = 0.92 + voo * 0.35 + up * (i === 2 ? 0.25 : 1.06 - 0.06 * wv); P[I.rz] = P[I.lz]; P[I.cp] = -0.14 * up;
    }
    // taça: agarra com as duas mãos, ergue com balanço, volta ao chão
    u = t - this.d; const alto = i === 0 ? 1.77 : 1.80, g1 = sm(T.taca - 0.12, T.taca + 0.06, u), g2 = sm(T.erguer - 0.05, T.erguer + 0.26, u), g3 = sm(T.pousar - 0.02, T.pousar + 0.24, u), noAr = g2 * (1 - g3), bal = Math.sin((u - T.erguer) * 10.5) * noAr * sm(T.erguer + 0.25, T.erguer + 0.4, u);
    const gt = sm(T.taca, T.taca + 0.12, u) * (1 - g2) + sm(T.pousar + 0.02, T.pousar + 0.2, u) * (1 - sm(T.agita - 0.16, T.agita + 0.12, u));
    P[I.agacha] += 0.44 * gt; P[I.pp] += 0.62 * gt; P[I.bz] -= 0.12 * gt; P[I.bp] += 0.42 * gt; P[I.cp] -= 0.5 * gt;
    P[I.tx] = 0.40 * g3; P[I.ty] = alto * noAr + 0.055 * bal; P[I.tz] = 0.44 - 0.36 * g2 + 0.32 * g3; P[I.tp] = -0.22 * noAr; P[I.tr] = 0.07 * Math.sin(u * 5.2 + sd) * noAr; P[I.pp] -= 0.16 * noAr; P[I.cp] -= 0.34 * noAr; P[I.agacha] -= 0.01 * noAr; P[I.br] += 0.05 * bal;
    if (g2 > 0 && u < T.erguer + 0.05) P[I.agacha] += 0.05; w[0] = g1 * (1 - sm(T.pousar + 0.26, T.pousar + 0.34, u)); w[1] = g1 * (1 - sm(T.pousar - 0.04, T.pousar + 0.06, u));
    // garrafa: a direita apanha-a no mesmo movimento em que a esquerda pousa a taça
    const a1 = sm(T.agita - 0.14, T.agita + 0.14, u), ab = sm(T.pousar - 0.02, T.pousar + 0.2, u); w[3] = ab; P[I.gx] = -0.42; P[I.gy] = 0; P[I.gz] = 0.40; P[I.gp] = 0; P[I.gyaw] = 0; w[2] = sm(T.agita - 0.02, T.agita + 0.14, u); this.jorro = 0;
    if (a1 > 0) {
      const c = ciclo ? (t - T.ciclo + sd * 0.37) % T.PER : 0, festa = ciclo ? Math.max(sm(2.3, 2.6, c) * (1 - sm(4.6, 4.95, c)), 1 - sm(T.ciclo, T.ciclo + 0.4, t)) : sm(T.fim, T.fim + 0.2, u), j = ciclo ? sm(0.1, 0.3, c) * (1 - sm(2.0, 2.3, c)) * sm(T.ciclo + 0.2, T.ciclo + 0.45, t) * 0.62 : sm(T.jorro, T.jorro + 0.06, u) * (1 - sm(T.fim - 0.1, T.fim + 0.12, u));
      const pre = u < T.rolha ? 1 : 0, ali = this.alvo = this.mira(t); let yaw = 0, inc = 0.85;
      if (ali >= 0) { const o = this.outros[ali], dx = LUGAR[ali][0] - this.x0, dy = LUGAR[ali][1] - this.y0; yaw = Math.atan2(dx, 0.32); inc = 1.24 - dy * 0.42; if (!o) inc = 0.9; } else if (ali === -1) { yaw = -this.x0 * 0.10 + 0.16 * Math.sin(t * 3.1 + sd); inc = 0.98; } else { yaw = 0.8 * Math.sin(t * 1.3 + sd); inc = 0.72; }
      yaw += 0.13 * Math.sin(t * 7.3 + sd * 2); inc += 0.10 * Math.sin(t * 9.1 + sd); const k = 1 - pre, cor = (1 - festa);
      P[I.gira] += yaw * 0.62 * k * cor; P[I.py] += yaw * 0.24 * k * cor; P[I.gyaw] = yaw * 0.14 * k * cor;
      P[I.gx] = -0.42 + a1 * (0.40 - festa * 0.34); P[I.gy] = a1 * (0.93 + 0.13 * k + festa * 0.62); P[I.gz] = 0.40 - a1 * (0.06 + festa * 0.26 - 0.05 * k); P[I.gp] = a1 * (pre * 0.16 + k * inc * cor + festa * -0.12);
      if (pre) P[I.gy] -= 0.10 * sm(T.rolha - 0.12, T.rolha - 0.02, u); // baixa antes de rebentar
      w[2] *= 1 - festa; w[3] = 1; this.jorro = j * (0.78 + 0.22 * Math.sin(t * 17 + sd)); P[I.abre] = 0.13 + 0.09 * a1; P[I.agacha] += a1 * (0.06 + 0.035 * Math.sin(t * 11 + sd)) * cor; P[I.pp] -= a1 * k * 0.20 * cor; P[I.cp] += a1 * k * 0.10 * cor - festa * 0.25; P[I.pr] += 0.06 * Math.sin(t * 5.3 + sd) * k; P[I.bx] += 0.05 * Math.sin(t * 4.1 + sd) * k; P[I.cr] += 0.10 * Math.sin(t * 6.1 + sd) * k;
      const v2 = Math.sin(t * 11.5 + sd) * festa; P[I.lx] = 0.36; P[I.ly] = 1.05 + festa * 0.92 + 0.08 * v2; P[I.lz] = 0.14; P[I.gy] += 0.05 * v2; P[I.agacha] += 0.02 * festa * (1 + v2);
    }
    // saltinhos de alegria
    if (!ciclo) { for (let n = 0; n < this.saltos.length; n += 2) this.pulo(t - this.saltos[n], this.saltos[n + 1], R, P); } else { const c = (t - T.ciclo + sd * 0.37) % T.PER; this.pulo(c - 2.75, 0.13, R, P); this.pulo(c - 3.45, 0.11, R, P); }
    P[I.agacha] += 0.008 * Math.sin(t * 3 + sd); P[I.cy] += 0.10 * Math.sin(t * 2.3 + sd); // respirar
    return P;
  }
  pulo(q, h, R, P) { const d = 2 * Math.sqrt(2 * h / G); if (q > -0.16 && q < 0) P[I.agacha] += 0.13 * Math.sin((q + 0.16) / 0.16 * Math.PI * 0.5); else if (q >= 0 && q < d) { R.y += Math.sqrt(2 * G * h) * q - G / 2 * q * q; const v = Math.sin(q / d * Math.PI); P[I.encE] += 0.10 * v; P[I.encD] += 0.04 * v; P[I.pe] += 0.5 * v; } else if (q >= d && q < d + 0.25) P[I.agacha] += 0.14 * (1 - (q - d) / 0.25); }

  avanca(t, dt) {
    this.t = t; if (!this.ativo) return; this.pose(t); const { P, X, W } = this; let n = Math.min(12, Math.ceil(dt / 0.006)); const h = n ? dt / n : 0;
    for (; n > 0; n--) for (let k = 0; k < NP; k++) { W[k] += (RIG[k] * (P[k] - X[k]) - AMO[k] * W[k]) * h; X[k] += W[k] * h; }
    this.monta(t);
  }
  /** Da pose para as matrizes dos ossos, em mundo. */
  monta(t) {
    const { X, o, raiz: R, peso: w, i } = this, M = (k) => o[k].matrixWorld; const u = t - this.d;
    this.F.makeRotationY(X[I.gira]).setPosition(this.x0 + R.x, this.y0 + R.y, R.z);
    const by = ALTO - Math.max(-0.01, X[I.agacha]), yaw = X[I.by]; roda(M(O.bacia), X[I.bx], by, X[I.bz], X[I.bp], yaw, X[I.br]); roda(_m, 0, 0.12, 0, X[I.pp] * 0.5, X[I.py] * 0.5, X[I.pr] * 0.5); M(O.cintura).multiplyMatrices(M(O.bacia), _m); roda(_m, 0, 0.10, 0, X[I.pp] * 0.5, X[I.py] * 0.5, X[I.pr] * 0.5); const pt = M(O.peito).multiplyMatrices(M(O.cintura), _m); roda(_m, 0, 0.31, 0.004, X[I.cp], X[I.cy], X[I.cr]); _m.scale(_x.setScalar(1.13)); M(O.cabeca).multiplyMatrices(pt, _m);
    // taça e garrafa (espaço do piloto)
    const Tc = M(O.taca), Gr = M(O.garrafa); roda(Tc, X[I.tx], X[I.ty], X[I.tz], X[I.tp], 0, X[I.tr]); const ag = u > T.agita && u < T.rolha + 0.02 ? 0.085 * Math.sin(u * 62) * sm(T.agita, T.agita + 0.1, u) : 0; _e.set(X[I.gp], X[I.gyaw], 0.10 * Math.sin(t * 9 + this.sem) * this.jorro, 'YXZ'); Gr.makeRotationFromEuler(_e); _y.set(Gr.elements[4], Gr.elements[5], Gr.elements[6]); Gr.setPosition(X[I.gx] + _y.x * ag, X[I.gy] + _y.y * ag, X[I.gz] + _y.z * ag);
    const kt = [1, 0.76, 0.70][i];
    for (const s of [1, -1]) { // braços: s = 1 esquerda
      const e = s > 0, b = e ? O.bracoE : O.bracoD, wt = w[e ? 0 : 1], wg = w[e ? 2 : 3]; _T.set(X[e ? I.lx : I.rx], X[e ? I.ly : I.ry], X[e ? I.lz : I.rz]); _th.set(0, 0, 0); let pega = 0;
      if (wt > 0) { _G.set(s * 0.150 * kt, (0.33 + 0.02) * kt, 0).applyMatrix4(Tc); _T.lerp(_G, wt); pega = wt; _f.set(Tc.elements[4], Tc.elements[5], Tc.elements[6]); }
      if (wg > 0) { _G.set(0, e ? 0.375 : 0.10, 0).applyMatrix4(Gr); _T.lerp(_G, wg); if (wg > pega) { pega = wg; _f.set(Gr.elements[4], Gr.elements[5], Gr.elements[6]); } }
      _S.set(s * OMBRO[0], OMBRO[1], 0); const alt = (_T.y - (by + 0.42)) / 0.55, sobe = Math.max(0, Math.min(1, alt)); _S.y += 0.055 * sobe; _S.x -= s * 0.022 * sobe; _S.applyMatrix4(pt);
      const f = Math.max(-1, Math.min(1, alt)); if (f < 0) _p.set(s * (0.75 + 0.45 * f), -0.75 - 0.5 * f, -0.35 + 0.65 * f); else _p.set(s * (0.75 + 0.25 * f), -0.75 + 0.7 * f, -0.35 + 0.45 * f); _q.setFromRotationMatrix(pt); _p.applyQuaternion(_q); const polo = _z2.copy(_p).normalize();
      // orientação da mão: o polegar segue o eixo do que agarra; com o braço esticado para cima vira-se para trás
      _d.subVectors(_T, _S).normalize(); const para = pega * sm(0.45, 0.85, Math.abs(_d.dot(_f))); _th.copy(polo).multiplyScalar(-1); if (pega > 0) { _th.lerp(_f, pega); if (para > 0) { _x.set(0, 0, -1).applyQuaternion(_q); _th.lerp(_x, para); } } _th.normalize();
      _y.copy(_d).addScaledVector(_th, -_d.dot(_th)); if (_y.lengthSq() < 1e-4) _y.set(0, 0, 1); _y.normalize().multiplyScalar(-1); _x.copy(_th).multiplyScalar(s); _z.crossVectors(_x, _y); base(M(b + 2), _T, _x, _y, _z);
      if (pega > 0) _T.addScaledVector(_y, 0.082 * pega).addScaledVector(_z, -0.030 * pega); M(b + 2).setPosition(_T); membro(M(b), M(b + 1), _S, _T, BRACO, ANTE, polo); M(b + 2).setPosition(_T).scale(_x.setScalar(1.16)); // o punho cola ao antebraço mesmo quando o alvo fica fora do alcance
    }
    for (const s of [1, -1]) { // pernas
      const b = s > 0 ? O.coxaE : O.coxaD, enc = X[s > 0 ? I.encE : I.encD], pe = X[I.pe] * (enc > 0.004 ? 1 : 0); _S.set(s * 0.092, -0.03, 0).applyMatrix4(M(O.bacia)); _T.set(s * X[I.abre], 0.09 + enc, X[s > 0 ? I.pzE : I.pzD] - enc * 0.55); const yw = s * (0.16 + X[I.abre] * 0.5); _e.set(pe, yw, 0, 'YXZ'); M(b + 2).makeRotationFromEuler(_e);
      _d.subVectors(_T, _S); _p.set(s * 0.22 * _d.length(), _d.z, -_d.y).normalize(); const polo = _z2.copy(_p); membro(M(b), M(b + 1), _S, _T, COXA, CANELA, polo); M(b + 2).setPosition(_T);
    }
    // para o mundo; o que está pousado fica preso ao degrau e não segue os saltos
    for (let k = 0; k < 16; k++) M(k).premultiply(this.F); if (w[0] > 0.5 || w[1] > 0.5) Tc.premultiply(this.F); else { Tc.elements[12] += this.x0; Tc.elements[13] += this.y0; } if (w[3] > 0.5) Gr.premultiply(this.F); else { Gr.elements[12] += this.x0; Gr.elements[13] += this.y0; }
    this.bocaAnt.copy(this.boca); this.boca.set(0, 0.46, 0).applyMatrix4(Gr); this.eixo.set(Gr.elements[4], Gr.elements[5], Gr.elements[6]); this.peito.setFromMatrixPosition(M(O.peito)); this.cabeca.set(0, 0.16, 0.06).applyMatrix4(M(O.cabeca));
    const r = this.rolha, Ro = M(O.rolha); if (u < T.rolha) { Ro.copy(Gr); Ro.multiply(_m.makeTranslation(0, 0.462, 0)); r.t = -1; } else { if (r.t < 0) { r.t = t; r.p.copy(this.boca); r.v.copy(this.eixo).multiplyScalar(7.5).add(_x.set(i === 0 ? -0.6 : 0, 2.6, i === 0 ? 3.2 : 2)); } const q = t - r.t; _e.set(q * 21, q * 13, q * 17); Ro.makeRotationFromEuler(_e); Ro.setPosition(r.p.x + r.v.x * q, Math.max(-2, r.p.y + r.v.y * q - 4.9 * q * q), r.p.z + r.v.z * q); if (q > 2) Ro.makeScale(0, 0, 0); }
    roda(M(O.capacete), PARQUE.x[i], PARQUE.y + 0.56, PARQUE.z + 1.02, 0.12, 0, 0); M(O.carro).makeTranslation(PARQUE.x[i], PARQUE.y, PARQUE.z);
  }
  /** Onde pousa o foco de luz: aos pés enquanto corre, no degrau assim que salta para lá. */
  chao(o) { const q = this.ent, t = this.t; if (t >= q.e) return o.set(this.x0, this.y0, 0); o.set(this.x0 + this.raiz.x, 0, this.raiz.z); o.y = t < q.c ? PARQUE.y + 0.55 : PARQUE.y * sm(1.25, 2.15, o.z); return o; }
  apaga() { for (let k = 0; k < NB; k++) this.o[k].matrixWorld.makeScale(0, 0, 0); }
}
const _z2 = new THREE.Vector3();

export async function criaPilotos(material, cede) {
  const m = new Malha(); for (let i = 0; i < 3; i++) { corpo(m, i); await cede(); }
  const geo = m.geometria({ pele: true }); await cede(); const ossos = [], inv = []; for (let i = 0; i < 3; i++) for (let k = 0; k < NB; k++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; ossos.push(b); const y = k === O.cintura ? 0.12 : k === O.peito ? 0.22 : 0; inv.push(new THREE.Matrix4().makeTranslation(0, -y, 0)); }
  const mesh = new THREE.SkinnedMesh(geo, material); mesh.name = 'pilotos'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 6); mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-4, 0, -3), new THREE.Vector3(4, 5, 4));
  mesh.bind(new THREE.Skeleton(ossos, inv), new THREE.Matrix4()); const lista = [0, 1, 2].map((i) => new Piloto(i, ossos.slice(i * NB, (i + 1) * NB)));
  return { mesh, lista, comeca(rows) { const ha = [!!rows[0], !!rows[1], !!rows[2]]; lista.forEach((p, i) => { p.comeca(ha[i], ha); if (!ha[i]) p.apaga(); }); }, avanca(t, dt) { for (const p of lista) p.avanca(t, dt); }, dispose() { geo.dispose(); mesh.skeleton.dispose(); } };
}
