// Recorte justo das malhas imóveis. A three testa a esfera envolvente: um troço de muro com 200 m de comprido e 2 m de largo conta como
// uma bola de 200 m e é desenhado quase sempre, na câmara e nas sombras. Aqui cada malha leva uma caixa rodada em torno de y, medida uma vez.
//   vista(cam)  tira da camada 0, só durante o desenho desta vista, o que está todo fora da câmara; repoe() devolve-o
//   toca(...)   a projeção da malha no plano do sol toca neste quadrado? (cascatas de sombra)
import * as THREE from 'three';

const FOLGA = 1.2; // m, para o que ondula no vértice (bandeiras)
const _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _b = new THREE.Box3(), _e = new THREE.Vector3(), porGeo = new WeakMap();

/** Caixa em espaço da malha: centro, rumo do eixo comprido e meias medidas. */
function mede(g) {
  let k = porGeo.get(g); if (k) return k; const P = g.attributes.position, inst = g.isInstancedBufferGeometry; k = { x: 0, y: 0, z: 0, c: 1, s: 0, hx: 0, hy: 0, hz: 0 }; porGeo.set(g, k);
  if (inst || !P.array || P.isInterleavedBufferAttribute || P.normalized) { if (inst && !g.boundingBox) return porGeo.set(g, (k = { nao: true })), k; if (!g.boundingBox) g.computeBoundingBox(); _b.copy(g.boundingBox); _b.getCenter(_e); k.x = _e.x; k.y = _e.y; k.z = _e.z; _b.getSize(_e); k.hx = _e.x / 2 + FOLGA; k.hy = _e.y / 2 + FOLGA; k.hz = _e.z / 2 + FOLGA; return k; }
  const a = P.array, n = P.count * 3, pula = Math.max(1, P.count >> 11) * 3; let mx = 0, mz = 0, q = 0, xx = 0, zz = 0, xz = 0;
  for (let i = 0; i < n; i += pula) { mx += a[i]; mz += a[i + 2]; q++; } mx /= q; mz /= q;
  for (let i = 0; i < n; i += pula) { const x = a[i] - mx, z = a[i + 2] - mz; xx += x * x; zz += z * z; xz += x * z; }
  const r = 0.5 * Math.atan2(2 * xz, xx - zz), c = Math.cos(r), s = Math.sin(r); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i += 3) { const x = a[i], y = a[i + 1], z = a[i + 2], u = x * c + z * s, v = z * c - x * s; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const u = (u0 + u1) / 2, v = (v0 + v1) / 2; k.x = u * c - v * s; k.z = u * s + v * c; k.y = (y0 + y1) / 2; k.c = c; k.s = s; k.hx = (u1 - u0) / 2 + FOLGA; k.hy = (y1 - y0) / 2 + FOLGA; k.hz = (v1 - v0) / 2 + FOLGA; return k;
}
/** Só malhas simples, sem rotação nem escala próprias (as peças fixas do circuito já nascem em metros do mundo). */
const serve = (o) => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || !o.frustumCulled || o.matrixAutoUpdate || o.userData.dynamic || o._movel || !o.geometry?.attributes.position) return false; const e = o.matrixWorld.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[1] === 0 && e[2] === 0 && e[4] === 0; };
/** Caixa de uma malha, no mundo e no plano do sol; null se não servir. */
export function caixaDe(o) { if (o._caixa !== undefined) return o._caixa; if (!serve(o)) return null; const k = mede(o.geometry); return (o._caixa = k.nao ? null : { k, sol: -1, u: 0, v: 0, eu: 0, ev: 0, n: new Float64Array(9) }); }

