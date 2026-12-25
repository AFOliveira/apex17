// Público: bonecos 3D cozidos uma vez para um atlas (cor + normal + máscaras de roupa) e desenhados como recortes instanciados.
import * as THREE from 'three';
import { soltaMsaa } from '../../render/memoria.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEAMS } from '../../core/config.js';
import { crowdMaterial } from './materials.js';
import { mulberry } from './lib.js';
import { Fusao } from '../fusao.js';

const SKIN = ['#e6b08c', '#d79a72', '#b97a50', '#8a5634', '#f0c2a2', '#5f3a24', '#c98d64'], HAIR = ['#1c130d', '#3a2415', '#6b4423', '#a9803f', '#111111', '#7a7672', '#2a1a10', '#8c3d1c'], LEGS = ['#27364f', '#1b1d22', '#8a7b60', '#39465a', '#4b4a45', '#6f7c8c'];
const col = new THREE.Color();
function person(v, pose, rnd, leve = false) { // olha para +z, pés em y=0; pose: 0 sentado, 1 sentado a festejar, 2 de pé, 3 de pé a festejar
  const parts = [], sit = pose < 2, up = pose % 2 === 1, sk = SKIN[(v * 3 + 1) % SKIN.length], hr = HAIR[(v * 5 + 2) % HAIR.length], lg = LEGS[v % LEGS.length];
  const add = (g, c, m = 0, h = 0) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new Float32Array(n * 2); col.set(c); for (let i = 0; i < n; i++) { a[i * 3] = Math.sqrt(col.r); a[i * 3 + 1] = Math.sqrt(col.g); a[i * 3 + 2] = Math.sqrt(col.b); k[i * 2] = m; k[i * 2 + 1] = h; } g.setAttribute('acol', new THREE.BufferAttribute(a, 3)); g.setAttribute('mask', new THREE.BufferAttribute(k, 2)); g.deleteAttribute('uv'); parts.push(g); };
  const ball = (x, y, z, rx, ry, rz, c, m, h) => add(new THREE.SphereGeometry(1, leve ? 8 : 14, leve ? 6 : 10).scale(rx, ry, rz).translate(x, y, z), c, m, h);
  const limb = (a, b, r, c, m = 0) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CapsuleGeometry(r, d.length(), leve ? 2 : 3, leve ? 6 : 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); add(g, c, m); };
  const hip = sit ? 0.5 : 0.92, sh = hip + 0.46, w = 0.165 + (v % 4) * 0.012, lean = (rnd() - 0.5) * 0.05, slim = v % 3 === 0 ? 0.9 : 1;
  if (sit) for (const q of [-1, 1]) { limb([q * 0.09, hip, 0.05], [q * 0.12, 0.5, 0.42], 0.075, lg); limb([q * 0.12, 0.48, 0.42], [q * 0.12, 0.09, 0.4], 0.055, lg); ball(q * 0.12, 0.05, 0.47, 0.055, 0.05, 0.12, '#dedede'); }
  else for (const q of [-1, 1]) { limb([q * 0.085, hip, 0], [q * 0.11, 0.48, 0.03], 0.078, lg); limb([q * 0.11, 0.48, 0.03], [q * 0.115, 0.1, 0], 0.056, lg); ball(q * 0.12, 0.05, 0.05, 0.055, 0.05, 0.12, v % 2 ? '#e4e4e4' : '#222222'); }
  ball(lean * 0.3, hip + 0.1, 0, w * slim, 0.17, 0.12, '#ffffff', 1); ball(lean * 0.7, hip + 0.32, 0, (w + 0.02) * slim, 0.2, 0.125, '#ffffff', 1); limb([-w * 0.8 + lean, sh, 0], [w * 0.8 + lean, sh, 0], 0.065, '#ffffff', 1);
  limb([lean, sh + 0.02, 0.01], [lean, sh + 0.12, 0.02], 0.045, sk); const hy = sh + 0.235, hx = lean * 1.3; ball(hx, hy, 0.02, 0.083, 0.115, 0.1, sk);
  const style = v % 8; // cabelo, boné, chapéu
  if (style < 3) { ball(hx, hy + 0.035, -0.012, 0.094, 0.105, 0.105, hr); if (style === 1) { ball(hx - 0.07, hy - 0.1, -0.03, 0.04, 0.14, 0.05, hr); ball(hx + 0.07, hy - 0.1, -0.03, 0.04, 0.14, 0.05, hr); } }
  else if (style < 6) { ball(hx, hy + 0.045, 0.0, 0.096, 0.088, 0.108, '#ffffff', 0, 1); ball(hx, hy + 0.045, 0.12, 0.075, 0.012, 0.07, '#ffffff', 0, 1); }
  else if (style === 6) { ball(hx, hy + 0.06, 0, 0.092, 0.075, 0.1, '#ffffff', 0, 1); ball(hx, hy + 0.035, 0.01, 0.165, 0.014, 0.17, '#ffffff', 0, 1); } else ball(hx, hy + 0.03, -0.015, 0.09, 0.1, 0.1, '#8f8a84');
  if (v % 3 === 1) add(new THREE.BoxGeometry(0.15, 0.035, 0.03).translate(hx, hy + 0.012, 0.115), '#0b0b0c'); else for (const q of [-1, 1]) ball(hx + q * 0.034, hy + 0.012, 0.112, 0.013, 0.009, 0.01, '#241a14');
  ball(hx, hy - 0.052, 0.108, 0.026, 0.009 + (up ? 0.012 : 0), 0.01, '#7c3b33'); ball(hx, hy - 0.014, 0.123, 0.014, 0.024, 0.016, sk);
  const arm = (q, e, h) => { limb([q * w + lean, sh - 0.01, 0], e, 0.05, '#ffffff', 1); limb(e, h, 0.038, v % 5 === 2 ? '#ffffff' : sk, v % 5 === 2 ? 1 : 0); ball(h[0], h[1] + 0.02, h[2], 0.043, 0.05, 0.035, sk); };
  if (!up) { const m = v % 4; if (sit) { if (m === 0) { arm(-1, [-0.25, sh - 0.25, 0.12], [-0.05, sh - 0.27, 0.24]); arm(1, [0.25, sh - 0.25, 0.12], [0.06, sh - 0.3, 0.25]); } else if (m === 1) { arm(-1, [-0.26, sh - 0.27, 0.08], [-0.13, hip + 0.1, 0.36]); arm(1, [0.27, sh - 0.2, 0.14], [0.08, sh + 0.12, 0.2]); } else { arm(-1, [-0.25, sh - 0.27, 0.06], [-0.14, hip + 0.09, 0.34]); arm(1, [0.25, sh - 0.27, 0.06], [0.14, hip + 0.09, 0.34]); } } else if (m === 1) { arm(-1, [-0.33, sh - 0.22, 0], [-0.17, hip + 0.06, 0.08]); arm(1, [0.33, sh - 0.22, 0], [0.17, hip + 0.06, 0.08]); } else { arm(-1, [-0.25, sh - 0.27, 0], [-0.24, hip - 0.04, 0.06]); arm(1, [0.25, sh - 0.27, 0], [0.24, hip - 0.04, 0.06]); } }
  else { const m = v % 5; if (m === 0) { arm(-1, [-0.31, sh + 0.13, 0.03], [-0.25, sh + 0.42, 0.03]); arm(1, [0.31, sh + 0.13, 0.03], [0.27, sh + 0.43, 0.03]); } else if (m === 1) { arm(-1, [-0.26, sh - 0.2, 0.14], [-0.04, sh - 0.02, 0.28]); arm(1, [0.26, sh - 0.2, 0.14], [0.04, sh - 0.02, 0.28]); } else if (m === 2) { arm(-1, [-0.25, sh - 0.27, 0.06], [-0.14, hip + 0.09, 0.3]); arm(1, [0.3, sh + 0.12, 0.03], [0.33, sh + 0.42, 0.03]); } else if (m === 3) { arm(-1, [-0.25, sh - 0.1, 0.18], [-0.07, sh + 0.2, 0.26]); arm(1, [0.25, sh - 0.1, 0.18], [0.07, sh + 0.2, 0.26]); add(new THREE.BoxGeometry(0.15, 0.08, 0.012).translate(0, sh + 0.24, 0.3), '#0a0a0c'); } else { arm(-1, [-0.25, sh - 0.25, 0.08], [-0.12, sh - 0.2, 0.24]); arm(1, [0.27, sh + 0.12, 0.05], [0.18, sh + 0.34, 0.08]); limb([0.18, sh + 0.2, 0.08], [0.1, sh + 0.66, 0.08], 0.009, '#dddddd'); add(new THREE.PlaneGeometry(0.5, 0.26, 6, 1).rotateZ(0.12).translate(-0.13, sh + 0.5, 0.09), '#ffffff', 1); } }
  return parts;
}
export function bakeCrowdAtlas(renderer, LW = 2048) {
  const rnd = mulberry(5), parts = [], caixas = []; // caixas: retângulo justo de cada boneco e pose (m), para não desenhar píxeis vazios
  for (let p = 0; p < 4; p++) for (let v = 0; v < 16; v++) { let x0 = 1, x1 = -1, y1 = 0; for (const g of person(v, p, rnd, LW < 2048)) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) { if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i]; if (a[i + 1] > y1) y1 = a[i + 1]; } parts.push(g.translate(v + 0.5, p * 2 + 0.005, 0)); } caixas.push(new THREE.Vector4(Math.max(-0.495, x0 - 0.015), 0, Math.min(0.495, x1 + 0.015), Math.min(1.985, y1 + 0.02))); }
  const geo = mergeGeometries(parts), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, 16, 8, 0, 0.1, 10); cam.position.z = 5;
  const sh = (out) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'attribute vec3 acol; attribute vec2 mask; varying vec3 c; varying vec3 n; varying vec2 m; void main(){ c = acol; n = normal; m = mask; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 c; varying vec3 n; varying vec2 m; void main(){ vec3 q = normalize(n); ${out} }` });
  const mesh = new THREE.Mesh(geo, null); mesh.frustumCulled = false; sc.add(mesh); const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sa = renderer.shadowMap.autoUpdate, out = [];
  renderer.setClearColor(0x000000, 0); renderer.shadowMap.autoUpdate = false;
  for (const f of ['gl_FragColor = vec4(c * (.72 + .28 * q.z) * (1. - max(m.x, m.y)), 1.);', 'gl_FragColor = vec4(q.xy * .5 + .5, m * (.62 + .38 * q.z));']) { const rt = new THREE.WebGLRenderTarget(LW, LW / 2, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace }); rt.texture.anisotropy = 2; mesh.material = sh(f); mesh.material.blending = THREE.NoBlending; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); mesh.material.dispose(); out.push(rt); }
  if (LW < 2048) for (const rt of out) soltaMsaa(renderer, rt);
  renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.shadowMap.autoUpdate = sa; geo.dispose(); return [...out, caixas];
}

