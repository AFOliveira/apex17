// Módulo estrada: tudo o que é chão (asfalto, corretores, escapatórias, boxes, terreno e relva 3D).
import * as THREE from 'three';
import { GAME } from '../../core/config.js';
import { loadTextures, wearTexture, terrainMaps, speedProfile } from './textures.js';
import { chunkRows, roadGeometry, vergeGeometry, terrainGeometries, trackDataTexture, runInfo, pitInfo, TILE } from './geometry.js';
import { roadMaterial, groundMaterial } from './materials.js';
import { createGrass } from './grass.js';
import { Fusao, junta, reparte } from '../fusao.js';
import { eMovel, fraco } from '../../render/nivel.js';
import { diz } from '../../core/lingua.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

export async function createRoad(ctx) {
  const { track } = ctx, quality = ctx.quality || 'alta', leve = quality !== 'alta', say = ctx.onProgress || (() => {}), group = new THREE.Group(); group.name = 'estrada';
  say(diz('A alcatroar a pista')); const tex = await loadTextures(quality);
  const scaleS = (TILE * Math.round(track.length / TILE)) / track.length, run = runInfo(track), pit = pitInfo(track), prof = speedProfile(track);
  const slots = Array.from({ length: GAME.cars }, (_, k) => { const g = track.gridSlot(k); return { s: track.deltaS(g.s, 0), d: g.d }; });
  await tick(); const wear = wearTexture(track, slots.map((g) => ({ s: track.wrap(g.s), d: g.d })), quality); await tick();
  const maps = terrainMaps(track, tex.ruido.image.data, eMovel(quality) ? 384 : quality === 'baixa' ? 512 : 768); await tick();
  const n = slots.length, slotsGLSL = `if (s < 0. && s > -${n * 8 + 8}.) { float q = (-s - 1.6) / 8. - 1., k = floor(q + .1), dl = (k - q) * 8., dd = d - (mod(k, 2.) < .5 ? ${slots[0].d.toFixed(2)} : ${slots[1].d.toFixed(2)});
    if (k > -.5 && k < ${n}.5) ptb = max(ptb, step(k, ${n - 1}.5) * max(faixa(dl, -.07, .07, fw.x) * faixa(dd, -1.35, 1.35, fw.y), faixa(dl, -1.1, .07, fw.x) * faixa(abs(dd), 1.23, 1.35, fw.y))); }`;
  const mRoad = roadMaterial(track, tex, wear, { slotsGLSL, leve }), mVerge = groundMaterial(track, tex, maps, { terrain: false, pit, leve }), mTerr = groundMaterial(track, tex, maps, { terrain: true, pit: null, leve });
  // cada chão é uma só malha em coordenadas do mundo; aOr = múltiplo de 400 m a descontar às coordenadas das texturas, para não perderem precisão longe da origem
  const add = (lista, mat, name, alvo) => {
    const { geometry, i0 } = junta(lista.map(({ geometry: g, origin: o }) => ({ geometry: g, x: o.x, y: o.y, z: o.z }))), pecas = []; lista.forEach(({ geometry: g }, k) => pecas.push(...reparte(geometry, i0[k], g.index.count, alvo)));
    if (mat !== mRoad) { const a = new Int16Array(geometry.attributes.position.count * 2); let v = 0; for (const { geometry: g, origin: o } of lista) for (let i = g.attributes.position.count; i > 0; i--) { a[v++] = Math.floor(o.x / 400) * 400; a[v++] = Math.floor(o.z / 400) * 400; } geometry.setAttribute('aOr', new THREE.BufferAttribute(a, 2)); }
    const m = new Fusao(geometry, mat, pecas, { ordem: 0 }); m.name = name; m.receiveShadow = true; m.layers.enable(2); group.add(m); return m; };
  say(diz('A construir corretores e escapatórias'));
  { const linhas = chunkRows(track, 32, fraco(quality)); add(linhas.map((rows) => roadGeometry(track, rows, prof, run, scaleS)), mRoad, 'pista', 700); await tick(); if (eMovel(quality)) { const L = []; for (const rows of linhas) { L.push(vergeGeometry(track, rows, run, pit, scaleS, true)); if (L.length % 4 === 0) await tick(); } add(L, mVerge, 'berma', 560); } else add(linhas.map((rows) => vergeGeometry(track, rows, run, pit, scaleS, fraco(quality))), mVerge, 'berma', 560); } await tick();
  say(diz('A moldar o terreno')); add(terrainGeometries(track, pit, eMovel(quality) ? 0.6 : quality === 'baixa' ? 0.75 : 1), mTerr, 'terreno', 500); await tick();
  const data = trackDataTexture(track, run, pit), grass = createGrass(track, tex, data, { quality, run }); group.add(grass.group);
  return {
    group, tex, wear, maps, grass,
    update(dt, time, cameras) { grass.update(time, cameras); },
    dispose() { group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); mRoad.dispose(); mVerge.dispose(); mTerr.dispose(); grass.dispose(); data.dispose(); wear.dispose(); maps.cov.dispose(); maps.nor.dispose(); tex.dispose(); group.removeFromParent(); },
  };
}
