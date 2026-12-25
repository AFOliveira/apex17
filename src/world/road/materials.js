// Materiais do chão: MeshStandardMaterial com onBeforeCompile (recebem sol, sombras, IBL e névoa como o resto do jogo).
import { getTrack } from '../../core/track.js';
import * as THREE from 'three';
import { COMMON, RELVA, LEITO } from './glsl.js';
import { WEAR } from './textures.js';

const f = (x) => { const s = String(+x.toFixed(Math.abs(x) < .01 ? 9 : 5)); return /[.e]/.test(s) ? s : s + '.'; };

const LEVE = '#define LEVE\n'; // níveis baixa e media: menos leituras de textura por píxel, com os ruídos já combinados

function patch(mat, key, uniforms, { vpars, vmain, fpars, fmain, normal }) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vpars).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vmain);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\n' + COMMON + fpars)
      .replace('#include <map_fragment>', 'float gRug = .9, gAO = 1., gEsp = 1.; vec3 gN = vec3(0., 0., 1.);\n' + fmain)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRug;')
      .replace('#include <normal_fragment_maps>', normal)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 *= gEsp; material.specularColor *= gEsp;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO * gAO;');
  };
  const pista = getTrack().id; mat.customProgramCacheKey = () => 'estrada-' + pista + '-' + key; /* o código da estrada leva medidas da pista */ return mat;
}

