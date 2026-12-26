// Tudo o que é construído à volta da pista: barreiras, vedações, boxes, bancadas com público, pórticos, sinalética e marcos.
import { halos } from '../nature/noite.js';
import * as THREE from 'three';
import { getZones } from '../../core/zones.js';
import { Blocks } from './lib.js';
import { createAtlas, createScreenTexture } from './atlas.js';
import { createMaterials, TIME, DIST, watchMsaa } from './materials.js';
import { Fusao, junta } from '../fusao.js';
import { Crowd, Flags, bakeCrowdAtlas } from './crowd.js';
import { eMovel, fraco, por } from '../../render/nivel.js';
import { wallNodes, classify, buildBarriers } from './barriers.js';
import { buildStand } from './stands.js';
import { buildPit } from './pit.js';
import { buildProps, marshalPosts } from './props.js';
import { buildLandmarks } from './landmarks.js';
import { diz } from '../../core/lingua.js';
export { FOOTPRINTS } from './footprints.js';

const breathe = () => new Promise((r) => setTimeout(r, 0));

export async function createStructures(ctx) {
  const { track, renderer, quality = 'alta' } = ctx, say = async (t) => { ctx.onProgress?.(t); await breathe(); }, zones = getZones(track), group = new THREE.Group(); group.name = 'estruturas';
  await say(diz('A desenhar os patrocinadores')); try { await document.fonts?.ready; } catch { /* sem fontes extra */ }
  const atlas = createAtlas({ aniso: Math.min(fraco(quality) ? 4 : 16, renderer.capabilities.getMaxAnisotropy()), half: quality === 'baixa', direto: eMovel(quality), track }), screenTex = createScreenTexture(track, eMovel(quality)), M = await createMaterials({ quality, renderer }, atlas, screenTex);
  const mv = eMovel(quality), D = por(DIST, quality), B = new Blocks(), fences = new Blocks(), lows = new Blocks(), flags = new Flags(), crowd = new Crowd(quality === 'alta' ? 1 : quality === 'media' ? 0.9 : 0.8, eMovel(quality)), c2 = { ...ctx, track, zones }, screens = [];
  await say(diz('A erguer muros e vedações')); const nodes = { 1: classify(track, wallNodes(track, 1), 1), '-1': classify(track, wallNodes(track, -1), -1) }, posts = marshalPosts(track, nodes);
  for (const side of [1, -1]) { buildBarriers(c2, nodes[side], side, B, fences, posts.filter((p) => p.side === side), lows); if (mv) await breathe(); }
  await say(diz('A montar as bancadas')); for (const z of zones) if (z.kind === 'grandstand') { buildStand(c2, z, B, crowd, flags); await breathe(); }
  await say(diz('A abrir as boxes')); buildPit(c2, zones.find((z) => z.kind === 'pit'), B, crowd, flags, fences);
  await say(diz('A montar pórticos e ecrãs')); const props = buildProps(c2, nodes, posts, B, crowd, flags, fences, screens); if (mv) await breathe(); buildLandmarks(c2, B, flags);
  await say(diz('A chamar o público')); const spin = [], SEMPRE = 1e9;
  // Tudo o que partilha um material é uma só malha. Nos blocos fundidos os índices vêm em três troços [só longe][comum][só perto]: ao perto desenham-se os dois últimos, ao longe os dois primeiros;
  // os muros ainda têm uma versão simples (lows) para lá de D.simples. A sombra dispensa parafusos e tubos finos, menos no nível alto.
  const solidos = [], de = []; let quando = performance.now(); for (const [key, b] of B.map) { if (!b.k) continue; if (mv && performance.now() - quando > 40) { await breathe(); quando = performance.now(); } const { geometry, center } = b.build();
    if (b.pivot) { const m = new THREE.Mesh(geometry, M.uber); m.name = 'est-' + key; m.castShadow = m.receiveShadow = true; m.layers.enable(2); group.add(m); spin.push([m, b.pivot]); continue; }
    solidos.push({ geometry, ...center }); const lb = lows.map.get(key), L = lb?.k ? lb.build() : null; de.push({ key, geometry, center, simples: L ? solidos.push({ geometry: L.geometry, ...L.center }) - 1 : -1, i: solidos.length - (L ? 2 : 1), muro: lows.map.has(key) }); }
  const esfera = (g, c) => new THREE.Sphere(g.boundingSphere.center.clone().add(c), g.boundingSphere.radius), caixa = (g, c) => g.boundingBox.clone().translate(c);
  { const { geometry, i0 } = junta(solidos), pecas = de.map(({ key, geometry: g, center, simples, i, muro }) => { const [l, c, p] = g.userData.seg, a = i0[i], dist = muro ? D.fino : key === 'mastros' && quality !== 'alta' ? -SEMPRE : D.resto, perto = [a + l, c + p], longe = [a, l + c], fim = simples >= 0 ? D.simples : /^(tendas|ecra)/.test(key) ? 1100 : SEMPRE, box = caixa(g, center);
      const niveis = l || p ? [[Math.min(dist, fim), ...perto], [fim, ...longe]] : [[fim, ...longe]]; if (simples >= 0) { const s = solidos[simples]; niveis.push([D.fim, i0[simples], s.geometry.index.count]); box.union(caixa(s.geometry, new THREE.Vector3(s.x, s.y, s.z))); }
      return { box, esfera: esfera(g, center), niveis, sombra: [fim, ...(quality === 'alta' ? perto : longe)] }; });
    const m = new Fusao(geometry, M.uber, pecas); m.name = 'est-solidos'; m.castShadow = m.receiveShadow = true; m.layers.enable(2); group.add(m); }
  { const f = [...fences.map.values()].filter((b) => b.k).map((b) => b.build()); if (f.length) { const { geometry, i0 } = junta(f.map(({ geometry: g, center }) => ({ geometry: g, ...center }))), m = new Fusao(geometry, M.fence, f.map(({ geometry: g, center }, i) => ({ box: caixa(g, center), esfera: esfera(g, center), niveis: [[D.rede, i0[i], g.index.count]] })), { ordem: -1 }); m.name = 'rede'; m.receiveShadow = false; m.renderOrder = 5; group.add(m); } }
  let cozido; if (mv) { await breathe(); cozido = bakeCrowdAtlas(renderer, 1024); await breathe(); }
  const people = crowd.build(renderer, (key) => ({ meio: key === 'postos' ? SEMPRE : D.meio || 330, fim: /bancada|postos/.test(key) ? D.fim : D.simples * 2 }), watchMsaa, cozido); for (const m of people.meshes) { m.renderOrder = -2; group.add(m); } // logo a seguir às bancadas, antes do chão
  { const f = flags.build(); if (f.length) { const { geometry, i0 } = junta(f), m = new Fusao(geometry, M.flag, f.map(({ key, geometry: g }, i) => ({ box: g.boundingBox.clone().expandByScalar(1), esfera: g.boundingSphere, niveis: [[key === 'com' ? SEMPRE : D.simples * 2, i0[i], g.index.count]] }))); m.name = 'bandeiras'; m.receiveShadow = true; group.add(m); } }
  // ecrãs gigantes (textura trocável) e luzes da partida
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(screens.flat(2), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(screens.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex(screens.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => k + i * 4))); g.computeVertexNormals(); const m = new THREE.Mesh(g, M.screen); m.name = 'ecra'; m.layers.enable(2); group.add(m); }
  const lampGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20).rotateX(Math.PI / 2), lampMat = new THREE.MeshBasicMaterial({ color: '#ffffff' }), lamps = new THREE.InstancedMesh(lampGeo, lampMat, props.lamps.length), OFF = new THREE.Color(0.02, 0.004, 0.004), ON = new THREE.Color(3.4, 0.03, 0.015), GOFF = new THREE.Color(0.004, 0.02, 0.008), GON = new THREE.Color(0.03, 2.6, 0.3), mx = new THREE.Matrix4();
  props.lamps.forEach((l, i) => lamps.setMatrixAt(i, mx.makeRotationY(l.yaw).setPosition(l.x, l.y, l.z))); lamps.computeBoundingSphere(); lamps.name = 'luzes-partida'; group.add(lamps); if (props.halos.length) group.add(halos(props.halos));
  const setLights = (n) => { props.lamps.forEach((l, i) => lamps.setColorAt(i, l.green ? (n === -1 ? GON : GOFF) : n > l.col ? ON : OFF)); lamps.instanceColor.needsUpdate = true; }; setLights(0);
  for (const [m, p] of spin) { m.position.set(p.x, p.y, p.z); m.rotation.set(0, p.yaw, 0, 'YXZ'); }
  for (const o of group.children) { o.updateMatrix(); o.matrixAutoUpdate = false; } group.updateMatrixWorld(true);
  return {
    group, setLights, crowdCount: crowd.count, zones,
    setScreen(t) { M.screen.map = t || screenTex; M.screen.needsUpdate = true; },
    update(dt, time) { TIME.value = time;
      for (const [m] of spin) { m.rotation.z = time * 0.42; m.updateMatrix(); } },
    dispose() { group.traverse((o) => o.geometry?.dispose()); M.dispose(); people.dispose(); screenTex.dispose(); lampMat.dispose(); group.removeFromParent(); },
  };
}
