// Lê o GLB uma vez e funde-o em geometrias partilhadas pelos 10 carros: por LOD, uma malha por material.
// As peças móveis (rodas, mangas de eixo, flap, volante, braços da suspensão) são "ossos": cada vértice sabe a que osso pertence.
import * as THREE from 'three';
import { loadGLB, url } from '../core/assets.js';
import { CAR } from '../core/config.js';

export const WHEELS = ['FL', 'FR', 'RL', 'RR'];
// 0 chassis · 1-4 rodas · 5-8 mangas de eixo · 9-12 cubos (só curso vertical) · 13 flap DRS · 14 volante · 15 cabeça
export const BONE = { chassis: 0, wheel: 1, upright: 5, hub: 9, drs: 13, steering: 14, head: 15, bico: 16, count: 17 };
export const BICO_Z = 2.3; // daqui para a frente é a asa e o bico, que podem partir

// Código da peça, por vértice (color.g · 255): o material único `uno` tira daqui cor, rugosidade e metal. color.r = oclusão, color.b = roda.
export const COD = { paint: 0, carbon: 1, matte: 2, rubber: 3, metal: 4, halo: 5, suit: 6, glove: 7, visor: 8, helmet: 9, rim: 10, spokes: 11, tyre: 12, disc: 13, rainlight: 14, blur: 15, display: 2 };
const DENTRO = /^(steering_wheel|driver_arms)/; // só se vê do cockpit ou de frente
const UNO = new Set(['matte', 'rubber', 'metal', 'halo', 'suit', 'glove', 'visor', 'rainlight']);
/** Grupo (= draw call) de cada peça. Nível 0 completo: um por material; 'leve': miudezas num só; 1 e 2: o carro inteiro num só. */
function grupo(L, leve, peca, mat, tag) {
  if (L > 0) return ['uno', ''];
  if (tag) return [tag === 'blur' ? 'blur' : 'rim', tag];
  const dentro = DENTRO.test(peca) ? 'dentro' : '';
  if (leve && (UNO.has(mat) || (dentro && mat !== 'display'))) return ['uno', mat === 'visor' ? 'cabeca' : dentro];
  return [mat === 'rubber' ? 'matte' : mat, dentro || (mat === 'visor' || mat === 'helmet' ? 'cabeca' : '')];
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Peça do GLB → osso(s). Devolve { bone, bone2, weight(x,y,z), local } */
function regra(nome) {
  const m = /^(wheel|spokes|blur|upright|arms)_(FL|FR|RL|RR)/.exec(nome), i = m ? WHEELS.indexOf(m[2]) : -1;
  if (m && m[1] === 'upright') return { bone: BONE.upright + i, wheel: i };
  if (m && m[1] === 'arms') { const front = i < 2, a = front ? 0.2 : 0.12, b = front ? 0.63 : 0.55; return { bone: 0, bone2: BONE.hub + i, weight: (x) => Math.min(1, Math.max(0, (Math.abs(x) - a) / (b - a))) }; }
  if (m) return { bone: BONE.wheel + i, local: true, wheel: i };
  if (nome.startsWith('drs_flap')) return { bone: BONE.drs };
  if (nome.startsWith('steering_wheel')) return { bone: BONE.steering };
  if (nome.startsWith('helmet')) return { bone: BONE.head };
  if (nome.startsWith('driver_arms')) return { bone: 0, bone2: BONE.steering, weight: (x, y, z) => smooth(0.26, 0.45, z) };
  return { bone: 0 };
}

class Acumulador {
  constructor() { this.p = []; this.n = []; this.c = []; this.si = []; this.sw = []; this.ix = []; this.count = 0; }
  junta(mesh, M, r, piso = 0, cod = 0) { // piso: mínimo da oclusão (o cockpit visto por dentro não pode ser preto)
    const g = mesh.geometry, P = g.attributes.position, Nn = g.attributes.normal, C = g.attributes.color, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(M), base = this.count, flip = M.determinant() < 0;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M); this.p.push(v.x, v.y, v.z); const w = r.weight ? r.weight(v.x, v.y, v.z) : 0, osso = r.bone === 0 && r.bone2 === undefined && v.z > BICO_Z ? BONE.bico : r.bone;
      this.si.push(osso, r.bone2 ?? 0, 0, 0); this.sw.push(Math.round(255 * (1 - w)), 255 - Math.round(255 * (1 - w)), 0, 0);
      v.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize(); this.n.push(Math.round(v.x * 32767), Math.round(v.y * 32767), Math.round(v.z * 32767), 0);
      const a = Math.round(255 * (piso + (1 - piso) * Math.min(1, C ? C.getX(i) : 1))); this.c.push(a, cod, r.wheel ?? 0, 255);
    }
    const I = g.index; for (let i = 0; i < I.count; i += 3) { const a = I.getX(i) + base, b = I.getX(i + 1) + base, c = I.getX(i + 2) + base; flip ? this.ix.push(a, c, b) : this.ix.push(a, b, c); }
    this.count += P.count;
  }
  /** Troca os índices e deita fora os vértices que sobram, pela ordem em que são usados. */
  usa(ix) {
    const novo = new Int32Array(this.count).fill(-1), v = []; this.ix = Array.from(ix, (i) => { if (novo[i] < 0) { novo[i] = v.length; v.push(i); } return novo[i]; });
    for (const [k, n] of [['p', 3], ['n', 4], ['c', 4], ['si', 4], ['sw', 4]]) { const a = this[k], b = new Array(v.length * n); v.forEach((i, j) => { for (let q = 0; q < n; q++) b[j * n + q] = a[i * n + q]; }); this[k] = b; }
    this.count = v.length;
  }
  geometria() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(this.n), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(this.sw), 4, true));
    g.setIndex(new THREE.BufferAttribute(this.count > 65535 ? new Uint32Array(this.ix) : new Uint16Array(this.ix), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.45, CAR.centerZ), 3.05); g.computeBoundingBox(); return g;
  }
}

