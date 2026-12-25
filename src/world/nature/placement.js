// Onde nasce cada planta: manchas de pinhal, montado, olival, corredores ao longo das retas, orlas, canavial e bardos de vinha.
import { fbm, noise2, smoothstep } from '../../core/track.js';
import { getZones, isReserved } from '../../core/zones.js';
import { rng, SPECIES } from './trees.js';

const ID = Object.fromEntries(SPECIES.map((s, i) => [s, i]));
/** Talhões de vinha: centro, dimensões e rumo dos bardos (os bardos correm em z local). */
export const VINHAS = [
  { x: -345, z: 716, w: 270, h: 118, a: 0.0 }, { x: -655, z: 652, w: 300, h: 82, a: -0.045 }, { x: -470, z: 470, w: 150, h: 92, a: 0.1 },
];
const inField = (f, x, z, m) => { const c = Math.cos(f.a), s = Math.sin(f.a), dx = x - f.x, dz = z - f.z, u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) < f.w / 2 + m && Math.abs(v) < f.h / 2 + m; };

export function placeAll(track, footprints = []) { const g = planta(track, footprints); let p; do p = g.next(); while (!p.done); return p.value; }
/** A mesma plantação aos bocados, para o ecrã de carregamento continuar vivo. esparso: menos árvores a mais de 220 m da pista, um pouco maiores (telemóveis). */
export async function placeAos(track, footprints, cede, esparso) { const g = planta(track, footprints, esparso); let p; while (!(p = g.next()).done) await cede(); return p.value; }
function* planta(track, footprints, esparso = false) {
  getZones(track); const r = rng(2024), out = [], L = track.length, sea = track.seaLevel, C = (n) => track.corners[n - 1], cabo = track.id === 'cabo', PG = track.paisagem, AV = PG.arvores, VIN = cabo ? VINHAS : [];
  const blocked = (x, z, m) => { for (const f of footprints) { const a = f.r ?? Math.hypot(f.w || f.width || 10, f.d || f.depth || 10) / 2; if ((f.x - x) ** 2 + (f.z - z) ** 2 < (a + m) ** 2) return true; } return isReserved(x, z, m, track); };
  const cell = new Map(), key = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
  const near = (x, z, d) => { const a = Math.floor(x / 8), b = Math.floor(z / 8), R = Math.ceil(d / 8); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const l = cell.get((a + i) * 4096 + b + j); if (l) for (const q of l) if ((q.x - x) ** 2 + (q.z - z) ** 2 < d * d) return true; } return false; };
  // vista aberta: tribuna natural para o mar entre a T2 e a T4 e enfiamento da reta da meta até ao farol
  const sA = C(2).sApex - 10, sB = C(4).sEnd + 25, open = (x, z) => { if (!cabo) return false; if (x > 640 && x < 1150 && Math.abs(z + 520) < 44 + (x - 640) * 0.1) return true; if (x < 560 || z < -420 || z > 330) return false; const p = track.project(x, z); return p.s > sA && p.s < sB && p.d > 0; };
  const P = {}; const add = (sp, x, z, s, { margin = 6, gap = 0, force = false, sink = 0.12 } = {}) => {
    const rd = track.roughDistance(x, z), y = track.groundHeight(x, z); if (y < sea + (sp === 'canas' ? -0.35 : 1.6)) return false;
    if (rd < 150 && blocked(x, z, margin)) return false; if (rd >= 150) for (const f of footprints) if ((f.x - x) ** 2 + (f.z - z) ** 2 < ((f.r || 12) + margin) ** 2) return false;
    const tall = sp !== 'arbusto' && sp !== 'giesta'; if (tall && open(x, z)) return false; if (gap && near(x, z, gap)) return false; if (!force) for (const f of VIN) if (inField(f, x, z, tall ? 5 : 2)) return false;
    const e = 4, sx = track.groundHeight(x + e, z) - y, sz = track.groundHeight(x, z + e) - y, st = Math.hypot(sx, sz) / e; if (st > 0.85) return false;
    const t = r(), hue = noise2(x / 60, z / 60) * 0.5 + 0.5, v = 0.78 + 0.42 * r(), tint = [v * (0.9 + 0.3 * hue * r()), v, v * (0.82 + 0.28 * t)];
    out.push({ sp: ID[sp], x, y: y - sink - st * 0.5, z, s, yaw: r() * Math.PI * 2, r: tint[0], g: tint[1], b: tint[2], p: r() }); if (tall) { const k = key(x, z); let l = cell.get(k); if (!l) cell.set(k, (l = [])); l.push({ x, z }); } return true;
  };
  const wall = (s, d) => track.at(d > 0 ? track.wallL : track.wallR, s), at = (s, d) => track.toWorld(s, d, P);
  // 1. corredores junto às retas: ritmo regular para dar velocidade
  const row = (s0, s1, side, step, gap, list, scale = 1, jit = 0.25) => { const n = Math.floor((((s1 - s0) % L) + L) % L / step); for (let i = 0; i <= n; i++) { const s = s0 + i * step + (r() - 0.5) * step * jit, d = side * (wall(s, side) + gap + (r() - 0.5) * 2.5), q = at(s, d); add(list[(r() * list.length) | 0], q.x, q.z, scale * (0.82 + 0.36 * r()), { margin: 6.5, gap: Math.min(4, step * 0.4) }); } };
  const manso = ['manso', 'manso', 'manso2'], bravo = ['bravo', 'bravo2', 'manso2'];
  if (cabo) {
  row(C(17).sEnd + 10, -260, 1, 12.5, 10, manso); row(C(17).sEnd + 40, -270, -1, 14, 11, manso); row(300, C(1).sStart - 70, 1, 13, 10, manso); row(300, C(1).sStart - 90, -1, 11, 10, ['cipreste'], 0.95, 0.05);
  row(C(14).sEnd + 45, C(15).sStart - 50, 1, 11, 9.5, manso); row(C(14).sEnd + 45, C(15).sStart - 40, -1, 11.5, 10, bravo); row(C(12).sEnd + 60, C(13).sStart - 225, -1, 12, 10, manso, 0.95); row(C(12).sEnd + 80, C(13).sStart - 225, 1, 9, 9, ['cipreste'], 0.9, 0.05);
  row(C(7).sEnd + 60, C(8).sStart - 40, 1, 10.5, 10, bravo); row(C(7).sEnd + 60, C(8).sStart - 60, -1, 11.5, 10, manso); row(C(9).sEnd + 50, C(10).sStart - 50, -1, 11, 9.5, ['sobreiro'], 0.9); row(C(9).sEnd + 50, C(10).sStart - 60, 1, 13, 10, ['oliveira', 'sobreiro']); row(C(15).sEnd + 50, C(16).sStart - 20, 1, 11, 10, bravo); row(C(16).sEnd + 30, C(17).sStart - 40, -1, 12, 11, manso);
  row(C(2).sEnd + 50, C(3).sStart - 20, -1, 12, 10, manso, 0.9); row(C(3).sEnd + 10, C(4).sStart, -1, 13, 11, manso, 0.95);
  } else if (AV.filas.length) track.straights.forEach((v, i) => { if (v.length < 130) return; for (const sd of [1, -1]) row(v.sStart + 40, v.sEnd - 45, sd, 11 + ((i * 3 + (sd > 0 ? 1 : 0)) % 4), 10, [AV.filas[(i + (sd > 0 ? 0 : 1)) % AV.filas.length]], 0.95, 0.2); });
  // 2. manchas por região, com orlas de arbustos
  const forest = (x, z) => fbm(x / 230 + 11, z / 230 - 4, 4) + 0.22 * noise2(x / 60, z / 60);
  for (let gx = -2280; gx < 1200; gx += 9) { yield; for (let gz = -1880; gz < 1990; gz += 9) {
    const x = gx + r() * 9, z = gz + r() * 9, D = track.roughDistance(x, z), keep = (D < 330 ? 1 : D < 420 ? 0.5 : 0.1) * (esparso && D > 220 ? 0.55 : 1); if (r() > keep) continue; if (D < 13) continue;
    const f = forest(x, z), west = smoothstep(-300, -1100, x), inside = x > -960 && x < 860 && z > -500 && z < 560 && D > 20, pinhal = smoothstep(260, 90, Math.hypot(x - 860, z - 250) - 60), north = smoothstep(-590, -680, z);
    const th = cabo ? 0.1 - 0.26 * pinhal - 0.12 * west - 0.16 * north * smoothstep(600, 200, x) + (inside ? 0.055 : 0) - 0.1 * smoothstep(300, 700, D) : 0.42 - 0.42 * AV.dens - 0.1 * AV.dens * smoothstep(300, 700, D), q = r();
    if (f > th) { const core = smoothstep(th, th + 0.18, f); if (q < 0.42 + 0.3 * core) { const bv = noise2(x / 170 + 5, z / 170) + west * 0.55 - pinhal * 0.5; const sp = !cabo ? AV.altas[Math.floor((noise2(x / 120 + 5, z / 120) * 0.5 + 0.5 + (r() - 0.5) * 0.5) * AV.altas.length)] || AV.altas[0] || 'arbusto' : bv > 0.12 ? (r() < 0.6 ? 'bravo' : 'bravo2') : (r() < 0.62 ? 'manso' : 'manso2'); add(sp, x, z, 0.68 + 0.52 * r(), { gap: sp[0] === 'm' ? 6.2 : 4.4, margin: 9 }); } else if (q < 0.92) add(r() < 0.88 ? 'arbusto' : 'giesta', x, z, 0.7 + 0.8 * r(), { margin: 7 }); }
    else if (f > th - 0.12) { if (q < 0.4) add(r() < 0.74 ? 'arbusto' : 'giesta', x, z, 0.55 + 0.85 * r(), { margin: 5 }); else if (q < 0.47) add(cabo ? 'sobreiro' : AV.raras[(r() * AV.raras.length) | 0], x, z, 0.65 + 0.5 * r(), { gap: 9, margin: 9 }); }
    else { const mont = noise2(x / 300 - 3, z / 300 + 8); if (mont > -0.12 && q < (cabo ? 0.1 : 0.02 + 0.08 * AV.dens)) add(cabo ? 'sobreiro' : AV.raras[(r() * AV.raras.length) | 0], x, z, 0.75 + 0.5 * r(), { gap: 14, margin: 9 }); else if (q > 0.93) add(r() < 0.5 ? 'arbusto' : 'giesta', x, z, 0.45 + 0.6 * r(), { margin: 4 }); }
  }
  }
  for (let gx = -2290; gx < 1150; gx += 19) for (let gz = -1890; gz < 1995; gz += 19) { // encostas afastadas: manchas inteiras
    const x = gx + r() * 15, z = gz + r() * 15, D = track.roughDistance(x, z); if (D < 330 || esparso && r() < 0.45) continue; const f = forest(x, z), west = cabo ? smoothstep(-300, -1100, x) : 0.5, th = cabo ? 0.02 - 0.16 * west - 0.1 * smoothstep(300, 700, D) : 0.34 - 0.42 * AV.dens; if (f < th || (f < th + 0.08 && r() < 0.5)) continue;
    add(noise2(x / 170 + 5, z / 170) + west * 0.5 > 0.05 ? 'bosque' : 'bosque2', x, z, 0.82 + 0.4 * r(), { gap: 12, margin: 14, sink: 0.6 }); }
  // 3. olival em quadrícula (interior oeste) e pomar junto à quinta
  if (cabo) for (const [cx, cz, w, h, a, st] of [[-640, 60, 300, 210, 0.42, 8.5], [-120, 585, 150, 110, 0.05, 8], [420, -160, 220, 150, -0.35, 8.5]]) for (let u = -w / 2; u < w / 2; u += st) for (let v = -h / 2; v < h / 2; v += st) { if (r() < 0.08) continue; const x = cx + u * Math.cos(a) + v * Math.sin(a) + r(), z = cz - u * Math.sin(a) + v * Math.cos(a) + r(); add('oliveira', x, z, 0.8 + 0.4 * r(), { gap: 6, margin: 8 }); }
  // 4. ciprestes a marcar a quinta e o moinho
  if (cabo) { for (let k = 0; k < 26; k++) add('cipreste', -355 - k * 0.6, 330 - k * 6.5, 0.8 + 0.3 * r(), { margin: 6, gap: 3 }); for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283; add('cipreste', -312 + Math.cos(a) * 36, 392 + Math.sin(a) * 36, 0.75 + 0.3 * r(), { margin: 5, gap: 4 }); } }
  // 5. canavial na margem do lago
  if (cabo) for (let k = 0, n = 0; k < 24000 && n < 420; k++) { const x = -1080 + r() * 520, z = -1020 + r() * 330, y = track.groundHeight(x, z); if (y > sea - 0.3 && y < sea + 0.9 && noise2(x / 34, z / 34) > -0.25 && add('canas', x, z, 0.75 + 0.5 * r(), { margin: 2, sink: 0.05 })) n++; }
  // 6. mato rasteiro junto às vedações
  for (let s = 0; s < L; s += 3.2) for (const side of [1, -1]) { if (noise2(s / 45, side * 9) < -0.05 || r() < (cabo ? 0.35 : 0.85 - 0.5 * Math.min(1, AV.dens + 0.25))) continue; const q = at(s, side * (wall(s, side) + 5.5 + 10 * r() * r())); add(r() < 0.78 ? 'arbusto' : 'giesta', q.x, q.z, 0.32 + 0.5 * r(), { margin: 3.2 }); }
  // vinhas: troços de 6 m
  const vines = []; for (const f of VIN) { const c = Math.cos(f.a), s = Math.sin(f.a); for (let u = -f.w / 2; u <= f.w / 2; u += 2.7) for (let v = -f.h / 2 + 3; v <= f.h / 2 - 3; v += 6) { const x = f.x + u * c + v * s, z = f.z - u * s + v * c; if (blocked(x, z, 7)) continue; const dx = s * 3, dz = c * 3, y0 = track.groundHeight(x - dx, z - dz), y1 = track.groundHeight(x + dx, z + dz); vines.push({ x, z, y: (y0 + y1) / 2, dir: Math.atan2(c, s), pitch: Math.atan2(y1 - y0, 6), v: 0.85 + 0.3 * r(), f }); } }
  return { trees: out, vines };
}
