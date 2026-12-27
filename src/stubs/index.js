// Peças provisórias: permitem jogar enquanto os módulos definitivos não existem (ou se algum falhar a carregar).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR, TEAMS } from '../core/config.js';
import { KERB_WIDTH, SURFACE } from '../core/track.js';
import { isReserved, getZones } from '../core/zones.js';
import { loadHDR } from '../core/assets.js';

const mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };
function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }

// ---------- render ----------
export class RenderPipeline {
  constructor(canvas) { const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.75; r.setScissorTest(true); this.stats = { scale: 1, frameMs: 0, draws: 0, tris: 0 }; }
  setQuality() {} setLighting(l) { this.l = l; this.renderer.toneMappingExposure = l.exposure * 0.72; }
  attach(scene) { const s = (this.sun = new THREE.DirectionalLight(this.l.sunColor, this.l.sunIntensity)); s.castShadow = true; s.shadow.mapSize.set(1536, 1536); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05; Object.assign(s.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 700 }); scene.add(s, s.target); }
  resize(w, h, d) { this.w = w; this.h = h; this.d = d; this.k ??= 1; this.renderer.setPixelRatio(d * this.k); this.renderer.setSize(w, h, false); }
  #adapt(dt) { // baixa a resolução quando não chega aos 60 fps e volta a subir quando há folga
    this.ms = (this.ms ?? 16) + (Math.min(80, dt * 1000) - (this.ms ?? 16)) * 0.06; if (++this.n < 40) return; const k = this.ms > 19.5 ? Math.max(0.55, this.k * 0.86) : this.ms < 17.3 && this.n > 150 ? Math.min(1, this.k * 1.07) : this.k; if (Math.abs(k - this.k) > 0.01) { this.k = k; this.n = 0; this.resize(this.w, this.h, this.d); this.stats.scale = k; }
  }
  n = 0;
  render(scene, views, dt = 0) {
    const r = this.renderer, f = new THREE.Vector3(); if (dt > 0) this.#adapt(dt);
    for (const v of views) { const x = v.rect.x * this.w, y = (1 - v.rect.y - v.rect.h) * this.h, w = v.rect.w * this.w, h = v.rect.h * this.h; r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); v.onBefore?.(v.camera); v.camera.updateMatrixWorld();
      if (this.sun?.parent === (v.scene || scene)) { v.camera.getWorldDirection(f).multiplyScalar(32).add(v.camera.position); this.sun.target.position.copy(f); this.sun.position.copy(this.l.sunDir).multiplyScalar(300).add(f); } r.render(v.scene || scene, v.camera); }
    this.stats.draws = r.info.render.calls; this.stats.tris = r.info.render.triangles;
  }
  dispose() {}
}

