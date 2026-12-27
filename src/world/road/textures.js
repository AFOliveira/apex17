// Texturas do módulo estrada: matrizes de texturas PBR (CC0), ruído, mapa de desgaste da pista e cobertura do terreno.
import * as THREE from 'three';
import { url } from '../../core/assets.js';
import { fbm, noise2, smoothstep } from '../../core/track.js';
import { rng, clamp } from './util.js';
import { aosPoucos, respira } from '../../core/cede.js';
import { Nitidez } from './nitidez.js';
import { eMovel } from '../../render/nivel.js';

const DIR = 'assets/textures/road/';

import { imagemLeve } from '../../core/assets.js';
async function pixels(name, size) { // JPG -> RGBA (bytes), sem gestão de cor
  const b = await imagemLeve(DIR + name + '.jpg') || await original(name);
  const c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, size, size); b.close?.();
  return g.getImageData(0, 0, size, size).data;
}
async function original(name) {
  const r = await fetch(url(DIR + name + '.jpg')); if (!r.ok) throw new Error('textura em falta: ' + name);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
}
function finish(t, { srgb = false, aniso = 8, mips = true } = {}) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
/** layers: [nomeRGBA0, ...]; cada camada = (imagem principal, imagem secundária, função que mistura os bytes) */
async function array(layers, size, opt) {
  const px = size * size, data = new Uint8Array(px * 4 * layers.length);
  await Promise.all(layers.map(async ([a, b, mix], k) => {
    const [A, B] = await Promise.all([pixels(a, size), b ? pixels(b, size) : null]); await respira(); const o = data.subarray(k * px * 4, (k + 1) * px * 4); mix(A, B, o);
  }));
  const t = new THREE.DataArrayTexture(data, size, size, layers.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; return finish(t, opt);
}
const rgbPlusR = (A, B, o) => { for (let i = 0; i < o.length; i += 4) { o[i] = A[i]; o[i + 1] = A[i + 1]; o[i + 2] = A[i + 2]; o[i + 3] = B ? B[i] : 255; } };
const asf = (A, B, o) => { for (let i = 0; i < o.length; i += 4) { o[i] = A[i]; o[i + 1] = A[i + 1]; o[i + 2] = B[i]; o[i + 3] = B[i + 1]; } };

// Ordem das camadas (tem de bater certo com glsl.js)
export const SOLO = ['relva', 'relva_brava', 'gravilha', 'terra', 'areia', 'rocha', 'encosta', 'betao'];
export const SOLO_N = ['relva', 'relva_brava', 'gravilha', 'rocha', 'betao'];

export async function loadTextures(quality) {
  const mv = eMovel(quality), big = mv ? 512 : quality === 'baixa' ? 1024 : 2048, small = mv || quality === 'baixa' ? 512 : 1024, an = mv || quality === 'baixa' ? 4 : quality === 'media' ? 8 : 16, nMacro = mv ? 512 : 1024;
  const [asfalto, solo, soloN, macro] = await Promise.all([
    array(['asfalto_a', 'asfalto_b'].map((n) => [n + '_d', n + '_n', asf]), big, { aniso: an }),
    array(SOLO.map((n) => [n + '_c', n + '_h', rgbPlusR]), small, { srgb: true, aniso: Math.min(an, 8) }),
    array(SOLO_N.map((n) => [n + '_n', n + '_h', rgbPlusR]), mv ? 256 : small, { aniso: mv ? 2 : Math.min(an, 8) }),
    (async () => { const d = await pixels('asfalto_macro_d', nMacro), t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), nMacro, nMacro); return finish(t, { aniso: an }); })(),
  ]);
  const nitidez = new Nitidez(), D = (n) => DIR + n + '.jpg'; // o que falta de nitidez vem depois, por trás
  if (!mv) { ['asfalto_a', 'asfalto_b'].forEach((n, k) => nitidez.junta(asfalto, k, big, D(n + '_d'), D(n + '_n'), 'asf')); SOLO.forEach((n, k) => nitidez.junta(solo, k, small, D(n + '_c'), D(n + '_h'), 'cor')); SOLO_N.forEach((n, k) => nitidez.junta(soloN, k, small, D(n + '_n'), D(n + '_h'), 'cor')); nitidez.busca(); }
  const ruido = noiseTexture(), pavimento = quality === 'alta' ? null : await aosPoucos(pavementTexture(ruido.image.data, macro.image.data, an, nMacro, ...(mv ? [1024, 256] : [])));
  return { asfalto, solo, soloN, macro, ruido, pavimento, nitidez, dispose() { nitidez.dispose(); for (const k of ['asfalto', 'solo', 'soloN', 'macro', 'ruido', 'pavimento']) this[k]?.dispose(); } };
}

