#!/usr/bin/env node
// Conta o que cada vista desenha, sem gráfica: node tools/conta_mundo.mjs [--nivel baixa] [--detalhe] [id ...]
// Constrói o mundo a sério (com canvas e renderer falsos), põe duas câmaras de perseguição em vários pontos da volta e repete a triagem da three
// (camadas, visível, frustum, onBeforeRender, drawRange, instâncias) e as três cascatas de sombra do csm.js.
import { importa, rendererFalso, PUB } from './semgl.mjs';
const arg = process.argv.slice(2), tira = (k, d) => { const i = arg.indexOf(k); if (i < 0) return d; const v = arg[i + 1]; arg.splice(i, 2); return v; }, tem = (k) => { const i = arg.indexOf(k); if (i >= 0) arg.splice(i, 1); return i >= 0; };
const nivel = tira('--nivel', 'baixa'), pontos = +tira('--pontos', 24), detalhe = tem('--detalhe'), json = tem('--json');
const THREE = await importa('node_modules/three/build/three.module.js'); const log = console.log; console.log = () => {};
const { CIRCUITOS } = await importa('src/core/circuits.js'), { getTrack } = await importa('src/core/track.js'), { resolveLighting } = await importa('src/core/lighting.js'), { createWorld } = await importa('src/world/index.js'), { orderScene } = await importa('src/core/order.js'), { fitFov } = await importa('src/fx/cameras.js');
const P = { ...(await importa('src/world/road/index.js')), ...(await importa('src/world/structures/index.js')), ...(await importa('src/world/nature/index.js')) };
const ids = arg.length ? arg : CIRCUITOS.map((c) => c.id), renderer = rendererFalso(THREE), saida = [];

const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), esf = new THREE.Sphere();
const familia = (o) => { const n = o.name; return /^arv-/.test(n) ? 'árvores' : n.startsWith('publico') ? 'público' : n.startsWith('rede') ? 'rede' : /^est-t\d|^longe/.test(n) ? 'muros' : /^est-bancada|^est-.*-\d+$/.test(n) && !n.startsWith('est-box') ? 'bancadas' : n.startsWith('est-') ? 'construções' : n.replace(/[-\d].*$/, ''); };
function tris(o) { if (o.m !== undefined && o.C) { let t = 0; for (let j = 0; j < o.m; j++) t += o.C[j]; return [t / 3, 1]; } const g = o.geometry, d = g.drawRange, n = g.index ? g.index.count : g.attributes.position?.count ?? 0, c = Math.max(0, Math.min(n, d.start + d.count) - Math.max(0, d.start)); const k = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1; return [c / 3 * k, k]; }
/** Repete projectObject + renderObjects da three. */
const chamadas = (o) => (o.m > 1 && o.C ? 2 : o.material.transparent && o.material.side === THREE.DoubleSide && !o.material.forceSinglePass ? 2 : 1); // chamadas à gráfica por malha
function vista(cena, cam, soma) {
  cam.updateMatrixWorld(); cena.onBeforeRender(renderer, cena, cam, null); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); const L = []; let nos = 0;
  const anda = (o) => { if (o.visible === false) return; nos++; if (o.layers.test(cam.layers) && o.isMesh && (!o.frustumCulled || fr.intersectsObject(o))) L.push(o); for (const f of o.children) anda(f); }; anda(cena);
  let d = 0, t = 0, vazias = 0, prep = 0, faixas = 0; for (const o of L) { o.onBeforeRender(renderer, cena, cam, o.geometry, o.material, null); const [q, k] = tris(o); o.onAfterRender(renderer, cena, cam, o.geometry, o.material, null); if (!q) { vazias++; continue; } d += chamadas(o); prep++; faixas += o.C ? o.m : 0; t += q; const f = familia(o), s = (soma[f] ||= [0, 0, 0]); s[0] += chamadas(o); s[1] += q; s[2] += k; }
  cena.onAfterRender(renderer, cena, cam); return { d, t, nos, vazias, prep, faixas };
}
// cascatas: raio, frente, margem e folga como em src/render/csm.js
const RAIO = [20, 88, 430], FRENTE = [13, 62, 320], sc = new THREE.OrthographicCamera(), CIMA = new THREE.Vector3(0, 1, 0), M0 = new THREE.Matrix4(), ZERO = new THREE.Vector3();
function sombra(cena, cam, dir, i, soma) {
  const e = cam.matrixWorld.elements, f = new THREE.Vector3(-e[8], 0, -e[10]).normalize(), p = new THREE.Vector3(e[12], e[13], e[14]).addScaledVector(f, FRENTE[i]), sen = Math.max(0.16, dir.y), cot = Math.sqrt(1 - sen * sen) / sen, R = RAIO[i], sobe = Math.min(1400, R * cot + 75 / sen + 20), desce = R * cot + 40 + R * 0.25;
  sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 0; sc.far = sobe + desce; sc.quaternion.setFromRotationMatrix(M0.lookAt(dir, ZERO, CIMA)); sc.position.copy(p).addScaledVector(dir, sobe); sc.updateProjectionMatrix(); sc.updateMatrixWorld(true); pm.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse); fr.setFromProjectionMatrix(pm); let d = 0, t = 0;
  const anda = (o) => { if (o.visible === false) return; if (o.isMesh && o.castShadow && (!o.frustumCulled || fr.intersectsObject(o))) { o.onBeforeShadow(renderer, o, cam, sc, o.geometry, o.material, null); const [q, k] = tris(o); o.onAfterShadow(renderer, o, cam, sc, o.geometry, o.material, null); if (q) { d += o.C && o.m > 1 ? 2 : 1; t += q; const s = (soma[familia(o)] ||= [0, 0, 0]); s[0]++; s[1] += q; s[2] += k; } } for (const c of o.children) anda(c); }; anda(cena); return { d, t };
}
const bytesTex = (t) => { const im = t.image; if (!im) return 0; const w = im.width || 1, h = im.height || 1, z = im.depth || 1, f = t.format, c = f === THREE.RedFormat ? 1 : f === THREE.RGFormat ? 2 : 4, b = t.type === THREE.HalfFloatType ? 2 : t.type === THREE.FloatType ? 4 : 1; return w * h * z * c * b * (t.generateMipmaps || t.mipmaps?.length ? 4 / 3 : 1); };

