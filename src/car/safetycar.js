// Safety car: coupé de estrada feito por código (~3 mil triângulos), com barra de luzes, rodas a girar e sombra. Lê sim.sc; quando não está em pista não custa nada.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PRATA = [0.27, 0.285, 0.31], VERMELHO = [0.55, 0.012, 0.01], VIDRO = [0.006, 0.007, 0.009], PRETO = [0.016, 0.016, 0.018], JANTE = [0.42, 0.42, 0.44];
const mistura = (a, b, t) => a + (b - a) * t, liso = (t) => t * t * (3 - 2 * t);
/** Valor de uma tabela [z, a, b, ...] em z, sem cantos. */
function em(T, z, k) { let i = 0; while (i < T.length - 2 && T[i + 1][0] < z) i++; const a = T[i], b = T[i + 1], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); return mistura(a[k], b[k], liso(t) * 0.5 + t * 0.5); }
/** Superfície fechada ao comprido: ponto(z, a) dá [x, y]; cor(x, y, z, a) dá a tinta. */
function casca(z0, z1, nz, na, ponto, cor) {
  const P = [], C = [], I = []; for (let i = 0; i <= nz; i++) { const z = mistura(z0, z1, i / nz); for (let j = 0; j <= na; j++) { const a = (j / na) * Math.PI * 2, [x, y] = ponto(z, a); P.push(x, y, z); C.push(...cor(x, y, z, a)); } }
  const w = na + 1; for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) { const k = i * w + j; I.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
  for (const i of [0, nz]) { const z = mistura(z0, z1, i / nz); let y = 0; for (let j = 0; j < na; j++) y += P[(i * w + j) * 3 + 1] / na; const c = P.length / 3; P.push(0, y, z); C.push(...cor(0, y, z, 0)); for (let j = 0; j < na; j++) { const b = P.length / 3; for (const q of [j, j + 1]) { const e = (i * w + q) * 3; P.push(P[e], P[e + 1], P[e + 2]); C.push(C[e], C[e + 1], C[e + 2]); } i ? I.push(c, b, b + 1) : I.push(c, b + 1, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal; for (let i = 0; i <= nz; i++) { const a = i * w, b = a + na; const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; for (const q of [a, b]) N.setXYZ(q, x / l, y / l, z / l); } return g;
}
const tinta = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const caixa = (x, y, z, w, h, d, c, rx = 0) => tinta(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c);
//              z     meia largura  fundo  topo
const CORPO = [[-2.36, 0.80, 0.36, 0.86], [-2.25, 0.92, 0.26, 0.96], [-1.45, 1.01, 0.17, 0.99], [-0.6, 0.95, 0.15, 0.93], [0.5, 0.95, 0.15, 0.93], [1.0, 0.98, 0.15, 0.90], [1.55, 0.99, 0.16, 0.83], [2.15, 0.93, 0.18, 0.68], [2.42, 0.74, 0.24, 0.54]];
//              z     base          topo   altura
const CABINE = [[-2.0, 0.52, 0.40, 0.955], [-1.35, 0.70, 0.52, 1.13], [-0.55, 0.77, 0.56, 1.275], [-0.1, 0.78, 0.57, 1.28], [0.25, 0.79, 0.57, 1.245], [0.95, 0.76, 0.62, 0.92]];
const EIXOS = [[0.87, 1.42], [-0.87, 1.42], [0.88, -1.38], [-0.88, -1.38]], RAIO = 0.35;
const pot = (v, e) => Math.sign(v) * Math.abs(v) ** e;

function corpo() {
  const G = [casca(-2.36, 2.42, 40, 36, (z, a) => { const w = em(CORPO, z, 1), b = em(CORPO, z, 2), t = em(CORPO, z, 3), h = (t - b) / 2; return [w * pot(Math.cos(a), 0.42), b + h + h * pot(Math.sin(a), 0.55)]; },
    (x, y, z) => { for (const [ex, ez] of EIXOS) if (x * ex > 0 && Math.abs(x) > 0.7 && Math.hypot(z - ez, y - RAIO) < 0.42) return PRETO; if (y < 0.27) return PRETO; if (Math.abs(x) < 0.30 && Math.abs(x) > 0.12 && y > 0.5 && z < 2.38 && z > -2.3) return VERMELHO; if (Math.abs(x) > 0.6 && Math.abs(z) < 2.1 && y > 0.40 && y < 0.50) return VERMELHO; return PRATA; }),
  casca(-2.0, 0.95, 26, 28, (z, a) => { const b = em(CABINE, z, 1), t = em(CABINE, z, 2), h = em(CABINE, z, 3), s = pot(Math.sin(a), 0.6), y = s > 0 ? s : 0; return [mistura(b, t, y) * pot(Math.cos(a), 0.45), 0.84 + (h - 0.84) * Math.max(-0.2, s)]; },
    (x, y, z) => { const h = em(CABINE, z, 3); if (z > -0.95 && z < 0.34 && y > h - 0.045) return Math.abs(x) < 0.30 && Math.abs(x) > 0.12 ? VERMELHO : PRATA; if (Math.abs(z + 0.98) < 0.10 && Math.abs(x) > 0.4) return PRATA; return y > 0.9 ? VIDRO : PRATA; }),
  // entradas de ar, para-choques, asa traseira, espelhos e base das luzes
  caixa(0, 0.33, 2.37, 1.05, 0.18, 0.08, PRETO), caixa(0, 0.15, 2.28, 1.5, 0.03, 0.36, PRETO), caixa(0, 0.27, -2.30, 1.35, 0.16, 0.14, PRETO), caixa(0, 1.13, -2.12, 1.62, 0.03, 0.30, PRETO, -0.10), caixa(0.55, 1.04, -2.08, 0.04, 0.18, 0.18, PRETO), caixa(-0.55, 1.04, -2.08, 0.04, 0.18, 0.18, PRETO),
  caixa(0.98, 0.98, 0.62, 0.20, 0.12, 0.10, PRATA), caixa(-0.98, 0.98, 0.62, 0.20, 0.12, 0.10, PRATA), caixa(0, 1.315, -0.32, 1.08, 0.05, 0.20, PRETO), caixa(0.4, 1.29, -0.32, 0.06, 0.05, 0.12, PRETO), caixa(-0.4, 1.29, -0.32, 0.06, 0.05, 0.12, PRETO)];
  return mergeGeometries(G.map((g) => { const n = g.index ? g.toNonIndexed() : g; return n; }));
}
function roda() {
  const G = [tinta(new THREE.CylinderGeometry(RAIO, RAIO, 0.29, 26).rotateZ(Math.PI / 2), PRETO)]; for (const s of [-1, 1]) { G.push(tinta(new THREE.CylinderGeometry(0.245, 0.245, 0.005, 24).rotateZ(Math.PI / 2).translate(s * 0.147, 0, 0), [0.05, 0.05, 0.055])); for (let i = 0; i < 5; i++) G.push(tinta(new THREE.BoxGeometry(0.012, 0.22, 0.055).translate(s * 0.151, 0.12, 0).rotateX((i / 5) * Math.PI * 2), JANTE)); }
  return mergeGeometries(G.map((g) => g.toNonIndexed()));
}
/** Letras nas portas, no capô e atrás. */
function letras() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.font = '900 italic 104px Archivo, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('SAFETY CAR', 512, 68, 990); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true;
  const P = (w, h) => new THREE.PlaneGeometry(w, h), G = [P(1.55, 0.195).rotateY(Math.PI / 2).translate(0.985, 0.655, -0.02), P(1.55, 0.195).rotateY(-Math.PI / 2).translate(-0.985, 0.655, -0.02), P(1.25, 0.157).rotateY(Math.PI).translate(0, 0.62, -2.385)]; return [mergeGeometries(G), t];
}

export class SafetyCar {
  constructor(scene, sim) {
    this.sim = sim; this.t = 0; this.gira = 0; const G = (this.g = new THREE.Group()); G.name = 'safety-car'; G.visible = false; const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25 }), pneu = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    this.casco = new THREE.Mesh(corpo(), mat); this.rodas = new THREE.InstancedMesh(roda(), pneu, 4); this.rodas.frustumCulled = false; const [lg, lt] = letras(), letra = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ map: lt, transparent: true, roughness: 0.5, color: 0x120404, polygonOffset: true, polygonOffsetFactor: -2 }));
    const luz = (cor) => new THREE.MeshBasicMaterial({ color: new THREE.Color(...cor) }), L = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z); // as luzes passam de 1 para o brilho pegar
    this.pisca = [1, -1].map((s) => new THREE.Mesh(mergeGeometries([L(s * 0.42, 1.36, -0.32, 0.22, 0.055, 0.17), L(s * 0.17, 1.36, -0.32, 0.20, 0.055, 0.17)]), luz([9, 3.2, 0.1]))); this.farois = new THREE.Mesh(mergeGeometries([L(0.68, 0.60, 2.235, 0.26, 0.05, 0.14), L(-0.68, 0.60, 2.235, 0.26, 0.05, 0.14)]), luz([7, 7.4, 8])); this.stop = new THREE.Mesh(L(0, 0.80, -2.355, 1.5, 0.035, 0.04), luz([5, 0.05, 0.03]));
    for (const m of [this.casco, this.rodas]) { m.castShadow = true; m.receiveShadow = true; } G.add(this.casco, this.rodas, letra, ...this.pisca, this.farois, this.stop); G.traverse((o) => { o.userData.dynamic = true; }); scene.add(G);
  }
  /** Uma vez por frame, depois da simulação. */
  update(dt) {
    const c = this.sim.sc, on = !!(c && c.on && c.alfa > 0.4); if (on !== this.g.visible) this.g.visible = on; if (!on) return; this.t += dt; const h = c.heading; // a pose já vem entre passos da simulação
    this.g.position.set(c.x, c.y, c.z); this.g.rotation.set(0, h, 0); this.gira = (this.gira + ((c.speed || 0) * dt) / RAIO) % (Math.PI * 2);
    const m = SafetyCar.m; EIXOS.forEach(([x, z], i) => { m.makeRotationX(this.gira); m.setPosition(x, RAIO, z); this.rodas.setMatrixAt(i, m); }); this.rodas.instanceMatrix.needsUpdate = true;
    const p = Math.floor(this.t * 5) & 1; this.pisca[0].visible = !!c.luzes && p === 0; this.pisca[1].visible = !!c.luzes && p === 1;
  }
  dispose() { this.g.removeFromParent(); this.g.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); this.rodas.dispose(); }
}
SafetyCar.m = new THREE.Matrix4();
