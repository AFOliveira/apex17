// Materiais do módulo: um material único para tudo o que é opaco (camadas num texture array + atlas), rede, bandeiras e público.
import * as THREE from 'three';
import { url } from '../../core/assets.js';
import { SOL_N, fraco, por } from '../../render/nivel.js';
import { soltaDados } from '../../render/memoria.js';

const LAYERS = ['concrete', 'floor', 'paint', 'galv', 'sheet', 'tile', 'plaster', 'stone', 'seat', 'glass'];
/** Distâncias por nível (m): relevo dos materiais, fim da rede, detalhe fino dos muros, detalhe fino do resto, muros simples, fim dos muros. */
export const DIST = {
  alta: { perto: 400, leve: false, rede: 440, fino: 150, resto: 420, simples: 360, fim: 1500 },
  media: { perto: 110, leve: true, rede: 440, fino: 80, resto: 230, simples: 260, fim: 1200 },
  baixa: { perto: 45, leve: true, rede: 440, fino: 35, resto: 120, simples: 170, fim: 900 },
  movel: { perto: 0, leve: true, rede: 220, fino: 0, resto: -25, simples: 45, fim: 700, meio: 70 }, // perto 0: sem relevo nenhum, nem se carregam as normais
};
export const TIME = { value: 0 };
const MSAA = { value: 1 };
import { imagemLeve } from '../../core/assets.js';
/** Liga a uniforme de MSAA ao alvo atual (sem MSAA, a cobertura por alpha passa a padrão de pontos). */
export const watchMsaa = (renderer) => { const rt = renderer.getRenderTarget(); MSAA.value = rt ? (rt.samples > 0 ? 1 : 0) : (renderer.getContext().getContextAttributes().antialias ? 1 : 0); };

async function loadLayers(size, aniso, relevo = true) {
  const n = LAYERS.length, px = size * size * 4, C = new Uint8Array(px * n), N = new Uint8Array(size * size * 2 * n);
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d', { willReadFrequently: true });
  const get = async (f) => { const m = await imagemLeve('assets/textures/structures/' + f); if (m) return m; const im = new Image(); im.src = url('assets/textures/structures/' + f); await im.decode(); return im; };
  const imgs = await Promise.all(LAYERS.flatMap((l) => [get(l + '_c.jpg'), get(l + '_n.jpg')]));
  const read = (im) => { c.setTransform(1, 0, 0, -1, 0, size); c.drawImage(im, 0, 0, size, size); return c.getImageData(0, 0, size, size).data; }; // v para cima
  for (let k = 0; k < LAYERS.length; k++) { const a = read(imgs[k * 2]); C.set(a, k * px); const b = read(imgs[k * 2 + 1]); for (let i = 0, j = k * size * size * 2, q = k * px + 3; i < px; i += 4, j += 2, q += 4) { N[j] = b[i]; N[j + 1] = b[i + 1]; C[q] = b[i + 2]; } }
  if (!relevo) for (let k = 0, s = size * size * 2; k < n; k++) N.fill(128, k * s, (k + 1) * s);
  const mk = (d, f, cs) => { const t = new THREE.DataArrayTexture(d, size, size, n); t.format = f; t.colorSpace = cs; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return soltaDados(t); };
  return [mk(C, THREE.RGBAFormat, THREE.SRGBColorSpace), mk(N, THREE.RGFormat, THREE.NoColorSpace)];
}

// Sol com sombra + luz do céu difusa (uma leitura), sem reflexos: chega para o que é baço.
const LEVE = (sh) => sh.replace('#include <lights_physical_fragment>', '').replace('#include <lights_fragment_begin>', `
    { float som = 1.;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS == ${SOL_N}
      if (receiveShadow) som = sombraSol();
    #endif
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.directDiffuse = RECIPROCAL_PI * diffuseColor.rgb * directionalLights[0].color * (max(dot(normal, directionalLights[0].direction), 0.) * som);
    #endif
    vec3 ceu = ambientLightColor;
    #ifdef USE_ENVMAP
      ceu += getIBLIrradiance(normal);
    #endif
    reflectedLight.indirectDiffuse = RECIPROCAL_PI * diffuseColor.rgb * ceu; }`).replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '');

