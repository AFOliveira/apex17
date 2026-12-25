// Gera public/assets/models/f1_leve.bin: o LOD0 com menos triângulos onde não se nota (baixa e média). Correr outra vez se o f1.glb mudar:
//   nice -n 19 node src/car/simplifica.mjs
// Colapso de arestas com quádricas; só escolhe índices, os vértices (normal, oclusão, ossos) são os originais.
import { readFileSync, writeFileSync } from 'node:fs';
globalThis.self ??= globalThis;
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { funde } = await import('./model.js');
const raiz = new URL('../../public/assets/models/', import.meta.url), b = readFileSync(new URL('f1.glb', raiz));
const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); gltf.scene.updateMatrixWorld(true);

// Erro admitido em metros: cresce com a distância à câmara a bordo mais próxima (olhos do piloto, arco, bico)
const OLHOS = [[0, 0.72, 0.28], [0, 1.12, -0.42], [0, 0.42, 2.55]], MAX = { paint: 0.0014, tyre: 0.0013, rim: 0.002, helmet: 0.0015 }, FIXO = new Set(['dentro', 'blur', 'cabeca']);
const erroEm = (x, y, z, mat) => { if (mat === 'tyre' || mat === 'rim' || mat === 'disc') return MAX[mat] ?? 0.002; let d = 9; for (const o of OLHOS) d = Math.min(d, Math.hypot(x - o[0], y - o[1], z - o[2])); return Math.min(MAX[mat] ?? 0.0028, Math.max(0.0005, d * 0.0028)); };

function simplifica(acc, mat) {
  const { p, n, c, si, sw, ix, count } = acc, chave = new Map(), cls = new Int32Array(count), rep = [];
  for (let i = 0; i < count; i++) { const k = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]].map((v) => Math.round(v * 2e4)).join() + '|' + si[i * 4] + ',' + si[i * 4 + 1] + '|' + c[i * 4 + 1]; let q = chave.get(k); if (q === undefined) { q = rep.length; chave.set(k, q); rep.push(i); } cls[i] = q; }
  const N = rep.length, X = (k) => p[rep[k] * 3], Y = (k) => p[rep[k] * 3 + 1], Z = (k) => p[rep[k] * 3 + 2];
  const Q = new Float64Array(N * 11), F = [], de = Array.from({ length: N }, () => new Set()), viva = [], arestas = new Map();
  const plano = (k, a, b2, c2, d, w) => { const o = k * 11; Q[o] += w * a * a; Q[o + 1] += w * a * b2; Q[o + 2] += w * a * c2; Q[o + 3] += w * a * d; Q[o + 4] += w * b2 * b2; Q[o + 5] += w * b2 * c2; Q[o + 6] += w * b2 * d; Q[o + 7] += w * c2 * c2; Q[o + 8] += w * c2 * d; Q[o + 9] += w * d * d; Q[o + 10] += w; };
  const normal = (a, b2, c2) => { const ux = X(b2) - X(a), uy = Y(b2) - Y(a), uz = Z(b2) - Z(a), vx = X(c2) - X(a), vy = Y(c2) - Y(a), vz = Z(c2) - Z(a), nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); return l > 1e-14 ? [nx / l, ny / l, nz / l, l / 2] : null; };
  for (let t = 0; t < ix.length; t += 3) {
    const f = [ix[t], ix[t + 1], ix[t + 2]], [a, b2, c2] = f.map((i) => cls[i]); if (a === b2 || b2 === c2 || a === c2) continue; const m = normal(a, b2, c2); if (!m) continue;
    const id = F.length; F.push(f); viva.push(true); const d = -(m[0] * X(a) + m[1] * Y(a) + m[2] * Z(a)); for (const k of [a, b2, c2]) { plano(k, m[0], m[1], m[2], d, m[3]); de[k].add(id); }
    for (const [u, v] of [[a, b2], [b2, c2], [c2, a]]) { const k = u < v ? u * N + v : v * N + u, e = arestas.get(k); if (e) e.n++; else arestas.set(k, { u, v, n: 1, m }); }
  }
  // bordos abertos: plano perpendicular, para o contorno não encolher
  for (const e of arestas.values()) if (e.n === 1) { const ex = X(e.v) - X(e.u), ey = Y(e.v) - Y(e.u), ez = Z(e.v) - Z(e.u), l = Math.hypot(ex, ey, ez) || 1, m = e.m, a = (ey * m[2] - ez * m[1]) / l, b2 = (ez * m[0] - ex * m[2]) / l, c2 = (ex * m[1] - ey * m[0]) / l, d = -(a * X(e.u) + b2 * Y(e.u) + c2 * Z(e.u)); for (const k of [e.u, e.v]) plano(k, a, b2, c2, d, l * l * 2); }
  const ver = new Int32Array(N), morto = new Uint8Array(N), H = [];
  const sobe = (i) => { const x = H[i]; while (i) { const q = (i - 1) >> 1; if (H[q].e <= x.e) break; H[i] = H[q]; i = q; } H[i] = x; };
  const tira = () => { const r = H[0], x = H.pop(); if (H.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= H.length) break; if (k + 1 < H.length && H[k + 1].e < H[k].e) k++; if (H[k].e >= x.e) break; H[i] = H[k]; i = k; } H[i] = x; } return r; };
  const erro = (u, v) => { const a = u * 11, b2 = v * 11, x = X(v), y = Y(v), z = Z(v), q = (i) => Q[a + i] + Q[b2 + i], e = q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9); return Math.sqrt(Math.max(0, e) / Math.max(q(10), 1e-12)); };
  const viz = (u) => { const s = new Set(); for (const f of de[u]) for (const i of F[f]) if (cls[i] !== u) s.add(cls[i]); return s; };
  const dn = (i, j) => (n[i * 4] * n[j * 4] + n[i * 4 + 1] * n[j * 4 + 1] + n[i * 4 + 2] * n[j * 4 + 2]) / 1073676289;
  /** Vértice de v (mesma posição, várias normais) que melhor substitui o canto i. */
  const troca = (i, v, cand) => { let m = -1, best = -2; for (const j of cand) { const d = dn(i, j) - Math.abs(c[i * 4] - c[j * 4]) / 900; if (d > best) { best = d; m = j; } } return [m, best]; };
  const cantos = (v) => { const s = new Set(); for (const f of de[v]) for (const i of F[f]) if (cls[i] === v) s.add(i); return s; };
  const avalia = (u) => { let me = null; const lim = erroEm(X(u), Y(u), Z(u), mat); for (const v of viz(u)) { const l = Math.hypot(X(u) - X(v), Y(u) - Y(v), Z(u) - Z(v)), g = erro(u, v), e = g + l * 0.004; if (g < lim && (!me || e < me.e)) { if (serve(u, v)) me = { u, v, e, r: 0 }; } } if (me) { me.r = ver[u]; H.push(me); sobe(H.length - 1); } };
  function serve(u, v) {
    const cv = cantos(v), vu = viz(u), vv = viz(v); let comuns = 0, faces = 0; for (const k of vu) if (vv.has(k)) comuns++;
    for (const f of de[u]) { const t = F[f], k = t.map((i) => cls[i]); if (k.includes(v)) { faces++; continue; }
      const a = normal(...k), b2 = normal(...k.map((q) => (q === u ? v : q))); if (!a || !b2 || a[0] * b2[0] + a[1] * b2[1] + a[2] * b2[2] < 0.86) return false;
      const i = t[k.indexOf(u)], [, d] = troca(i, v, cv); if (d < (mat === 'paint' ? 0.95 : 0.82)) return false; }
    return comuns <= faces; // mantém a topologia
  }
  for (let u = 0; u < N; u++) if (de[u].size) avalia(u);
  while (H.length) {
    const { u, v, r } = tira(); if (morto[u] || r !== ver[u]) continue; if (morto[v] || !serve(u, v)) { ver[u]++; avalia(u); continue; }
    const cv = cantos(v); for (const f of [...de[u]]) { const t = F[f]; if (t.some((i) => cls[i] === v)) { viva[f] = false; for (const i of t) de[cls[i]].delete(f); } else { const q = t.findIndex((i) => cls[i] === u); t[q] = troca(t[q], v, cv)[0]; de[v].add(f); } }
    for (let i = 0; i < 11; i++) Q[v * 11 + i] += Q[u * 11 + i]; morto[u] = 1; de[u].clear(); ver[v]++; avalia(v); for (const k of viz(v)) { ver[k]++; avalia(k); }
  }
  return F.filter((f, i) => viva[i]).flat();
}

