// Cenário de cada circuito: onde ficam bancadas, ecrãs, vãos, torres, filas de árvores, marcos e casas.
// No Circuito do Cabo as posições foram escolhidas à mão; nos outros saem do traçado, só em sítios onde não passa outro troço, nem boxes, nem água.
const feitos = new WeakMap(), acaso = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export function cenario(track) { let c = feitos.get(track); if (!c) feitos.set(track, (c = track.id === 'cabo' ? cabo(track) : automatico(track))); return c; }

function cabo(track) {
  const C = (n) => track.corners[n - 1], volta = (n, a, b) => [C(n).sApex - a, C(n).sApex + b];
  return {
    livre: () => true,
    bancadas: [
      ['bancada-t1', ...volta(1, 34, 40), 1, 5, 22, { rows: 16 }], ['bancada-t2', ...volta(2, 30, 34), -1, 5, 20, { rows: 14 }], ['bancada-t7', ...volta(7, 34, 34), 1, 5, 20, { rows: 14 }], ['bancada-t10', ...volta(10, 30, 32), 1, 5, 20, { rows: 14 }],
      ['bancada-t13a', C(13).sApex - 210, C(13).sApex - 70, 1, 5, 24, { rows: 18, covered: true, reta: true }], ['bancada-t13b', ...volta(13, 26, 26), 1, 5, 22, { rows: 16 }], ['bancada-t17', C(17).sApex - 40, C(17).sApex + 60, 1, 6, 22, { rows: 16 }],
    ],
    ecras: [['ecra-t2', C(2).sEnd + 30, C(2).sEnd + 46, -1], ['ecra-t13', C(13).sEnd + 18, C(13).sEnd + 34, 1]],
    vaos: [['ponte-pedonal', 'footbridge', C(9).sEnd + 150], ['arco-1', 'sponsor-arch', C(12).sEnd + 190], ['arco-2', 'sponsor-arch', C(14).sEnd + 200], ['arco-3', 'sponsor-arch', C(7).sEnd + 210]],
    farol: { x: 905, z: -548 }, // no enfiamento da reta da meta, junto ao mar
    moinho: { x: -945, z: 424, r: 19 }, quinta: { x: -312, z: 392, r: 27, yaw: 1.35 }, casas: null, // casas: lista fixa em footprints.js
    duasPlacas: [1, 13], murosDentro: [1, 8, 10, 13], muroLongo: [[4120, 4300]], muroMeta: 742, taludes: [3, 5, 9, 12, 15, 16],
    postos: [[420, -1], [620, -1], [-330, -1], [-420, 1], [4020, 1], [2500, 1], [4860, -1], [5010, 1]],
    torres: [[720, -1], [1180, 1], [1660, 1], [2080, -1], [2700, 1], [3020, 1], [3330, -1], [3850, -1], [4290, -1], [4690, 1], [5230, -1], [5700, 1], [6000, -1], [300, -1]],
    mastros: [[-232, 1, 34], [-106, 1, 42.5], [4, 1, 42.5], [112, 1, 42.5], [232, 1, 30], [845, 1, 14], [700, 1, 9], [4120, 1, 14], [4310, 1, 10], [4480, 1, 12]],
  };
}

