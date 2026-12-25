// Relva 3D e pedras soltas junto às câmaras: instâncias numa grelha em (s, d) que segue a câmara que está a desenhar.
// Tudo no vertex shader (dados da pista numa textura): custo de CPU por frame quase nulo e serve qualquer número de vistas.
import { getTrack } from '../../core/track.js';
import * as THREE from 'three';
import { COMMON, RELVA, LEITO } from './glsl.js';
import { rng } from './util.js';
import { fraco, por } from '../../render/nivel.js';

// [célula (m), nº ao longo da pista, nº para o lado, alcance (m)]
const LEVELS = { alta: [[0.135, 150, 26, 17], [0.27, 120, 26, 30], [0.52, 92, 24, 46]], media: [[0.17, 100, 20, 15], [0.34, 80, 20, 26], [0.62, 60, 18, 38]], baixa: [[0.25, 48, 12, 14], [0.5, 40, 12, 24]], movel: [[0.36, 40, 10, 14]] };
const STONES = { alta: [[0.21, 132, 22, 13]], media: [[0.21, 96, 18, 11]], baixa: [[0.21, 60, 14, 9]], movel: [[0.24, 30, 9, 7]] };

function instances(lv) {
  const a = []; lv.forEach(([, ns, ne], l) => { for (let i = 0; i < ns; i++) for (let j = 0; j < ne; j++) for (const side of [1, -1]) a.push(i - Math.floor(ns / 2), j, side, l); });
  return new THREE.InstancedBufferAttribute(new Float32Array(a), 4);
}
// posição da instância: s, e (distância à borda), P (mundo), bed (gravilha/asfalto), corte, dist, viva
const PARS = (track, n, leve) => `#define RELVA_VS
${leve ? '#define LEVE\n' : ''}${COMMON}${RELVA}${LEITO}
attribute vec4 aI; uniform highp sampler2D uTrk; uniform vec4 uCam; uniform vec3 uOlho; uniform float uT, uOn; uniform float uCel[${n}]; uniform float uRaio[${n}]; uniform float uLat[${n}]; uniform float uAv[${n}];
varying vec3 vCor; varying vec3 vNr;
const float LP = ${track.length.toFixed(5)}, DS = ${track.ds.toFixed(8)}; const int NP = ${track.n};
vec4 trk(int i, int r) { i = i >= NP ? i - NP : i; return texelFetch(uTrk, ivec2(i % 4096, (i / 4096) * 4 + r), 0); }
vec4 hash4(vec2 p) { vec4 q = fract(vec4(p.xyxy) * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }`;
const PLACE = `
int lv = int(aI.w); float cel = uCel[lv], raio = uRaio[lv], n = floor(LP / cel + .5), side = aI.z;
float ci = floor((uCam.x + uCam.w * uAv[lv]) / cel) + aI.x; ci = ci - n * floor(ci / n); float eb = max(0., floor((uCam.y * side - uCam.z - uLat[lv] * .5) / cel)), ej = eb + aI.y;
vec4 h = hash4(vec2(ci + float(lv) * 7919., ej * 2. + (side > 0. ? 1. : 0.)));
float s = (ci + h.x) * cel, e = (ej + h.y) * cel, fi = s / DS; int i0 = int(floor(fi)); float ft = fi - float(i0); if (i0 >= NP) i0 -= NP;
vec4 p = mix(trk(i0, 0), trk(i0 + 1, 0), ft), q = mix(trk(i0, 1), trk(i0 + 1, 1), ft); int rr = side > 0. ? 2 : 3; vec4 w = mix(trk(i0, rr), trk(i0 + 1, rr), ft);
float inn = q.z + w.x, dd = inn + e, d = side * dd; vec2 la = normalize(q.xy);
vec3 P = vec3(p.x + la.x * d, p.y + d * p.w - .04 * smoothstep(0., 1.2, e), p.z + la.y * d);
float dist = distance(P, uOlho), viva = step(dd, w.y - .12) * uOn; vec4 cP = projectionMatrix * (viewMatrix * vec4(P, 1.));
if (dist > raio || viva < .5 || cP.w < -.3 || abs(cP.x) > cP.w + .4 * projectionMatrix[0][0]) { gl_Position = vec4(2., 2., 2., 1.); return; } // fora de vista: nem se leem os ruídos
vec2 wt = P.xz - 400. * floor(P.xz / 400.); vec4 rn = relvaRuido(P.xz), nf = textureLod(uRuido, wt / 5. + .13, 0.);
float corte = smoothstep(-14., -1., w.y - dd);
float wob = (nf.r - .5) * 1.5 + (rn.w - .5) * 2.2, bed = w.w < .5 ? leito(w.z + 1.2, e - .85, w.y - dd - .55, 5.) + wob * mix(.16, .40, smoothstep(.8, 4., e)) : leito(w.z + 1.2, e + 6., w.y - dd + 3., 3.) + wob * .10;
vec3 up = normalize(vec3(-la.x * p.w, 1., -la.y * p.w));`;