/** Ordem amiga da cache de vértices (Tipsify). */
function ordena(ix, nv, K = 16) {
  const T = ix.length / 3, vivos = new Int32Array(nv), adj = Array.from({ length: nv }, () => []); for (let i = 0; i < ix.length; i++) { vivos[ix[i]]++; adj[ix[i]].push((i / 3) | 0); }
  const tempo = new Int32Array(nv), feito = new Uint8Array(T), pilha = [], out = []; let s = K + 1, cur = 0, f = ix[0];
  while (f >= 0) { const cand = []; for (const t of adj[f]) if (!feito[t]) { for (let k = 0; k < 3; k++) { const v = ix[t * 3 + k]; out.push(v); pilha.push(v); cand.push(v); vivos[v]--; if (s - tempo[v] > K) tempo[v] = s++; } feito[t] = 1; }
    let m = -1, best = -1; for (const v of cand) if (vivos[v] > 0) { const p = s - tempo[v] + 2 * vivos[v] <= K ? s - tempo[v] : 0; if (p > best) { best = p; m = v; } }
    if (m < 0) { while (pilha.length) { const v = pilha.pop(); if (vivos[v] > 0) { m = v; break; } } while (m < 0 && cur < nv) { if (vivos[cur] > 0) m = cur; else cur++; } } f = m; }
  return out;
}
const acmr = (ix, K = 16) => { const q = []; let f = 0; for (const v of ix) if (!q.includes(v)) { f++; q.push(v); if (q.length > K) q.shift(); } return f / (ix.length / 3); };

const grupos = funde(gltf.scene, 0, true, null, (o, nome) => nome === 'ground'), cab = [grupos.length], partes = []; let A = 0, B = 0;
for (const g of grupos) {
  const antes = g.acc.ix.length / 3, s = FIXO.has(g.tag) ? g.acc.ix : simplifica(g.acc, g.material), o = ordena(s, g.acc.count); A += antes; B += o.length / 3; cab.push(g.acc.count, o.length); partes.push(Buffer.from(new Uint16Array(o).buffer));
  console.log(`${g.material}|${g.tag}`.padEnd(18), String(antes).padStart(6), '->', String(o.length / 3).padStart(6), ` cache ${acmr(g.acc.ix).toFixed(2)} -> ${acmr(o).toFixed(2)}  vértices ${g.acc.count} -> ${new Set(o).size}`);
}
writeFileSync(new URL('f1_leve.bin', raiz), Buffer.concat([Buffer.from(new Uint32Array(cab).buffer), ...partes])); console.log('total', A, '->', B);