/** perto = distância (m) até onde há relevo e variação larga; leve = superfícies ásperas sem leitura própria do reflexo. */
function uberMaterial(tC, tN, atlas, { perto, leve }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); m.name = 'estruturas';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tC: { value: tC }, tN: { value: tN }, tAds: { value: atlas } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 mat; flat varying vec4 vMat; varying vec2 vT;').replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = pow(vColor.rgb, vec3(2.2)); vMat = mat; vT = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray tC; uniform mediump sampler2DArray tN; uniform sampler2D tAds; flat varying vec4 vMat; varying vec2 vT;')
      .replace('#include <map_fragment>', !perto ? `vec4 tx; vec2 nm = vec2(0.), gx = dFdx(vT), gy = dFdy(vT); if (vMat.x > 200.) tx = vec4(textureGrad(tAds, vT, gx, gy).rgb, .5); else { tx = textureGrad(tC, vec3(vT, floor(vMat.x + .5)), gx, gy); tx.rgb *= 2.; } diffuseColor.rgb *= tx.rgb;`
        : `vec4 tx; vec2 nm = vec2(0.), gx = dFdx(vT), gy = dFdy(vT); float pt = 1. - smoothstep(${(perto * 0.55).toFixed(1)}, ${perto.toFixed(1)}, vViewPosition.z);
        if (vMat.x > 200.) tx = vec4(textureGrad(tAds, vT, gx, gy).rgb, .5);
        else { float lay = floor(vMat.x + .5); vec3 tq = vec3(vT, lay); tx = textureGrad(tC, tq, gx, gy); tx.rgb *= 2.;
          if (pt > 0.) { nm = (textureGrad(tN, tq, gx, gy).xy * 2. - 1.) * pt; if (lay < 7.5) tx.rgb *= mix(1., textureGrad(tC, vec3(vT * .117 + .37, lay), gx * .117, gy * .117).g * 2., pt * (lay > 5.5 ? .22 : .4)); } }
        diffuseColor.rgb *= tx.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(tx.a * vMat.y / 128., .045, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.z / 255.;')
      .replace('#include <normal_fragment_maps>', !perto ? '' : `{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); if (nm != vec2(0.)) { vec3 a1 = cross(q1, normal), a0 = cross(normal, q0);
        vec3 tt = a1 * gx.x + a0 * gy.x, bb = a1 * gx.y + a0 * gy.y; float dd = max(dot(tt, tt), dot(bb, bb)); float sc = dd == 0. ? 0. : inversesqrt(dd); normal = normalize(normal + (tt * nm.x + bb * nm.y) * sc); } }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vMat.w / 32.;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vColor.a; reflectedLight.indirectSpecular *= vColor.a * vColor.a; reflectedLight.directDiffuse *= mix(.55, 1., vColor.a);');
    if (leve) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', `
      #if defined(USE_ENVMAP) && defined(RE_IndirectDiffuse)
        { vec3 ceu = getIBLIrradiance(geometryNormal); iblIrradiance += ceu; if (material.roughness > .5) radiance += ceu * RECIPROCAL_PI; else radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness); }
      #endif`);
  };
  m.customProgramCacheKey = () => 'estruturas-uber' + perto + leve; return m;
}