export class Recorte {
  constructor() { this.itens = []; this.cena = null; this.espera = 0; this.fora = []; this.ligado = false; /* contra a câmara só poupa cerca de 1% dos desenhos: desligado até se medir na gráfica. As sombras usam sempre toca() */ this.stats = { fora: 0 }; }
  #junta = (o) => { if ((o.layers.mask & 1) && serve(o)) this.itens.push(o); };
  recolhe(cena) { if (cena !== this.cena || --this.espera <= 0) { this.cena = cena; this.espera = 240; this.itens.length = 0; cena.traverse(this.#junta); } }
  /** Mede as caixas aos poucos (carregamento). */
  async prepara(cena, cede) { this.cena = null; this.recolhe(cena); let t = performance.now(); for (const o of this.itens.slice()) { caixaDe(o); if (performance.now() - t > 6) { await cede(); t = performance.now(); } } }
  vista(cena, cam) {
    this.repoe(); if (!this.ligado) return; this.recolhe(cena); _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _f.setFromProjectionMatrix(_m, cam.coordinateSystem, cam.reversedDepth); const P = _f.planes, L = this.itens;
    for (let i = 0; i < L.length; i++) {
      const o = L[i], q = o._caixa === undefined ? caixaDe(o) : o._caixa; if (!q || !o.visible) continue; const k = q.k, e = o.matrixWorld.elements; if (e[0] !== 1 || e[5] !== 1) continue; const x = k.x + e[12], y = k.y + e[13], z = k.z + e[14];
      for (let j = 0; j < 4; j++) { const n = P[j].normal; if (n.x * x + n.y * y + n.z * z + P[j].constant < -(k.hx * Math.abs(n.x * k.c + n.z * k.s) + k.hy * Math.abs(n.y) + k.hz * Math.abs(n.z * k.c - n.x * k.s))) { if (o.layers.mask & 1) { o.layers.mask &= ~1; this.fora.push(o); } break; } }
    }
    this.stats.fora = this.fora.length;
  }
  repoe() { const F = this.fora; for (let i = 0; i < F.length; i++) F[i].layers.mask |= 1; F.length = 0; }
}

/** Projeta a caixa no plano do sol (Q, U); refaz-se quando o sol muda (versao). n: 3 normais das arestas projetadas e o alcance da caixa em cada uma. */
function projeta(o, q, Q, U, versao) {
  const k = q.k, e = o.matrixWorld.elements, x = k.x + e[12], y = k.y + e[13], z = k.z + e[14], au = Q.x * k.c + Q.z * k.s, av = U.x * k.c + U.z * k.s, bu = Q.y, bv = U.y, cu = Q.z * k.c - Q.x * k.s, cv = U.z * k.c - U.x * k.s;
  q.sol = versao; q.u = x * Q.x + y * Q.y + z * Q.z; q.v = x * U.x + y * U.y + z * U.z; q.eu = k.hx * Math.abs(au) + k.hy * Math.abs(bu) + k.hz * Math.abs(cu); q.ev = k.hx * Math.abs(av) + k.hy * Math.abs(bv) + k.hz * Math.abs(cv);
  const E = [au, av, bu, bv, cu, cv]; for (let i = 0; i < 3; i++) { const l = Math.hypot(E[i * 2], E[i * 2 + 1]), nu = l > 1e-3 ? -E[i * 2 + 1] / l : 1, nv = l > 1e-3 ? E[i * 2] / l : 0; q.n[i * 3] = nu; q.n[i * 3 + 1] = nv; q.n[i * 3 + 2] = k.hx * Math.abs(au * nu + av * nv) + k.hy * Math.abs(bu * nu + bv * nv) + k.hz * Math.abs(cu * nu + cv * nv); }
}
/** A sombra de o pode cair no quadrado de meia largura r centrado em (u, v) no plano do sol? Conservador: na dúvida, sim. */
export function toca(o, Q, U, versao, u, v, r) {
  const q = o._caixa === undefined ? caixaDe(o) : o._caixa, w = o.matrixWorld.elements;
  if (!q || w[0] !== 1 || w[5] !== 1) { // esfera envolvente
    if (!o.frustumCulled) return true; const s = o.boundingSphere || o.geometry.boundingSphere || (o.computeBoundingSphere ? (o.computeBoundingSphere(), o.boundingSphere) : (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)); if (!s) return true;
    _e.copy(s.center).applyMatrix4(o.matrixWorld); const a = s.radius * o.matrixWorld.getMaxScaleOnAxis() + r; return Math.abs(_e.dot(Q) - u) < a && Math.abs(_e.dot(U) - v) < a;
  }
  if (q.sol !== versao) projeta(o, q, Q, U, versao); const du = q.u - u, dv = q.v - v, n = q.n; if (Math.abs(du) > q.eu + r || Math.abs(dv) > q.ev + r) return false;
  for (let i = 0; i < 9; i += 3) if (Math.abs(du * n[i] + dv * n[i + 1]) > n[i + 2] + r * (Math.abs(n[i]) + Math.abs(n[i + 1]))) return false; return true;
}
/** Toda a sombra de o cabe no quadrado de meia largura r? (esfera envolvente) */
export function cabe(o, Q, U, u, v, r) { const s = o.boundingSphere || o.geometry.boundingSphere; if (!s || !o.frustumCulled) return false; _e.copy(s.center).applyMatrix4(o.matrixWorld); const a = r - s.radius * o.matrixWorld.getMaxScaleOnAxis(); return a > 0 && Math.abs(_e.dot(Q) - u) < a && Math.abs(_e.dot(U) - v) < a; }
/** Centro de o nas coordenadas (0..1) da matriz de sombra m, em out; devolve o raio em metros (infinito se não se souber). */
export function zona(o, m, out) { const s = o.boundingSphere || o.geometry.boundingSphere; if (!s || !o.frustumCulled) return Infinity; out.copy(s.center).applyMatrix4(o.matrixWorld).applyMatrix4(m); return s.radius * o.matrixWorld.getMaxScaleOnAxis(); }
