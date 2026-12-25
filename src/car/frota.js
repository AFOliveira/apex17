// Sombras e manchas de contacto de todos os carros de uma cena: cada conjunto é uma só malha (um desenho por vista ou cascata, em vez de um por carro).
// A geometria repete-se uma vez por carro e o vertex shader tira a posição de cada um de um uniform; por vista só se desenham os carros que ela vê.
import * as THREE from 'three';
import { Fusao, junta } from '../world/fusao.js';

const MAX = 12, frotas = new WeakMap(), LONGE = -1e12, C_SOMBRA = [0, 0.45, 0.25], C_CHAO = [0, 0, 0.2];
const POSE = `#include <common>
attribute float aCarro; uniform vec4 uPose[ ${MAX * 3} ];`, NO_MUNDO = `int kC = int( aCarro + 0.5 ) * 3; vec4 pC = vec4( position, 1.0 ); vec3 transformed = vec3( dot( uPose[ kC ], pC ), dot( uPose[ kC + 1 ], pC ), dot( uPose[ kC + 2 ], pC ) );`;
/** n cópias seguidas da mesma geometria, com o número do carro em cada vértice. */
function repete(lista) {
  const { geometry, i0 } = junta(lista.map((g) => ({ geometry: g }))), a = new Uint8Array(geometry.attributes.position.count * 4); let v = 0; lista.forEach((g, i) => { const n = g.attributes.position.count; for (let k = 0; k < n; k++) a[(v + k) * 4] = i % MAX; v += n; });
  geometry.setAttribute('aCarro', new THREE.BufferAttribute(a, 4)); return { geometry, i0 };
}

export class Frota {
  /** A frota da cena (criada quando entra o primeiro carro). */
  static de(cena, model, matSombra, matChao) { let f = frotas.get(cena); if (!f) frotas.set(cena, (f = new Frota(cena, model, matSombra, matChao))); return f; }
  constructor(cena, model, matSombra, matChao) {
    this.cena = cena; this.raizes = new Array(MAX).fill(null); this.n = 0; const pose = (this.pose = new Float32Array(MAX * 12)), u = { value: pose }, copias = (g) => Array(MAX).fill(g), vazia = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3()), noMundo = (s) => { s.uniforms.uPose = u; s.vertexShader = s.vertexShader.replace('#include <common>', POSE).replace('#include <begin_vertex>', NO_MUNDO); };
    // sombra: só existe para as cascatas (camada que nenhuma câmara de vista tem)
    const S = repete(copias(model.shadow)), nS = model.shadow.index.count; this.sombra = new Fusao(S.geometry, matSombra, S.i0.map((a) => ({ box: vazia, niveis: [], sombra: [1e9, a, nS] })), { ordem: 0 });
    const d = (this.matFundo = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })); d.onBeforeCompile = noMundo; d.customProgramCacheKey = () => 'frota-sombra'; const sh = this.sombra; sh.customDepthMaterial = d; sh.name = 'sombra'; sh.castShadow = true; sh.userData.dynamic = true; sh.layers.set(31); this.#antes(sh, C_SOMBRA, 3.1); cena.add(sh);
    if (model.ground) { // mancha de contacto: grelha completa no carro próximo, a de um quarto nos outros
      const G = repete([...copias(model.ground), ...copias(model.groundLeve)]), a = model.ground.index.count, b = model.groundLeve.index.count, m = (this.matChao = matChao.clone()); m.onBeforeCompile = noMundo; m.customProgramCacheKey = () => 'frota-chao';
      const c = (this.chao = new Fusao(G.geometry, m, copias(0).map((_, i) => ({ box: vazia, niveis: [[-1, G.i0[i], a], [1e9, G.i0[MAX + i], b]] })), { ordem: 0 })); c.name = 'contacto'; c.renderOrder = -1; this.#antes(c, C_CHAO, 3.8); cena.add(c);
    }
  }
  /** Antes de cada desenho lê onde estão os carros (matrixWorld já é a deste quadro). */
  #antes(m, c, R) {
    const { onBeforeRender: a, onBeforeShadow: b } = m, poe = () => {
      for (let i = 0; i < MAX; i++) { const r = this.raizes[i], o = i * 4, q = i * 6; if (!r || !r.visible) { m.esf[o + 3] = LONGE; continue; }
        const e = r.matrixWorld.elements, P = this.pose; let k = i * 12; for (let l = 0; l < 3; l++) { P[k++] = e[l]; P[k++] = e[4 + l]; P[k++] = e[8 + l]; P[k++] = e[12 + l]; m.cx[q + l] = (m.esf[o + l] = e[l] * c[0] + e[4 + l] * c[1] + e[8 + l] * c[2] + e[12 + l]) - R; m.cx[q + 3 + l] = m.esf[o + l] + R; } m.esf[o + 3] = R; }
    };
    m.onBeforeRender = (...x) => { poe(); a(...x); }; m.onBeforeShadow = (...x) => { poe(); b(...x); };
  }
  entra(raiz) { const i = this.raizes.indexOf(null); if (i < 0) return -1; this.raizes[i] = raiz; this.n++; return i; }
  sai(i) { if (i < 0 || !this.raizes[i]) return; this.raizes[i] = null; if (--this.n) return; for (const m of [this.sombra, this.chao]) if (m) { m.removeFromParent(); m.geometry.dispose(); } this.matFundo.dispose(); this.matChao?.dispose(); frotas.delete(this.cena); }
  /** Detalhe da mancha do carro i na vista que se vai desenhar. */
  detalhe(i, perto) { if (this.chao) this.chao.ate[i * 3] = perto ? 1e9 : -1; }
}