// Rede de proteção: malha em losango + cabos horizontais. Mipmaps próprios: ao longe fica um véu constante em vez de sumir.
function fenceTexture(aniso, N = 1024) {
  const M = 2; let a = new Float32Array(N * N); // M metros por mosaico
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = (x / N) * M, Y = (y / N) * M, p = 0.0625; const f = (v) => { const q = Math.abs(((v / p) % 1 + 1) % 1 - 0.5) * p; return q; }; const d = Math.min(f(X + Y), f(X - Y)) * 0.7071, cb = Math.abs((((Y + 0.25) / 0.5) % 1) - 0.5) * 0.5; a[y * N + x] = Math.max(Math.min(1, Math.max(0, (0.0021 - d) / 0.00195 + 0.5)), Math.min(1, Math.max(0, (0.007 - cb) / 0.002 + 0.5))); }
  const mips = []; let n = N, lev = 0;
  for (;;) { const d = new Uint8Array(n * n * 4), g = 1 + 0.15 * Math.min(1, lev / 3); for (let i = 0; i < n * n; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.min(255, a[i] * g * 255); } mips.push({ data: d, width: n, height: n }); if (n === 1) break; const h = n >> 1, b = new Float32Array(h * h); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) b[y * h + x] = (a[2 * y * n + 2 * x] + a[2 * y * n + 2 * x + 1] + a[(2 * y + 1) * n + 2 * x] + a[(2 * y + 1) * n + 2 * x + 1]) / 4; a = b; n = h; lev++; }
  const t = new THREE.DataTexture(mips[0].data, N, N, THREE.RGBAFormat); t.mipmaps = mips; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
