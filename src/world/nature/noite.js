// Corrida à noite: céu calculado (sem texturas), lua e estrelas numa só malha, e as projeções dos holofotes para os reflexos e a luz ambiente.
import * as THREE from 'three';
import { AR_GLSL, U_AR } from '../../render/ar.js';

const LUA = new THREE.Vector3(-0.62, 0.42, -0.66).normalize(), RITMO = [0.92, 0.96, 1.0];
/** Radiância do céu na direção (x, y, z): azul-escuro no alto, clarão da cidade no horizonte e um halo à volta da lua. */
export function radiancia(x, y, z, o) {
  const h = Math.exp(-Math.max(0, y) * 5.5), cidade = Math.exp(-Math.max(0, y) * 9) * (0.55 + 0.45 * (x * 0.8 + z * 0.6)), m = Math.max(0, x * LUA.x + y * LUA.y + z * LUA.z), l = 0.030 * m ** 60 + 0.010 * m ** 8;
  o[0] = 0.0055 + 0.016 * h + 0.034 * cidade + l * 0.8; o[1] = 0.0090 + 0.021 * h + 0.026 * cidade + l * 0.9; o[2] = 0.0210 + 0.036 * h + 0.018 * cidade + l; return o;
}
/** O mesmo céu num mapa equiretangular pequeno, com 16 projetores à volta: dão brilho à pintura e enchem as sombras. */
export function mapaNoite() {
  const W = 512, H = 256, d = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat, c = [0, 0, 0], F = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + 0.13, e = (i % 2 ? 24 : 38) * Math.PI / 180; F.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const e = (0.5 - (j + 0.5) / H) * Math.PI, a = ((i + 0.5) / W - 0.5) * 2 * Math.PI, w = Math.cos(e), x = w * Math.cos(a), y = Math.sin(e), z = w * Math.sin(a), k = (j * W + i) * 4; radiancia(x, y, z, c);
    if (y > 0.25 && y < 0.75) for (const f of F) { const q = x * f[0] + y * f[1] + z * f[2]; if (q > 0.9955) { const p = 13 * Math.min(1, (q - 0.9955) / 0.0025); for (let n = 0; n < 3; n++) c[n] += p * RITMO[n]; } }
    for (let n = 0; n < 3; n++) d[k + n] = half(c[n]); d[k + 3] = half(1);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter); t.flipY = true; t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true; return t;
}
const LONGE = `vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  #ifdef USE_REVERSED_DEPTH_BUFFER
  gl_Position = vec4(p.xy, 0., p.w);
  #else
  gl_Position = vec4(p.xy, p.w * .9999999, p.w);
  #endif
`, FIM = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
/** Material da cúpula: a cor vem toda dos vértices. */
export const materialCupula = (movel = false) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthWrite: false, fog: false, ...(movel ? { uniforms: { uAr: U_AR } } : {}), vertexShader: `attribute vec3 aH; varying vec3 vH; ${movel ? 'varying vec3 vD; ' : ''}void main(){ vH = aH; ${movel ? 'vD = position; ' : ''}${LONGE} }`, fragmentShader: `${movel ? AR_GLSL + 'varying vec3 vD; ' : ''}varying vec3 vH; void main(){ gl_FragColor = vec4(${movel ? 'arCeu(vH, normalize(vD))' : 'vH'}, 1.); ${FIM} }` });
/** Estrelas e lua: quadrados minúsculos virados para o centro, um só desenho. */
export function estrelas(n = 850) {
  let s = 71; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, P = [], U = [], C = [], I = [], a = new THREE.Vector3(), b = new THREE.Vector3(), cima = new THREE.Vector3(0, 1, 0);
  const poe = (d, t, r, g, bl, lua) => { a.crossVectors(cima, d).normalize(); b.crossVectors(d, a); const k = P.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(d.x + (a.x * u + b.x * v) * t, d.y + (a.y * u + b.y * v) * t, d.z + (a.z * u + b.z * v) * t); U.push(u, v, lua); C.push(r, g, bl); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); }, d = new THREE.Vector3();
  for (let i = 0; i < n; i++) { const y = 0.05 + 0.93 * rnd(), q = rnd() * Math.PI * 2, w = Math.sqrt(1 - y * y), f = rnd() ** 5, l = (0.05 + 0.9 * f) * Math.min(1, y * 4), t = rnd(); d.set(Math.cos(q) * w, y, Math.sin(q) * w); if (d.dot(LUA) > 0.985) continue; poe(d, 0.0011 + 0.0009 * f, l * (0.8 + 0.3 * t), l * 0.95, l * (1.15 - 0.3 * t), 0); }
  poe(LUA, 0.052, 1, 1, 1, 1); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fog: false, vertexShader: `attribute vec3 aU, aC; varying vec3 vU, vC; void main(){ vU = aU; vC = aC; ${LONGE} }`,
    fragmentShader: `varying vec3 vU, vC; void main(){ float r = length(vU.xy); vec3 c = vC * exp(-r * r * 4.) * step(r, 1.);
      if (vU.z > .5) { float R = r * 4.2; vec2 q = vU.xy * 4.2; float mar = .5 + .5 * sin(q.x * 5. + 1.3 * sin(q.y * 4.)) * sin(q.y * 6. + 2. * q.x); c = vec3(1., .97, .9) * (1.5 * (1. - smoothstep(.94, 1., R)) * (.72 + .28 * mar) + .10 * exp(-R * 1.1) * (1. - smoothstep(.7, 1., r))); }
      gl_FragColor = vec4(c, 1.); ${FIM} }` })); m.name = 'estrelas'; m.frustumCulled = false; m.renderOrder = 901; return m;
}
/** Clarão à volta de cada holofote: um quadrado por lâmpada, virado para a câmara, num só desenho. */
export function halos(L) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(L.flat()), 4)); g.instanceCount = L.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fog: false, vertexShader: 'attribute vec4 aL; varying vec2 vU; varying float vK; void main(){ vU = position.xy; vec4 v = viewMatrix * vec4(aL.xyz, 1.); float d = -v.z; vK = smoothstep(1500., 250., d) * smoothstep(4., 16., d); v.z += .6; v.xy += position.xy * aL.w * (1. + d * .006); gl_Position = projectionMatrix * v; if (vK <= 0.) gl_Position = vec4(2., 2., 2., 1.); }',
    fragmentShader: `varying vec2 vU; varying float vK; void main(){ float r = length(vU), e = max(0., 1. - r); gl_FragColor = vec4(vec3(.93, .97, 1.) * (e * e * .55 + e * e * e * e * e * e * 2.2) * vK, 1.); ${FIM} }` })); m.name = 'halos'; m.frustumCulled = false; m.renderOrder = 902; return m;
}
