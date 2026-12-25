// Muitas malhas imóveis do mesmo material numa só: um buffer, um programa, um desenho por vista.
// Cada peça guarda esfera, caixa e até três troços de índices (um por distância). Antes de cada desenho escolhem-se as peças que a câmara vê;
// a three desenha o primeiro troço e os restantes seguem numa única chamada (WEBGL_multi_draw), com o mesmo estado. Vale para as vistas e para as sombras.
import * as THREE from 'three';

const NIV = 3, _m = new THREE.Matrix4(), _f = new THREE.Frustum(), PL = new Float64Array(24), SEMPRE = 1e9;
/** Teleobjetivas (câmaras de TV) contam como estar mais perto. */
export const zoomDe = (cam) => Math.min(1, 2.9 / cam.projectionMatrix.elements[5]);

/**
 * Junta geometrias com os mesmos atributos. lista: [{ geometry, x, y, z }] (posição da peça no mundo); as posições passam a ser do mundo.
 * Devolve { geometry, i0: primeiro índice de cada peça }. As geometrias de origem deixam de ser precisas.
 */
export function junta(lista) {
  let nv = 0, ni = 0; for (const { geometry: g } of lista) { nv += g.attributes.position.count; ni += g.index.count; }
  const out = new THREE.BufferGeometry(), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), i0 = [], A = {}; for (const k in lista[0].geometry.attributes) { const a = lista[0].geometry.attributes[k]; A[k] = new a.array.constructor(nv * a.itemSize); out.setAttribute(k, new THREE.BufferAttribute(A[k], a.itemSize, a.normalized)); }
  let v = 0, i = 0; for (const { geometry: g, x = 0, y = 0, z = 0 } of lista) {
    for (const k in A) { const a = g.attributes[k]; A[k].set(a.array, v * a.itemSize); }
    const P = A.position, n = g.attributes.position.count; for (let j = v * 3, f = (v + n) * 3; j < f; j += 3) { P[j] += x; P[j + 1] += y; P[j + 2] += z; }
    const s = g.index.array; for (let j = 0; j < s.length; j++) I[i + j] = s[j] + v; i0.push(i); v += n; i += s.length;
  }
  out.setIndex(new THREE.BufferAttribute(I, 1)); return { geometry: out, i0 };
}

/** Divide um troço de índices em pedaços seguidos de cerca de `alvo` triângulos, cada um com a sua caixa: o que fica fora da vista não se processa. */
export function reparte(geometry, ini, num, alvo) {
  const n = Math.max(1, Math.round(num / 3 / alvo)), P = geometry.attributes.position.array, I = geometry.index.array, r = [];
  for (let k = 0; k < n; k++) { const a = ini + Math.floor(num / 3 * k / n) * 3, b = ini + Math.floor(num / 3 * (k + 1) / n) * 3, box = new THREE.Box3(), mi = box.min, ma = box.max;
    for (let j = a; j < b; j++) { const q = I[j] * 3, x = P[q], y = P[q + 1], z = P[q + 2]; if (x < mi.x) mi.x = x; if (y < mi.y) mi.y = y; if (z < mi.z) mi.z = z; if (x > ma.x) ma.x = x; if (y > ma.y) ma.y = y; if (z > ma.z) ma.z = z; }
    r.push({ box, niveis: [[SEMPRE, a, b - a]] }); }
  return r;
}