function material(key, u, pars, main, extra) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: extra.rough, metalness: 0, side: extra.side });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + pars).replace('#include <begin_vertex>', PLACE + main).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCor; varying vec3 vNr;').replace('#include <map_fragment>', 'diffuseColor.rgb = vCor;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(vNr);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= .5; material.specularF90 *= .5;');
  };
  const pista = getTrack().id; m.customProgramCacheKey = () => 'estrada-' + pista + '-' + key; /* o código da estrada leva medidas da pista */ return m;
}

export function createGrass(track, tex, dataTex, { quality, run }) {
  const leve = quality !== 'alta', ped = por(STONES, quality), lv = por(LEVELS, quality), R = rng(77), blades = 5, pos = [], bid = [];
  const uni = (l) => ({ uRuido: { value: tex.ruido }, uTrk: { value: dataTex }, uCam: { value: new THREE.Vector4() }, uOlho: { value: new THREE.Vector3() }, uT: { value: 0 }, uOn: { value: 1 }, uCel: { value: l.map(([c]) => track.length / Math.round(track.length / c)) }, uRaio: { value: l.map((q) => q[3]) }, uLat: { value: l.map((q) => q[0] * q[2]) }, uAv: { value: l.map((q) => (fraco(quality) ? q[0] * q[1] * 0.5 + 2 : 5)) } }); // em baixa a grelha começa à frente da câmara
  // ---------- tufos: 5 lâminas de um triângulo
  for (let b = 0; b < blades; b++) { const r = [R(), R(), R(), R()]; for (const [x, y] of [[-1, 0], [1, 0], [0, 1]]) { pos.push(x, y, b); bid.push(...r); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(bid, 4)); g.setAttribute('aI', instances(lv)); g.instanceCount = g.attributes.aI.count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const u = uni(lv), m = material('relva-' + quality, u, PARS(track, lv.length, leve) + '\nattribute vec4 aB;', `
float lim = raio * (.42 + .58 * h.z); if (dist > lim) { gl_Position = vec4(2., 2., 2., 1.); return; }
viva *= step(.03, e + (nf.r - .5) * .1) * step(bed, w.w < .5 ? .10 : -.05); if (side < 0. && q.w < 900.) viva *= step(dd, q.w - .45);
// densidade a cair com a distância (cada tufo tem o seu limiar) e encolher suave no fim
float vis = smoothstep(lim, lim * .82, dist) * viva; if (lv > 0) vis *= smoothstep(uRaio[max(lv - 1, 0)] * .30, uRaio[max(lv - 1, 0)] * .62, dist + h.w * 3.);
float alt = mix(.15, .062, corte) * (.65 + .7 * aB.x) * (.75 + .5 * rn.z) * vis; alt *= mix(.55, 1., smoothstep(.0, .5, e));
float larg = max(.0055, dist * .00105) * (.8 + .5 * aB.y) * step(.001, vis), ang = 6.2832 * fract(h.w * 7. + position.z / ${blades}. + aB.z * .2);
vec2 dir = vec2(cos(ang), sin(ang)), off = dir * cel * .55 * aB.w; float inc = (.25 + .65 * aB.z) * alt;
float vento = sin(uT * 2.1 + P.x * .35 + P.z * .22) * .5 + sin(uT * 5.3 + P.x * 1.3 - P.z * .9 + h.x * 6.) * .22 + .35; vec2 vt = vec2(.8, .45) * vento * alt * .38;
vec3 transformed = P + vec3(off.x, -.012, off.y); vec2 perp = vec2(-dir.y, dir.x), olh = normalize(uOlho.xz - P.xz); perp = normalize(mix(perp, vec2(-olh.y, olh.x), .65) + 1e-4);
transformed.xz += perp * position.x * larg + (dir * inc + vt) * position.y; transformed.y += alt * position.y; if (vis < .02) transformed = vec3(0., -1e4, 0.);
vNr = (viewMatrix * vec4(normalize(up + vec3(dir.x, 0., dir.y) * .16), 0.)).xyz;
vCor = relvaTom(rn, corte, faixasCorte(e + .6, .1)) * mix(.55, 1.30, position.y) * (.82 + .38 * aB.y) * mix(vec3(1.), vec3(1.22, 1.02, .82), step(.86, h.z) * .8);`, { rough: 0.8, side: THREE.DoubleSide });
  // ---------- pedras soltas na borda da gravilha
  const ico = new THREE.OctahedronGeometry(1, 0), oi = new THREE.InstancedBufferGeometry(), us = uni(ped);
  oi.setAttribute('position', new THREE.Float32BufferAttribute([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1], 3)); oi.setIndex([2, 4, 0, 2, 0, 5, 2, 5, 1, 2, 1, 4, 3, 0, 4, 3, 5, 0, 3, 1, 5, 3, 4, 1]); ico.dispose();
  oi.setAttribute('aI', instances(ped)); oi.instanceCount = oi.attributes.aI.count; oi.boundingSphere = g.boundingSphere;
  const ms = material('pedras-' + quality, us, PARS(track, 1, leve), `
float pr = w.w < .5 ? smoothstep(-1.1, .15, bed) * smoothstep(1.9, .5, bed) : 0.; float fim = smoothstep(raio, raio * .7, dist), r = (.005 + .013 * h.w * h.w) * fim * viva * step(h.z, pr * .95);
float an = h.x * 6.2832, ca = cos(an), sa = sin(an); vec3 k = position * vec3(1.15, .62, .85) * (.8 + .4 * fract(h.w * 9. + position.x * .37 + position.z * .61)); k.xz = mat2(ca, sa, -sa, ca) * k.xz;
vec3 transformed = P + k * r + vec3(0., r * .16, 0.); if (r < .001) transformed = vec3(0., -1e4, 0.);
vNr = (viewMatrix * vec4(normalize(k * .55 + up * .9), 0.)).xyz; vCor = mix(vec3(.215, .195, .150), vec3(.46, .42, .335), fract(h.w * 13.)) * (.6 + .45 * step(-.1, position.y));`, { rough: 0.85, side: THREE.FrontSide });
  // ---------- cada vista centra a sua grelha à frente da câmara
  const P = {}, hints = new Map();
  const follow = (U) => (r, sc, camera) => {
    const e = camera.matrixWorld.elements, x = e[12], y = e[13], z = e[14], fl = Math.hypot(e[8], e[10]) || 1; track.project(x, z, hints.get(camera.id) ?? -1, P); hints.set(camera.id, P.s);
    const k = P.i, along = (-e[8] * track.tx[k] - e[10] * track.tz[k]) / fl;
    U.uCam.value.set(P.s, P.d, track.at(track.halfWidth, P.s) + track.at(P.d > 0 ? track.kerbL : track.kerbR, P.s), along); U.uOlho.value.set(x, y, z); U.uOn.value = Math.abs(P.d) < 60 && y - track.at(track.py, P.s) < 26 ? 1 : 0;
  };
  const mk = (geo, mat, name, U) => { const o = new THREE.Mesh(geo, mat); o.name = name; o.frustumCulled = false; o.receiveShadow = true; o.castShadow = false; o.matrixAutoUpdate = false; o.onBeforeRender = follow(U); return o; };
  const mesh = mk(g, m, 'relva3d', u), stones = mk(oi, ms, 'pedras', us), group = new THREE.Group(), Q = {}; group.add(mesh, stones);
  return {
    group, mesh, stones, triangles: g.instanceCount * blades + oi.instanceCount * 8,
    update(time, cameras) {
      u.uT.value = time; if (!cameras || !cameras.length) return; let on = false, st = false;
      for (let i = 0; i < cameras.length; i++) { const c = cameras[i], e = c.matrixWorld.elements; if (track.roughDistance(e[12], e[14]) > 75) continue; on = true; track.project(e[12], e[14], hints.get(c.id) ?? -1, Q); const k = Q.i; st = st || (run.L.dist[k] > -16 && run.L.kind[k] < 0.5) || (run.R.dist[k] > -16 && run.R.kind[k] < 0.5); }
      mesh.visible = on; stones.visible = on && st;
    },
    dispose() { g.dispose(); m.dispose(); oi.dispose(); ms.dispose(); },
  };
}