// ---------- carro ----------
export async function loadCarAssets() {}
export function createCarVisual(teamIndex) {
  const root = new THREE.Group(), paint = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.05, roughness: 0.45 }), sec = paint.clone(), dark = new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.55 }), tyre = new THREE.MeshStandardMaterial({ color: '#0d0d0e', roughness: 0.85 }), rim = new THREE.MeshStandardMaterial({ color: '#3a3d42', metalness: 0.9, roughness: 0.35 });
  const box = (w, h, l, x, y, z, m, rx = 0) => { const o = mesh(new THREE.BoxGeometry(w, h, l), m); o.position.set(x, y, z); o.rotation.x = rx; root.add(o); return o; };
  const loft = (rows, m) => { const g = new THREE.BufferGeometry(), P = [], I = [], K = 18; rows.forEach(([z, w, y0, y1, e]) => { for (let k = 0; k < K; k++) { const a = (k / K) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), q = 2 / (e || 2.6); P.push((Math.sign(c) * Math.abs(c) ** q * w) / 2, (y0 + y1) / 2 + (Math.sign(s) * Math.abs(s) ** q * (y1 - y0)) / 2, z); } }); for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < K; k++) { const a = r * K + k, b = r * K + ((k + 1) % K), c = a + K, d = b + K; I.push(a, b, c, b, d, c); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const o = mesh(g, m); m.side = THREE.DoubleSide; root.add(o); return o; };
  loft([[2.95, 0.1, 0.17, 0.25], [2.5, 0.2, 0.17, 0.32], [1.8, 0.34, 0.2, 0.5], [1.0, 0.52, 0.14, 0.62], [0.65, 0.62, 0.12, 0.66], [-0.1, 0.66, 0.12, 0.68], [-0.45, 0.62, 0.12, 0.72], [-1.4, 0.42, 0.12, 0.6], [-2.15, 0.16, 0.2, 0.42]], paint);
  loft([[-0.12, 0.26, 0.72, 0.95], [-0.5, 0.26, 0.55, 0.93], [-1.3, 0.12, 0.45, 0.75], [-2.05, 0.05, 0.38, 0.5]], sec);
  for (const x of [1, -1]) { const p = loft([[0.42, 0.34, 0.24, 0.54, 4], [0.1, 0.44, 0.18, 0.56, 4], [-0.7, 0.4, 0.14, 0.46], [-1.5, 0.18, 0.12, 0.28]], paint); p.position.x = x * 0.5; box(0.03, 0.3, 0.55, x * 0.98, 0.2, 2.72, sec); box(0.025, 0.55, 0.42, x * 0.49, 0.68, -2.3, sec); box(0.16, 0.06, 0.05, x * 0.55, 0.68, 0.62, sec); for (const z of [1.8, -1.8]) for (const y of [0.24, 0.46]) { const a = box(0.5, 0.025, 0.06, x * 0.48, y, z + 0.1, dark); a.rotation.y = x * 0.18; } }
  box(1.6, 0.03, 3.1, 0, 0.05, -0.5, dark); box(1.94, 0.02, 0.26, 0, 0.12, 2.82, sec, 0.1); box(1.9, 0.02, 0.16, 0, 0.19, 2.6, paint, 0.35); box(0.98, 0.03, 0.26, 0, 0.84, -2.22, paint, -0.12); const flap = box(0.98, 0.02, 0.2, 0, 0.93, -2.4, sec, -0.6); box(0.9, 0.02, 0.2, 0, 0.42, -2.25, dark); box(0.08, 0.36, 0.2, 0, 0.62, -2.2, dark);
  const halo = mesh(new THREE.TorusGeometry(0.3, 0.028, 10, 32, Math.PI * 1.25), dark); halo.rotation.set(-Math.PI / 2 + 0.08, 0, -Math.PI * 0.125); halo.position.set(0, 0.82, 0.3); root.add(halo); box(0.035, 0.3, 0.05, 0, 0.7, 0.68, dark, 0.5);
  const helmet = mesh(new THREE.SphereGeometry(0.135, 24, 16), sec); helmet.position.set(0, 0.76, 0.12); root.add(helmet);
  const light = box(0.07, 0.12, 0.03, 0, 0.33, -2.46, new THREE.MeshStandardMaterial({ color: '#400', emissive: '#f00', emissiveIntensity: 0 }));
  const wheels = CAR.wheels.map((w) => { const p = new THREE.Group(), s = new THREE.Group(), t = mesh(new THREE.CylinderGeometry(w.r, w.r, w.w, 36).rotateZ(Math.PI / 2), tyre), r = mesh(new THREE.CylinderGeometry(0.235, 0.235, w.w + 0.01, 10).rotateZ(Math.PI / 2), rim, false); s.add(t, r); p.add(s); p.position.set(w.x, w.r, w.z); root.add(p); return { p, s, w }; });
  const anchors = { eye: new THREE.Object3D(), tcam: new THREE.Object3D(), nose: new THREE.Object3D(), rear: new THREE.Object3D() }; anchors.eye.position.set(CAR.eye.x, CAR.eye.y + 0.04, CAR.eye.z); anchors.tcam.position.set(0, 1.08, -0.35); anchors.nose.position.set(0, 0.42, 2.3); anchors.rear.position.set(0, 0.6, -2.6); root.add(...Object.values(anchors));
  const keep = new Set([flap, light, helmet]), by = new Map(); for (const o of [...root.children]) if (o.isMesh && !keep.has(o)) { o.updateMatrix(); let g = o.geometry.clone().applyMatrix4(o.matrix); if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g); root.remove(o); }
  for (const [m, l] of by) root.add(mesh(mergeGeometries(l), m));
  const setTeam = (i) => { const t = TEAMS[i]; paint.color.set(t.primary); sec.color.set(t.secondary); }; setTeam(teamIndex);
  return { root, anchors, setTeam, dispose() { root.removeFromParent(); }, prepareForView(_, { cockpit } = {}) { helmet.visible = !cockpit; },
    update(s) { root.position.copy(s.pos); root.quaternion.copy(s.quat); wheels.forEach(({ p, s: sp, w }, i) => { const q = s.wheels[i]; p.position.y = w.r + q.compression; p.rotation.y = q.steer; sp.rotation.x = q.spin; }); flap.rotation.x = -0.6 + s.drsOpen * 0.55; light.material.emissiveIntensity = s.brake > 0.2 ? 6 : 0; } };
}
export async function createShowroom({ renderer }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#08090c'); const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js'); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.7;
  const floor = mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.35 })); scene.add(floor); const l = new THREE.SpotLight('#fff', 400, 40, 0.6, 0.8); l.position.set(5, 9, 6); l.castShadow = true; scene.add(l);
  const cars = [0, 1].map((i) => { const c = createCarVisual(i); c.root.position.x = i * 40; scene.add(c.root); return c; }), cameras = [0, 1].map(() => new THREE.PerspectiveCamera(32, 1, 0.1, 200)); let a = 0.6;
  return { scene, cameras, setPlayers(t) { t.forEach((k, i) => cars[i].setTeam(k)); }, update(dt) { a += dt * 0.25; cameras.forEach((c, i) => { const r = c.aspect < 1.2 ? 14 : 9.5; c.position.set(i * 40 + Math.sin(a) * r, 2.1, Math.cos(a) * r); c.lookAt(i * 40, 0.45, 0); }); }, dispose() {} };
}