export class Fusao extends THREE.Mesh {
  /**
   * pecas: [{ box, esfera?, niveis: [[até à distância, 1.º índice, n.º de índices], ...] por ordem de distância, sombra?: [até à distância, 1.º, n.º], salta? }] em coordenadas do mundo.
   * A distância é a que vai da câmara à superfície da esfera. ordem: 1 = do mais perto para o mais longe, -1 = ao contrário, 0 = tanto faz (junta troços seguidos);
   * antes(renderer, câmara): chamado antes de cada desenho; salta: peça dispensada quando está toda a menos de `this.desde` metros.
   */
  constructor(geometry, material, pecas, { ordem = 1, antes = null } = {}) {
    super(geometry, material); const n = pecas.length; this.n = n; this.ordem = ordem; this.antes = antes; this.desde = 0; this.matrixAutoUpdate = false; this.frustumCulled = false;
    this.esf = new Float64Array(n * 4); this.cx = new Float64Array(n * 6); this.ate = new Float64Array(n * NIV).fill(-1); this.ini = new Uint32Array(n * NIV); this.num = new Uint32Array(n * NIV); this.sAte = new Float64Array(n).fill(-1); this.sIni = new Uint32Array(n); this.sNum = new Uint32Array(n); this.salta = new Uint8Array(n);
    this.I = new Int32Array(n + 1); this.C = new Int32Array(n + 1); this.K = new Float64Array(n + 1); this.m = 0; this.bytes = geometry.index.array.BYTES_PER_ELEMENT; this.tipo = this.bytes === 4 ? 5125 : 5123;
    const tudo = new THREE.Box3(), e = new THREE.Sphere(); pecas.forEach((p, i) => { const s = p.esfera || p.box.getBoundingSphere(e), { min: a, max: b } = p.box; tudo.union(p.box); this.esf.set([s.center.x, s.center.y, s.center.z, s.radius], i * 4); this.cx.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
      p.niveis.forEach(([d, a0, c], k) => { this.ate[i * NIV + k] = d; this.ini[i * NIV + k] = a0; this.num[i * NIV + k] = c; }); if (p.sombra) { [this.sAte[i], this.sIni[i], this.sNum[i]] = p.sombra; } this.salta[i] = p.salta ? 1 : 0; });
    geometry.boundingBox = tudo; geometry.boundingSphere = tudo.getBoundingSphere(new THREE.Sphere());
    this.onBeforeRender = (r, _c, cam) => { this.antes?.(r, cam); this.#escolhe(cam, cam, false); };
    this.onBeforeShadow = (_r, _o, cam, solar) => this.#escolhe(solar, cam, true);
    this.onAfterRender = this.onAfterShadow = (r) => this.#resto(r);
  }
  #escolhe(cam, olho, sombra) {
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _f.setFromProjectionMatrix(_m, cam.coordinateSystem, cam.reversedDepth); for (let k = 0; k < 6; k++) { const p = _f.planes[k]; PL[k * 4] = p.normal.x; PL[k * 4 + 1] = p.normal.y; PL[k * 4 + 2] = p.normal.z; PL[k * 4 + 3] = p.constant; }
    const { esf, cx, I, C, K, ate, bytes } = this, e = olho.matrixWorld.elements, X = e[12], Y = e[13], Z = e[14], zk = zoomDe(olho), ordem = sombra ? 0 : this.ordem, desde = sombra ? 0 : this.desde; let m = 0, fim = -1;
    procura: for (let i = 0, n = this.n; i < n; i++) {
      const x = esf[i * 4], y = esf[i * 4 + 1], z = esf[i * 4 + 2], R = esf[i * 4 + 3], c = i * 6;
      for (let k = 0; k < 24; k += 4) { const a = PL[k], b = PL[k + 1], q = PL[k + 2], w = PL[k + 3]; if (a * x + b * y + q * z + w < -R || a * (a > 0 ? cx[c + 3] : cx[c]) + b * (b > 0 ? cx[c + 4] : cx[c + 1]) + q * (q > 0 ? cx[c + 5] : cx[c + 2]) + w < 0) continue procura; }
      const D = Math.sqrt((X - x) * (X - x) + (Y - y) * (Y - y) + (Z - z) * (Z - z)), d = (D - R) * zk; let a0, num;
      if (sombra) { if (d > this.sAte[i]) continue; a0 = this.sIni[i]; num = this.sNum[i]; }
      else { if (this.salta[i] && D + R < desde) continue; let k = i * NIV; const l = k + NIV; while (k < l && d > ate[k]) k++; if (k === l) continue; a0 = this.ini[k]; num = this.num[k]; }
      if (!num) continue;
      if (!ordem) { if (a0 === fim) C[m - 1] += num; else { I[m] = a0; C[m++] = num; } fim = a0 + num; continue; }
      const chave = ordem * d; let j = m++; while (j > 0 && K[j - 1] > chave) { K[j] = K[j - 1]; I[j] = I[j - 1]; C[j] = C[j - 1]; j--; } K[j] = chave; I[j] = a0; C[j] = num;
    }
    this.m = m; this.geometry.setDrawRange(m ? I[0] : 0, m ? C[0] : 0); for (let j = 0; j < m; j++) I[j] *= bytes;
  }
  /** O programa, os buffers e os uniforms ainda são os do desenho que a three acabou de fazer. */
  #resto(r) {
    const n = this.m - 1; if (n < 1) return; const { I, C, tipo } = this, gl = r.getContext(), ext = r.extensions.get('WEBGL_multi_draw'); let t = 0; for (let j = 1; j <= n; j++) t += C[j];
    if (ext) ext.multiDrawElementsWEBGL(4, C, 1, tipo, I, 1, n); else for (let j = 1; j <= n; j++) gl.drawElements(4, C[j], tipo, I[j]);
    r.info.update(t, 4, 1);
  }
}