/** Ruídos do asfalto já combinados, 100 m x 18 m: R tom (x2), G ruído de 6 m, B estrias ao longo da pista, A ruído de 50 m. Substitui seis leituras por píxel. */
function* pavementTexture(ruido, macro, aniso, nMacro, W = 2048, H = 512) {
  const plano = function* (src, n, c, px, ox, py, oy) { yield; // amostra bilinear periódica de um canal: (x / px + ox, d / py + oy)
    const o = new Float32Array(W * H), X0 = new Int32Array(W), X1 = new Int32Array(W), FX = new Float32Array(W);
    for (let i = 0; i < W; i++) { const u = (((i + 0.5) / W) * 100 / px + ox) * n - 0.5, a = Math.floor(u); X0[i] = (((a % n) + n) % n) * 4 + c; X1[i] = ((((a + 1) % n) + n) % n) * 4 + c; FX[i] = u - a; }
    for (let j = 0; j < H; j++) { const v = ((((j + 0.5) / H) * 18 - 9) / py + oy) * n - 0.5, b = Math.floor(v), fv = v - b, r0 = (((b % n) + n) % n) * n * 4, r1 = ((((b + 1) % n) + n) % n) * n * 4;
      for (let i = 0; i < W; i++) { const p = src[r0 + X0[i]], q = src[r1 + X0[i]], a = p + (src[r0 + X1[i]] - p) * FX[i], e = q + (src[r1 + X1[i]] - q) * FX[i]; o[j * W + i] = (a + (e - a) * fv) / 255; } }
    return o;
  };
  const nzr = yield* plano(ruido, 256, 0, 50, 0, 50, 0), nzg = yield* plano(ruido, 256, 1, 50, 0, 50, 0), nfr = yield* plano(ruido, 256, 0, 6.25, 0.31, 6.25, 0.31), nfg = yield* plano(ruido, 256, 1, 6.25, 0.31, 6.25, 0.31), es = yield* plano(ruido, 256, 1, 100, 0, 4.7, 0.3), es2 = yield* plano(ruido, 256, 0, 25, 0, 1.1, 0), mc = yield* plano(macro, nMacro, 0, 25, 0, 25, 0);
  const out = new Uint8Array(W * H * 4); for (let k = 0; k < W * H; k++) { if (k % 131072 === 0) yield; const t = (0.92 + 0.16 * nzr[k]) * (0.96 + 0.08 * nfg[k]) * (0.86 + 0.28 * es[k]) * (0.92 + 0.16 * es2[k]) * (1 + 0.3 * (mc[k] * 2 - 1)); out[k * 4] = 255 * clamp(t * 0.5, 0, 1); out[k * 4 + 1] = 255 * nfr[k]; out[k * 4 + 2] = 255 * es2[k]; out[k * 4 + 3] = 255 * nzg[k]; }
  return finish(new THREE.DataTexture(out, W, H), { aniso });
}

