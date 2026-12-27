// Junta os três módulos do mundo numa cena pronta a usar.
import * as THREE from 'three';
import { soltaMundo } from '../render/memoria.js';
import { diz } from '../core/lingua.js';

export async function createWorld({ track, renderer, quality, lighting, onProgress, vale = () => true, parts: P }) { // vale(): se deixar de ser verdade, desmancha o que já fez e devolve null
  const scene = new THREE.Scene(), parts = {}, steps = [['road', P.createRoad, diz('A asfaltar a pista')], ['structures', P.createStructures, diz('A montar bancadas e boxes')], ['nature', P.createNature, diz('A plantar o pinhal e a encher o mar')]];
  let done = 0; const dispose = () => { for (const k in parts) { scene.remove(parts[k].group); parts[k].dispose?.(); } scene.background = scene.environment = null; };
  for (const [name, create, label] of steps) {
    onProgress(done / steps.length, label); await new Promise((r) => setTimeout(r)); if (!vale()) { dispose(); return null; }
    const ctx = { track, scene, renderer, quality, lighting, onProgress: (t) => onProgress(done / steps.length, t || label) };
    const t0 = performance.now(); parts[name] = await create(ctx); scene.add(parts[name].group); done++;
    console.log(`tempo ${name}: ${Math.round(performance.now() - t0)} ms`);
  }
  soltaMundo(scene); onProgress(1, diz('Quase pronto'));
  return {
    scene, parts,
    update(dt, time, cameras) { for (const k in parts) parts[k].update?.(dt, time, cameras); },
    setLights(n) { parts.structures.setLights?.(n); },
    dispose,
  };
}
