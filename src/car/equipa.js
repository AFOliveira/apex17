// Mecânicos das boxes: quatro com pistola, quatro com as rodas, dois macacos e dois na asa. Duas chamadas de desenho para todos os carros.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR, TEAMS } from '../core/config.js';
import { PIT } from '../core/carState.js';

const PRETO = [0.02, 0.02, 0.024], FATO = [1, 1, 1], CAPA = [0.62, 0.62, 0.64], CINZA = [0.35, 0.36, 0.38];
const pinta = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
function membro(a, b, r, c) { _a.set(...a); _b.set(...b).sub(_a); const l = _b.length(), g = new THREE.CapsuleGeometry(r, l, 2, 7); g.applyQuaternion(_q.setFromUnitVectors(Y, _b.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return pinta(g, c); }
const caixa = (x, y, z, w, h, d, c) => pinta(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cabeca = (y, z) => [pinta(new THREE.SphereGeometry(0.15, 10, 7).translate(0, y, z), CAPA), caixa(0, y + 0.01, z + 0.1, 0.2, 0.09, 0.12, PRETO)];
function dePe() { const p = [...cabeca(1.68, 0.04), membro([0, 0.98, 0], [0, 1.4, 0.03], 0.17, FATO)]; for (const s of [-1, 1]) p.push(membro([s * 0.1, 0.92, 0], [s * 0.13, 0.5, 0.07], 0.085, FATO), membro([s * 0.13, 0.5, 0.07], [s * 0.14, 0.1, 0], 0.07, FATO), caixa(s * 0.14, 0.05, 0.05, 0.11, 0.1, 0.27, PRETO), membro([s * 0.22, 1.42, 0.02], [s * 0.29, 1.14, 0.14], 0.062, FATO), membro([s * 0.29, 1.14, 0.14], [s * 0.2, 1.0, 0.42], 0.055, FATO), caixa(s * 0.2, 0.99, 0.47, 0.09, 0.09, 0.11, PRETO)); return mergeGeometries(p); }
function deJoelhos() { const p = [...cabeca(1.2, 0.2), membro([0, 0.55, -0.08], [0, 0.94, 0.12], 0.17, FATO), caixa(0, 0.44, 0.66, 0.1, 0.13, 0.3, CINZA), caixa(0, 0.32, 0.58, 0.05, 0.16, 0.06, PRETO)]; p.push(membro([0.1, 0.48, -0.1], [0.16, 0.1, 0.18], 0.085, FATO), membro([0.16, 0.1, 0.18], [0.16, 0.08, -0.24], 0.07, FATO), caixa(0.16, 0.08, -0.34, 0.11, 0.2, 0.1, PRETO), membro([-0.1, 0.48, -0.1], [-0.17, 0.5, 0.3], 0.085, FATO), membro([-0.17, 0.5, 0.3], [-0.17, 0.12, 0.28], 0.07, FATO), caixa(-0.17, 0.05, 0.33, 0.11, 0.1, 0.27, PRETO)); for (const s of [-1, 1]) p.push(membro([s * 0.22, 0.96, 0.12], [s * 0.26, 0.68, 0.28], 0.062, FATO), membro([s * 0.26, 0.68, 0.28], [s * 0.05, 0.46, 0.5], 0.055, FATO)); return mergeGeometries(p); }

// papel: [de joelhos?, x, z, para onde olha (rad, 0 = +z), quanto se afasta (x, z) enquanto o carro entra e sai]
const PAPEIS = []; CAR.wheels.forEach((w) => { const s = Math.sign(w.x), olha = -s * Math.PI / 2, f = w.front ? 1 : -1; PAPEIS.push([1, w.x + s * 0.98, w.z, olha, s * 0.85, 0], [0, w.x + s * 1.2, w.z - f * 0.85, olha + s * f * 0.5, s * 0.75, 0]); });
PAPEIS.push([0, 0.15, 3.5, Math.PI, -2.4, 0.6], [1, -1.35, -2.95, 0.9, -0.9, -0.3], [0, 1.25, 2.75, -Math.PI / 2 - 0.5, 1.1, 0.3], [0, -1.25, 2.75, Math.PI / 2 + 0.5, -1.1, 0.3]);
const MAX = 10 * PAPEIS.length, _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), LONGE = new THREE.Matrix4().makeTranslation(0, -500, 0);
const CORES = TEAMS.map((t) => new THREE.Color(t.primary)), _n = [0, 0];

export class Equipa {
  constructor(scene, sim) {
    this.sim = sim; this.perto = new Float32Array(sim.cars.length); const mat = (this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 }));
    this.m = [dePe(), deJoelhos()].map((g) => { const m = new THREE.InstancedMesh(g, mat, MAX); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _c.set('#fff')); m.setMatrixAt(0, LONGE); m.count = 1; m.frustumCulled = false; m.receiveShadow = true; m.userData.dynamic = true; scene.add(m); return m; });
    // lugar da box de cada carro no mundo
    const t = sim.track, P = sim.pit; this.box = sim.cars.map((c) => { const s = t.wrap(P.boxR(c.teamIndex)), o = t.toWorld(s, P.box, {}), h = t.headingAt(s); return { x: o.x, z: o.z, h, y: P.floor(s, P.box, o.x, o.z) }; });
  }
  /** Uma vez por frame, depois da simulação. Fora das paragens não custa nada. */
  update(dt) {
    const n = _n, S = this.sim; let mudou = false; n[0] = n[1] = 0;
    for (let i = 0; i < S.cars.length; i++) {
      const c = S.cars[i], j = S.stops[i]; if (c.pit < PIT.IN || j.gar) { this.perto[i] = 0; continue; } const k = (this.perto[i] += ((c.pit === PIT.STOP ? 1 : 0) - this.perto[i]) * Math.min(1, dt * 9)), b = this.box[i], sh = Math.sin(b.h), ch = Math.cos(b.h), cor = CORES[c.teamIndex]; mudou = true;
      PAPEIS.forEach(([joelho, x, z, olha, ax, az], q) => { const lx = x + ax * (1 - k), lz = z + az * (1 - k), m = this.m[joelho], o = n[joelho]++; _p.set(b.x + lz * sh + lx * ch, b.y + Math.abs(Math.sin(k * (1 - k) * 12 + q)) * 0.03 * (k > 0.02 && k < 0.98 ? 1 : 0), b.z + lz * ch - lx * sh); _q.setFromAxisAngle(Y, b.h + olha); m.setMatrixAt(o, _m.compose(_p, _q, _s)); m.setColorAt(o, cor); });
    }
    if (!mudou && !this.ativo) return; this.ativo = mudou;
    this.m.forEach((m, k) => { if (!n[k]) { m.setMatrixAt(0, LONGE); n[k] = 1; } m.count = n[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
  }
  hide() { this.m.forEach((m) => { m.setMatrixAt(0, LONGE); m.count = 1; m.instanceMatrix.needsUpdate = true; }); }
  dispose() { for (const m of this.m) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); } this.mat.dispose(); }
}