/** Ruído periódico 256²: R fbm largo, G fbm médio (outra semente), B cristas, A grão fino. */
function noiseTexture(n = 256) {
  const out = new Uint8Array(n * n * 4), R = rng(1717);
  const layer = (freq) => { const g = new Float32Array(freq * freq); for (let i = 0; i < g.length; i++) g[i] = R(); return (x, y) => { const u = x * freq, v = y * freq, a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, s = fu * fu * (3 - 2 * fu), t = fv * fv * (3 - 2 * fv), a1 = (a + 1) % freq, b1 = (b + 1) % freq; return (g[b * freq + a] * (1 - s) + g[b * freq + a1] * s) * (1 - t) + (g[b1 * freq + a] * (1 - s) + g[b1 * freq + a1] * s) * t; }; };
  const F = (f0, o) => { const l = []; for (let i = 0; i < o; i++) l.push(layer(f0 << i)); return (x, y) => { let s = 0, a = 0.5, w = 0; for (const f of l) { s += f(x, y) * a; w += a; a *= 0.55; } return s / w; }; };
  const r = F(4, 6), g = F(6, 5), b1 = F(5, 5), a = layer(128), ch = [new Float32Array(n * n), new Float32Array(n * n), new Float32Array(n * n), new Float32Array(n * n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, k = y * n + x; ch[0][k] = r(u, v); ch[1][k] = g(u, v); ch[2][k] = 1 - Math.abs(b1(u, v) * 2 - 1); ch[3][k] = a(u, v); }
  for (let c = 0; c < 4; c++) { const s = Float32Array.from(ch[c]).sort(), lo = s[(s.length * 0.01) | 0], hi = s[(s.length * 0.99) | 0]; for (let k = 0; k < n * n; k++) out[k * 4 + c] = 255 * clamp((ch[c][k] - lo) / (hi - lo), 0, 1); }
  return finish(new THREE.DataTexture(out, n, n), { aniso: 8 });
}

/** Perfil de velocidade aproximado -> intensidade de travagem e de aceleração por amostra (0..1). */
export function speedProfile(track) {
  const N = track.n, v = new Float32Array(N), brake = new Float32Array(N), exit = new Float32Array(N);
  for (let i = 0; i < N; i++) v[i] = Math.min(92, Math.sqrt(26 / Math.max(1e-4, Math.abs(track.raceK[i])) * (1 + Math.min(1.2, 0.004 / Math.max(1e-4, Math.abs(track.raceK[i])) ** 0.5))));
  const vf = Float32Array.from(v), vb = Float32Array.from(v);
  for (let p = 0; p < 2; p++) for (let i = N - 1; i >= 0; i--) { const n = vb[(i + 1) % N]; vb[i] = Math.min(vb[i], Math.sqrt(n * n + 2 * 38 * track.ds)); }
  for (let p = 0; p < 2; p++) for (let i = 0; i < N; i++) { const n = vf[(i + N - 1) % N], a = 17 * (1 - (n / 96) ** 2) + 1.5; vf[i] = Math.min(vf[i], vb[i], Math.sqrt(n * n + 2 * a * track.ds)); }
  for (let i = 0; i < N; i++) { const n = vf[(i + 4) % N], c = vf[i], acc = (n * n - c * c) / (8 * track.ds); brake[i] = clamp(-acc / 30, 0, 1); exit[i] = clamp(acc / 14, 0, 1) * clamp((75 - c) / 45, 0, 1); }
  const sm = (a, w) => { const o = new Float32Array(N); let s = 0; for (let j = -w; j <= w; j++) s += a[(j + N) % N]; for (let i = 0; i < N; i++) { o[i] = s / (2 * w + 1); s += a[(i + w + 1) % N] - a[(i - w + N) % N]; } return o; };
  return { v: vf, brake: sm(brake, 14), exit: sm(exit, 12) };
}

export const WEAR = { w: 8192, h: 512, half: 9 }; // x = s/L, y = (d + 9)/18
/** Mapa de desgaste: R = borracha (linha ideal, travagens, marcas), G = tom do asfalto (0.5 = neutro). */
export function* wearTexture(track, gridSlots, quality) {
  const mv = eMovel(quality), W = mv || quality === 'baixa' ? 4096 : WEAR.w, H = mv ? 128 : quality === 'baixa' ? 256 : WEAR.h, hd = WEAR.half, R = rng(4242), L = track.length, N = track.n;
  const rub = new Float32Array(W * H), tone = new Float32Array(W * H).fill(0.5), { brake, exit } = speedProfile(track), py = (2 * hd) / H, px = L / W;
  // borracha contínua: dois trilhos largos + banda, com estrias finas muito compridas
  const KN = 96, streak = new Float32Array(KN * H); for (let i = 0; i < streak.length; i++) streak[i] = R();
  for (let k = 0; k < KN; k++) for (let p = 0; p < 2; p++) { let a = streak[k * H]; for (let y = 0; y < H; y++) { const t = streak[k * H + y]; a += (t - a) * 0.5; streak[k * H + y] = a; } }
  for (let x = 0; x < W; x++) {
    if (x % 128 === 0) yield; const s = (x + 0.5) * px, i = Math.min(N - 1, Math.floor(s / track.ds)), rd = track.at(track.raceD, s), hw = track.at(track.halfWidth, s), k = Math.min(1, Math.abs(track.raceK[i]) * 60);
    const amp = 0.62 + 0.62 * brake[i] + 0.4 * exit[i] + 0.3 * k, wide = 1.35 + 0.35 * (1 - k) + 0.25 * noise2(s / 160, 4.4), sh = rd + 0.35 * noise2(s / 210, 9.1);
    const kf = (x / W) * KN, k0 = Math.floor(kf), kt = kf - k0, a0 = k0 * H, a1 = ((k0 + 1) % KN) * H, fade = 0.86 + 0.3 * noise2(s / 75, 1.7);
    for (let y = 0; y < H; y++) {
      const d = (y + 0.5) * py - hd; if (Math.abs(d) > hw + 0.3) continue;
      const q = d - sh, st = streak[a0 + y] * (1 - kt) + streak[a1 + y] * kt, t1 = Math.exp(-((q - 0.8) ** 2) / 0.32), t2 = Math.exp(-((q + 0.8) ** 2) / 0.32), b = Math.exp(-(q * q) / (2 * wide * wide));
      rub[y * W + x] = amp * fade * (0.42 * (t1 + t2) + 0.62 * b) * (0.62 + 0.76 * st);
    }
  }
  const stroke = (s0, len, dAt, w, a, tail = 0.35) => { // risco longitudinal com bordos suaves e textura
    const x0 = Math.floor(s0 / px), n = Math.max(2, Math.round(len / px)); const ph = R() * 99;
    for (let q = 0; q < n; q++) { const t = q / (n - 1), x = (((x0 + q) % W) + W) % W, c = dAt(t), f = a * smoothstep(0, 0.06, t) * (1 - smoothstep(1 - tail, 1, t)) * (0.72 + 0.42 * noise2(q * 0.33, ph));
      const y0 = Math.max(0, Math.floor((c - w + hd) / py)), y1 = Math.min(H - 1, Math.ceil((c + w + hd) / py));
      for (let y = y0; y <= y1; y++) { const e = Math.abs((y + 0.5) * py - hd - c) / (w * 0.5), v = f * (1 - smoothstep(0.72, 1.15, e)) * (0.7 + 0.3 * smoothstep(0, 0.9, e)); const k = y * W + x; rub[k] = rub[k] + v * (1.15 - Math.min(1, rub[k])); } }
  };
  for (const c of track.corners) { yield; // travagens antigas antes de cada curva (mais nas lentas) e escorregadelas à saída
    const nB = Math.round(clamp(150 / c.radius, 1, 6) * 4.5), bi = c.iStart;
    for (let q = 0; q < nB; q++) {
      const len = 14 + R() * R() * 62, s0 = track.wrap(bi * track.ds - 95 * R() - len * 0.55), base = track.at(track.raceD, s0) + (R() + R() - 1) * 3.4, end = track.at(track.raceD, s0 + len) - track.at(track.raceD, s0), dr = (R() - 0.5) * 0.9, a = 0.4 + 0.55 * R(), one = R() < 0.35, w = 0.24 + 0.12 * R();
      for (const o of one ? [R() < 0.5 ? -0.82 : 0.82] : [-0.82, 0.82]) stroke(s0, len, (t) => base + o + end * t * 0.8 + dr * t * t, w, a * (0.7 + 0.5 * R()));
    }
    const nX = c.radius < 110 ? 3 : 1;
    for (let q = 0; q < nX; q++) { const len = 12 + R() * 26, s0 = track.wrap(c.sApex + c.lengthM * (0.15 + 0.35 * R())), out = -c.dir * (0.4 + 1.1 * R()), base = track.at(track.raceD, s0) + (R() - 0.5) * 1.4; for (const o of [-0.8, 0.8]) stroke(s0, len, (t) => base + o + out * t * t, 0.3, 0.22 + 0.3 * R(), 0.6); }
  }
  for (const g of gridSlots) for (let r = 0; r < 3; r++) for (const o of [-0.8, 0.8]) { const j = (R() - 0.5) * 0.22; stroke(track.wrap(g.s - 2.1 + r * 0.6), 9 + R() * 16, (t) => g.d + o + j + (R() - 0.5) * 0.02 - Math.sign(g.d) * 0.5 * t * t, 0.38, 0.3 + 0.25 * R(), 0.8); }
  // tom: faixas da pavimentadora, zonas repavimentadas e remendos
  const lanes = 4, sect = 26, st = new Float32Array(sect * lanes); for (let i = 0; i < st.length; i++) st[i] = (R() - 0.5) * 0.13; const big = new Float32Array(sect); for (let i = 0; i < sect; i++) big[i] = R() < 0.3 ? -0.09 - 0.05 * R() : (R() - 0.5) * 0.05;
  const cut = []; for (let i = 0; i < sect; i++) cut.push(((i + 0.15 + 0.7 * R()) / sect) * L);
  for (let x = 0; x < W; x++) { if (x % 256 === 0) yield; const s = (x + 0.5) * px, hw = track.at(track.halfWidth, s); let a = 0; while (a < sect && cut[a] < s) a++; a %= sect; const m = 0.035 * noise2(s / 38, 2.2) + 0.03 * noise2(s / 9, 6.1);
    for (let y = 0; y < H; y++) { const d = (y + 0.5) * py - hd, l = clamp(Math.floor(((d + hw) / (2 * hw)) * lanes), 0, lanes - 1); tone[y * W + x] = 0.5 + big[a] + st[a * lanes + l] + m; } }
  for (let q = 0; q < 46; q++) { const s0 = R() * L, len = 4 + R() * R() * 46, l = Math.floor(R() * lanes), dk = R() < 0.75 ? -0.1 - 0.12 * R() : 0.07 + 0.05 * R(), hw = track.at(track.halfWidth, s0), lw = (2 * hw) / lanes, d0 = -hw + l * lw + (R() < 0.5 ? 0 : lw * 0.45), d1 = d0 + lw * (R() < 0.5 ? 1 : 0.55), x0 = Math.floor(s0 / px), n = Math.max(3, Math.round(len / px));
    for (let k = 0; k < n; k++) { const x = (x0 + k) % W; for (let y = Math.max(0, Math.ceil((d0 + hd) / py)); y < Math.min(H, (d1 + hd) / py); y++) tone[y * W + x] += dk; } }
  const out = new Uint8Array(W * H * 2); for (let i = 0; i < W * H; i++) { if (i % 524288 === 0) yield; out[i * 2] = 255 * clamp(rub[i] * 0.72, 0, 1); out[i * 2 + 1] = 255 * clamp(tone[i], 0, 1); }
  const t = new THREE.DataTexture(out, W, H, THREE.RGFormat, THREE.UnsignedByteType); t.unpackAlignment = 1; finish(t, { aniso: mv ? 4 : 16 }); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** Cobertura do terreno (R rocha, G seco/terra, B areia, A tom dos campos) + normal larga (x, z) numa segunda textura. */
export function* terrainMaps(track, ruido, res = 768) {
  const T = track.terrain, w = res, h = Math.round((res * (T.h - 1)) / (T.w - 1)), cov = new Uint8Array(w * h * 4), nor = new Uint8Array(w * h * 4), sx = ((T.w - 1) * T.cell) / w, sz = ((T.h - 1) * T.cell) / h;
  const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const largo = (u, v) => { const n = 256, m = (q) => ((q % n) + n) % n, p = u * n - 0.5, q = v * n - 0.5, a = Math.floor(p), b = Math.floor(q), fu = p - a, fv = q - b, r = (i, j) => ruido[(m(j) * n + m(i)) * 4]; return (r(a, b) * (1 - fu) + r(a + 1, b) * fu) * (1 - fv) + (r(a, b + 1) * (1 - fu) + r(a + 1, b + 1) * fu) * fv; };
  const PG = track.paisagem, cabo = track.id === 'cabo';
  const at = (a, b) => T.H[clamp(b, 0, T.h - 1) * T.w + clamp(a, 0, T.w - 1)], Hs = new Float32Array(w * h);
  for (let j = 0; j < h; j++) { if (j % 16 === 0) yield; for (let i = 0; i < w; i++) { const u = ((i + 0.5) * sx) / T.cell, v = ((j + 0.5) * sz) / T.cell, a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b; const r = [0, 0, 0, 0]; for (let q = -1; q < 3; q++) r[q + 1] = cub(at(a - 1, b + q), at(a, b + q), at(a + 1, b + q), at(a + 2, b + q), fu); Hs[j * w + i] = cub(r[0], r[1], r[2], r[3], fv); } }
  for (let j = 0; j < h; j++) { if (j % 16 === 0) yield; for (let i = 0; i < w; i++) {
    const k = j * w + i, l = Hs[j * w + Math.max(0, i - 1)], r = Hs[j * w + Math.min(w - 1, i + 1)], u = Hs[Math.max(0, j - 1) * w + i], d = Hs[Math.min(h - 1, j + 1) * w + i], x = T.x0 + (i + 0.5) * sx, z = T.z0 + (j + 0.5) * sz, y = Hs[k];
    const gx = (r - l) / (2 * sx), gz = (d - u) / (2 * sz), slope = Math.hypot(gx, gz), lap = (l + r + u + d - 4 * y) / (sx * sx), il = 1 / Math.hypot(gx, 1, gz);
    nor[k * 4] = 127.5 - 127.5 * gx * il; nor[k * 4 + 1] = 127.5 - 127.5 * gz * il; nor[k * 4 + 2] = 255 * clamp(0.5 + lap * 6, 0, 1); nor[k * 4 + 3] = largo(x / 617, z / 617); // o mesmo ruído largo que o relvaRuido lê
    const n1 = fbm(x / 210 + 9, z / 210, 3), n2 = fbm(x / 60, z / 60 - 7, 2), dist = track.roughDistance(x, z);
    const rock = smoothstep(0.34, 0.62, slope + n2 * 0.16 + smoothstep(70, 170, y) * 0.22), sand = Math.max(PG.areia, cabo ? smoothstep(3.4, 0.2, y + n2 * 1.6) * smoothstep(950, 1010, x) : smoothstep(3.4, 0.2, y - track.seaLevel + n2 * 1.6)), dry = clamp(PG.seco + 0.42 + n1 * 0.75 + n2 * 0.25 + smoothstep(25, 110, y) * 0.3 - lap * 3, 0, 1);
    cov[k * 4] = 255 * rock; cov[k * 4 + 1] = 255 * dry; cov[k * 4 + 2] = 255 * sand;
    cov[k * 4 + 3] = 255 * smoothstep(120, 260, dist) * smoothstep(0.2, 0.1, slope) * smoothstep(-0.12, 0.1, fbm(x / 520 - 3, z / 520 + 8, 2)) * (cabo ? smoothstep(880, 700, x) : PG.campos);
  } }
  const mk = (a) => { const t = new THREE.DataTexture(a, w, h); finish(t, { aniso: 4 }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  return { cov: mk(cov), nor: mk(nor) };
}