/** Funde um nível do GLB. Devolve [{ material, tag, acc }] por ordem fixa (a versão leve guarda índices que contam com ela). */
export function funde(cena, L, leve, pivots, extra) {
  const mapa = new Map();
  for (const no of cena.getObjectByName('LOD' + L).children) {
    const r = regra(no.name); if (pivots) pivots[no.name] = no.position.clone();
    no.traverse((o) => {
      if (!o.isMesh) return; const nome = o.material.name.replace(/\.\d+$/, ''); if (extra?.(o, nome)) return;
      const M = o.matrixWorld.clone(); if (r.local) M.premultiply(new THREE.Matrix4().makeTranslation(-no.position.x, -no.position.y, -no.position.z)); // rodas em espaço da roda
      const tag = no.name.startsWith('spokes') ? 'spokes' : no.name.startsWith('blur') ? 'blur' : '', [material, t] = grupo(L, leve, no.name, nome, tag), k = material + '|' + t;
      if (!mapa.has(k)) mapa.set(k, { material, tag: t, acc: new Acumulador() }); mapa.get(k).acc.junta(o, M, r, /^(steering|driver)/.test(no.name) ? 0.35 : 0.04, COD[tag || nome] ?? 1);
    });
  }
  return [...mapa.values()];
}
const pronto = (l) => l.map(({ material, tag, acc }) => ({ material, tag, geometry: acc.geometria() }));