/** Asfalto + corretores + pinturas. */
export function roadMaterial(track, tex, wear, o) {
  const L = track.length, drs = track.drsZones, lines = []; for (const z of drs) lines.push([z.sDetect, 0], [z.sStart, 1]);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const u = { uAsf: { value: tex.asfalto }, uMacro: { value: tex.macro }, uDesg: { value: wear }, uRuido: { value: tex.ruido }, uSolo: { value: tex.solo }, uDrs: { value: lines.map(([s]) => s) } }; if (o.leve) u.uPav = { value: tex.pavimento };
  return patch(m, 'pista' + (o.leve ? '-leve' : ''), u, {
    vpars: 'attribute vec3 aTan; attribute vec4 aSD; attribute vec4 aLn; varying vec4 vSD; varying vec4 vLn; varying vec3 vTg; varying vec3 vWn;',
    vmain: 'vSD = aSD; vLn = aLn; vTg = normalMatrix * aTan;',
    fpars: `${o.leve ? LEVE + 'uniform sampler2D uPav;' : ''}
varying vec4 vSD; varying vec4 vLn; varying vec3 vTg;
uniform sampler2DArray uAsf; uniform sampler2DArray uSolo; uniform sampler2D uMacro; uniform sampler2D uDesg; uniform sampler2D uRuido; uniform float uDrs[${lines.length}];
const float LP = ${f(L)};
// tinta: cobertura c -> cobertura gasta; g = grão do asfalto (0..1), u = uso (0..1)
float gasta(float c, float g, float n, float u) { return c * smoothstep(-.12, .30, 1.05 - u * .75 - (g * .55 + n * .45) * (.25 + u * .9)); }
`,
    fmain: `
vec2 T = vSD.xy; float s = vSD.z, d = vSD.y; if (s > LP * .5) s -= LP;
vec2 fw = max(vec2(length(vec2(dFdx(vSD.x), dFdy(vSD.x))), length(vec2(dFdx(d), dFdy(d)))), 1e-4);
float dist = length(vViewPosition);
#ifdef LEVE
vec4 pv = texture2D(uPav, vec2(T.x / 100., (d + 9.) / 18.)), nz = pv.aaaa, nf = pv.gggg; // R tom, G ruído de 6 m, B estrias, A ruído de 50 m
#else
vec4 nz = texture2D(uRuido, T / 50.), nf = texture2D(uRuido, T / 6.25 + .31);
#endif
if (vSD.w > 1.) { // ---------- corretor
  float u = clamp(vSD.w - 2., 0., 1.);
  vec4 a = texture(uAsf, vec3(T / 1.6, 1.)); vec4 bt = texture(uSolo, vec3(T / 2.5, SOLO_BETAO));
  float bl = T.x / 1.25, fb = fw.x / 1.25, st = clamp((abs(fract(bl * .5) * 2. - 1.) - .5) / max(fb, .012) + .5, 0., 1.); st = mix(st, .5, smoothstep(.7, 1.6, fb));
  // dentes: rampa em serra transversal ao carro, a cada 0,25 m
  float pt = T.x / .3125, ft = fract(pt), fp = fw.x / .3125, kf = smoothstep(.34, .10, fp), dente = smoothstep(.20, .23, u) * (1. - smoothstep(.815, .845, u));
  float fq = fract(pt + .16) - .5, dq = abs(fq), bor = .03 + .5 * fp, cr = 1. - smoothstep(.30 - bor, .30 + bor, dq); // topo do dente; o resto é o vão
  float ew = .035 + fp * .9, dh = -sign(fq) * smoothstep(.31 - ew, .31, dq) * (1. - smoothstep(.31, .31 + ew, dq)) * min(1., .07 / ew) * kf * dente;
  vec3 verm = vLn.w > .5 ? vec3(.006, .045, .200) : vec3(.385, .008, .007), bra = vec3(.62, .615, .59);
  vec3 tinta = mix(bra, verm, st);
  float uso = .30 + .45 * nz.r + .35 * (1. - smoothstep(.0, .5, u)), g = clamp(a.r, 0., 1.);
  float cob = smoothstep(.0, .22, 1.18 - uso * .62 - g * .52 - nf.g * .30);
  vec3 cim = vec3(.215, .205, .185) * (.55 + a.r * .9) * (.8 + .4 * bt.r / .45);
  vec3 col = mix(cim, tinta * (.80 + .40 * a.r) * (.84 + .28 * nz.g), cob);
  // borracha dos carros que sobem o corretor, em riscos longos
  float rb = texture2D(uRuido, vec2(T.x / 40., u * .55 + .2)).g, borr = smoothstep(.42, .85, rb) * smoothstep(.95, .35, u) * (.55 + .45 * vLn.z) ;
  col = mix(col, vec3(.030), borr * .62 * mix(1., .55 + .65 * cr, kf * dente));
  float suj = smoothstep(.80, 1., u) * .5 + nf.r * .18; col = mix(col, vec3(.135, .110, .072), suj * .55);
  float ao = mix(mix(1., .86, dente * (1. - kf)), mix(.46, 1.05, cr), dente * kf); ao *= mix(.75, 1., smoothstep(0., .03, u));
  diffuseColor.rgb = col * ao; gAO = ao; gRug = mix(.86, .56, cob * (1. - .5 * nf.g)) - .06 * borr;
  gN = vec3(-dh * .85 + (a.b * 2. - 1.) * .32, (a.a * 2. - 1.) * .32, 1.);
} else { // ---------- asfalto
  float hw = vLn.y, ad = abs(d), brk = vLn.z;
  // duas leituras do mesmo grão (uma rodada) trocadas por ruído: não se vê a repetição
  vec4 a0 = texture(uAsf, vec3(T / 1.25, 0.)), a1 = texture(uAsf, vec3(roda53(T) / 1.6 + .37, 0.)); a1.ba = desroda53(a1.ba * 2. - 1.) * .5 + .5;
  float mz = smoothstep(.40, .60, nf.r + (a0.r - a1.r) * .35); vec4 a = mix(a0, a1, mz);
  vec2 dg = texture2D(uDesg, vec2(vSD.z / LP, (d + ${f(WEAR.half)}) / ${f(WEAR.half * 2)})).rg;
  float borr = dg.r / .72, tom = (dg.g - .5) * 2.;
#ifdef LEVE
  vec4 a2 = a1; float es = pv.a, es2 = pv.b, apara = smoothstep(.76, .90, a1.r);
  vec3 base = vec3(.0900, .0908, .0885) * (1. + tom * 1.1) * pv.r * 2.;
#else
  vec4 a2 = texture(uAsf, vec3(T / 3.2 + .21, 0.)); // manchas do agregado a meia escala
  float es = texture2D(uRuido, vec2(T.x / 100., d / 4.7 + .3)).g, es2 = texture2D(uRuido, vec2(T.x / 25., d / 1.1)).r; // estrias ao longo da pista
  vec4 mc = texture2D(uMacro, T / 25.), mc2 = texture2D(uMacro, roda53(T) / 80. + .4);
  float apara = smoothstep(.80, .92, texture2D(uRuido, T / 1.25).a);
  // tom base: asfalto de corrida cinzento, agregado claro a sair com o uso
  vec3 base = vec3(.0900, .0908, .0885) * (1. + tom * 1.1) * (.92 + .16 * nz.r) * (.96 + .08 * nf.g) * (.86 + .28 * es) * (.92 + .16 * es2);
  base *= mix(1., mc.r * 2., .22) * mix(1., mc2.r * 2., .22);
#endif
  float grao = a.r * 2.; base *= mix(1., grao, .92) * mix(1., a2.r * 2., .42);
  base *= mix(vec3(1.), vec3(1.05, 1., .93), smoothstep(.5, .9, nz.g) * .6);
  // borracha: escurece, alisa e entope o grão; as pontas claras do agregado continuam a ver-se
  float gb = clamp(borr * (1.22 - .40 * grao * (1. - borr * .55)) * (.80 + .40 * es2), 0., 1.);
  float ld = abs(d - vLn.x), limpo = smoothstep(1.6, 5., ld); base *= 1. + .12 * limpo;
  float mar = apara * smoothstep(1.8, 3., ld) * smoothstep(6.5, 3.6, ld) * (.25 + .75 * vLn.z) * smoothstep(.35, .7, es); // aparas de borracha fora da linha
  vec3 col = mix(base, vec3(.0215, .0215, .0225) * (.70 + .6 * grao), min(.92, gb * .90)); col = mix(col, vec3(.02), mar * .6);
  float rug = mix(.79, .93, a.g); rug = mix(rug, .60 + .14 * a.g, min(1., gb * 1.05)); float nk = mix(.80, .42, min(1., gb));
  // juntas longitudinais das faixas da pavimentadora e transversais dos dias de obra
  float lw = hw * .5, lx = d + hw + (nf.g - .5) * .022, j0 = lx - lw * floor(lx / lw + .5); float jl = ad < hw - 1. ? faixa(j0, -.008, .008, fw.y) : 0.;
  float cel = floor(T.x / 50.), js = (h11(cel + 3.) * .8 + .1) * 50., jt = T.x - cel * 50. - js + (nf.g - .5) * .05; float jtc = h11(cel + 17.) > .45 ? faixa(jt, -.014, .014, fw.x) : 0.;
  jl *= smoothstep(.25, .6, es) * .8; float junta = max(jl, jtc) * (.35 + .65 * nf.g);
  // fissuras seladas com betume: linhas sinuosas, raras
  float cf = floor(T.x / 40.), rf = h11(cf + 41.); float fis = 0., fisb = 0.;
  if (rf > .52) { float x0 = (.2 + .6 * h11(cf + 7.)) * 40., len = 2.5 + 7. * h11(cf + 9.), dc = (h11(cf + 5.) - .5) * 1.5 * hw, px = T.x - cf * 40. - x0; bool tr = rf > .80;
    if (tr ? abs(px) < 1. + fw.x : abs(px) < len && abs(d - dc) < 1. + fw.y) { // só na faixa por onde a fissura pode passar
    float ca = tr ? d : px, lo = max(0., log2(max(fw.x, fw.y) * 28.)), wv = (textureLod(uRuido, vec2(ca / 9., rf), lo).r - .5) * 1.7 + (textureLod(uRuido, vec2(ca / 2.3, rf * 3.), lo + 2.).g - .5) * .07;
    float q = tr ? px + wv : d - dc + wv, fq = tr ? fw.x : fw.y, ends = tr ? 1. - smoothstep(len * .4, len * .5, abs(d - dc)) : 1. - smoothstep(len * .8, len, abs(px));
    float lf = .010 + .012 * nf.r; fis = faixa(q, -lf, lf, fq * 1.1) * ends; } }
  col = mix(col, vec3(.020, .020, .022), max(junta * .72, fis * .9)); rug = mix(rug, .66, fis * .85); nk *= 1. - .85 * fis;
  // ---------- pinturas
  float pt = 0.; float bo = hw - ad; pt = faixa(bo, .06, .24, fw.y); float usoL = .26 + .38 * nz.g + .55 * smoothstep(.25, .9, borr);
  float ptb = 0.; // marcas transversais (grelha, meta, DRS)
  ${o.slotsGLSL}
  ${lines.map((_, i) => `{ float ds = s - (uDrs[${i}] > LP * .5 ? uDrs[${i}] - LP : uDrs[${i}]); ptb = max(ptb, faixa(ds, ${i % 2 ? '-.15, .15' : '-.10, .10'}, fw.x) * step(ad, hw - .3)${i % 2 ? '' : ' * .9'}); }`).join('\n  ')}
  float meta = 0., metaP = 0.; if (abs(s) < 1.6) { metaP = faixa(s, -.8, .8, fw.x) * step(ad, hw - .06); meta = mix(xadrez(vec2(s + .8, d + 40.) / .4, max(fw / .4, .001)), .5, smoothstep(.8, 2., max(fw.x, fw.y) / .4)); ptb = max(ptb, faixa(abs(s), .98, 1.13, fw.x) * step(ad, hw - .06)); }
  float cobL = gasta(max(pt, ptb), clamp(a.r, 0., 1.), nf.g, clamp(usoL, 0., 1.));
  vec3 branco = vec3(.66, .66, .64) * (.86 + .22 * a.r) * (.90 + .16 * nf.r); branco = mix(branco, vec3(.07), min(.72, gb * .62));
  col = mix(col, branco, cobL); rug = mix(rug, .60, cobL * .8); nk *= 1. - .45 * cobL;
  if (metaP > 0.) { float cm = gasta(metaP, clamp(a.r, 0., 1.), nf.g, .30 + .4 * borr); vec3 cx = mix(vec3(.022), branco, meta); col = mix(col, cx, cm); rug = mix(rug, .58, cm * .8); }
  // pó, areia e relva à beira
  float bd = smoothstep(.55, -.02, bo + (nf.r - .5) * .55 + (a.r - .5) * .18); col = mix(col, vec3(.118, .098, .064) * (.7 + .6 * a.r), bd * .55); rug = mix(rug, .95, bd);
  float mg = smoothstep(4., .2, bo) * .16 * nz.g; col = mix(col, vec3(.140, .125, .100), mg);
  diffuseColor.rgb = col; gRug = clamp(rug + .05 * smoothstep(8., 60., dist) * (1. - gb), .3, 1.);
  gAO = mix(1., clamp(.55 + a.r * .62, .4, 1.08), .7);
  gN = vec3((a.ba * 2. - 1.) * nk + (a2.ba * 2. - 1.) * .18, 1.);
}`,
    normal: 'vec3 Tg = normalize(vTg - normal * dot(vTg, normal)), Bt = cross(normal, Tg); normal = normalize(Tg * gN.x + Bt * gN.y + normal * gN.z);',
  });
}

