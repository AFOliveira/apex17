// Reflexos vivos para a pintura: cubo pequeno centrado no carro, uma face por frame, só com objetos da layer 2 e o céu.
//   const probe = new ReflectionProbe(pipeline); materials.setProbe(probe.texture, 1); ... probe.update(scene, carro.pos, [carro.root]);
import * as THREE from 'three';

export class ReflectionProbe {
  constructor(pipeline, { size = 128, near = 0.6, far = 1500, height = 0.75 } = {}) {
    this.p = pipeline; this.altura = height; this.face = 0; this.cheio = false;
    this.alvo = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.cubo = new THREE.CubeCamera(near, far, this.alvo); this.cubo.coordinateSystem = THREE.WebGLCoordinateSystem; this.cubo.updateCoordinateSystem(); this.cubo.layers.set(2); for (const c of this.cubo.children) { c.layers.set(2); if (pipeline.invertido) { c._reversedDepth = true; c.updateProjectionMatrix(); } }
  }
  get texture() { return this.alvo.texture; }
  /** esconder: objetos a ocultar (o próprio carro). Na primeira vez desenha as seis faces. */
  update(scene, pos, esconder = NADA) {
    const r = this.p.renderer, sol = this.p.sol, n = this.cheio ? 1 : 6; this.cubo.position.set(pos.x, pos.y + this.altura, pos.z); this.cubo.updateMatrixWorld();
    for (let i = 0; i < esconder.length; i++) { esconder[i]._vis = esconder[i].visible; esconder[i].visible = false; } sol.congelado = true;
    for (let k = 0; k < n; k++) { const f = this.face; this.alvo.texture.generateMipmaps = k === n - 1; r.setRenderTarget(this.alvo, f); r.render(scene, this.cubo.children[f]); this.face = (f + 1) % 6; }
    sol.congelado = false; r.setRenderTarget(null); for (let i = 0; i < esconder.length; i++) esconder[i].visible = esconder[i]._vis; this.cheio = true;
  }
  dispose() { this.alvo.dispose(); }
}
const NADA = [];
