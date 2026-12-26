// Natureza: céu + IBL, serra, mar/lago, vegetação. Dona de scene.background/environment.
import * as THREE from 'three';
import { loadTexture } from '../../core/assets.js';
import { createSky } from './sky.js';
import { createWater } from './water.js';
import { createMountains } from './mountains.js';
import { bakeNature } from './bake.js';
import { buildSpecies } from './trees.js';
import { placeAll, placeAos } from './placement.js';
import { createForest } from './forest.js';
import { eMovel } from '../../render/nivel.js';
import { diz } from '../../core/lingua.js';

const foot = import.meta.glob('../structures/footprints.js'); // pode ainda não existir
export async function createNature(ctx) {
  const { track, scene, renderer, lighting, quality = 'alta', onProgress = () => {} } = ctx, group = new THREE.Group(), uTime = { value: 0 }, T = {}, mv = eMovel(quality), respira = () => (mv ? new Promise((r) => setTimeout(r, 0)) : null); group.name = 'natureza'; let t0 = performance.now(); const lap = (k) => { const t = performance.now(); T[k] = Math.round(t - t0); t0 = t; };
  onProgress(diz('Céu')); const barkP = Promise.all(['pinheiro', 'sobreiro', 'oliveira'].map((n) => Promise.all(['cor', 'nor'].map((m) => loadTexture(`assets/textures/nature/casca_${n}_${m}.jpg`, { srgb: false })))));
  const sky = await createSky({ renderer, scene, lighting, movel: eMovel(quality) }); group.add(sky.dome); lap('ceu'); await respira();
  onProgress(diz('Mar e serra')); const water = createWater({ renderer, track, lighting, uTime }), mount = createMountains({ movel: eMovel(quality), track, amb: sky.amb, sunDir: lighting.sunDir }); group.add(water.group, mount.group); lap('mar+serra');
  onProgress(diz('Árvores')); const load = foot['../structures/footprints.js']; let fp = []; if (load) { try { fp = (await load()).footprintsDe(track); } catch (e) { console.warn('footprints', e.message); } }
  const barks = await barkP, species = buildSpecies(); lap('especies'); await respira(); const bake = bakeNature(renderer, species, barks, eMovel(quality) ? { size: 256, imp: 512, grande: 1024, folhas: 0.5 } : {}); for (const b of barks) for (const t of b) t.dispose(); lap('cozedura');
  await respira(); let tc = performance.now(); const cede = () => (performance.now() - tc > 14 ? respira().then(() => { tc = performance.now(); }) : null), { trees, vines } = mv ? await placeAos(track, fp, cede, true) : placeAll(track, fp); lap('plantacao'); await respira();
  if (mv) for (const t of trees) if (t.sp < 9.5 && track.roughDistance(t.x, t.z) > 220) t.s *= 1.22; /* menos árvores ao longe, um pouco maiores: a mancha é a mesma */ const forest = createForest({ track, species, bake, trees, vines, uTime, quality, sunDir: lighting.sunDir, amb: sky.amb }); group.add(forest.group); lap('floresta');
  { const a = scene.onBeforeRender, d = scene.onAfterRender; scene.onBeforeRender = (r, s, cam, alvo) => { a(r, s, cam, alvo); forest.vista(cam); }; scene.onAfterRender = (r, s, cam) => { d(r, s, cam); forest.vista(null); }; }
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; }); // nada aqui muda de lugar: o que mexe fá-lo nas instâncias ou no shader
  const vram = { ceu: 8192 * 1536 * 4 + 1024 * 256 * 4, folhagem: bake.vram, agua: water.vram, instancias: forest.vram, ibl: 768 * 1024 * 8 };
  return {
    group, sky, forest, bake, stats: { tempos: T, ...forest.counts, serraTris: mount.tris, lod: species.map((s) => [s.id, s.lod[0].index.count / 3, s.lod[1].index.count / 3]), vramMB: Object.fromEntries(Object.entries(vram).map(([k, v]) => [k, +(v / 1048576).toFixed(1)])) },
    update(dt, time, cameras) { uTime.value = time; water.update(dt, time); forest.update(cameras); },
    dispose() { sky.dispose(); water.dispose(); mount.dispose(); forest.dispose(); bake.dispose(); if (scene.environment === sky.env) scene.environment = null; group.removeFromParent(); },
  };
}
