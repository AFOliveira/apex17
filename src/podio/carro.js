// Monolugar simples para o parque fechado do pódio: ~2 mil triângulos, juntos à malha dos pilotos (um osso por carro, cores lidas do atlas da equipa).
// Espaço do carro como no resto do jogo: origem no chão, +Z = frente, +Y = cima. Sem logótipos.
import * as THREE from 'three';
import { amostra } from './texturas.js';

const DEITA = new THREE.Matrix4().makeRotationX(Math.PI / 2), EIXO = new THREE.Matrix4().makeRotationZ(-Math.PI / 2); // tubo em Y -> ao comprido (+Z) e de lado (+X)

/** Junta o carro da equipa i à malha m, no osso corrente. */
export function carro(m, i) {
  const C = (k) => amostra(i, k), pinta = () => m.material(0.22, 0.05), preto = (r = 0.5) => m.material(r, 0.1), P = C('primaria'), S = C('secundaria'), N = C('preto'), B = C('base'); m.grupo(i);
  // casco ao comprido: secções [z, meia largura, meia altura, desvio x, altura do centro]
  const casco = (sec, seg, uv, q = 2.6) => { m.tr = DEITA; m.tubo(sec.map(([z, a, b, x, y]) => [z, a, b, x, -y]), seg, uv, { q }); m.tr = null; };
  pinta(); casco([[-2.35, 0.03, 0.05, 0, 0.36], [-2.2, 0.09, 0.11, 0, 0.37], [-1.4, 0.19, 0.19, 0, 0.40], [-0.6, 0.31, 0.22, 0, 0.42], [0.1, 0.33, 0.21, 0, 0.41], [0.75, 0.30, 0.19, 0, 0.41], [1.3, 0.23, 0.155, 0, 0.39], [2.0, 0.155, 0.10, 0, 0.32], [2.6, 0.115, 0.065, 0, 0.255], [2.92, 0.085, 0.035, 0, 0.225], [2.97, 0.02, 0.01, 0, 0.222]], 20, P);
  casco([[-2.15, 0.012, 0.05, 0, 0.56], [-1.5, 0.045, 0.12, 0, 0.62], [-0.85, 0.105, 0.17, 0, 0.68], [-0.45, 0.135, 0.145, 0, 0.78], [-0.36, 0.125, 0.12, 0, 0.80]], 14, P); preto(0.4); m.esfera(0, 0.80, -0.365, 0.098, 0.088, 0.03, 12, 8, N);
  for (const s of [-1, 1]) { pinta(); casco([[-1.75, 0.05, 0.05, s * 0.30, 0.25], [-1.2, 0.15, 0.12, s * 0.40, 0.29], [-0.5, 0.25, 0.165, s * 0.50, 0.35], [0.15, 0.265, 0.185, s * 0.53, 0.375], [0.55, 0.23, 0.15, s * 0.55, 0.40]], 14, P, 3.2); preto(0.4); m.caixa(s * 0.55, 0.405, 0.535, 0.38, 0.20, 0.05, N, { faces: 'Z' }); m.material(0.25).caixa(s * 0.55, 0.555, 0.05, 0.20, 0.012, 0.9, S); m.material(0.3).caixa(s * 0.52, 0.66, 0.62, 0.17, 0.07, 0.05, P); m.barra(s * 0.30, 0.56, 0.60, s * 0.46, 0.64, 0.62, 0.012, N); }
  preto(0.55); m.caixa(0, 0.065, -0.45, 1.42, 0.05, 2.9, B); // fundo
  m.sup(20, 8, (u, v, o) => { const a = u * Math.PI * 2, r = v; o[0] = Math.sin(a) * 0.235 * r; o[2] = 0.16 + Math.cos(a) * 0.46 * r; o[1] = 0.622 - 0.03 * (1 - r); }, N); // boca do cockpit
  m.material(0.35); for (const s of [-1, 1]) m.sup(8, 12, (u, v, o) => { const a = u * Math.PI * 2, z = -0.32 + v * 0.62; o[0] = s * (0.255 + Math.cos(a) * 0.035); o[1] = 0.615 + Math.sin(a) * 0.045; o[2] = z; }, N, s < 0);
  // asas
  m.material(0.35).caixa(0, 0.10, 2.70, 1.86, 0.022, 0.34, B); m.material(0.25).caixa(0, 0.155, 2.56, 1.80, 0.018, 0.16, S); m.caixa(0, 0.205, 2.44, 1.76, 0.018, 0.13, P); for (const s of [-1, 1]) m.caixa(s * 0.935, 0.18, 2.62, 0.022, 0.24, 0.50, P);
  m.material(0.3).caixa(0, 0.845, -2.28, 0.98, 0.030, 0.30, S); m.caixa(0, 0.925, -2.40, 0.98, 0.024, 0.16, P); m.material(0.4).caixa(0, 0.46, -2.30, 0.86, 0.022, 0.16, B); for (const s of [-1, 1]) m.material(0.25).caixa(s * 0.50, 0.70, -2.30, 0.026, 0.52, 0.46, P); m.material(0.4).caixa(0, 0.62, -2.22, 0.04, 0.42, 0.14, B);
  // aro de proteção (halo)
  m.material(0.35, 0.3); m.sup(8, 22, (u, v, o) => { const a = u * Math.PI * 2, f = (v - 0.5) * 2 * 2.25, r = 0.028; const x = Math.sin(f) * 0.30, z = 0.22 + Math.cos(f) * 0.50, y = 0.80 + 0.05 * Math.cos(f); const l = Math.hypot(Math.sin(f) * 0.6, Math.cos(f)); o[0] = x + Math.sin(f) / l * Math.cos(a) * r; o[1] = y + Math.sin(a) * r; o[2] = z + Math.cos(f) / l * Math.cos(a) * r; }, N, true); m.barra(0, 0.55, 0.86, 0, 0.845, 0.71, 0.022, N); for (const s of [-1, 1]) m.barra(s * 0.235, 0.77, -0.09, s * 0.27, 0.60, -0.28, 0.024, N);
  // rodas e braços da suspensão
  for (const [x, z, r, w] of [[0.845, 1.8, 0.36, 0.305], [-0.845, 1.8, 0.36, 0.305], [0.795, -1.8, 0.36, 0.405], [-0.795, -1.8, 0.36, 0.405]]) {
    const s = Math.sign(x), h = w / 2, roda = new THREE.Matrix4().makeTranslation(x, r, z).multiply(EIXO); m.tr = roda; m.material(0.58); m.tubo([[-h, 0.21, 0.21], [-h, r - 0.05, r - 0.05], [-h + 0.045, r, r], [h - 0.045, r, r], [h, r - 0.05, r - 0.05], [h, 0.21, 0.21]], 22, N, { suave: false, nv: 5 });
    const f = s * (h + 0.002); m.material(0.5); m.tubo(s > 0 ? [[f - 0.001, r - 0.075, r - 0.075], [f, r - 0.095, r - 0.095]] : [[f, r - 0.095, r - 0.095], [f + 0.001, r - 0.075, r - 0.075]], 22, C('branco'), { suave: false, nv: 1 }); m.material(0.3, 0.7); m.tubo(s > 0 ? [[h - 0.05, 0.215, 0.215], [h - 0.03, 0.06, 0.06], [h + 0.01, 0.04, 0.04], [h + 0.012, 0.001, 0.001]] : [[-h - 0.012, 0.001, 0.001], [-h - 0.01, 0.04, 0.04], [-h + 0.03, 0.06, 0.06], [-h + 0.05, 0.215, 0.215]], 18, B, { suave: false, nv: 3 }); m.tr = null;
    preto(); for (const [dy, dz] of [[0.10, 0.22], [0.10, -0.20], [-0.09, 0.25], [-0.09, -0.22]]) m.barra(s * 0.17, 0.38 + dy * 0.6, z + dz, x - s * h, r + dy, z, 0.016, N);
  }
}
