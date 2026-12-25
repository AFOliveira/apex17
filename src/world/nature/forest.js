// Desenha a vegetação: malhas (2 LOD) à volta de cada câmara, impostores por blocos para o resto, sombras só nas árvores próximas.
import * as THREE from 'three';
import { IMP } from './bake.js';
import { vinhaTroco } from './trees.js';
import { luzLeve, PARS_VERTICE } from './luz.js';
import { Fusao } from '../fusao.js';
import { eMovel, por } from '../../render/nivel.js';

const VENTO = `{ float ph = iTint.w*6.2831853; vec3 wp = instanceMatrix[3].xyz; float gu = .55+.45*sin(uTime*.33+wp.x*.011+wp.z*.008), k = aData.z*gu;
 transformed.xz += vec2(sin(uTime*1.15+ph+wp.x*.04), cos(uTime*.93+ph*1.7))*.055*k; if (aData.w > .5) transformed += vec3(sin(uTime*3.3+position.x*2.1+ph), .7*sin(uTime*3.9+position.y*2.6+ph), cos(uTime*3.05+position.z*2.3+ph))*.02*k; }`;
const VPARS = 'attribute vec4 aData; attribute vec4 iTint; attribute float iFade; uniform float uTime; varying vec3 vCard; varying vec4 vInfo; varying vec3 vTinta;';
const VSET = 'vCard = vec3(uv, aData.x); vInfo = vec4(aData.y, aData.w, iFade, iTint.w); vTinta = iTint.rgb;';
const FADE = 'float rd = ruidoT(gl_FragCoord.xy); if (vInfo.z >= 0. ? rd > vInfo.z : rd <= -vInfo.z) discard;';