/** Relva, gravilha, asfalto de escapatória, boxes (VERGE) e terreno (TERRAIN) no mesmo código. */
export function groundMaterial(track, tex, maps, { terrain, pit, leve }) {
  const T = track.terrain, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const u = { uSolo: { value: tex.solo }, uSoloN: { value: tex.soloN }, uRuido: { value: tex.ruido }, uCob: { value: maps.cov }, uTnor: { value: maps.nor }, ...(terrain ? {} : { uAsf: { value: tex.asfalto }, uMacro: { value: tex.macro } }) };
  const def = (terrain ? '#define TERRENO\n' : '') + (leve ? LEVE : '');
  return patch(m, (terrain ? 'terreno' : 'berma') + (leve ? '-leve' : ''), u, {
    vpars: `${def}attribute vec2 aOr; varying vec2 vW; varying vec2 vWa; varying vec3 vWp;
#ifndef TERRENO
attribute vec4 aSD; attribute vec4 aM; attribute vec2 aLat; varying vec4 vSD; varying vec4 vM; varying vec2 vLat;
#endif`,
    vmain: `vW = position.xz - aOr; vWa = position.xz; vWp = position;
#ifndef TERRENO
vSD = aSD; vM = aM; vLat = aLat;
#endif`,
    fpars: `${def}${RELVA}${LEITO}
varying vec2 vW; varying vec2 vWa; varying vec3 vWp;
uniform sampler2DArray uSolo; uniform sampler2DArray uSoloN; uniform sampler2D uCob; uniform sampler2D uTnor;
#ifndef TERRENO
varying vec4 vSD; varying vec4 vM; varying vec2 vLat; uniform sampler2DArray uAsf; uniform sampler2D uMacro;
vec2 gT2W(vec2 n) { return vec2(-vLat.y, vLat.x) * n.x + vLat * n.y; } // tangente da pista -> (x, z) do mundo
const float LP = ${f(track.length)};
#endif
vec3 gMundo = vec3(0.); float gMm = 0.; // normal larga do mapa de terreno
// leituras dentro de ramos: gradientes explícitos (calculados fora)
#define SW(P, C) textureGrad(uSolo, vec3(vW / (P), C), dWx / (P), dWy / (P))
#define SR(P, O, C) textureGrad(uSolo, vec3(wr / (P) + (O), C), rWx / (P), rWy / (P))
#define NW(P, C) textureGrad(uSoloN, vec3(vW / (P), C), dWx / (P), dWy / (P))
#define NR(P, O, C) textureGrad(uSoloN, vec3(wr / (P) + (O), C), rWx / (P), rWy / (P))
#define AT(P, O, C) textureGrad(uAsf, vec3(T / (P) + (O), C), dTx / (P), dTy / (P))
#define AR(P, O, C) textureGrad(uAsf, vec3(roda53(T) / (P) + (O), C), roda53(dTx) / (P), roda53(dTy) / (P))
#define ESC vec2(${f(1 / ((T.w - 1) * T.cell))}, ${f(1 / ((T.h - 1) * T.cell))})
#define MT(P, O) textureGrad(uMacro, T / (P) + (O), dTx / (P), dTy / (P))
`,
    fmain: `
vec2 wr = roda53(vW), dWx = dFdx(vW), dWy = dFdy(vW), rWx = roda53(dWx), rWy = roda53(dWy);
float dist = length(vViewPosition); vec2 tuv = (vWa - vec2(${f(T.x0)}, ${f(T.z0)})) / vec2(${f((T.w - 1) * T.cell)}, ${f((T.h - 1) * T.cell)});
vec4 tn = texture2D(uTnor, tuv);
#ifdef LEVE
vec4 rn = relvaRuidoX(vWa, tn.a);
#else
vec4 rn = relvaRuido(vWa);
#endif
vec4 nf = texture2D(uRuido, vW / 5. + .13);
float corte = 0., fx = 0.;
#ifndef TERRENO
float ad = abs(vSD.y); corte = smoothstep(0., 9., vM.w) * smoothstep(-14., -1., vM.z); fx = faixasCorte(vSD.w + .6, length(vec2(dFdx(vSD.w), dFdy(vSD.w))));
#endif
// ---------- relva
#if defined(LEVE) && defined(TERRENO)
// terreno: fora dos muros só há relva brava, e o pormenor dela só se vê de perto
float pto = smoothstep(90., 50., dist), hR = .5; vec3 rel = vec3(1.); vec2 nn = vec2(0.);
if (pto > 0.) { vec4 g1 = SR(2., 0., SOLO_BRAVA), gn1 = NR(2., 0., N_BRAVA); rel = g1.rgb / vec3(.116, .147, .0315); rel = mix(vec3(1.), mix(vec3(dot(rel, vec3(.3, .6, .1))), rel, .45), pto); hR = mix(.5, g1.a, pto); nn = desroda53(gn1.xy * 2. - 1.) * pto; }
rel *= mix(1., dot(texture(uSolo, vec3(wr / 8. + .2, SOLO_BRAVA)).rgb, vec3(3.4)), .5);
#else
#ifdef LEVE
vec4 g0 = texture(uSolo, vec3(vW / 1.25, SOLO_RELVA)), g1 = texture(uSolo, vec3(wr / 2., SOLO_BRAVA)), gn0 = texture(uSoloN, vec3(vW / 1.25, N_RELVA)), gn1 = gn0;
#else
vec4 g0 = texture(uSolo, vec3(vW / 1.25, SOLO_RELVA)), g1 = texture(uSolo, vec3(roda53(vW) / 2., SOLO_BRAVA)); vec4 gn0 = texture(uSoloN, vec3(vW / 1.25, N_RELVA)), gn1 = texture(uSoloN, vec3(roda53(vW) / 2., N_BRAVA));
gn1.xy = desroda53(gn1.xy * 2. - 1.) * .5 + .5;
#endif
float br = clamp((1. - corte) * 1.1 + smoothstep(.55, .85, rn.z) * .6 + (g1.a - g0.a) * .4 - .1, 0., 1.);
vec3 rel = mix(g0.rgb / vec3(.107, .187, .021), g1.rgb / vec3(.116, .147, .0315), br); rel = mix(vec3(dot(rel, vec3(.3, .6, .1))), rel, .45);
rel *= mix(1., dot(texture(uSolo, vec3(wr / 8. + .2, SOLO_BRAVA)).rgb, vec3(3.4)), .42);
#ifndef LEVE
rel *= mix(1., dot(texture(uSolo, vec3(vW / 25. + .6, SOLO_BRAVA)).rgb, vec3(3.4)), .30);
#endif
vec2 nn = mix(gn0.xy, gn1.xy, br) * 2. - 1.; float hR = mix(g0.a, g1.a, br);
#endif
vec3 col = relvaTom(rn, corte, fx) * rel;
gRug = .93; gAO = .62 + .5 * hR; gEsp = .45; float nk = .85;
// ---------- encosta natural: seco, campos, rocha, areia
float longe = 1. - corte;
#ifndef TERRENO
longe *= smoothstep(12., 0., vM.w);
#endif
if (longe > .001) {
  vec4 cob = textureGrad(uCob, tuv, dWx * ESC, dWy * ESC);
  vec4 en = SW(100., SOLO_ENCOSTA), en2 = SR(40., .3, SOLO_ENCOSTA); vec3 ev = (en.rgb * .62 + en2.rgb * .38) / vec3(.0835, .0784, .0250); ev = mix(vec3(dot(ev, vec3(.33))), ev, .55);
  vec3 cn = col * mix(vec3(1.), ev, longe * mix(.38, .80, smoothstep(.3, .75, rn.y)));
  float sec = smoothstep(.35, .85, cob.g + (rn.y - .5) * .5 + (en2.a - .5) * .5); cn = mix(cn, vec3(.165, .138, .066) * (.55 + .9 * dot(rel, vec3(.33))) * (.75 + .5 * en.a), sec * .62 * longe);
  // campos cultivados discretos: parcelas com tons e sulcos próprios
  float cam = cob.a * longe; if (cam > .02) { vec2 pw = roda53(vWa + 900.) / vec2(150., 95.), ip = floor(pw), fp = fract(pw); float hp = h21(ip + 7.), bz = min(min(fp.x, 1. - fp.x) * 150., min(fp.y, 1. - fp.y) * 95.); float cv = smoothstep(.0, 5., bz - 3.) * step(.42, hp) * cam;
    vec3 cc = hp > .82 ? vec3(.205, .168, .072) : hp > .66 ? vec3(.135, .098, .060) : vec3(.070, .100, .028); float rowf = length(vec2(dFdx(pw.x), dFdy(pw.x))) * 150. / 2.6, row = (.5 + .5 * sin(pw.x * 150. * 6.2832 / 2.6)) ; row = mix(row, .5, smoothstep(.25, .8, rowf)); cn = mix(cn, cc * (.62 + .5 * dot(rel, vec3(.33)) * (.6 + .5 * row)) * (.85 + .3 * rn.y), cv * .78); cn *= 1. - .35 * cam * (1. - smoothstep(0., 2.5, abs(bz - 1.5))); }
  float ter = smoothstep(.62, .95, cob.g * .55 + rn.z * .5 + (en2.a - .5) * .35); if (ter > .004) cn = mix(cn, SW(20., SOLO_TERRA).rgb * vec3(.95, 1., 1.05), ter * .55 * longe);
  float ro = smoothstep(.25, .75, cob.r * 1.15 + (en.a - .5) * .5 * step(.02, cob.r)); if (ro > .01) { vec4 rc = SW(50., SOLO_ROCHA), rc2 = SR(16., 0., SOLO_ROCHA); vec4 rnr = NW(50., N_ROCHA); cn = mix(cn, (rc.rgb * .6 + rc2.rgb * .4) * vec3(.95, 1.02, 1.25), ro * longe); nn = mix(nn, rnr.xy * 2. - 1., ro); gAO = mix(gAO, .75 + .3 * rc.a, ro); gEsp = mix(gEsp, .8, ro); }
  float ar = smoothstep(.32, .62, cob.b + ((rn.w - .5) * .22 + (rn.y - .5) * .5) * step(.02, cob.b)); if (ar > .004) { vec3 sc = SW(16., SOLO_AREIA).rgb * vec3(1.55, 1.62, 1.75); sc *= mix(.52, 1., smoothstep(-2.9, -1.2, vWp.y)); cn = mix(cn, sc, ar * longe); nk *= 1. - .7 * ar * longe; }
  col = mix(col, cn, longe); col *= mix(1., .80 + .42 * tn.b, .8 * longe);
}
gN = vec3(nn * nk * smoothstep(120., 8., dist), 1.);
gMundo = vec3(tn.r * 2. - 1., 0., tn.g * 2. - 1.); gMundo.y = sqrt(max(.05, 1. - dot(gMundo.xz, gMundo.xz))); 
#ifdef TERRENO
gMm = .85;
#else
float s = vSD.z; if (s > LP * .5) s -= LP; vec2 T = vSD.xy, dTx = dFdx(T), dTy = dFdy(T); vec2 fw = max(vec2(length(vec2(dFdx(vSD.x), dFdy(vSD.x))), length(vec2(dFdx(vSD.y), dFdy(vSD.y)))), 1e-4);
gMm = .85 * smoothstep(-2., -14., vM.z);
// ---------- borda junto ao asfalto: terra batida e relva rala
float be = smoothstep(.55, .05, vSD.w + (nf.r - .5) * .9 + (hR - .5) * .5); if (be > .002) col = mix(col, SW(4., SOLO_TERRA).rgb * vec3(.72, .78, .85) * (.6 + .8 * hR), be * .75);
// ---------- gravilha / asfalto da escapatória
if (vM.x > -8.) {
  float wob = (nf.r - .5) * 1.5 + (rn.w - .5) * 2.2, kd = vM.y;
  if (kd < .5) {
    float bed = leito(vM.x + 1.2, vSD.w - .85, vM.z - .55, 5.) + wob * mix(.16, .40, smoothstep(.8, 4., vSD.w)); vec4 c0 = vec4(0.);
    float w = 0.; if (bed > -.78) { c0 = SW(.8, SOLO_GRAVILHA); w = smoothstep(-.22, .22, bed + (c0.a - hR) * .55); }
    if (w > .002) {
      vec4 c1 = SR(1.25, .3, SOLO_GRAVILHA), n0 = vec4(.5), n1 = n0;
      if (dist < 70.) { n0 = NW(.8, N_GRAVILHA); n1 = n0;
#ifndef LEVE
        n1 = NR(1.25, .3, N_GRAVILHA); n1.xy = desroda53(n1.xy * 2. - 1.) * .5 + .5;
#endif
      }
      float mg = smoothstep(.42, .58, nf.g); vec4 cc = mix(c0, c1, mg); vec2 ng = mix(n0.xy, n1.xy, mg) * 2. - 1.;
      // sulcos do ancinho, paralelos à pista, com ondulação
      float sp = .42, ph = (vSD.w + (rn.z - .5) * .55 + (nf.r - .5) * .06) / sp, fs = length(vec2(dFdx(ph), dFdy(ph))), k = smoothstep(.75, .2, fs) * smoothstep(.3, 1.6, bed) * (.55 + .6 * rn.w), sn = sin(ph * 6.2832), cs = cos(ph * 6.2832);
      vec4 cg = SR(5., .7, SOLO_GRAVILHA); vec3 gc = cc.rgb * mix(1., dot(cg.rgb, vec3(1.42)), .35) * vec3(1.08, .96, .90) * (.80 + .34 * rn.y + .16 * nf.r) * (.62 + .62 * cc.a) * (1. + .17 * sn * k); float umid = smoothstep(.55, .9, rn.x) * .22; gc *= 1. - umid; gc = mix(gc, vec3(.205, .165, .110), .22 * smoothstep(.6, .9, nf.b));
      col = mix(col, gc, w); hR = mix(hR, cc.a, w); gN = mix(gN, vec3(ng * 1.35 * smoothstep(70., 6., dist), 1.), w); float dl = -cs * k * .42 * sign(vSD.y); gN.xy += vLat * dl * w; gRug = mix(gRug, .96, w); gAO = mix(gAO, (.45 + .62 * cc.a) * (1. + .2 * sn * k), w); gEsp = mix(gEsp, .55, w);
      col *= 1. - .35 * w * smoothstep(.5, .0, bed);
    }
  } else {
    float bed = leito(vM.x + 1.2, vSD.w + 6., vM.z + 3., 3.) + wob * .10; vec4 a = vec4(.5); float w = 0.; if (bed > -.43) { a = AT(2.5, 0., 1.); w = smoothstep(-.12, .12, bed + (a.r - hR) * .3); }
    if (w > .002) {
#ifdef LEVE
      vec4 a1 = a;
#else
      vec4 a1 = AR(3.2, .2, 0.);
#endif
      vec4 mc = MT(25., .3); vec3 ac = vec3(.128, .126, .124) * (.62 + .76 * mix(a.r, a1.r, .4)) * mix(1., mc.r * 2., .6) * (.78 + .44 * rn.y); float arug = .88; vec2 an = mix(a.ba, a1.ba, .4) * 2. - 1.;
      // riscas pintadas: azul com filetes brancos junto à pista, depois barras espaçadas
      float e = vSD.w, us = .30 + .5 * nf.r, gg = clamp(a.r, 0., 1.), az = faixa(e, 1.6, 5.2, fw.y), br2 = max(faixa(e, 1.25, 1.5, fw.y), faixa(e, 5.3, 5.55, fw.y)); float e2 = e - 9., p2 = e2 - 6. * floor(e2 / 6.); float bar = e2 > 0. ? faixa(p2, 0., 1.5, fw.y) : 0., alt = step(.5, fract(floor(e2 / 6.) * .5));
      float gz = smoothstep(-.08, .30, 1.10 - us * .42 - gg * .62 - nf.g * .22) * smoothstep(1., 4., bed); float lm = .72 + .5 * a.r;
      ac = mix(ac, vec3(.012, .075, .215) * lm, az * gz * .92); ac = mix(ac, vec3(.55, .55, .53) * lm, br2 * gz * .92); ac = mix(ac, (alt > .5 ? vec3(.012, .075, .215) : vec3(.42, .028, .022)) * lm, bar * gz * .9); arug = mix(arug, .66, max(max(az, br2), bar) * gz);
      // marcas de pneus em escapatória
      float mk = texture2D(uRuido, vec2(T.x / 80., e / 9. + T.x * .0025)).g; ac *= 1. - .30 * smoothstep(.66, .92, mk);
      col = mix(col, ac, w); gN = mix(gN, vec3(gT2W(an) * .9, 1.), w); gRug = mix(gRug, arug, w); gAO = mix(gAO, 1., w); gEsp = mix(gEsp, 1., w);
    }
  }
}
${pit ? pitGLSL(track, pit) : ''}
#endif
diffuseColor.rgb = col;`,
    normal: `
{ vec3 Nw = normal; if (gMm > 0.) { vec3 mv = normalize((viewMatrix * vec4(gMundo, 0.)).xyz); Nw = normalize(mix(normal, mv, gMm)); }
vec3 ex = (viewMatrix * vec4(1., 0., 0., 0.)).xyz, ez = (viewMatrix * vec4(0., 0., 1., 0.)).xyz; normal = normalize(ex * gN.x + ez * gN.y + Nw * gN.z); }`,
  });
}

