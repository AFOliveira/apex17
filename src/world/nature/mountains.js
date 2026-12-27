// Relevo para lá do terreno: serra a oeste/norte/sul, a baixar até à costa. Anel que nasce na orla do campo de alturas.
import * as THREE from 'three';
import { noise2, smoothstep, costa } from '../../core/track.js';
import { luzLeve } from './luz.js';
import { Fusao, junta, reparte } from '../fusao.js';

// ruído do arvoredo repetível (416 m), com o declive já feito: r = valor, gb = declive em x e z a 4 m
function texturaMata(n = 512) {
  const L = 416, h = (x, y, s) => { let a = Math.imul(x + 374761393 * s, 668265263) ^ Math.imul(y + 1274126177, 2246822519); a = Math.imul(a ^ (a >>> 13), 1274126177); return ((a ^ (a >>> 16)) >>> 0) / 4294967296; };
  const oit = (per, s) => { const o = new Float32Array(n * n), t = new Float32Array(per * per); for (let y = 0; y < per; y++) for (let x = 0; x < per; x++) t[y * per + x] = h(x, y, s); for (let y = 0; y < n; y++) { const v = (y / n) * per, j = Math.floor(v), g = v - j, fy = g * g * (3 - 2 * g), j1 = (j + 1) % per; for (let x = 0; x < n; x++) { const u = (x / n) * per, i = Math.floor(u), f = u - i, fx = f * f * (3 - 2 * f), i1 = (i + 1) % per, a = t[j * per + i], b = t[j * per + i1], c = t[j1 * per + i], d = t[j1 * per + i1]; o[y * n + x] = a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy; } } return o; };
  const A = oit(32, 1), B = oit(13, 2), C = oit(73, 3), m = new Float32Array(n * n), d = new Uint8Array(n * n * 4), k = Math.round((4 / L) * n); for (let i = 0; i < m.length; i++) m[i] = A[i] * 0.5 + B[i] * 0.35 + C[i] * 0.25;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, o = i * 4; d[o] = (m[i] / 1.1) * 255; d[o + 1] = (m[y * n + ((x + k) % n)] - m[i]) * 127 + 128; d[o + 2] = (m[((y + k) % n) * n + x] - m[i]) * 127 + 128; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const AREIA = new THREE.Color(0.34, 0.27, 0.17), SECO = new THREE.Color(0.2, 0.17, 0.08);
const ridged = (x, z) => { let s = 0, a = 0.55, f = 1, w = 1; for (let i = 0; i < 6; i++) { let n = 1 - Math.abs(noise2(x * f + i * 7.7, z * f - i * 3.3)); n *= n * w; w = Math.min(1, n * 1.7); s += n * a; f *= 2.07; a *= 0.48; } return s; };
export function* createMountains({ track, amb, sunDir, movel = false }) {
  const T = track.terrain, X0 = T.x0, Z0 = T.z0, X1 = T.x0 + (T.w - 1) * T.cell, Z1 = T.z0 + (T.h - 1) * T.cell, cx = -60, cz = 40, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PG = track.paisagem, MAR = PG.mar, mx = MAR ? Math.cos(MAR.ang) : 1, mz = MAR ? Math.sin(MAR.ang) : 0;
  const coast = (z, d) => costa(MAR, z) + smoothstep(100, 2600, d) * (520 * noise2(z / 1500 + 7.3, 1.3) - 260);
  const height = (x, z) => {
    const qx = clamp(x, X0, X1), qz = clamp(z, Z0, Z1), d = Math.hypot(x - qx, z - qz), e = track.groundHeight(qx, qz), u = x * mx + z * mz, v = z * mx - x * mz, land = MAR ? coast(v, d) - u : 1e5, k = Math.exp(-d / 700), west = PG.oeste ?? smoothstep(500, -2600, u);
    const m = smoothstep(80, 3000, d) * smoothstep(60, 1500, land) * PG.serra * (120 + 430 * west) * (0.62 + 0.5 * noise2(x / 2600 + 3, z / 2600 - 1) + 0.5 * ridged((x + 620 * noise2(z / 900, x / 1500)) / 2900 + 1.7, (z + 620 * noise2(x / 900 + 4, z / 1500)) / 2900 + 4.1) * smoothstep(300, 2400, d));
    const det = smoothstep(60, 1200, d) * smoothstep(0, 700, land) * ((ridged(x / 780 + 3, z / 780) - 0.55) * (55 + 110 * west) + 14 * noise2(x / 170, z / 170));
    const h = e * k + (1 - k) * (MAR ? 26 + 55 * west + 38 * noise2(x / 520, z / 520) : 8 + (18 + 55 * west) * PG.serra + 38 * PG.relevo * noise2(x / 520, z / 520)) + m + det * Math.min(1, PG.serra); return h + (-22 - h) * smoothstep(70, -45, land) * (d > 0 ? 1 : 0);
  };
  const off = [-70, -5, 45, 110, 190, 290, 410, 550, 710, 890, 1090, 1310, 1550, 1810, 2090, 2390, 2710, 3050, 3410, 3790, 4190, 4610, 5050, 5510, 6000, 6550], N = movel ? 240 : 480, mesh = [], g = new THREE.Group();
  const edge = (a) => { const dx = Math.cos(a), dz = Math.sin(a), tx = dx > 0 ? (X1 - cx) / dx : dx < 0 ? (X0 - cx) / dx : 1e9, tz = dz > 0 ? (Z1 - cz) / dz : dz < 0 ? (Z0 - cz) / dz : 1e9, t = Math.min(tx, tz); return [cx + dx * t, cz + dz * t, dx, dz]; };
  const mata = texturaMata(movel ? 256 : 512), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }); mat.name = 'serra';
  mat.onBeforeCompile = (s) => { s.uniforms.uMata = { value: mata };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vNW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = transformed; vNW = normal;');
    luzLeve(s, amb, sunDir, 'vec3 saida = luzFolha(diffuseColor.rgb, dot(nW,uSolW), 0., 0., 0., 0., directionalLights[0].color, ambiente(nW), 1., 1.);', { sombra: false, pars: 'varying vec3 vW, vNW; uniform sampler2D uMata;' });
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
 float perto = 1.-smoothstep(900.,5200.,length(cameraPosition-vW)); vec3 b0 = texture2D(uMata, vW.xz/416.).rgb; float manchas = texture2D(uMata, vW.zx/5410.).r;
 diffuseColor.rgb *= mix(1., .45+1.155*b0.r, .35+.65*perto)*mix(.72,1.3,manchas); vec3 nW = normalize(vNW); nW = normalize(nW-vec3(b0.g-.502,0.,b0.b-.502)*2.*(1.1*perto+.5));`); };
  mat.customProgramCacheKey = () => 'serra-mat';
  const setores = [], sect = 8, per = N / sect, C = new THREE.Color(); let tris = 0;
  const Y = []; for (let i = 0; i <= N; i++) { if (i % 16 === 0) yield; const [ex, ez, dx, dz] = edge((i / N) * Math.PI * 2), row = []; for (const o of off) { const x = ex + dx * o, z = ez + dz * o; row.push([x, height(x, z) - (o < 0 ? 5 : o < 30 ? 0.6 : 0), z]); } Y.push(row); }
  for (let q = 0; q < sect; q++) {
    yield;
    const p = [], n = [], c = [], ix = [], m = off.length;
    for (let i = q * per; i <= (q + 1) * per; i++) for (let j = 0; j < m; j++) {
      const v = Y[i][j], a = Y[(i + 1) % N][j], b = Y[(i + N - 1) % N][j], u = Y[i][Math.min(m - 1, j + 1)], w = Y[i][Math.max(0, j - 1)], t1 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], t2 = [u[0] - w[0], u[1] - w[1], u[2] - w[2]];
      let nx = t2[2] * t1[1] - t2[1] * t1[2], ny = t2[0] * t1[2] - t2[2] * t1[0], nz = t2[1] * t1[0] - t2[0] * t1[1]; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } const l = Math.hypot(nx, ny, nz) || 1; p.push(...v); n.push(nx / l, ny / l, nz / l);
      const st = 1 - ny / l, h = v[1], r = noise2(v[0] / 160, v[2] / 160) * 0.5 + 0.5, rock = smoothstep(0.2, 0.42, st + r * 0.08) * 0.6, heath = smoothstep(230, 520, h + r * 120), field = smoothstep(0.62, 0.72, noise2(v[0] / 420 + 9, v[2] / 420) * 0.5 + 0.5) * smoothstep(220, 90, h) * 0.8;
      C.setRGB(0.052, 0.076, 0.032).lerp(new THREE.Color(0.15, 0.15, 0.07), field).lerp(new THREE.Color(0.12, 0.105, 0.062), heath * 0.8).lerp(new THREE.Color(0.2, 0.185, 0.16), rock).lerp(AREIA, PG.areia * 0.9).lerp(SECO, Math.max(0, PG.seco) * 0.6); if (h < track.seaLevel + 5) C.setRGB(0.3, 0.26, 0.2); c.push(C.r, C.g, C.b);
    }
    let land = false; for (let i = 0; i < per; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, d = a + m, e = d + 1; if (Math.max(p[a * 3 + 1], p[b * 3 + 1], p[d * 3 + 1], p[e * 3 + 1]) < track.seaLevel - 2) continue; land = true; ix.push(a, d, b, b, d, e); }
    if (!land) continue; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); geo.setIndex(ix); tris += ix.length / 3; setores.push({ geometry: geo });
  }
  if (setores.length) { const { geometry, i0 } = junta(setores), o = new Fusao(geometry, mat, setores.flatMap((s, k) => reparte(geometry, i0[k], s.geometry.index.count, 700)), { ordem: 0 }); o.name = 'serra'; o.layers.enable(2); o.renderOrder = 4; g.add(o); mesh.push(o); }
  return { group: g, tris, height, dispose() { mat.dispose(); mata.dispose(); for (const o of mesh) o.geometry.dispose(); } };
}