function automatico(t) {
  const L = t.length, P = t.paisagem, mar = t.seaLevel, q = {}, p = {}, r = acaso(t.id.length * 7919 + Math.round(L)), W = (s, sd) => t.at(sd > 0 ? t.wallL : t.wallR, s), perto = (a, b) => Math.abs(t.deltaS(a, b));
  const h = t.headingAt(0), fx = Math.sin(h), fz = Math.cos(h), meta = (x, z) => { const a = x - t.px[0], b = z - t.pz[0]; return [a * fx + b * fz, a * fz - b * fx]; };
  /** O sítio está livre? s = metro a que pertence (o muro desse troço não conta); folga até aos outros muros. */
  const livre = (x, z, folga = 4, s = null, naMeta = false) => {
    if (t.groundHeight(x, z) < mar + 1.3) return false; const [a, d] = meta(x, z); if (Math.abs(a) < 320 && d < 0 && d > -96) return false; if (!naMeta && Math.abs(a) < 245 && d > 0 && d < 72) return false;
    if (t.roughDistance(x, z) > 60 + folga) return true; t.project(x, z, -1, q); const w = W(q.s, Math.sign(q.d) || 1); return s !== null && perto(q.s, s) < 45 ? Math.abs(q.d) > w - 0.5 : Math.abs(q.d) > w + folga;
  };
  const faixa = (s0, s1, sd, o0, o1, folga = 5) => { let w = 0; for (let s = s0; s <= s1; s += 4) w = Math.max(w, W(s, sd)); for (let s = s0 - 4; s <= s1 + 4; s += 8) for (const o of [o0, (o0 + o1) / 2, o1 + 1]) { t.toWorld(s, sd * (w + o), p); if (!livre(p.x, p.z, folga, s)) return false; } return true; };
  const usados = [], longe = (s0, s1, sd, m) => { const pts = []; for (let s = s0; s <= s1; s += 14) { t.toWorld(s, sd * (W(s, sd) + 15), p); pts.push([p.x, p.z]); } for (const [x, z] of pts) for (const u of usados) if ((u[0] - x) ** 2 + (u[1] - z) ** 2 < m * m) return false; usados.push(...pts); return true; };
  const C = t.corners, N = C.length, antes = (c) => t.straights[(c.index + N - 1) % N].length, travagem = C.slice(1).reduce((a, c) => (antes(c) > antes(a) ? c : a), C[1]);
  // bancadas: no exterior das curvas lentas com reta comprida antes; a primeira curva e a travagem mais longa têm prioridade
  const bancadas = [], nota = (c) => Math.min(12, antes(c) / 80) + Math.min(7, 130 / c.radius) + (c.index === 0 ? 30 : c === travagem ? 20 : c.index === N - 1 ? 4 : 0);
  if (antes(travagem) > 330) { const c = travagem, sd = -c.dir, a = c.sStart - 170, b = c.sStart - 40; if (faixa(a, b, sd, 5, 29) && longe(a, b, sd, 34)) bancadas.push([`bancada-t${c.number}a`, a, b, sd, 5, 24, { rows: 18, covered: true, reta: true }]); }
  for (const c of [...C].sort((a, b) => nota(b) - nota(a))) {
    if (bancadas.length >= 7) break; const sd = -c.dir, m = Math.max(22, Math.min(38, c.radius * 0.9)); let ok = false;
    for (const [a, b] of [[c.sApex - m, c.sApex + m], [c.sStart - 90, c.sStart - 20], [c.sEnd + 20, c.sEnd + 90]]) { for (const [fundo, rows] of [[20, 14], [14, 9]]) if (faixa(a, b, sd, 5, 5 + fundo) && longe(a, b, sd, 34)) { bancadas.push([`bancada-t${c.number}`, a, b, sd, 5, fundo, { rows }]); ok = true; break; } if (ok) break; }
  }
  const comBancada = new Set(bancadas.map((b) => parseInt(b[0].slice(9), 10)));
  const ecras = []; for (const c of C) { if (ecras.length >= 2) break; if (!comBancada.has(c.number)) continue; const a = c.sEnd + 24, sd = -c.dir; if (faixa(a, a + 16, sd, 4, 12) && longe(a, a + 16, sd, 26)) ecras.push([`ecra-t${c.number}`, a, a + 16, sd]); }
  // ponte pedonal e arcos: nas retas mais compridas, sem contar a da meta
  const vaos = [], naReta = t.straights.filter((v) => v.after !== N && v.length > 170).sort((a, b) => b.length - a.length);
  for (const v of naReta) { if (vaos.length >= 4) break; const s = t.wrap(v.sStart + Math.min(200, v.length * 0.5)); if (perto(s, 0) < 480 || vaos.some((o) => perto(o[2], s) < 330) || !faixa(s - 3, s + 3, 1, 1, 5, 1.5) || !faixa(s - 3, s + 3, -1, 1, 5, 1.5)) continue; const k = vaos.length; vaos.push(k === 1 ? ['ponte-pedonal', 'footbridge', s] : [`arco-${k ? k : 1}`, 'sponsor-arch', s]); }
  // torres de câmara, postos e mastros
  const torres = [], postos = [[-330, -1], [-420, 1]], mastros = [[-232, 1, 34], [-106, 1, 42.5], [4, 1, 42.5], [112, 1, 42.5], [232, 1, 30]].filter(([s, sd, o]) => { t.toWorld(s, sd * (W(s, sd) + o), p); return livre(p.x, p.z, 4, null, true); });
  for (let s = 420, k = 0; s < L - 460; s += 430, k++) for (const sd of k % 2 ? [1, -1] : [-1, 1]) if (faixa(s - 2, s + 2, sd, 2, 6, 2)) { torres.push([s, sd]); break; }
  for (const v of t.straights) if (v.length > 480 && v.after !== N) for (const sd of [1, -1]) { const s = v.sStart + v.length / 2; if (faixa(s - 2, s + 2, sd, 1, 5, 2)) { postos.push([s, sd]); break; } }
  for (const b of bancadas) { if (mastros.length >= 10) break; const s = b[1] - 12; if (faixa(s, s, b[3], 9, 13, 3)) mastros.push([s, b[3], 11]); }
  // marcos: procura ao acaso (sempre igual) um sítio perto da pista, plano e livre
  const plano = (x, z, m) => { let a = 1e9, b = -1e9; for (const [i, j] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) { const y = t.groundHeight(x + i, z + j); a = Math.min(a, y); b = Math.max(b, y); } return a > mar + 2.5 ? b - a : 1e9; };
  const marcos = [], cabe = (x, z, m) => x > -2150 && x < 1960 && z > -1750 && z < 1860 && t.roughDistance(x, z) > m + 20 && livre(x, z, m + 3) && marcos.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + m + 8) ** 2) && usados.every((u) => (u[0] - x) ** 2 + (u[1] - z) ** 2 > (m + 26) ** 2);
  const sitio = (m, d0, d1, inclina) => { let b = null, nb = 1e9; for (let k = 0; k < 260; k++) { const s = r() * L, sd = r() < 0.5 ? 1 : -1; t.toWorld(s, sd * (d0 + (d1 - d0) * r()), p); const x = p.x, z = p.z; if (!cabe(x, z, m)) continue; const e = plano(x, z, m); if (e > inclina) continue; const n = e + t.roughDistance(x, z) * 0.02; if (n < nb) { nb = n; b = { x: Math.round(x), z: Math.round(z), r: m, yaw: +(r() * 6.28).toFixed(2) }; } } if (b) marcos.push(b); return b; };
  let farol = null; if (P.farol && P.mar) { let nb = 1e9; const ux = Math.cos(P.mar.ang), uz = Math.sin(P.mar.ang); for (let i = 0; i < t.n; i += 40) for (let e = 60; e < 700; e += 10) { const x = t.px[i] + ux * e, z = t.pz[i] + uz * e; if (t.groundHeight(x + ux * 34, z + uz * 34) > mar + 0.5) continue; if (cabe(x, z, 22) && plano(x, z, 9) < 7) { const [a, d] = meta(x, z), n = Math.abs(Math.atan2(d, a)) * 260 + Math.abs(Math.hypot(a, d) - 750) * 0.3 + e * 0.4; if (n < nb) { nb = n; farol = { x: Math.round(x), z: Math.round(z), r: 26 }; } } break; } if (farol) marcos.push(farol); }
  const moinho = P.moinho ? sitio(19, 60, 190, 6) : null, quinta = P.quinta ? sitio(27, 65, 230, 7) : null, casas = [];
  for (let g = 0; casas.length < (P.casas || 0) && g < 40; g++) { // aldeias de até 7 casas
    const c = sitio(12, 60, 340, 9); if (!c) break; const rumo = r() * 6.28; casas.push({ x: c.x, z: c.z, yaw: rumo, type: casas.length % 3, grupo: g });
    for (let k = 0, n = 1; k < 40 && n < 7 && casas.length < P.casas; k++) { const a = r() * 6.28, d = 18 + r() * 34, x = Math.round(c.x + Math.cos(a) * d), z = Math.round(c.z + Math.sin(a) * d); if (!cabe(x, z, 9) || plano(x, z, 7) > 6.5) continue; marcos.push({ x, z, r: 9 }); casas.push({ x, z, yaw: rumo + (r() - 0.5) * 0.9, type: Math.floor(r() * 3), grupo: g }); n++; }
  }
  return { livre, bancadas, ecras, vaos, farol, moinho, quinta, casas, duasPlacas: [1, travagem.number], murosDentro: C.filter((c) => c.radius < 32).map((c) => c.number), muroLongo: [], muroMeta: Math.min(742, C[0].sStart), taludes: C.filter((c) => !comBancada.has(c.number) && c.spec.run !== 'asphalt').map((c) => c.number).slice(0, 6), postos, torres, mastros };
}