for (const id of ids) {
  const track = getTrack(id), luz = resolveLighting('tarde'), t0 = performance.now(), vistos = new Set(), conta = (t) => { if (t?.isTexture) vistos.add(t); };
  const w = await createWorld({ track, renderer, quality: nivel, lighting: luz, onProgress() {}, parts: P }), ms = performance.now() - t0; orderScene(w.parts, []); w.scene.updateMatrixWorld(true);
  // total da cena
  let malhas = 0, inst = 0, tri = 0, autoU = 0, buf = 0; const gs = new Set(); const mats = new Set();
  w.scene.traverse((o) => { if (o.matrixAutoUpdate) autoU++; if (!o.isMesh) return; malhas++; mats.add(o.material.uuid); const g = o.geometry, n = (o.niv1 ?? g.index?.count ?? g.attributes.position.count) / 3, k = o.isInstancedMesh ? o.instanceMatrix.count : g.isInstancedBufferGeometry ? g.instanceCount : 1; inst += k > 1 ? k : 0; tri += n * k; for (const a of [g.index, ...Object.values(g.attributes), o.instanceMatrix]) if (a && !gs.has(a)) { gs.add(a); buf += a.array.byteLength; } for (const v of Object.values(o.material)) conta(v); });
  const R = w.parts.road, N = w.parts.nature; for (const v of [...Object.values(R.tex), R.wear, ...Object.values(R.maps)]) conta(v); for (const v of Object.values(N.bake)) conta(v); conta(w.scene.environment); let tex = 0; for (const t of vistos) tex += bytesTex(t);
  // vistas: ecrã dividido na horizontal (2 x 1920x600), câmara de perseguição a 60 m/s, duas câmaras em pontos opostos da volta
  const asp = 1920 / 600, cams = [0, 1].map(() => { const c = new THREE.PerspectiveCamera(fitFov(68, asp), asp, 0.25, 9000); c.rotation.order = 'YXZ'; return c; }), soma = {}, somaS = [{}, {}, {}], S = { d: 0, t: 0, prep: 0, faixas: 0, dM: 0, tM: 0, nos: 0, vazias: 0, s0d: 0, s0t: 0, s1d: 0, s1t: 0, s2d: 0, s2t: 0, s0M: 0 }, a = {}, b = {}; let n = 0;
  for (let k = 0; k < pontos; k++) {
    cams.forEach((c, i) => { const s = track.wrap(((k + 0.13 + i * pontos * 0.37) / pontos) * track.length), i0 = track.toWorld(s, 0, a, 1.75), x = a.x, y = a.y, z = a.z; track.toWorld(s + 14, 0, b, 0.7); c.position.set(x, y, z); c.lookAt(b.x, b.y, b.z); c.updateMatrixWorld(); });
    w.update(0.016, k * 1.7, cams); w.scene.updateMatrixWorld();
    for (const c of cams) { const v = vista(w.scene, c, soma); n++; S.d += v.d; S.t += v.t; S.nos += v.nos; S.vazias += v.vazias; S.prep += v.prep; S.faixas += v.faixas; S.dM = Math.max(S.dM, v.d); S.tM = Math.max(S.tM, v.t); for (let i = 0; i < 3; i++) { const q = sombra(w.scene, c, luz.sunDir, i, somaS[i]); S[`s${i}d`] += q.d; S[`s${i}t`] += q.t; if (!i) S.s0M = Math.max(S.s0M, q.t); } }
  }
  const o = { id, km: +(track.length / 1000).toFixed(2), malhas, materiais: mats.size, instancias: inst, trisTotal: Math.round(tri), bufMB: +(buf / 1048576).toFixed(1), texMB: +(tex / 1048576).toFixed(1), matrizes: autoU, desenhos: +(S.d / n).toFixed(1), desenhosMax: S.dM, tris: Math.round(S.t / n), trisMax: Math.round(S.tM), nos: Math.round(S.nos / n), vazias: +(S.vazias / n).toFixed(1), malhasVista: +(S.prep / n).toFixed(1), faixas: Math.round(S.faixas / n), sPertoD: +(S.s0d / n).toFixed(1), sPertoT: Math.round(S.s0t / n), sPertoMax: Math.round(S.s0M), sMediaD: +(S.s1d / n).toFixed(1), sMediaT: Math.round(S.s1t / n), sLongeD: +(S.s2d / n).toFixed(1), sLongeT: Math.round(S.s2t / n), ms: Math.round(ms) };
  const med = (x) => Object.fromEntries(Object.entries(x).sort((p, q) => q[1][1] - p[1][1]).map(([k, v]) => [k, [+(v[0] / n).toFixed(1), Math.round(v[1] / n), Math.round(v[2] / n)]])); o.familias = med(soma); o.sombras = somaS.map(med); saida.push(o);
  if (!json) { log(`${id.padEnd(11)} ${nivel} | malhas ${malhas}, triângulos ${(tri / 1e6).toFixed(2)} M, geometria ${o.bufMB} MB, texturas ${o.texMB} MB, matrizes auto ${autoU} | por vista: desenhos ${o.desenhos} (máx ${o.desenhosMax}), tris ${(o.tris / 1000).toFixed(0)}k (máx ${(o.trisMax / 1000).toFixed(0)}k), malhas ${o.malhasVista}, faixas ${o.faixas}, nós ${o.nos}, vazias ${o.vazias} | sombra perto ${o.sPertoD}/${(o.sPertoT / 1000).toFixed(0)}k (máx ${(o.sPertoMax / 1000).toFixed(0)}k), média ${o.sMediaD}/${(o.sMediaT / 1000).toFixed(0)}k, longe ${o.sLongeD}/${(o.sLongeT / 1000).toFixed(0)}k | ${o.ms} ms`);
    if (detalhe) { const f = (t, x) => { log('  ' + t); for (const [k, v] of Object.entries(x)) log(`    ${k.padEnd(14)} ${String(v[0]).padStart(6)} desenhos ${String(v[1]).padStart(8)} tris ${String(v[2]).padStart(7)} inst`); }; f('vista', o.familias); f('sombra perto (cada quadro)', o.sombras[0]); f('sombra média (cache)', o.sombras[1]); f('sombra longe (cache)', o.sombras[2]); } }
  w.dispose();
}
if (json) log(JSON.stringify(saida)); process.exit(0);
