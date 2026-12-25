// Linha ideal pintada no chão, com setas: verde = acelera, amarela = levanta o pé, vermelha = trava. A cor depende da velocidade a que cada jogador vai.
import * as THREE from 'three';

export class Guia {
  /** sim: RaceSim; quem: índices dos jogadores que a veem. */
  constructor(scene, track, sim, quem) {
    this.scene = scene; this.sim = sim; this.L = track.length; this.malhas = new Map();
    const n = Math.round(this.L / 2), D = sim.lines.D[0], V = sim.lines.Vguia, pos = new Float32Array((n + 1) * 6), dado = new Float32Array((n + 1) * 6), ix = [], p = {};
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * this.L, d = track.at(D, s), v = track.at(V, s);
      for (let k = 0; k < 2; k++) { track.toWorld(s, d + (k ? 0.55 : -0.55), p, 0.05); const j = i * 2 + k; pos.set([p.x, p.y, p.z], j * 3); dado.set([s, k * 2 - 1, v], j * 3); }
      if (i < n) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geo.setAttribute('dado', new THREE.BufferAttribute(dado, 3)); this.geo.setIndex(ix);
    for (const i of quem) {
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide, toneMapped: false, uniforms: { uS: { value: 0 }, uV: { value: 0 }, uL: { value: this.L } },
        vertexShader: 'attribute vec3 dado; varying vec3 vD; void main(){ vD = dado; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec3 vD; uniform float uS, uV, uL;
          void main(){ float a = mod(vD.x - uS + uL * .5, uL) - uL * .5; if (a < 3. || a > 190.) discard;
            float f = fract((vD.x + abs(vD.y) * 1.3) / 4.), w = max(fwidth(vD.x) / 4., .02), seta = smoothstep(0., w, f) * (1. - smoothstep(.55, .55 + w, f)); seta = mix(seta, .55, smoothstep(.25, .8, w));
            float r = uV / max(vD.z, 5.); vec3 c = mix(vec3(.02, .85, .12), vec3(1., .68, .02), smoothstep(.95, 1., r)); c = mix(c, vec3(1., .03, .02), smoothstep(1.01, 1.07, r));
            float o = seta * smoothstep(3., 8., a) * (1. - smoothstep(120., 190., a)) * (1. - smoothstep(.86, 1., abs(vD.y))); gl_FragColor = vec4(c * 1.1, o * .82); }` });
      const m = new THREE.Mesh(this.geo, mat); m.name = 'guia'; m.frustumCulled = false; m.renderOrder = 6; m.visible = false; m.matrixAutoUpdate = false; scene.add(m); this.malhas.set(i, m);
    }
  }
  /** Antes de desenhar a vista do jogador i (-1 = televisão: ninguém a vê). */
  prepara(i) { for (const [k, m] of this.malhas) { m.visible = k === i && !this.sim.cars[k].finished; if (m.visible) { const c = this.sim.cars[k], u = m.material.uniforms; u.uS.value = c.s; u.uV.value = Math.max(0, c.speed) / (this.sim.bandeiras?.fator(k) || 1); } } }
  dispose() { for (const m of this.malhas.values()) { this.scene.remove(m); m.material.dispose(); } this.geo.dispose(); this.malhas.clear(); }
}
