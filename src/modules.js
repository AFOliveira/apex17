// Carrega cada módulo definitivo se existir; senão (ou se falhar) usa a peça provisória correspondente.
// A ordem importa: o render altera os ShaderChunk da three antes de haver materiais.
import * as stubs from './stubs/index.js';

const real = import.meta.glob(['./render/index.js', './car/index.js', './car/showroom.js', './world/*/index.js', './fx/index.js', './audio/index.js', './ui/index.js']);
const PARTS = [['./render/index.js', ['RenderPipeline']], ['./car/index.js', ['loadCarAssets', 'createCarVisual']], ['./car/showroom.js', ['createShowroom']], ['./world/road/index.js', ['createRoad']], ['./world/structures/index.js', ['createStructures']], ['./world/nature/index.js', ['createNature']], ['./fx/index.js', ['createEffects']], ['./audio/index.js', ['AudioSystem']], ['./ui/index.js', ['GameUI']]];
export const M = {}; export const source = {};

export async function loadModules() {
  const off = new Set((new URLSearchParams(location.search).get('stub') ?? import.meta.env.VITE_PROVISORIO ?? '').split(',')); // ?stub=render,ui (ou VITE_PROVISORIO ao compilar) força as provisórias
  for (const [path, names] of PARTS) {
    let mod = null; const id = path.split('/').slice(-2)[0] + (path.includes('showroom') ? '-showroom' : '');
    if (real[path] && !off.has(id)) try { mod = await real[path](); if (names.some((n) => !mod[n])) throw new Error('faltam exports: ' + names.filter((n) => !mod[n])); } catch (e) { console.warn(`provisório em vez de ${path}:`, e.message); mod = null; }
    for (const n of names) M[n] = (mod || stubs)[n]; source[id] = mod ? 'definitivo' : 'provisório';
  }
  const { createWorld } = await import('./world/index.js'); M.createWorld = (o) => createWorld({ ...o, parts: M });
  console.log('módulos', JSON.stringify(source));
}