let shared = null;
/** { lods: [[{ material, geometry, tag }]], leve, shadow, pivots, tris, draws } — `leve` é o LOD0 de baixa e média. */
export async function loadModel() {
  if (shared) return shared;
  const [gltf, bin] = await Promise.all([loadGLB('assets/models/f1.glb'), fetch(url('assets/models/f1_leve.bin')).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)]); if (shared) return shared;
  gltf.scene.updateMatrixWorld(true);
  const pivots = {}, sombra = new Acumulador(); let chao = null;
  const lods = [0, 1, 2].map((L) => pronto(funde(gltf.scene, L, false, L === 0 ? pivots : null, (o, nome) => {
    if (nome === 'ground') { chao = o; return true; } if (L === 2 && nome !== 'rainlight') sombra.junta(o, o.matrixWorld, { bone: 0 }); return false;
  })));
  const leves = funde(gltf.scene, 0, true, null, (o, nome) => nome === 'ground'); if (bin) aplicaLeve(leves, bin); const leve = pronto(leves);
  const shadow = sombra.geometria(); encolhe(shadow, 0.006); for (const a of ['normal', 'color', 'skinIndex', 'skinWeight']) shadow.deleteAttribute(a); shadow.drawRange.count = -1;
  const conta = (l) => l.reduce((s, m) => s + m.geometry.index.count / 3, 0), pecas = (l) => l.filter((m) => m.tag !== 'blur').length;
  shared = { lods, leve, shadow, pivots, ground: chao && sombraContacto(chao, 1), groundLeve: chao && sombraContacto(chao, 2), tris: lods.map(conta), draws: lods.map(pecas), trisLeve: conta(leve), drawsLeve: pecas(leve) };
  return shared;
}
/** Índices simplificados (feitos por simplifica.mjs): Uint32 [n grupos, (vértices, índices) × n], depois os índices Uint16. Se o modelo mudou, fica o completo. */
function aplicaLeve(grupos, bin) {
  const h = new Uint32Array(bin, 0, 1 + 2 * grupos.length); if (h[0] !== grupos.length || grupos.some((g, i) => h[1 + 2 * i] !== g.acc.count)) { console.warn('carro: f1_leve.bin não corresponde ao modelo'); return; }
  let o = h.byteLength; grupos.forEach((g, i) => { const n = h[2 + 2 * i]; g.acc.usa(new Uint16Array(bin, o, n)); o += n * 2; });
}
/** Oclusão do carro sobre o chão, cozida em grelha de 23 × 47: vira transparência de uma folha preta. passo 2 = grelha com um quarto dos triângulos. */
function sombraContacto(o, passo) {
  const P = o.geometry.attributes.position, C = o.geometry.attributes.color, X = 23, Z = 47, ao = new Float32Array(X * Z).fill(1), g = new THREE.BufferGeometry();
  for (let i = 0; i < P.count; i++) ao[Math.round((P.getZ(i) + 3.15) / 6.7 * (Z - 1)) * X + Math.round((P.getX(i) + 1.45) / 2.9 * (X - 1))] = Math.min(1, C ? C.getX(i) : 1);
  const p = [], c = [], ix = [], nx = (X - 1) / passo + 1;
  for (let j = 0; j < Z; j += passo) for (let i = 0; i < X; i += passo) { const x = i / (X - 1) * 2.9 - 1.45, z = j / (Z - 1) * 6.7 - 3.15, borda = Math.min(1, (1.45 - Math.abs(x)) / 0.35) * Math.min(1, (3.55 - z) / 0.5, (z + 3.15) / 0.5); p.push(x, 0.012, z); c.push(0, 0, 0, Math.round(255 * Math.min(0.93, Math.pow(1 - ao[j * X + i], 1.05)) * Math.max(0, borda))); }
  for (let k = 0; k + nx < p.length / 3; k++) if (k % nx < nx - 1 && (c[k * 4 + 3] || c[k * 4 + 7] || c[(k + nx) * 4 + 3] || c[(k + nx) * 4 + 7])) ix.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1); // só onde há sombra
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(c), 4, true)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.2), 3.7); return g;
}
/** Disco que substitui os raios a alta velocidade: opacidade = fração de raio coberta pelos raios. */
export function blurMaterial(rim) {
  const m = new THREE.MeshStandardMaterial({ color: rim.color, metalness: 0.55, roughness: 0.5, transparent: true, depthWrite: false, opacity: 0, vertexColors: false }); m.color = rim.color; m.name = 'blur'; return m;
}
/** A sombra usa o LOD2 ligeiramente encolhido, para não morder a superfície do LOD0. */
function encolhe(g, k) { const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) - N.getX(i) * k, P.getY(i) - N.getY(i) * k, P.getZ(i) - N.getZ(i) * k); }

// Substitutos simples enquanto src/car/materials.js não carrega
export function fallbackMaterials(cor = '#c40d1e') {
  const S = (color, roughness = 0.5, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const m = { paint: new THREE.MeshPhysicalMaterial({ color: cor, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03 }), carbon: S('#17181a', 0.42, 0.2), tyre: S('#121213', 0.85), rim: S('#2a2b2e', 0.35, 0.8), disc: S('#3a3836', 0.45, 0.5, { emissive: '#ff3a08', emissiveIntensity: 0 }), metal: S('#b5b6ba', 0.25, 1), halo: S('#1b1c1f', 0.35, 0.3), visor: S('#0b1420', 0.05, 1), helmet: S('#e8e4d8', 0.3), suit: S(cor, 0.85), glove: S('#1c1c20', 0.8), rainlight: S('#400', 0.3, 0, { emissive: '#ff1408', emissiveIntensity: 0 }), display: S('#050608', 0.2, 0, { emissive: '#0c3a44' }), rubber: S('#141415', 0.8), matte: S('#0d0d0e', 0.95) };
  return Object.assign(m, { setTeam() {}, setBrakeTemp(i, t) { if (i === 0) m.disc.emissiveIntensity = Math.max(0, t - 0.5) * 6; }, setWheelBlur() {}, setRain(on) { m.rainlight.emissiveIntensity = on ? 5 : 0; }, setDisplay() {}, setProbe() {}, dispose() { for (const k in m) m[k].isMaterial && m[k].dispose(); } });
}