// Os impostores são uma só malha sem atributos: a cada árvore cabem 12 vértices (8 da escada, 4 da caixa) e gl_VertexID diz a árvore e o canto; os dados dela estão em três texels.
const IMP_PARS = `uniform highp sampler2D uArv; vec4 iPos, iDat; vec3 iCor, canto;
void leArvore() { int c = gl_VertexID % 12, q = (gl_VertexID / 12) * 3, l = c < 8 ? c >> 1 : ((c - 8) >> 1) * 3; ivec2 p = ivec2(q % 1536, q / 1536); iPos = texelFetch(uArv, p, 0); iDat = texelFetch(uArv, p + ivec2(1, 0), 0); iCor = texelFetch(uArv, p + ivec2(2, 0), 0).rgb; canto = vec3((c & 1) == 1 ? 1. : -1., float(c < 8 ? l : l + 4), float(l) / 1.5 - 1.); }`;
function sombraVegetacao(u) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.42, side: THREE.DoubleSide });
  d.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <begin_vertex>', 'vec3 transformed = position;\n' + VENTO + VSET); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2DArray uCor; varying vec3 vCard; varying vec4 vInfo;').replace('#include <map_fragment>', 'if (vInfo.y > .5) diffuseColor.a = texture(uCor, vCard).a*1.25;'); };
  return d;
}
function sombraImpostor(bk, sunDir, arv) {
  // sombra: um quadro por árvore, perpendicular ao sol, com a silhueta vista do lado do sol (2 triângulos, fica em cache nas cascatas)
  const el = Math.asin(sunDir.y), h = Math.hypot(sunDir.x, sunDir.z), us = { uArv: arv, uCor: { value: bk.impCor }, uSolD: { value: new THREE.Vector4(sunDir.x / h, sunDir.z / h, el, el > 0.42 ? 1 : 0) } };
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.38, side: THREE.DoubleSide }); d.onBeforeCompile = (s) => { Object.assign(s.uniforms, us);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
${IMP_PARS} uniform vec4 uSolD; varying vec3 vCard; vec2 quadro(float k, vec2 p){ float c = mod(k,4.), l = floor(k*.25); return (vec2(c,l)+mix(vec2(.004),vec2(.996),p))*.25; }`)
      .replace('#include <begin_vertex>', `leArvore(); vec3 pc = iPos.xyz + vec3(0., iPos.w*.5-.12*iDat.z, 0.) - vec3(uSolD.x*cos(uSolD.z),sin(uSolD.z),uSolD.y*cos(uSolD.z))*iPos.w*(iDat.y > 6.5 && iDat.y < 9.5 ? .34 : .13), fr = vec3(uSolD.x,0.,uSolD.y), ri = vec3(fr.z,0.,-fr.x), upv = vec3(-fr.x*sin(uSolD.z), cos(uSolD.z), -fr.z*sin(uSolD.z)); float cs = cos(iDat.x), sn = sin(iDat.x); vec2 ft = vec2(fr.x*cs-fr.z*sn, fr.x*sn+fr.z*cs);
 vec2 pq = canto.xz*.5; float az = fract(atan(ft.y,ft.x)*.15915494+1.)*${IMP.az}.; vCard = vec3(quadro(uSolD.w > .5 ? 12.+mod(floor(az/3.+.5),4.) : mod(floor(az+.5),${IMP.az}.), pq+.5), iDat.y); vec3 transformed = pc + (ri*pq.x + upv*pq.y)*iPos.w;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2DArray uCor; varying vec3 vCard;').replace('#include <map_fragment>', 'vec2 bq = abs(fract(vCard.xy*4.)-.5); diffuseColor.a = texture(uCor, vCard).a*step(max(bq.x,bq.y), .478);'); };
  return d;
}
function treeMaterial(bk, u, amb, sol, perto) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, alphaTest: 0.42, side: THREE.DoubleSide }); m.alphaToCoverage = true; m.name = perto ? 'vegetacao-perto' : 'vegetacao';
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); const V = 'varying vec3 vNW, vPW; varying vec2 vLz; varying vec3 vAmb;';
    s.uniforms.uAmb = { value: amb }; s.uniforms.uSolW = { value: sol };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS + V + PARS_VERTICE).replace('#include <begin_vertex>', 'vec3 transformed = position;\n' + VENTO + VSET + `
 { vNW = normalize(mat3(instanceMatrix)*normal); vPW = (instanceMatrix*vec4(transformed,1.)).xyz-cameraPosition; vLz = vec2(dot(vNW,uSolW), max(dot(normalize(vPW),uSolW),0.)); vAmb = ambiente(vNW); }`);
    luzLeve(s, amb, sol, perto ? `
 vec3 nW = normalize(vNW); { vec3 q0 = dFdx(vPW), q1 = dFdy(vPW), ca = cross(q1,nW), cb = cross(nW,q0), TT = ca*dxC.x+cb*dyC.x, BB = ca*dxC.y+cb*dyC.y; float dt = max(dot(TT,TT),dot(BB,BB)); dt = dt > 0. ? inversesqrt(dt) : 0.; vec2 nm = textureGrad(uNor, vCard, dxC, dyC).xy*2.-1.; nW = normalize(nW+(TT*nm.x+BB*nm.y)*dt*.87); }
 vec3 saida = luzFolha(diffuseColor.rgb, dot(nW,uSolW), max(dot(normalize(vPW),uSolW),0.), vInfo.y, 0., uTransl, directionalLights[0].color*sombraVeg(), ambiente(nW), vInfo.x, mix(1.,vInfo.x,.7));` : `
 vec3 saida = luzFolha(diffuseColor.rgb, vLz.x, vLz.y, vInfo.y, 0., uTransl, directionalLights[0].color*sombraVeg(), vAmb, vInfo.x, mix(1.,vInfo.x,.7));`, { pars: 'uniform float uTransl; uniform sampler2DArray uCor, uNor; varying vec3 vCard, vTinta; varying vec4 vInfo;' + V });
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `vec2 dxC = dFdx(vCard.xy), dyC = dFdy(vCard.xy); vec4 tx = texture(uCor, vCard, -.6); ${FADE}
 float mip = max(0., .5*log2(max(dot(dxC,dxC),dot(dyC,dyC))*${bk.size * bk.size}.+1e-6)); diffuseColor.rgb = tx.rgb*tx.rgb*mix(vec3(1.), vTinta, vInfo.y); diffuseColor.a = vInfo.y > .5 ? tx.a*(1.+mip*.24) : 1.;`); };
  m.customProgramCacheKey = () => 'veg-leve-' + (perto ? 1 : 0); return m;
}
// silhueta justa: 4 alturas com meia-largura cada, à volta de tudo o que as 12 vistas rasantes desenham (coordenadas do quadro, -0.5..0.5)
const NB = 24, NW = 12;
function silhueta(sp) {
  const P = sp.lod[0].attributes.position, S = sp.size, C = S / 2 - 0.12, e = IMP.elevLow * Math.PI / 180, ce = Math.cos(e), se = Math.sin(e), w = new Float32Array(NB + 1), I = sp.lod[0].index, pu = new Float32Array(P.count), pv = new Float32Array(P.count); let y0 = 0.5, y1 = -0.5;
  for (let k = 0; k < IMP.az; k++) { const a = (k / IMP.az) * 2 * Math.PI, c = Math.cos(a), n = Math.sin(a);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i) - C, z = P.getZ(i), v = (-x * c * se + y * ce - z * n * se) / S; pu[i] = Math.abs(x * n - z * c) / S; pv[i] = Math.max(-0.5, Math.min(0.5, v)); y0 = Math.min(y0, pv[i]); y1 = Math.max(y1, pv[i]); }
    for (let t = 0; t < I.count; t += 3) { const a1 = I.getX(t), b1 = I.getX(t + 1), c1 = I.getX(t + 2), m = Math.max(pu[a1], pu[b1], pu[c1]), l = Math.floor((Math.min(pv[a1], pv[b1], pv[c1]) + 0.5) * NB), h = Math.ceil((Math.max(pv[a1], pv[b1], pv[c1]) + 0.5) * NB); for (let b = Math.max(0, l); b <= Math.min(NB, h); b++) w[b] = Math.max(w[b], m); } }
  const b0 = Math.floor((y0 + 0.5) * NB), b1 = Math.ceil((y1 + 0.5) * NB), top = Math.min(0.497, Math.max(...w) + 0.01); let best = 1e9, R = null; for (let i = 0; i <= NB; i++) w[i] = Math.min(0.497, w[i] + 0.01);
  const cobre = (p, wp, q) => { let r = 0; for (let b = p; b <= q; b++) { const t = (b - p) / (q - p); if (t > 0) r = Math.max(r, (w[b] - wp * (1 - t)) / t); } return r; }; // menor largura em q que tapa [p,q] sabendo a de p
  const cobreInv = (p, q, wq) => { let r = 0; for (let b = p; b <= q; b++) { const t = (b - p) / (q - p); if (t < 1) r = Math.max(r, (w[b] - wq * t) / (1 - t)); } return r; };
  for (let a = b0 + 1; a < b1 - 1; a++) for (let b = a + 1; b < b1; b++) for (let k = 1; k <= NW; k++) { const wa = Math.max(w[a], top * k / NW), wb = Math.max(w[b], cobre(a, wa, b)), w0 = Math.max(w[b0], cobreInv(b0, a, wa)), w1 = Math.max(w[b1], cobre(b, wb, b1)); if (Math.max(w0, wa, wb, w1) > 0.4971) continue; const A = (w0 + wa) * (a - b0) + (wa + wb) * (b - a) + (wb + w1) * (b1 - b); if (A < best) { best = A; R = [[w0, b0], [wa, a], [wb, b], [w1, b1]]; } }
  if (!R) R = [[0.497, b0], [0.497, b0 + (b1 - b0) / 3], [0.497, b0 + (b1 - b0) * 2 / 3], [0.497, b1]]; const y = (b) => Math.max(-0.497, Math.min(0.497, b / NB - 0.5));
  return { escada: R.map(([a, b]) => new THREE.Vector2(a, y(b))), caixa: [0, 1, 2, 3].map((i) => new THREE.Vector2(top, y(i < 2 ? b0 : b1))), area: best / NB };
}
function impostorMaterial(bk, range, amb, sol, perfis, arv) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, alphaTest: 0.38, side: THREE.DoubleSide }); m.alphaToCoverage = true; m.name = 'impostores'; const H = (IMP.elevHigh * Math.PI / 180).toFixed(4), nP = perfis.length;
  const u = { uArv: arv, uCor: { value: bk.impCor }, uNor: { value: bk.impNor }, uAlc: range, uPerf: { value: perfis } }; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