const NEUTRAL = ['#e9e8e2', '#1d2026', '#2b2f38', '#3b3f45', '#5a4636', '#c9ced3', '#28415f', '#7b1f24', '#e7d7b1', '#3d6b4f', '#9fc3dd', '#d9843b', '#55585e', '#efe9e0', '#b6322e'];
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export class Crowd {
  constructor(density = 1, leve = false) { this.leve = leve; this.groups = new Map(); this.rnd = mulberry(99); this.density = density; this.count = 0; }
  /** type 1 = sentado, 2 = de pé. shirt/hat opcionais (hex). */
  add(key, x, y, z, { type = 1, shirt = null, hat = null, cell = -1, scale = 0 } = {}) {
    let g = this.groups.get(key); if (!g) this.groups.set(key, (g = { p: [], d: [], c: [], h: [] })); const r = this.rnd; let fan = null;
    if (!shirt) { if (r() < 0.55) { fan = TEAMS[Math.floor(r() * r() * 10 + r() * 3) % 10]; shirt = r() < 0.7 ? fan.primary : fan.secondary; } else shirt = NEUTRAL[Math.floor(r() * NEUTRAL.length)]; }
    hat = hat || (fan ? (r() < 0.5 ? fan.secondary : fan.primary) : NEUTRAL[Math.floor(r() * NEUTRAL.length)]); const k = 0.72 + r() * 0.26;
    g.p.push(x, y, z); g.d.push(cell < 0 ? Math.floor(r() * 16) : cell, r(), type, scale || 0.92 + r() * 0.14); g.c.push(...rgb(shirt).map((v) => Math.min(255, v * k + 6))); g.h.push(...rgb(hat).map((v) => Math.min(255, v * k + 6))); this.count++;
  }
  /** Uma só malha: quatro vértices por pessoa. alcance(key) -> { meio, fim }: distâncias a partir das quais se desenha metade das pessoas do grupo e nenhuma. */
  build(renderer, alcance, antes, cozido) {
    const LW = this.leve ? 1024 : 2048, [a, b, caixas] = cozido || bakeCrowdAtlas(renderer, LW), mat = crowdMaterial(a.texture, b.texture, caixas, LW), out = [], T = this.count; let v = 0, base = 0;
    const X = new Uint8Array(T * 16), P = new Float32Array(T * 12), D = new Float32Array(T * 16), C = new Uint8Array(T * 16), H = new Uint8Array(T * 16), I = new Uint32Array(T * 6), pecas = [];
    for (const [key, g] of this.groups) {
      const n = g.p.length / 3, o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)), t = o[i]; o[i] = o[j]; o[j] = t; } /* ordem baralhada: ao longe desenha-se só uma parte */
      const h = n >> 1, y = g.p, porFila = (i, j) => y[i * 3 + 1] - y[j * 3 + 1], ordem = [...o.slice(0, h).sort(porFila), ...o.slice(h).sort(porFila)]; // dentro de cada metade, as filas da frente primeiro: tapam as de trás
      for (const i of ordem) { const k = v * 4, q = base * 6;
        for (let c = 0; c < 4; c++, v++) { X[v * 4] = c === 1 || c === 2 ? 1 : 0; X[v * 4 + 1] = c > 1 ? 1 : 0; for (let w = 0; w < 3; w++) { P[v * 3 + w] = g.p[i * 3 + w]; C[v * 4 + w] = g.c[i * 3 + w]; H[v * 4 + w] = g.h[i * 3 + w]; } for (let w = 0; w < 4; w++) D[v * 4 + w] = g.d[i * 4 + w]; }
        const u = k / 4; I[q] = u; I[q + 1] = u + 1; I[q + 2] = u + 2; I[q + 3] = u; I[q + 4] = u + 2; I[q + 5] = u + 3; base++; }
      const box = new THREE.Box3().setFromArray(g.p), c = box.getCenter(new THREE.Vector3()), { meio, fim } = alcance(key), a0 = (base - n) * 6;
      pecas.push({ esfera: new THREE.Sphere(c, box.getSize(new THREE.Vector3()).length() / 2 + 2), box: box.expandByScalar(2), niveis: [[Math.min(meio, fim), a0, n * 6], [fim, a0, h * 6]] });
    }
    if (T) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(X, 4)); q.setAttribute('iPos', new THREE.BufferAttribute(P, 3)); q.setAttribute('iD', new THREE.BufferAttribute(D, 4)); q.setAttribute('iC', new THREE.BufferAttribute(C, 4, true)); q.setAttribute('iH', new THREE.BufferAttribute(H, 4, true)); q.setIndex(new THREE.BufferAttribute(I, 1)); const m = new Fusao(q, mat, pecas, { antes }); m.name = 'publico'; m.receiveShadow = true; m.castShadow = false; out.push(m); }
    this.groups = null; return { meshes: out, dispose() { a.dispose(); b.dispose(); mat.dispose(); } };
  }
}