// ---------- mundo ----------
export async function createRoad({ track: T }) {
  const group = new THREE.Group(), N = T.n, step = 2, rows = Math.floor(N / step), p = {};
  const noise = canvasTex(256, 256, (g) => { const d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = 200 + Math.random() * 55; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); });
  const strip = (dA, dB, mat, lift = 0, v = 4) => { const CH = 100; for (let c = 0; c < rows; c += CH) { const P = [], U = [], I = [], m = Math.min(CH, rows - c); for (let r = 0; r <= m; r++) { const i = ((c + r) * step) % N, s = i * T.ds; for (const d of [dA(i), dB(i)]) { T.toWorld(s, d, p, lift); P.push(p.x, p.y, p.z); U.push(d / v, ((c + r) * step * T.ds) / v); } if (r < m) { const k = r * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); group.add(mesh(g, mat, false)); } };
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, side: THREE.DoubleSide, ...o });
  const road = M('#4a4b50', { map: noise, roughness: 0.8 }), line = M('#e8e8e8'), kerb = M('#fff', { map: canvasTex(2, 64, (g) => { g.fillStyle = '#c4161c'; g.fillRect(0, 0, 2, 32); g.fillStyle = '#f2f2f2'; g.fillRect(0, 32, 2, 32); }) }), grass = M('#4d7034', { map: noise }), sand = M('#c2a878', { map: noise }), tar = M('#6b6d74', { map: noise });
  const hw = T.halfWidth, seg = (k) => (i) => -hw[i] + (2 * hw[i] * k) / 4; for (let k = 0; k < 4; k++) strip(seg(k), seg(k + 1), road, 0, 3);
  for (const [sg, K, W, O, R] of [[1, T.kerbL, T.wallL, T.outerL, T.runL], [-1, T.kerbR, T.wallR, T.outerR, T.runR]]) {
    const e = (i, a, b) => sg * (a + b); strip((i) => e(i, hw[i], -0.18), (i) => e(i, hw[i], 0), line, 0.012); strip((i) => e(i, hw[i], 0), (i) => e(i, hw[i], K[i]), kerb, 0.03, 4);
    for (const [code, mat] of [[SURFACE.GRASS, grass], [SURFACE.GRAVEL, sand], [SURFACE.RUNOFF, tar]]) strip((i) => (R[i] === code ? e(i, hw[i], K[i]) : e(i, W[i], 0)), (i) => e(i, W[i], 0), mat, 0, 5);
    strip((i) => e(i, W[i], 0), (i) => e(i, O[i], 0), grass, 0, 6);
  }
  const t = T.terrain, q = 2, w = Math.floor((t.w - 1) / q) + 1, h = Math.floor((t.h - 1) / q) + 1, P = new Float32Array(w * h * 3), C = new Float32Array(w * h * 3), I = [], col = new THREE.Color();
  for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { const k = b * q * t.w + a * q, j = (b * w + a) * 3, y = t.H[k], D = t.D[k]; P[j] = t.x0 + a * q * t.cell; P[j + 1] = y - (D < 62 ? 2.2 : 0.05); P[j + 2] = t.z0 + b * q * t.cell; col.set(y < T.seaLevel + 2 ? '#b8a57c' : y > 85 ? '#6d6b58' : '#48692f').offsetHSL(0, 0, ((a * 7 + b * 13) % 11) / 260); C[j] = col.r; C[j + 1] = col.g; C[j + 2] = col.b; if (a < w - 1 && b < h - 1) { const v = b * w + a; I.push(v, v + w, v + 1, v + 1, v + w, v + w + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); group.add(mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), false));
  for (let k = 0; k < 10; k++) { const x = k; const o = mesh(new THREE.PlaneGeometry(T.halfWidth[0] * 2 / 10, 0.8).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), M(x % 2 ? '#111' : '#eee'), false); T.toWorld(0, -T.halfWidth[0] + (k + 0.5) * T.halfWidth[0] * 0.2, o.position, 0.02); group.add(o); }
  return { group, update() {}, dispose() {} };
}
export async function createStructures({ track: T }) {
  const group = new THREE.Group(), p = {}, wallTex = canvasTex(256, 32, (g) => { g.fillStyle = '#d9dcdf'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#c4161c'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#14304f'; g.fillRect(128, 0, 64, 32); }), mat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.7, side: THREE.DoubleSide });
  for (const [sg, W] of [[1, T.wallL], [-1, T.wallR]]) for (let c = 0; c < T.n; c += 200) { const P = [], U = [], I = []; let r = 0; for (let i = c; i <= Math.min(c + 200, T.n); i += 4, r++) { const s = i * T.ds; T.toWorld(s, sg * (W[i % T.n] + 0.1), p); P.push(p.x, p.y - 0.2, p.z, p.x, p.y + 1.05, p.z); U.push(s / 16, 0, s / 16, 1); if (r) { const k = (r - 1) * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); group.add(mesh(g, mat)); }
  const grey = new THREE.MeshStandardMaterial({ color: '#b9bdc2', roughness: 0.8 }), crowd = new THREE.MeshStandardMaterial({ map: canvasTex(256, 128, (g) => { for (let i = 0; i < 2600; i++) { g.fillStyle = `hsl(${Math.random() * 360} 60% ${30 + Math.random() * 50}%)`; g.fillRect(Math.random() * 256, Math.random() * 128, 3, 4); } }), roughness: 1 });
  for (const z of getZones(T).filter((q) => q.kind === 'grandstand' || q.kind === 'pit')) for (let q = 0; q < z.len; q += 24) { const s = z.s0 + q + 12, pit = z.kind === 'pit', d0 = pit ? z.d0 + 16 : z.d0, dep = pit ? 18 : z.d1 - z.d0; for (let r = 0; r < (pit ? 1 : 4); r++) { const H = pit ? 9 : 2.2 + r * 2.4, L = pit ? dep : dep / 4, o = mesh(new THREE.BoxGeometry(23.6, H, L), pit ? grey : crowd); T.toWorld(s, z.side * (d0 + L * (r + 0.5)), o.position, H / 2 - 0.4); o.rotation.y = T.headingAt(s) + Math.PI / 2; group.add(o); } }
  const lamps = []; const gantry = new THREE.Group(); T.toWorld(6, 0, gantry.position); gantry.rotation.y = T.headingAt(6); const bar = mesh(new THREE.BoxGeometry(26, 1.1, 0.8), new THREE.MeshStandardMaterial({ color: '#15171b' })); bar.position.y = 7.2; gantry.add(bar); for (const x of [12.6, -11.4]) { const o = mesh(new THREE.BoxGeometry(0.5, 7.6, 0.5), grey); o.position.set(x, 3.8, 0); gantry.add(o); } for (let k = 0; k < 5; k++) { const o = mesh(new THREE.SphereGeometry(0.32, 16, 12), new THREE.MeshStandardMaterial({ color: '#200', emissive: '#ff1010', emissiveIntensity: 0 }), false); o.position.set(3.2 - k * 1.6, 7.2, -0.5); gantry.add(o); lamps.push(o.material); } group.add(gantry);
  const f = getZones(T).points[0], y = T.groundHeight(f.x, f.z); for (let k = 0; k < 6; k++) { const o = mesh(new THREE.CylinderGeometry(4 - k * 0.35, 4.35 - k * 0.35, 6, 24), new THREE.MeshStandardMaterial({ color: k % 2 ? '#c4161c' : '#f4f4f4', roughness: 0.6 })); o.position.set(f.x, y + 3 + k * 6, f.z); group.add(o); }
  return { group, update() {}, setLights(n) { lamps.forEach((m, i) => (m.emissiveIntensity = i < n ? 8 : 0)); }, setScreen() {}, dispose() {} };
}
export async function createNature({ track: T, scene, renderer, lighting: L }) {
  const group = new THREE.Group(), hdr = await loadHDR(L.hdri); scene.background = hdr; scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(hdr).texture; scene.backgroundRotation.y = scene.environmentRotation.y = L.rotY; scene.environmentIntensity = L.envIntensity * 0.8; scene.fog = new THREE.FogExp2(L.fogColor, L.fogDensity * 2);
  const sea = mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#12425e', roughness: 0.18, metalness: 0.1 }), false); sea.position.y = T.seaLevel; group.add(sea);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), spots = []; for (let k = 0; k < 40000 && spots.length < 3200; k++) { const x = -1500 + rnd() * 2560, z = -1000 + rnd() * 2000, D = T.roughDistance(x, z); if (D > 420 || rnd() < D / 600 || isReserved(x, z, 5)) continue; const y = T.groundHeight(x, z); if (y > T.seaLevel + 3) spots.push([x, y, z, 0.8 + rnd() * 0.9, Math.floor((x + 1500) / 320) + Math.floor((z + 1000) / 320) * 10]); }
  const crown = new THREE.IcosahedronGeometry(2.6, 1).scale(1, 0.62, 1).translate(0, 6.4, 0), trunk = new THREE.CylinderGeometry(0.16, 0.28, 5.6, 7).translate(0, 2.7, 0), leaf = new THREE.MeshStandardMaterial({ color: '#2c4a22', roughness: 1, flatShading: true }), wood = new THREE.MeshStandardMaterial({ color: '#5b4231', roughness: 1 }), by = new Map(), m = new THREE.Matrix4(), c = new THREE.Color(); for (const s of spots) { if (!by.has(s[4])) by.set(s[4], []); by.get(s[4]).push(s); }
  for (const l of by.values()) for (const [g, mt] of [[crown, leaf], [trunk, wood]]) { const im = new THREE.InstancedMesh(g, mt, l.length); im.castShadow = true; l.forEach((s, i) => { im.setMatrixAt(i, m.makeScale(s[3], s[3], s[3]).setPosition(s[0], s[1] - 0.2, s[2])); im.setColorAt(i, c.setHSL(0.27, 0.1, 0.75 + ((i * 37) % 17) / 60)); }); im.computeBoundingSphere(); group.add(im); }
  return { group, update() {}, dispose() {} };
}
export const createEffects = () => ({ update() {}, reset() {}, dispose() {} });

// ---------- som ----------
export class AudioSystem {
  async init() { if (this.ctx) return; const A = (this.ctx = new AudioContext()), out = (this.out = A.createGain()); out.gain.value = 0.5; const c = A.createDynamicsCompressor(); out.connect(c).connect(A.destination); this.v = [0, 1].map((i) => { const g = A.createGain(), f = A.createBiquadFilter(), p = A.createStereoPanner(); g.gain.value = 0; f.type = 'lowpass'; p.pan.value = i ? 0.45 : -0.45; const o = [1, 0.5, 1.5].map((k) => { const x = A.createOscillator(); x.type = 'sawtooth'; const y = A.createGain(); y.gain.value = 0.16 / k; x.connect(y).connect(f); x.start(); return [x, k]; }); f.connect(g).connect(p).connect(out); return { g, f, o, p }; }); }
  resume() { this.ctx?.resume(); } setVolume(v) { this.vol = v; if (this.out) this.out.gain.value = v * 0.6; } startRace(_, { players } = {}) { this.n = players; this.on = true; } stopRace() { this.on = false; this.#mute(); } setPaused(b) { if (b) this.#mute(); this.paused = b; } menuMusic() {}
  #mute() { if (this.v) for (const v of this.v) v.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); }
  update(_, cars) { if (!this.v || !this.on || this.paused) return; const t = this.ctx.currentTime; this.v.forEach((v, i) => { const c = cars[i], on = i < this.n && c; v.p.pan.setTargetAtTime(this.n === 1 ? 0 : i ? 0.45 : -0.45, t, 0.1); v.g.gain.setTargetAtTime(on ? 0.22 + 0.3 * c.throttle : 0, t, 0.05); if (on) { const f = (c.rpm / 60) * 3 * 0.5; for (const [o, k] of v.o) o.frequency.setTargetAtTime(f * k, t, 0.02); v.f.frequency.setTargetAtTime(700 + 5200 * c.throttle + c.rpm * 0.2, t, 0.04); } }); }
  #beep(f, d, g = 0.25) { if (!this.ctx) return; const o = this.ctx.createOscillator(), q = this.ctx.createGain(), t = this.ctx.currentTime; o.frequency.value = f; q.gain.setValueAtTime(g, t); q.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(q).connect(this.out); o.start(); o.stop(t + d); }
  event(e) { if (e.type === 'light') this.#beep(440, 0.25); if (e.type === 'go') this.#beep(880, 0.7); if (e.type === 'lap') this.#beep(1200, 0.15, 0.12); } ui() { this.#beep(660, 0.08, 0.1); }
}
