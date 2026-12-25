// Plano de implantação: onde existem estruturas. As estruturas constroem-se AQUI; a vegetação evita estes sítios.
// Cada zona ocupa s0..s1 (m) ao longo da pista, no lado side (+1 esquerda, -1 direita), entre d0 e d1 metros DO CENTRO da pista.
import { getTrack } from './track.js';
import { cenario } from './cenario.js';

const caches = new WeakMap(); // uma lista de zonas por pista
export function getZones(track = getTrack()) {
  let cache = caches.get(track); if (cache) return cache; const cen = cenario(track);
  const L = track.length, wall = (s, side) => track.at(side > 0 ? track.wallL : track.wallR, s);
  const z = (id, kind, s0, s1, side, gap, depth, extra = {}) => { let w = 0; const len = ((s1 - s0) % L + L) % L; for (let q = 0; q <= len; q += 4) w = Math.max(w, wall(s0 + q, side)); return { id, kind, s0: track.wrap(s0), s1: track.wrap(s1), len, side, d0: w + gap, d1: w + gap + depth, ...extra }; };
  cache = [
    z('boxes', 'pit', -235, 235, -1, 0, 74, { label: 'via das boxes (14 m), edifício das boxes (18 m), paddock' }),
    z('bancada-meta', 'grandstand', -215, 215, 1, 6, 34, { covered: true, rows: 26 }),
    ...cen.bancadas.map(([id, s0, s1, side, gap, depth, extra]) => z(id, 'grandstand', s0, s1, side, gap, depth, extra)),
    ...cen.ecras.map(([id, s0, s1, side]) => z(id, 'screen', s0, s1, side, 4, 6)), z('ecra-meta', 'screen', 262, 280, 1, 5, 6),
  ];
  cache.spans = [ // coisas que atravessam a pista por cima (altura livre >= 6 m)
    { id: 'portico-meta', kind: 'start-gantry', s: 6 }, ...cen.vaos.map(([id, kind, s]) => ({ id, kind, s })),
  ];
  cache.points = cen.farol ? [{ id: 'farol', kind: 'lighthouse', x: cen.farol.x, z: cen.farol.z, r: 26 }] : [];
  caches.set(track, cache);
  return cache;
}
/** true se (x, z) estiver dentro de uma zona reservada (com margem em m) ou do corredor da pista. */
export function isReserved(x, z, margin = 3, track = getTrack()) {
  const zs = getZones(track); for (const p of zs.points) if ((p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + margin) ** 2) return true;
  if (track.roughDistance(x, z) > 110) return false;
  const p = track.project(x, z), a = Math.abs(p.d), side = Math.sign(p.d) || 1;
  if (a < track.at(side > 0 ? track.wallL : track.wallR, p.s) + margin) return true;
  for (const q of zs) if (q.side === side && a > q.d0 - margin && a < q.d1 + margin) { const rel = track.wrap(p.s - q.s0); if (rel <= q.len + margin || rel >= track.length - margin) return true; }
  return false;
}