/** Bandeiras e faixas de pano, fundidas por bloco; ondulam no vertex shader. */
export class Flags {
  constructor() { this.map = new Map(); this.rnd = mulberry(41); }
  /** (x,y,z) = canto superior junto ao mastro; (dx,dz) = direção para onde voa. */
  add(key, x, y, z, dx, dz, w, h, r, amp = 1, nx = 10, ny = 3) {
    let g = this.map.get(key); if (!g) this.map.set(key, (g = { P: [], N: [], U: [], W: [], I: [], k: 0 })); const l = Math.hypot(dx, dz); dx /= l; dz /= l; const ph = this.rnd(), k0 = g.k;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny; g.P.push(x + dx * w * u, y - h * v, z + dz * w * u); g.N.push(-dz, 0, dx); g.U.push(r[0] + (r[2] - r[0]) * u, r[3] - (r[3] - r[1]) * v); g.W.push(amp < 0 ? -amp * Math.sin(u * Math.PI) : amp * Math.min(1, u * 1.4), ph, u * w); g.k++; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = k0 + j * (nx + 1) + i; g.I.push(a, a + nx + 1, a + nx + 2, a, a + nx + 2, a + 1); }
  }
  build() { const out = []; for (const [key, g] of this.map) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(g.P, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(g.N, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(g.U, 2)); q.setAttribute('wave', new THREE.Float32BufferAttribute(g.W, 3)); q.setIndex(g.I); q.computeBoundingBox(); q.computeBoundingSphere(); q.boundingSphere.radius += 1; out.push({ key, geometry: q }); } this.map = null; return out; }
}
