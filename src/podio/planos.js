// Realização da cerimónia: planos de câmara com cortes rápidos e, no fim, uma órbita lenta que pode durar para sempre.
import * as THREE from 'three';

const FIM = 8.9;
// planos: [início, fim, câmara xyz, olhar xyz, abertura] -> [câmara, olhar, abertura], curva (1 = contínuo, 2 = arranque e travagem suaves)
export const PLANOS = [
  [0, 1.15, [-2.9, 0.75, 12.3, 0, 0.35, 5, 43], [-1.5, 1.35, 11.2, 0, 0.55, 3.6, 42], 1], //   os três levantam-se dos carros
  [1.15, 2.55, [-1.5, 1.35, 11.2, 0, 0.55, 3.6, 42], [-1.5, 2.15, 8.3, 0, 1.95, 0, 36], 2], // a grua segue a corrida até aos degraus
  [2.55, 4.12, [-1.5, 2.15, 8.3, 0, 1.95, 0, 36], [1.4, 1.45, 7.0, 0, 2.3, 0, 37], 1], //      taças
  [4.12, 4.92, [1.35, 2.35, 4.7, -0.02, 2.36, 0, 33], [0.95, 2.25, 4.3, 0, 2.42, 0, 33], 1], // agita e rebenta a rolha
  [4.92, 6.18, [-5.3, 2.7, 4.5, 0.2, 1.95, 0.1, 37], [-4.3, 2.0, 5.6, 0.1, 2.0, 0.2, 36], 1], // champanhe de lado
  [6.18, 7.65, [1.5, 1.5, 7.4, 0.05, 2.05, 0, 36], [-0.7, 1.65, 6.8, 0, 2.1, 0, 37], 1], //     champanhe para a câmara
  [7.65, FIM, [-0.7, 1.65, 6.8, 0, 2.1, 0, 37], [-1.9, 2.5, 8.8, 0, 2.05, 0, 36], 1],
];
const olhar = new THREE.Vector3();

/** Põe a câmara no plano do instante t. tremor = 0..1 (aterragens, rolha). */
export function enquadra(c, t, tremor = 0) {
  let p = PLANOS[0]; for (let i = 1; i < PLANOS.length; i++) if (t >= PLANOS[i][0]) p = PLANOS[i]; const t0 = p[0], A = p[2], B = p[3]; let k = Math.min(1, (t - t0) / (p[1] - t0)); k = p[4] === 1 ? k * (0.6 + k * (1.2 - 0.8 * k)) : k * k * (3 - 2 * k) * 0.7 + 0.3 * k;
  const m = (i) => A[i] + (B[i] - A[i]) * k; let x = m(0), y = m(1), z = m(2), f = m(6); olhar.set(m(3), m(4), m(5));
  if (t > FIM) { const q = t - FIM, e = Math.min(1, q / 2), a = Math.asin(-1.9 / 9) * (1 - e) + 0.36 * e * Math.sin(q * 0.17 - 0.63), d = 9 - 1.1 * e * (0.5 - 0.5 * Math.cos(q * 0.21)); x = Math.sin(a) * d; z = Math.cos(a) * d; y = 2.5 - 0.7 * e * (0.5 - 0.5 * Math.cos(q * 0.27)); }
  const tr = tremor * 0.012; x += 0.010 * Math.sin(t * 2.1) + tr * Math.sin(t * 71); y += 0.010 * Math.sin(t * 2.7 + 1) + tr * Math.sin(t * 83); c.position.set(x, y, z); c.up.set(0.012 * Math.sin(t * 0.9), 1, 0); c.lookAt(olhar);
  c.fov = Math.atan(Math.tan(f * Math.PI / 360) * Math.max(1, 1.5 / (c.aspect || 1.6))) * 360 / Math.PI; c.updateProjectionMatrix(); c.updateMatrixWorld();
}