// Via das boxes: muro -> zona de sinalização em betão -> via rápida -> linha -> via de trabalho -> laje de betão das garagens -> paddock
function pitGLSL(track, p) {
  const mid = p.mid > track.length / 2 ? p.mid - track.length : p.mid;
  return `{ float pp = -vSD.y - ${f(p.d0)}, ps = s - ${f(mid)}, pl = ${f(p.half)} + 24. - abs(ps); if (pp > -1.5 && pl > -30.) {
  float cur = 14. + 60. * smoothstep(-2., 6., pl - 22.); float bed = min(min(pp + .4, pl + min(pp * 1.2, 16.) - 6.), cur - pp) + (nf.r - .5) * .03; float w = smoothstep(-.1, .1, bed);
  if (w > .002) {
    vec4 a = AT(2., 0., 1.), mc = MT(25., .6);
#ifdef LEVE
    vec4 a1 = a;
#else
    vec4 a1 = AR(2.5, .2, 0.);
#endif
    float betao = max(faixa(pp, -1., 2.2, fw.y), pp < 32.2 ? smoothstep(10.4 - fw.y, 10.4 + fw.y, pp) : 0.); vec4 bt = vec4(.2, .169, .115, 1.), bn = vec4(.5);
    if (betao > .001) { bt = textureGrad(uSolo, vec3(T / 4., SOLO_BETAO), dTx / 4., dTy / 4.); bn = textureGrad(uSoloN, vec3(T / 4., N_BETAO), dTx / 4., dTy / 4.); }
    vec3 ac = vec3(.092, .091, .092) * (.62 + .76 * mix(a.r, a1.r, .5)) * mix(1., mc.r * 2., .6) * (.82 + .36 * rn.y); vec3 bc = mix(vec3(1.), bt.rgb / vec3(.2, .169, .115), .45) * vec3(.250, .247, .232) * (.9 + .2 * mc.r);
    vec2 lj = vec2(T.x - 5. * floor(T.x / 5. + .5), pp - 10.4 - 3.6 * floor((pp - 10.4) / 3.6 + .5)); float jb = max(faixa(lj.x, -.012, .012, fw.x), pp > 10. ? faixa(lj.y, -.012, .012, fw.y) : 0.); bc *= 1. - .6 * jb;
    // borracha das paragens
    float cx = ps - 23. * floor(ps / 23. + .5), st = exp(-pow((abs(pp - 9.) - .8) / .3, 2.)) * smoothstep(9., 1., abs(cx)) ; float tr = exp(-pow((abs(pp - 5.2) - .8) / .42, 2.)); vec3 pc = mix(ac, bc, betao); pc = mix(pc, vec3(.03), clamp(st * .5 + tr * .32 * (.5 + nf.g), 0., .7) * (1. - .4 * betao));
    float br3 = max(faixa(pp, 2.25, 2.4, fw.y), max(faixa(pp, 7.2, 7.35, fw.y), faixa(pp, 10.25, 10.4, fw.y))); float lv = abs(abs(ps) - ${f(p.half - 14)}); br3 = max(br3, faixa(lv, -.2, .2, fw.x) * step(2.3, pp) * step(pp, 10.3));
    float bx = max(faixa(abs(cx), 3.05, 3.17, fw.x) * step(7.6, pp) * step(pp, 10.2), faixa(pp, 7.6, 7.72, fw.y) * step(abs(cx), 3.1)); br3 = pp < 14. && pl > 10. ? br3 : 0.; bx = abs(ps) < 118. ? bx : 0.;
    float gg = smoothstep(-.1, .3, 1.05 - .45 * nf.r - a.r * .5); pc = mix(pc, vec3(.60, .60, .58) * (.75 + .4 * a.r), br3 * gg * .92); pc = mix(pc, vec3(.62, .42, .03), bx * gg * .9);
    vec2 an = mix(mix(a.ba, a1.ba, .5) * 2. - 1., (bn.xy * 2. - 1.) * .6, betao); col = mix(col, pc, w); gN = mix(gN, vec3(gT2W(an) * .8, 1.), w); gRug = mix(gRug, mix(.86, .72, betao), w); gAO = mix(gAO, 1., w); gEsp = mix(gEsp, 1., w); gMm *= 1. - w;
  } } }`;
}
