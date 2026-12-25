#!/usr/bin/env node
// Plantação, zonas e marcos de cada circuito, sem gráfica: node tools/test_mundo.mjs [id ...]
import { CIRCUITOS } from '../src/core/circuits.js'; import { getTrack } from '../src/core/track.js'; import { getZones } from '../src/core/zones.js'; import { cenario } from '../src/core/cenario.js';
import { placeAll } from '../src/world/nature/placement.js'; import { footprintsDe } from '../src/world/structures/footprints.js'; import { IntroDirector, TvDirector } from '../src/fx/cameras.js'; import { createCarState } from '../src/core/carState.js'; import { boardList } from '../src/world/structures/props.js';
const quer = process.argv.slice(2); let falhas = 0;
for (const c of CIRCUITOS) { if (quer.length && !quer.includes(c.id)) continue; const t0 = performance.now(), t = getTrack(c.id), z = getZones(t), cen = cenario(t), t1 = performance.now(), p = placeAll(t, footprintsDe(t)), t2 = performance.now();
  let dentro = 0; const o = {}; for (const a of p.trees) { if (t.roughDistance(a.x, a.z) > 40) continue; t.project(a.x, a.z, -1, o); if (Math.abs(o.d) < t.at(o.d > 0 ? t.wallL : t.wallR, o.s) + 1) dentro++; }
  const cars = Array.from({ length: 10 }, (_, i) => { const g = t.gridSlot(i), k = createCarState(i, i); k.pos.set(g.x, g.y, g.z); k.s = g.s ?? 0; k.heading = t.headingAt(0); return k; }), intro = new IntroDirector(t), tv = new TvDirector(t); let cam = 0; const ve = (q) => { const p = q.camera.position; if (![p.x, p.y, p.z, q.camera.rotation.x, q.camera.rotation.y].every(Number.isFinite) || p.y < t.groundHeight(p.x, p.z) + 0.1) cam++; }; for (let k = 0; k < intro.duration * 10; k++) { intro.update(0.1, cars); ve(intro); }
  const mau = cam > 0 || dentro > 0 || p.trees.some((a) => !Number.isFinite(a.x + a.y + a.z + a.s)); if (mau) falhas++;
  console.log(mau ? 'FALHA' : 'ok   ', c.id.padEnd(12), `árvores ${p.trees.length}, dentro do muro ${dentro}, câmaras más ${cam}, bancadas ${z.filter((q) => q.kind === 'grandstand').length}, vãos ${z.spans.length}, casas ${cen.casas?.length ?? 'fixas'}, placas ${boardList(t).length}, pista ${(t1 - t0) | 0} ms, plantar ${(t2 - t1) | 0} ms`); }
console.log('falhas:', falhas); process.exit(falhas ? 1 : 0);