${IMP_PARS} uniform vec4 uAlc; uniform vec2 uPerf[${nP}]; uniform vec3 uSolW; varying vec4 vFr, vPeso; varying vec4 vHi, vGiro; varying vec3 vTinta; vec2 quadro(float k, vec2 p){ float c = mod(k,4.), l = floor(k*.25); return (vec2(c,l)+mix(vec2(.004),vec2(.996),p))*.25; }`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.,1.,0.);')
      .replace('#include <begin_vertex>', `leArvore(); vec3 pc = iPos.xyz + vec3(0., iPos.w*.5-.12*iDat.z, 0.), dv = normalize(cameraPosition-pc), fr = normalize(vec3(dv.x,0.,dv.z)+vec3(1e-5,0.,0.)), ri = vec3(fr.z,0.,-fr.x); float dist = length(cameraPosition.xz-iPos.xz), alto = smoothstep(.199,.479,dv.y), e2 = ${H}*alto; vec3 upv = vec3(-fr.x*sin(e2), cos(e2), -fr.z*sin(e2));
 vec2 pf = uPerf[int(iDat.y+.5)*8+int(canto.y+.5)], pq = alto > 0. ? vec2(canto.x, canto.z)*.497 : vec2(canto.x*pf.x, pf.y); float cs = cos(iDat.x), sn = sin(iDat.x); vec2 ft = vec2(fr.x*cs-fr.z*sn, fr.x*sn+fr.z*cs);
 float az = fract(atan(ft.y,ft.x)*.15915494+1.)*${IMP.az}., k0 = floor(az), fk = az-k0; vec2 pt = pq+.5; vFr = vec4(quadro(mod(k0,${IMP.az}.),pt), quadro(mod(k0+1.,${IMP.az}.),pt)); vHi = vec4(quadro(12.+mod(floor(az/3.+.5),4.),pt), dot(-dv,uSolW), 0.);
 vPeso = vec4(smoothstep(.36,.64,fk), alto, uAlc.x <= 0. || iDat.y > 9.5 ? 1. : smoothstep(uAlc.x, uAlc.y, dist), iDat.y); vGiro = vec4(cs, sn, pq); vTinta = iCor; vec3 transformed = pc + (ri*pq.x + upv*pq.y)*iPos.w; if (vPeso.z <= 0.) transformed = vec3(0.,-9999.,0.);`);
    luzLeve(s, amb, sol, `
 vec3 nt = textureLod(uNor, vec3(uvq, vPeso.w), max(mip-1.,0.)).xyz*2.-1., nW = normalize(vec3(nt.x*vGiro.x+nt.z*vGiro.y, nt.y, -nt.x*vGiro.y+nt.z*vGiro.x));
 vec3 saida = luzFolha(diffuseColor.rgb, dot(nW,uSolW), max(vHi.z,0.), folha, 1., .6, directionalLights[0].color*sombraVeg(), ambiente(nW), .8, .84);`, { pars: 'uniform sampler2DArray uCor, uNor; varying vec4 vFr, vPeso, vGiro, vHi; varying vec3 vTinta;' });
    // um só quadro por píxel (a passagem entre vistas é tramada); LOD à mão porque o quadro muda de píxel para píxel
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `vec2 pxa = dFdx(vFr.xy)*${bk.imp}., pxb = dFdy(vFr.xy)*${bk.imp}.; float mip = clamp(.5*log2(max(dot(pxa,pxa),dot(pxb,pxb))+1e-6),0.,5.), rd = ruidoT(gl_FragCoord.xy); if (rd > vPeso.z) discard;
 vec2 uvq = fract(rd*7.13+.31) < vPeso.y ? vHi.xy : fract(rd*3.77+.17) < vPeso.x ? vFr.zw : vFr.xy; vec4 tx = textureLod(uCor, vec3(uvq, vPeso.w), mip); vec3 cl = tx.rgb*tx.rgb; float folha = smoothstep(.95,1.12,cl.g/max(cl.r,1e-4));
 diffuseColor.rgb = cl*mix(vec3(1.),vTinta,folha); vec2 bq = abs(vGiro.zw); diffuseColor.a = tx.a*(1.+mip*.4)*step(max(bq.x,bq.y), .497-.0045*exp2(mip));`); };
  m.customProgramCacheKey = () => 'imp-leve'; return m;
}

export function createForest({ track, species, bake, trees, vines, uTime, quality, sunDir, amb }) {
  const g = new THREE.Group(), mv = eMovel(quality), Q = por({ alta: [62, 165], media: [42, 115], baixa: [26, 75], movel: [16, 48] }, quality), [R0, R1] = Q, B0 = mv ? 3 : 8, B1 = mv ? 5 : 16, N = trees.length, nS = species.length, VIEWS = mv ? 1 : 2;
  const M = new Float32Array(N * 16), T = new Float32Array(N * 4), e = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  trees.forEach((t, i) => { e.compose(v.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.yaw), sc.setScalar(t.s)); e.toArray(M, i * 16); T.set([t.r, t.g, t.b, t.p], i * 4); });
  // grelha para procurar vizinhas
  const CS = 32, grid = new Map(); trees.forEach((t, i) => { const k = Math.floor(t.x / CS) * 4096 + Math.floor(t.z / CS); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i); });
  const uVeg = { uTime, uCor: { value: bake.cor }, uNor: { value: bake.nor }, uTransl: { value: 1 } }, sombraV = sombraVegetacao(uVeg), arv = { value: null }, sombraI = sombraImpostor(bake, sunDir, arv), range = { value: new THREE.Vector4(R1 - B1, R1, 0, 0) }, CAP = mv ? [90, 320] : [320, 1100], tL = [treeMaterial(bake, uVeg, amb, sunDir, true), treeMaterial(bake, uVeg, amb, sunDir, false)], perfis = species.map(silhueta), imL = impostorMaterial(bake, range, amb, sunDir, perfis.flatMap((p) => [...p.escada, ...p.caixa]), arv);
  const zoom = [1, 1], camPos = Array.from({ length: VIEWS }, () => new THREE.Vector3(1e9, 0, 0)), cp = new THREE.Vector3(); let nViews = 0;
  const viewOf = (cam) => { cp.setFromMatrixPosition(cam.matrixWorld); let b = -1, bd = 9; for (let i = 0; i < nViews; i++) { const d = camPos[i].distanceToSquared(cp); if (d < bd) { bd = d; b = i; } } return b; };
  const sets = []; for (let w = 0; w < VIEWS; w++) for (let s = 0; s < nS; s++) for (let l = 0; l < 2 && !species[s].far; l++) { // l: 0 = perto, 1 = média
    const src = species[s].lod[l === 0 ? 0 : 1], geo = new THREE.BufferGeometry(); for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]); geo.setIndex(src.index); const cap = CAP[l], tA = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), fA = new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1); tA.setUsage(THREE.DynamicDrawUsage); fA.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iTint', tA); geo.setAttribute('iFade', fA);
    const o = new THREE.InstancedMesh(geo, tL[l], cap); o.renderOrder = l ? -0.95 : -1; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.castShadow = false; o.receiveShadow = true; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); o.frustumCulled = false; o.count = 0; o.name = `arv-${species[s].id}-${l}-v${w}`;
    const S = { o, w, s, l, n: 0, cap, m: o.instanceMatrix, t: tA, f: fA }; o.userData.nature = S; o.onBeforeRender = (r, sn, cam) => { o.count = viewOf(cam) === w ? S.n : 0; }; o.onAfterRender = () => { o.count = 0; }; sets.push(S); g.add(o); }
  const nM = species.filter((x) => !x.far).length, set = (w, s, l) => sets[(w * nM + s) * 2 + l], put = (S, i, fade) => { if (S.n >= S.cap) return; const n = S.n++, a = S.m.array, b = S.t.array; for (let k = 0, x = n * 16, y = i * 16; k < 16; k++) a[x + k] = M[y + k]; for (let k = 0, x = n * 4, y = i * 4; k < 4; k++) b[x + k] = T[y + k]; S.f.array[n] = fade; };
  // impostores em blocos (120 m perto da pista, 400 m longe), todos na mesma malha e seguidos na ordem de uma curva de Hilbert: blocos vizinhos fazem um só troço de índices
  const hilbert = (x, y) => { let d = 0; for (let q = 2048; q > 0; q >>= 1) { const a = x & q ? 1 : 0, b = y & q ? 1 : 0; d = d * 4 + ((3 * a) ^ b); if (!b) { if (a) { x = 4095 - x; y = 4095 - y; } const t = x; x = y; y = t; } } return d; };
  const cells = new Map(); trees.forEach((t, i) => { const c = track.roughDistance(t.x, t.z) < 420 ? 120 : 400, a = Math.floor(t.x / c), b = Math.floor(t.z / c), k = `${c}:${a}:${b}`; let l = cells.get(k); if (!l) { cells.set(k, (l = [])); l.h = hilbert(2048 + Math.floor((a + 0.5) * c / 30), 2048 + Math.floor((b + 0.5) * c / 30)); } l.push(i); });
  const imps = []; { const W = 1536, H = Math.max(1, Math.ceil(N * 3 / W)), D = new Float32Array(W * H * 4), I = new Uint32Array(N * 24), pecas = [], CX = N * 18; let j = 0; // índices: primeiro todas as escadas (justas à copa, 6 triângulos), depois todas as caixas (2 triângulos)
    for (const l of [...cells.values()].sort((a, b) => a.h - b.h)) { const n = l.length, j0 = j, box = new THREE.Box3(); let fixas = false;
      for (const i of l) { const t = trees[i], sp = species[t.sp], S = sp.size * t.s, v0 = j * 12; if (t.sp > 9.5) fixas = true; D.set([t.x, t.y, t.z, S, t.yaw, t.sp, t.s, t.p, t.r, t.g, t.b, 1], j * 12); box.expandByPoint(v.set(t.x - S * 0.6, t.y - 1, t.z - S * 0.6)).expandByPoint(v.set(t.x + S * 0.6, t.y + S, t.z + S * 0.6));
        for (let r = 0; r < 4; r++) { const a = v0 + (r < 3 ? r * 2 : 8); I.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], r < 3 ? j * 18 + r * 6 : CX + j * 6); } j++; }
      pecas.push({ box, salta: !fixas, niveis: [[mv ? 90 : 420, j0 * 18, n * 18], [1e9, CX + j0 * 6, n * 6]], sombra: [1e9, CX + j0 * 6, n * 6] }); }
    const tex = (arv.value = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType)); tex.needsUpdate = true; const geo = new THREE.BufferGeometry(); geo.setIndex(new THREE.BufferAttribute(I, 1));
    if (N) { const o = new Fusao(geo, imL, pecas, { antes: (r, cam) => { const w = viewOf(cam); range.value.x = w < 0 ? -1 : R1 * zoom[w] - B1; range.value.y = w < 0 ? 0 : R1 * zoom[w]; o.desde = Math.max(0, range.value.x); } }); o.name = 'impostores'; o.renderOrder = -0.85; o.receiveShadow = true; o.castShadow = true; o.customDepthMaterial = sombraI; o.layers.enable(2); imps.push(o); g.add(o); } }
  // vinhas: blocos fixos
  const vg = vinhaTroco(0), vp = vinhaTroco(1), vm = [], pes = []; { const by = new Map(); for (const t of vines) { const k = `${Math.floor(t.x / 90)}:${Math.floor(t.z / 140)}`; let l = by.get(k); if (!l) by.set(k, (l = [])); l.push(t); } const E = new THREE.Euler(0, 0, 0, 'YXZ');
    for (const l of by.values()) for (const src of [vg, vp]) { const geo = new THREE.BufferGeometry(); for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]); geo.setIndex(src.index); const n = l.length, tA = new Float32Array(n * 4); geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(tA, 4)); geo.setAttribute('iFade', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1)); const o = new THREE.InstancedMesh(geo, tL[1], n); o.customDepthMaterial = sombraV; o.castShadow = true; o.receiveShadow = true; o.name = 'vinha'; l.forEach((t, i) => { q.setFromEuler(E.set(0, -t.dir, 0)); e.compose(v.set(t.x, t.y, t.z), q, sc.set(1, 0.92 + 0.16 * t.v, 1)); e.elements[1] = Math.tan(t.pitch); // cisalhamento: segue o declive com os postes direitos
         o.setMatrixAt(i, e); tA.set([t.v, t.v, t.v * 0.95, (i * 0.37) % 1], i * 4); }); o.computeBoundingSphere(); if (src === vp) { o.castShadow = false; pes.push(o); } vm.push(o); g.add(o); } }
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), Hs = species.map((s) => s.H), Ss = species.map((s) => s.size);
  const cand = [], dist = new Float32Array(N); 
  function update(cameras) {
    nViews = 0; for (const S of sets) S.n = 0; const list = Array.isArray(cameras) ? cameras : cameras ? [cameras] : [];
    for (let w = 0; w < Math.min(VIEWS, list.length); w++) { const cam = list[w].camera || list[w]; cam.updateMatrixWorld(); camPos[w].setFromMatrixPosition(cam.matrixWorld); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); nViews = w + 1; const zk = zoom[w] = Math.max(0.75, Math.min(2.4, 0.5774 * (cam.projectionMatrix.elements[5] || 1.73))), R0 = Q[0] * zk, R1 = Q[1] * zk; cand.length = 0; const X = camPos[w].x, Z = camPos[w].z, a0 = Math.floor((X - R1) / CS), a1 = Math.floor((X + R1) / CS), b0 = Math.floor((Z - R1) / CS), b1 = Math.floor((Z + R1) / CS);
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const l = grid.get(a * 4096 + b); if (!l) continue; for (let j = 0; j < l.length; j++) { const i = l[j], t = trees[i], dx = t.x - X, dz = t.z - Z, d = Math.sqrt(dx * dx + dz * dz); if (d >= R1) continue; const s = t.sp; if (s >= nM) continue;
        sph.center.set(t.x, t.y + Hs[s] * t.s * 0.5, t.z); sph.radius = Ss[s] * t.s * 0.72; if (!fr.intersectsSphere(sph)) continue;
        cand.push(i); dist[i] = d; } }
      cand.sort((x, y) => dist[x] - dist[y]); for (let j = 0; j < cand.length; j++) { const i = cand[j], d = dist[i], s = trees[i].sp; if (d < R0) put(set(w, s, 0), i, d < R0 - B0 ? 1 : Math.max(0.001, 1 - (d - R0 + B0) / B0)); if (d > R0 - B0) { const f = d < R0 ? -(1 - (d - R0 + B0) / B0) : d > R1 - B1 ? 1 : 1; put(set(w, s, 1), i, d > R1 - B1 ? -smooth((d - R1 + B1) / B1) : f); } } }
    for (const S of sets) { S.o.visible = S.n > 0; if (!S.n) continue; for (const [a, k] of [[S.m, 16], [S.t, 4], [S.f, 1]]) { a.clearUpdateRanges(); a.addUpdateRange(0, S.n * k); a.needsUpdate = true; } }
  }
  /** Antes de cada desenho da cena: só ficam visíveis as árvores escolhidas para essa câmara (as da outra vista gastavam uma preparação completa para nada). null = repor. */
  const vista = (cam) => { const w = cam ? viewOf(cam) : -1; for (let i = 0; i < sets.length; i++) { const S = sets[i]; S.o.visible = S.n > 0 && (w < 0 || S.w === w); }
    if (cam) cp.setFromMatrixPosition(cam.matrixWorld); for (let i = 0; i < pes.length; i++) { const b = pes[i].boundingSphere; pes[i].visible = !cam || cp.distanceTo(b.center) < b.radius + 70; } }; // pés das vinhas: só ao perto
  const smooth = (t) => Math.max(1e-4, t * t * (3 - 2 * t));
  const im32 = sets.reduce((a, S) => a + S.cap * 84, 0) + N * 144;
  return { group: g, update, vista, counts: { trees: N, vines: vines.length, impostorCells: cells.size }, vram: im32, sets, dispose() { for (const m of [...tL, imL, sombraV, sombraI]) m.dispose(); for (const S of sets) { S.o.geometry.dispose(); S.o.dispose(); } for (const o of [...imps, ...vm]) { o.geometry.dispose(); o.dispose?.(); } vg.dispose(); vp.dispose(); for (const s of species) s.lod.forEach((x) => x.dispose()); arv.value.dispose(); } };
}