const COVER = `#include <common>
  uniform float uMsaa; float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
function fenceMaterial(aniso, { leve, rede, perto }) {
  const m = new THREE.MeshStandardMaterial({ color: '#858c91', roughness: 0.6, metalness: 0.3, map: fenceTexture(aniso, perto ? 1024 : 512), side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true }); m.name = 'rede'; // uma passagem: em duas, a three refaz o programa duas vezes por desenho
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader // de raspão veem-se mais fios por pixel: o véu adensa um pouco
    .replace('#include <alphatest_fragment>', `float gz = abs(dot(normalize(vNormal), normalize(vViewPosition))); diffuseColor.a = min(diffuseColor.a * mix(1.7, 1., smoothstep(.04, .4, gz)), 1.); diffuseColor.a *= 1. - smoothstep(${(rede * 0.8).toFixed(1)}, ${rede.toFixed(1)}, vViewPosition.z); if (diffuseColor.a < .02) discard;`); if (leve) sh.fragmentShader = LEVE(sh.fragmentShader); };
  m.customProgramCacheKey = () => 'estruturas-rede' + leve + rede; return m;
}

function flagMaterial(atlas, { leve }) {
  const m = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }); m.name = 'bandeiras';
  const bend = `float ph = wave.y * 6.2832 + uTime * (4.2 + wave.y * 1.6), am = wave.x * .2, kx = wave.z * 3.6; vec3 tg = normalize(cross(vec3(0., 1., 0.), normal)); float dW = cos(kx - ph) * am * 3.6 + cos(kx * 1.9 - ph * 1.5 + position.y) * am * 2.2;`;
  m.onBeforeCompile = (sh) => { sh.uniforms.uTime = TIME; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wave; uniform float uTime;').replace('#include <beginnormal_vertex>', `${bend} vec3 objectNormal = normalize(normal - tg * dW);`)
    .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * (sin(kx - ph) * am + sin(kx * 1.9 - ph * 1.5 + position.y) * am * .45); transformed.y -= wave.x * wave.x * .12 * (1. + .5 * sin(ph * .5));'); if (leve) sh.fragmentShader = LEVE(sh.fragmentShader); };
  m.customProgramCacheKey = () => 'estruturas-bandeiras' + leve; return m;
}

/** Público: recortes virados para a câmara, com normal e máscaras de roupa cozidas de bonecos 3D (crowd.js). */
export function crowdMaterial(tA, tB, caixas, LW = 2048) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, alphaToCoverage: true, side: THREE.DoubleSide }); m.name = 'publico';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tA: { value: tA }, tB: { value: tB }, uTime: TIME, uMsaa: MSAA, uCx: { value: caixas } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uCx[64]; attribute vec3 iPos; attribute vec4 iD; attribute vec3 iC; attribute vec3 iH; uniform float uTime; varying vec2 vT; varying vec3 vC; varying vec3 vH; varying float vAO;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace('#include <begin_vertex>', `vec3 wp = (modelMatrix * vec4(iPos, 1.)).xyz; vec3 vd = normalize(cameraPosition - wp); vec3 rt = normalize(vec3(vd.z, 0., -vd.x)); vec3 up = normalize(vec3(0., 1., 0.) - vd * vd.y * .75);
        float ph = iD.y * 6.2832, sp = .7 + iD.y * 1.1, st = step(1.5, iD.z); float ex = fract(iD.y * 7.31); // cada pessoa alterna entre duas poses ao seu ritmo
        float cyc = sin(uTime * sp * 2.6 + ph * 5.) + .8 * sin(uTime * .31 + iPos.x * .05 + iPos.z * .05); float fr = step(mix(.35, 1.5, ex), cyc);
        float ps = (iD.z > 1.5 ? 2. : 0.) + fr; vec4 cx = uCx[int(ps * 16. + iD.x + .5)]; vec2 q = mix(cx.xy, cx.zw, position.xy); vec3 transformed = iPos + rt * (q.x * iD.w + sin(uTime * sp + ph) * .016 * q.y) + up * (q.y * iD.w + fr * .05 * abs(sin(uTime * 5.5 + ph)));
        vT = vec2((iD.x + .5 + q.x) / 16., (ps * 2. + .005 + q.y) / 8.); vC = iC * iC; vH = iH * iH; vAO = mix(.25, 1., smoothstep(.1, .95, q.y));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', COVER + '\nuniform sampler2D tA; uniform sampler2D tB; varying vec2 vT; varying vec3 vC; varying vec3 vH; varying float vAO;')
      .replace('#include <map_fragment>', `vec4 pa = texture2D(tA, vT); vec2 dx = dFdx(vT * vec2(${LW}., ${LW / 2}.)), dy = dFdy(vT * vec2(${LW}., ${LW / 2}.)); float lod = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))); float al = pa.a * (1. + lod * .22);
        if (uMsaa > .5) { al = clamp((al - .5) / max(fwidth(al), .001) + .5, 0., 1.); if (al < .1) discard; } else if (al < .5) discard; vec4 pb = textureLod(tB, vT, lod); float ia = 1. / max(pa.a, .02); vec3 bc = pa.rgb * ia; bc *= bc; vec2 mk = clamp(pb.ba * ia, 0., 1.); bc += vC * mk.x + vH * mk.y; diffuseColor = vec4(bc, uMsaa > .5 ? al : 1.);`)
      .replace('#include <normal_fragment_maps>', 'vec3 up3 = normalize(vNormal); vec2 nn = clamp(pb.rg * ia, 0., 1.) * 2. - 1.; normal = normalize(vec3(nn, sqrt(max(.05, 1. - dot(nn, nn)))) + up3 * .35);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAO * .9; reflectedLight.directDiffuse *= mix(.6, 1., vAO);');
    sh.fragmentShader = LEVE(sh.fragmentShader);
  };
  m.customProgramCacheKey = () => 'estruturas-publico'; return m;
}

export async function createMaterials({ quality, renderer }, atlas, screenTex) {
  const D = por(DIST, quality), aniso = Math.min(fraco(quality) ? 4 : 8, renderer.capabilities.getMaxAnisotropy()), [tC, tN] = await loadLayers(quality === 'alta' ? 1024 : D.perto ? 512 : 256, aniso, D.perto > 0);
  const screen = new THREE.MeshBasicMaterial({ map: screenTex, color: new THREE.Color(1.5, 1.5, 1.5) }); screen.name = 'ecra';
  const mats = { uber: uberMaterial(tC, tN, atlas, D), fence: fenceMaterial(aniso, D), flag: flagMaterial(atlas, D), screen };
  mats.dispose = () => { for (const m of [mats.uber, mats.fence, mats.flag, mats.screen]) { m.map?.dispose(); m.dispose(); } tC.dispose(); tN.dispose(); atlas.dispose(); }; return mats;
}
