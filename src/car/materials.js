// Materiais do carro. Um só código GLSL por família (programa partilhado pelos 10 carros), uniforms por carro.
//   await loadCarTextures();  const m = createCarMaterials(teamIndex, { quality });
// Todos esperam o atributo `color` (AO cozida em COLOR_0); malhas sem ele: chamar ensureAO(geometry).
// Espaço do carro: por omissão sobe a hierarquia até ao nó com userData.carSpace (ou à raiz); mesh.userData.toCar (Matrix4) tem prioridade.
import * as THREE from 'three';
import { TEAMS } from '../core/config.js';
import { loadLiveryFonts, acquireLivery, releaseLivery, acquireHelmet, releaseHelmet, STYLE, fontsReady } from './liveries.js';
import { eMovel, fraco, por } from '../render/nivel.js';
import { diz } from '../core/lingua.js';

const TAU = Math.PI * 2;
const lin = (c) => new THREE.Color(c), _c = new THREE.Color();
const ATLAS = { alta: 2048, media: 1536, baixa: 1024, movel: 512 }; // em telemóveis só o carro do jogador leva 1024

/** Dá AO = 1 a geometrias sem COLOR_0 (senão o WebGL lê preto). */
export function ensureAO(geometry) {
  if (!geometry.attributes.color) geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(geometry.attributes.position.count * 4).fill(255), 4, true));
  return geometry;
}

// ------------------------------------------------------------------ texturas partilhadas
let shared = null, loading = null;
export function loadCarTextures() { return (loading ??= (async () => { await loadLiveryFonts(); shared = buildShared(); return shared; })()); }

const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function dataTex(w, h, fill, { repeat = true, aniso = 8, srgb = false } = {}) {
  const d = new Uint8Array(w * h * 4); fill(d);
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function buildShared() {
  const c8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
  // trama 2x2 (sarja): rg = inclinação da mecha, b = brilho por direção, a = fio
  const N = 256, T = 8, px = N / T;
  const carbon = dataTex(N, N, (d) => {
    const r = rng(7), fib = Array.from({ length: N * 2 }, () => r());
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const tx = (x / px) | 0, ty = (y / px) | 0, warp = ((tx + ty) & 3) < 2; // sarja 2x2
      const fx = (x % px) / px - 0.5, fy = (y % px) / px - 0.5, a = warp ? fx : fy, b = warp ? fy : fx;
      const along = (((warp ? ty - tx : tx - ty) & 3) + b + 0.5) / 2, nx = Math.sin(a * Math.PI) * 0.62, ny = -Math.cos(Math.min(1, Math.max(0, along % 2)) * Math.PI) * 0.16;
      const f = fib[warp ? x : N + y] - 0.5, i = (y * N + x) * 4, edge = Math.pow(Math.abs(a) * 2, 6);
      d[i] = c8(127.5 + (warp ? nx : ny) * 110 + f * 26); d[i + 1] = c8(127.5 + (warp ? ny : nx) * 110 + f * 14);
      d[i + 2] = c8((warp ? 178 : 92) * (1 - edge * 0.55) + f * 30); d[i + 3] = 255;
    }
  }, { aniso: 16 });
  // ruído: r = manchas largas, g = médio, b/a = gradiente suave (casca de laranja)
  const noise = dataTex(256, 256, (d) => {
    const M = 256, lat = (n, s) => { const r = rng(s), g = Float32Array.from({ length: n * n }, () => r()); return (x, y) => { x = x / M * n; y = y / M * n; const i = x | 0, j = y | 0, u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (p, k) => g[((k + n) % n) * n + ((p + n) % n)]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }; };
    const l = [[4, 1], [8, 2], [16, 3], [32, 4], [64, 5]].map(([n, s]) => lat(n, s)), m = [[16, 11], [32, 12], [64, 13], [128, 14]].map(([n, s]) => lat(n, s)), o = lat(32, 21), o2 = lat(48, 22), h = (x, y) => o((x + M) % M, (y + M) % M) + 0.6 * o2((x + M) % M, (y + M) % M);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const i = (y * M + x) * 4; let a = 0, b = 0, w = 0.5; for (const f of l) { a += f(x, y) * w; w /= 2; } w = 0.5; for (const f of m) { b += f(x, y) * w; w /= 2; }
      d[i] = c8(a * 262); d[i + 1] = c8(b * 270); d[i + 2] = c8(127.5 + (h(x + 1, y) - h(x - 1, y)) * 420); d[i + 3] = c8(127.5 + (h(x, y + 1) - h(x, y - 1)) * 420);
    }
  });
  // flocos: normal aleatória por célula
  const flakes = dataTex(256, 256, (d) => { const r = rng(99); for (let i = 0; i < d.length; i += 4) { const a = r() * TAU, k = Math.pow(r(), 1.6); d[i] = c8(127.5 + Math.cos(a) * k * 127); d[i + 1] = c8(127.5 + Math.sin(a) * k * 127); d[i + 2] = c8(r() * 255); d[i + 3] = 255; } }, { aniso: 4 });
  return { carbon, noise, flakes, ...tyreTextures(), blankDisplay: dataTex(4, 4, (d) => { for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = 3; d[i + 3] = 255; } }) };
}

// flanco do pneu: meia volta em 2048 px. r = faixa/letras com a cor do composto, g = letras brancas, b = relevo
function tyreTextures() {
  const W = 2048, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = 'rgb(0,0,128)'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  const T = (s, x, y, f, col, sp = '0px', al = 'center') => { g.font = f; g.letterSpacing = sp; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };
  // faixa do composto (interrompida pela marca), y = 0 no piso, H na jante
  g.fillStyle = 'rgb(255,0,0)'; for (const [a, b] of [[0, 330], [1330, 1500], [1960, 2048]]) g.fillRect(a, 92, b - a, 26);
  T('ATRITO', 830, 108, '118px "exo2-900i"', 'rgb(0,255,40)', '10px');
  T('GP', 1735, 106, '104px "exo2-900i"', 'rgb(255,0,40)', '6px'); g.fillStyle = 'rgb(255,0,40)'; g.fillRect(1530, 98, 80, 14); g.fillRect(1860, 98, 80, 14);
  for (let i = 0; i < 2; i++) { T('305/720 R18  ·  PISTA SECA  ·  FABRICO EM PORTUGAL', 520 + i * 1024, 205, '22px "barlow-700"', 'rgb(0,0,90)', '3px'); T(diz('NÃO USAR EM ESTRADA'), 180 + i * 1024, 34, '18px "barlow-700"', 'rgb(0,0,80)', '4px'); }
  g.fillStyle = 'rgb(0,0,46)'; for (const y of [8, 14, 226, 236, 246]) g.fillRect(0, y, W, 3);
  g.globalCompositeOperation = 'source-over';
  const tyre = new THREE.CanvasTexture(cv); tyre.wrapS = THREE.RepeatWrapping; tyre.anisotropy = 16; tyre.colorSpace = THREE.NoColorSpace;
  const px = g.getImageData(0, 0, W, H).data; // média por raio: aspeto a alta velocidade
  const tyreAvg = dataTex(1, H, (d) => { for (let y = 0; y < H; y++) { let r = 0, gg = 0, b = 0; for (let x = 0; x < W; x += 4) { const i = (y * W + x) * 4; r += px[i]; gg += px[i + 1]; b += px[i + 2]; } const j = (H - 1 - y) * 4, k = W / 4; d[j] = r / k; d[j + 1] = gg / k; d[j + 2] = b / k; d[j + 3] = 255; } }, { repeat: false });
  return { tyre, tyreAvg };
}

// ------------------------------------------------------------------ GLSL comum
const VERT_PARS = /* glsl */`
uniform mat4 uToCar; varying vec3 vCarP; varying vec3 vCarN;`;
const VERT_MAIN = /* glsl */`#include <begin_vertex>
vCarP = ( uToCar * vec4( position, 1.0 ) ).xyz; vCarN = mat3( uToCar ) * normal;`;
// Dois ossos no máximo (quase sempre um só): metade ou um quarto das leituras da pele normal da three
const OSSOS = /* glsl */`
#ifdef USE_SKINNING
  mat4 osso = getBoneMatrix( skinIndex.x ); if ( skinWeight.y > 0.0 ) osso = osso * skinWeight.x + getBoneMatrix( skinIndex.y ) * skinWeight.y;
#endif`, OSSO_N = /* glsl */`
#ifdef USE_SKINNING
  objectNormal = mat3( osso ) * objectNormal;
#endif`, OSSO_V = /* glsl */`
#ifdef USE_SKINNING
  transformed = ( osso * vec4( transformed, 1.0 ) ).xyz;
#endif`;
const FRAG_PARS = /* glsl */`
varying vec3 vCarP; varying vec3 vCarN; float carAO = 1.0;
vec4 polarTex( sampler2D t, float ang, float v, float rep, float blurU ) { // sem costura no salto do atan
  float a = ang / 6.2831853, b = fract( a ); float u = fwidth( a ) <= fwidth( b ) + 1e-5 ? a : b;
  vec2 uv = vec2( u * rep, v ), dx = dFdx( uv ), dy = dFdy( uv ); return textureGrad( t, uv, dx + vec2( blurU, 0.0 ), dy );
}`;
const AO_READ = /* glsl */`
#if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
  carAO = 0.1 + 0.9 * pow( max( vColor.r, 0.0 ), 0.75 ); // nunca preto total: há sempre luz indireta do asfalto
#endif
`;
const AO_APPLY = /* glsl */`
{ float nv = saturate( dot( geometryNormal, geometryViewDir ) );
  reflectedLight.indirectDiffuse *= carAO;
  reflectedLight.indirectSpecular *= computeSpecularOcclusion( nv, carAO, material.roughness );
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= computeSpecularOcclusion( nv, carAO, 0.08 );
  #endif
  #ifdef USE_SHEEN
    sheenSpecularIndirect *= carAO;
  #endif
}
#include <aomap_fragment>`;
const PROBE_PARS = /* glsl */`
uniform samplerCube uProbe; uniform vec3 uProbeK; // k, lado em texels, intensidade`;
const PROBE_APPLY = /* glsl */`#include <lights_fragment_maps>
#ifdef USE_CLEARCOAT
if ( uProbeK.x > 0.0 ) {
  vec3 rw = inverseTransformDirection( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ), ax = dFdx( rw ), ay = dFdy( rw );
  float rr = max( material.clearcoatRoughness - 0.05, 0.0 ), l0 = log2( uProbeK.y ), lod = max( rr * ( 1.7 - 0.7 * rr ) * l0, 0.5 * log2( max( max( dot( ax, ax ), dot( ay, ay ) ), 1e-9 ) ) + l0 - 1.0 );
  vec4 pr = textureLod( uProbe, rw, lod ); clearcoatRadiance = mix( clearcoatRadiance, pr.rgb * uProbeK.z, uProbeK.x * pr.a );
} else { // na pista o céu inteiro reflete no verniz e lavava as cores vivas: menos céu de frente, tudo nos ângulos rasantes
  float rasa = pow( 1.0 - saturate( dot( geometryClearcoatNormal, geometryViewDir ) ), 3.0 ); clearcoatRadiance *= mix( 0.38, 1.0, rasa ); radiance *= mix( 0.3, 1.0, metalnessFactor );
}
#endif`;

// Projeção da decoração (lado, topo, costas da asa, placas da asa da frente): só lê o atlas onde é preciso, com derivadas próprias para não haver costuras.
const DECOR = /* glsl */`
struct Decor { vec2 l; vec2 c; vec4 gl; vec4 gc; float w; };
Decor projeta( vec3 p, vec3 n ) {
  Decor o; vec3 an = abs( n ), dx = dFdx( p ), dy = dFdy( p ); float u = ( p.z + 2.6 ) / 5.8, vs = clamp( p.y / 1.1, 0.006, 0.994 ), vt = clamp( ( p.x + 1.05 ) / 2.1, 0.003, 0.997 );
  float d = n.y - an.x - 0.04, fw = max( fwidth( d ), 0.004 ); o.w = smoothstep( - fw, fw, d ); // corte nítido: nunca há dois textos sobrepostos
  o.l = vec2( u, ( n.x > 0.0 ? 0.75 : 0.5 ) + 0.25 * vs ); o.c = vec2( u, 0.5 * vt );
  o.gl = vec4( dx.z / 5.8, dx.y * 0.22727, dy.z / 5.8, dy.y * 0.22727 ); o.gc = vec4( dx.z / 5.8, dx.x * 0.2381, dy.z / 5.8, dy.x * 0.2381 );
  if ( n.z < -0.46 && p.z < -1.85 && p.y > 0.5 ) { // costas da asa traseira
    o.l = vec2( ( 1.27 + ( 0.5 - clamp( p.x, -0.495, 0.495 ) ) * 1.6 + 2.6 ) / 5.8, 0.75 + 0.25 * ( 0.73 + clamp( p.y - 0.75, 0.004, 0.226 ) * 1.6 ) / 1.1 ); o.gl = 1.6 * vec4( - dx.x / 5.8, dx.y * 0.22727, - dy.x / 5.8, dy.y * 0.22727 ); o.w = 0.0;
  } else if ( abs( p.x ) > 0.8 && p.z > 2.25 && o.w < 1.0 ) { // placas laterais da asa da frente
    o.l = vec2( ( ( n.x > 0.0 ? 1.28 : 2.08 ) + clamp( p.z - 2.27, 0.004, 0.776 ) + 2.6 ) / 5.8, 0.5 + 0.25 * ( 0.735 + clamp( p.y, 0.004, 0.356 ) ) / 1.1 ); o.w = 0.0;
  }
  return o;
}
vec4 decor( sampler2D t, Decor o ) { vec4 r = vec4( 0.0 ); if ( o.w < 1.0 ) r = textureGrad( t, o.l, o.gl.xy, o.gl.zw ); if ( o.w > 0.0 ) r = mix( r, textureGrad( t, o.c, o.gc.xy, o.gc.zw ), o.w ); return r; }`;
// Baixa, média e LODs afastados: uma só camada brilhante em vez de verniz + base (uma leitura nítida do ambiente, um só brilho do sol), com o mesmo corte do céu de frente.
const CEU_UNO = /* glsl */`#include <lights_fragment_maps>
{ float rasa = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 ); radiance *= mix( mix( 0.38, 1.0, rasa ), 1.0, metalnessFactor ); }`;

const FAMILY = {
  paint: {
    pars: PROBE_PARS + /* glsl */`
uniform sampler2D uLivery; uniform sampler2D uLiveryB; uniform float uWipe; uniform sampler2D uNoise; uniform sampler2D uFlakes; uniform vec4 uFinish; // flocos, casca de laranja, sujidade, brilho do floco
float pDirt = 0.0; float pFoil = 0.0; vec2 pUV;` + DECOR,
    color: /* glsl */`
{ vec3 n = normalize( vCarN ), an = abs( n ); Decor o = projeta( vCarP, n ); vec4 tex = decor( uLivery, o ); float edge = 0.0;
  if ( uWipe < 1.0 ) { float w = ( 3.2 - vCarP.z + ( vCarP.y - 0.5 ) * 0.7 ) / 6.2, k = smoothstep( uWipe - 0.004, uWipe + 0.004, w ); tex = mix( tex, decor( uLiveryB, o ), k ); edge = exp( - abs( w - uWipe ) * 90.0 ); }
  pFoil = saturate( ( 0.985 - tex.a ) * 3.6 ); diffuseColor.rgb = tex.rgb; totalEmissiveRadiance += vec3( 0.75, 0.9, 1.0 ) * edge * 5.0;
  pUV = an.y > max( an.x, an.z ) ? vCarP.zx : ( an.x > an.z ? vCarP.zy : vCarP.xy );
  float nz = texture2D( uNoise, pUV * 0.9 ).r, nz2 = texture2D( uNoise, vec2( vCarP.z * 0.7, pUV.y * 5.0 ) ).g;
  pDirt = saturate( ( smoothstep( 0.42, 0.03, vCarP.y + ( nz - 0.5 ) * 0.22 ) * 0.75 + smoothstep( 0.55, 0.8, nz2 ) * 0.12 ) * uFinish.z );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.09, 0.075 ), pDirt * 0.42 ); }`,
    rough: /* glsl */`roughnessFactor = mix( roughnessFactor, 0.24, pFoil ); roughnessFactor = mix( roughnessFactor, 0.8, pDirt * 0.6 );`,
    metal: /* glsl */`metalnessFactor = mix( metalnessFactor, 1.0, pFoil ) * ( 1.0 - 0.6 * pDirt );`,
    normal: /* glsl */`{ vec3 fl = texture2D( uFlakes, pUV * 5.2 ).rgb, f2 = texture2D( uFlakes, pUV * 2.3 + 0.37 ).rgb; normal = normalize( normal + vec3( ( fl.xy + f2.xy - 1.0 ) * uFinish.x, 0.0 ) ); }`,
    coat: /* glsl */`{ vec2 op = texture2D( uNoise, pUV * 4.2 ).ba * 2.0 - 1.0; clearcoatNormal = normalize( clearcoatNormal + vec3( op * uFinish.y, 0.0 ) ); }`,
    phys: /* glsl */`material.clearcoat *= 1.0 - 0.75 * pDirt; material.clearcoatRoughness = min( 1.0, material.clearcoatRoughness + pDirt * 0.35 );`,
  },
  carbon: {
    pars: PROBE_PARS + /* glsl */`
uniform sampler2D uCarbon; uniform sampler2D uNoise; uniform vec4 uFinish; vec4 cW; vec2 cUV; float cDirt = 0.0;`,
    color: /* glsl */`
{ vec3 an = abs( normalize( vCarN ) ); cUV = an.y > max( an.x, an.z ) ? vCarP.zx : ( an.x > an.z ? vCarP.zy : vCarP.xy );
  vec2 q = vec2( cUV.x + cUV.y, cUV.x - cUV.y ) * 38.0; // mechas de ~2,3 mm a 45 graus
  cW = texture2D( uCarbon, q ); diffuseColor.rgb *= 0.35 + 1.25 * cW.b;
  cDirt = smoothstep( 0.2, 0.02, vCarP.y + ( texture2D( uNoise, cUV * 1.1 ).r - 0.5 ) * 0.2 ) * uFinish.z; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.07, 0.06, 0.05 ), cDirt * 0.4 ); }`,
    rough: /* glsl */`roughnessFactor = mix( roughnessFactor + ( cW.b - 0.5 ) * 0.18, 0.85, cDirt * 0.5 );`,
    normal: /* glsl */`normal = normalize( normal + vec3( ( cW.rg * 2.0 - 1.0 ) * 0.42, 0.0 ) );`,
    phys: /* glsl */`material.clearcoat *= 1.0 - 0.7 * cDirt;`,
  },
  // Baixa e média, só o LOD0: sem flocos, casca de laranja nem relevo da trama (menores que um píxel à distância da câmara)
  paintLeve: {
    pars: /* glsl */`
uniform sampler2D uLivery; uniform sampler2D uNoise; uniform vec4 uFinish; float pDirt = 0.0; float pFoil = 0.0;` + DECOR,
    color: /* glsl */`
{ vec3 n = normalize( vCarN ), an = abs( n ); vec4 tex = decor( uLivery, projeta( vCarP, n ) ); pFoil = saturate( ( 0.985 - tex.a ) * 3.6 ); diffuseColor.rgb = tex.rgb;
  if ( vCarP.y < 0.55 ) { float nz = textureLod( uNoise, ( an.y > max( an.x, an.z ) ? vCarP.zx : ( an.x > an.z ? vCarP.zy : vCarP.xy ) ) * 0.9, 1.0 ).r;
    pDirt = saturate( smoothstep( 0.42, 0.03, vCarP.y + ( nz - 0.5 ) * 0.22 ) * 0.75 * uFinish.z ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.09, 0.075 ), pDirt * 0.42 ); } }`,
    rough: /* glsl */`roughnessFactor = mix( roughnessFactor, 0.24, pFoil ); roughnessFactor = mix( roughnessFactor, 0.8, pDirt * 0.6 );`,
    metal: /* glsl */`metalnessFactor = mix( metalnessFactor, 1.0, pFoil ) * ( 1.0 - 0.6 * pDirt );`,
    ceu: CEU_UNO,
  },
  // Carro inteiro num draw (LOD1 e LOD2) e miudezas do LOD0 leve: cor, rugosidade e metal por código de peça (color.g), decoração do atlas
  uno: {
    vpars: /* glsl */`
uniform vec4 uCor[ 16 ]; uniform float uMet[ 16 ]; uniform vec4 uWheel; uniform float uLamp; uniform vec4 uHeat; varying vec4 vTom; varying vec2 vTipo; varying vec3 vBrilho;`,
    vmain: /* glsl */`
{ int k = int( color.g * 255.0 + 0.5 ); vTom = uCor[ k ]; vTipo = vec2( uMet[ k ], k == 0 ? 0.0 : k == 12 ? 1.0 : k == 10 ? 2.0 : 3.0 ); vBrilho = vec3( 0.0 );
  if ( k == 9 && position.y < 0.73 ) vTom.rgb = uCor[ 0 ].rgb; // capacete: parte de baixo na segunda cor
  if ( k == 11 || k == 15 ) transformed *= ( uWheel.x > 0.43 ) == ( k == 15 ) ? 1.0 : 0.0; // raios ou disco desfocado: o que não se vê encolhe para um ponto
  if ( k == 14 ) vBrilho = vec3( 1.0, 0.018, 0.012 ) * ( 0.05 + 0.45 * uLamp );
  if ( k == 13 ) { float h = uHeat[ int( color.b * 255.0 + 0.5 ) ], g = smoothstep( 0.42, 1.0, h ); vBrilho = vec3( 1.0, 0.055 + 0.36 * g * g, 0.004 + 0.12 * g * g * g ) * g * g * 6.0; } }`,
    pars: /* glsl */`
uniform sampler2D uLivery; uniform sampler2D uTyreAvg; uniform vec3 uCompound; uniform vec3 uRing; uniform vec4 uWheel; uniform vec2 uPinta; varying vec4 vTom; varying vec2 vTipo; varying vec3 vBrilho; float uR; float uM;` + DECOR,
    color: /* glsl */`
{ vec3 n = normalize( vCarN ); Decor o = projeta( vCarP, n ); uR = vTom.a; uM = vTipo.x; diffuseColor.rgb = vTom.rgb; totalEmissiveRadiance += vBrilho;
  if ( vTipo.y < 0.5 ) { vec4 t = decor( uLivery, o ); float f = saturate( ( 0.985 - t.a ) * 3.6 ), s = smoothstep( 0.36, 0.05, vCarP.y ) * 0.4; diffuseColor.rgb = mix( t.rgb, vec3( 0.105, 0.09, 0.075 ), s * 0.42 ); uR = mix( mix( uPinta.x, 0.24, f ), 0.7, s ); uM = mix( uPinta.y, 1.0, f ) * ( 1.0 - 0.6 * s ); }
  else if ( vTipo.y < 2.5 ) { float r = length( vCarP.yz );
    if ( vTipo.y < 1.5 ) { float l = smoothstep( 0.45, 0.62, abs( n.x ) ); vec4 t = textureLod( uTyreAvg, vec2( 0.5, clamp( ( r - uWheel.y ) / ( uWheel.z - uWheel.y ), 0.004, 0.996 ) ), 2.0 ); diffuseColor.rgb = mix( mix( vec3( 0.0185 ), uCompound, t.r * l * 0.92 ), vec3( 0.78 ), t.g * l * 0.95 ); uR = mix( 0.8, 0.52, l ); }
    else diffuseColor.rgb = mix( diffuseColor.rgb, uRing, 0.45 * smoothstep( 0.222, 0.23, r ) * step( 0.085, abs( vCarP.x ) ) ); } }`,
    rough: 'roughnessFactor = uR;', metal: 'metalnessFactor = uM;', ceu: CEU_UNO,
  },
  tyre: {
    pars: /* glsl */`
uniform sampler2D uTyre; uniform sampler2D uTyreAvg; uniform sampler2D uNoise; uniform vec3 uCompound; uniform vec4 uWheel; vec4 tT; float tSide; float tR; float tWear;`,
    color: /* glsl */`
{ vec3 n = normalize( vCarN ); float r = length( vCarP.yz ), sg = vCarP.x > 0.0 ? 1.0 : -1.0, ang = atan( - vCarP.z * sg * uWheel.w, vCarP.y ); tR = r;
  tSide = smoothstep( 0.45, 0.62, abs( n.x ) ); float v = clamp( ( r - uWheel.y ) / ( uWheel.z - uWheel.y ), 0.004, 0.996 );
  if ( uWheel.x < 0.95 ) tT = polarTex( uTyre, ang, v, 2.0, uWheel.x * uWheel.x * 0.12 ); if ( uWheel.x > 0.25 ) tT = mix( tT, texture2D( uTyreAvg, vec2( 0.5, v ) ), smoothstep( 0.25, 0.95, uWheel.x ) ); // a alta velocidade basta a média por raio
  vec4 nA = polarTex( uNoise, ang, vCarP.x * 3.0, 6.0, uWheel.x * 0.3 ), nB = polarTex( uNoise, ang, vCarP.x * 14.0, 3.0, 0.2 + uWheel.x );
  tWear = ( 1.0 - tSide ) * ( 0.55 * nA.g + 0.45 * nB.g );
  vec3 rubber = vec3( 0.0135, 0.0135, 0.0143 ) * mix( 0.8 + 1.2 * tWear, 0.95 + 0.25 * nA.r, tSide );
  rubber = mix( rubber, vec3( 0.036, 0.034, 0.031 ), ( 1.0 - tSide ) * smoothstep( 0.45, 0.7, nA.g ) * 0.3 );
  rubber = mix( rubber, uCompound, tT.r * tSide * 0.92 ); rubber = mix( rubber, vec3( 0.78 ), tT.g * tSide * 0.95 ); diffuseColor.rgb = rubber; }`,
    rough: /* glsl */`roughnessFactor = mix( 0.94 - 0.3 * tWear, 0.52 - ( tT.b - 0.5 ) * 0.25, tSide );`,
    normal: /* glsl */`normal = normalize( normal + vec3( ( vec2( dFdx( tT.b ), dFdy( tT.b ) ) * -0.9 ) * tSide * ( 1.0 - uWheel.x ), 0.0 ) );`,
  },
  rim: {
    pars: /* glsl */`
uniform vec3 uRing; uniform vec3 uRing2; uniform vec4 uWheel;`,
    color: /* glsl */`
{ float r = length( vCarP.yz ), a = atan( vCarP.z, vCarP.y ), aa = fwidth( r ) + 1e-5, f = step( 0.35, abs( normalize( vCarN ).x ) );
  float seg = smoothstep( 0.0, 0.06, abs( fract( a / 6.2831853 * 3.0 ) - 0.5 ) - 0.13 ); seg = mix( seg, 0.7, smoothstep( 0.05, 0.6, uWheel.x ) );
  float ring = smoothstep( 0.2262 - aa, 0.2262 + aa, r ) * step( 0.085, abs( vCarP.x ) ), hub = 1.0 - smoothstep( 0.034 - aa, 0.034 + aa, r );
  diffuseColor.rgb = mix( diffuseColor.rgb, uRing, ring * seg ); diffuseColor.rgb = mix( diffuseColor.rgb, uRing2, hub * f ); }`,
  },
  disc: {
    pars: /* glsl */`
uniform vec4 uHeat; uniform sampler2D uNoise; float dR; float dN;`,
    color: /* glsl */`
{ dR = length( vCarP.yz ); dN = polarTex( uNoise, atan( vCarP.z, vCarP.y ), dR * 60.0, 1.0, 0.6 ).g; diffuseColor.rgb *= 0.7 + 0.6 * dN; }`,
    rough: /* glsl */`roughnessFactor = 0.32 + 0.3 * dN;`,
    emissive: /* glsl */`
{ float band = smoothstep( 0.075, 0.105, dR ) * ( 1.0 - 0.35 * smoothstep( 0.13, 0.165, dR ) ), h = saturate( uHeat[ int( vColor.b * 255.0 + 0.5 ) ] * ( 0.86 + 0.28 * dN ) * ( 0.7 + 0.3 * band ) ), g = smoothstep( 0.42, 1.0, h );
  totalEmissiveRadiance += vec3( 1.0, 0.055 + 0.36 * g * g, 0.004 + 0.12 * g * g * g ) * g * g * 9.0 * band; }`,
  },
  helmet: {
    pars: /* glsl */`
uniform sampler2D uHelmet; uniform vec3 uCenter; uniform vec3 uExtent;`,
    color: /* glsl */`
{ vec3 d = normalize( ( vCarP - uCenter ) / uExtent ); diffuseColor.rgb = polarTex( uHelmet, atan( d.x, d.z ) + 3.14159265, 0.5 + asin( clamp( d.y, -1.0, 1.0 ) ) / 3.14159265, 1.0, 0.0 ).rgb; }`,
  },
  cloth: { // fato e luvas
    pars: /* glsl */`
uniform sampler2D uNoise; uniform vec3 uTrim; float kF;`,
    color: /* glsl */`
{ vec3 an = abs( normalize( vCarN ) ); vec2 q = an.y > max( an.x, an.z ) ? vCarP.zx : ( an.x > an.z ? vCarP.zy : vCarP.xy ); vec4 t = texture2D( uNoise, q * 9.0 ); kF = t.g;
  diffuseColor.rgb *= 0.78 + 0.44 * t.g; }`,
    normal: /* glsl */`{ vec3 an = abs( normalize( vCarN ) ); vec2 q = an.y > max( an.x, an.z ) ? vCarP.zx : vCarP.zy; normal = normalize( normal + vec3( ( texture2D( uNoise, q * 3.0 ).ba * 2.0 - 1.0 ) * 0.5, 0.0 ) ); }`,
  },
  lamp: { // luz de chuva: matriz de LED
    pars: /* glsl */`
uniform float uLamp;`,
    emissive: /* glsl */`
{ vec2 c = fract( vCarP.xy * 62.0 ) - 0.5; float px = fwidth( vCarP.x * 62.0 ), led = mix( smoothstep( 0.46, 0.2, length( c ) ), 0.45, smoothstep( 0.35, 1.0, px ) ); totalEmissiveRadiance += vec3( 1.0, 0.018, 0.012 ) * ( 0.05 + led * uLamp ); }`,
  },
  display: {
    pars: /* glsl */`
uniform sampler2D uScreen; uniform vec3 uCenter; uniform vec3 uExtent;`,
    emissive: /* glsl */`
{ vec2 q = ( vCarP.xy - uCenter.xy ) / uExtent.xy; float face = step( 0.0, - normalize( vCarN ).z ); totalEmissiveRadiance += texture2D( uScreen, vec2( 0.5 - 0.5 * q.x, 0.5 + 0.5 * q.y ) ).rgb * 1.35 * face; }`,
  },
  plain: { pars: '' },
};

// Uma função por família: a chave de programa do three inclui-a, logo os 10 carros partilham o programa.
const patchers = {};
function patcher(name) {
  if (patchers[name]) return patchers[name];
  const f = FAMILY[name];
  const fn = function (shader) {
    Object.assign(shader.uniforms, this.userData.uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>' + VERT_PARS + (f.vpars || '')).replace('#include <begin_vertex>', VERT_MAIN + (f.vmain || ''))
      .replace('#include <skinbase_vertex>', OSSOS).replace('#include <skinnormal_vertex>', OSSO_N).replace('#include <skinning_vertex>', OSSO_V);
    let s = shader.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_PARS + f.pars).replace('#include <color_fragment>', AO_READ + (f.color || '')).replace('#include <aomap_fragment>', AO_APPLY);
    if (f.rough) s = s.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + f.rough);
    if (f.metal) s = s.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + f.metal);
    if (f.normal) s = s.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + f.normal);
    if (f.coat) s = s.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + f.coat);
    if (f.emissive) s = s.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + f.emissive);
    if (f.phys) s = s.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + f.phys);
    if (f.ceu || f.pars.includes('uProbe;')) s = s.replace('#include <lights_fragment_maps>', () => f.ceu || PROBE_APPLY);
    shader.fragmentShader = s;
  };
  return (patchers[name] = fn);
}
function make(name, family, Type, props, uniforms = {}) {
  const m = new Type({ vertexColors: true, ...props }); m.name = name;
  m.userData.uniforms = { uToCar: { value: new THREE.Matrix4() }, ...uniforms };
  m.onBeforeCompile = patcher(family); m.customProgramCacheKey = () => 'carro-' + family;
  return m;
}

// ------------------------------------------------------------------ malha → espaço do carro
/** A three só reenvia uniforms quando o material muda; malhas seguidas com o mesmo material precisam deste empurrão. */
function push(renderer, mat, ...names) {
  const p = renderer.properties.get(mat).currentProgram; if (!p) return; const gl = renderer.getContext(); if (gl.getParameter(gl.CURRENT_PROGRAM) !== p.program) return;
  for (const n of names) p.getUniforms().setValue(gl, n, mat.userData.uniforms[n].value);
}
const toCarCache = new WeakMap(), _m = new THREE.Matrix4();
/** Matriz de repouso malha → carro (guardada na primeira vez: a pintura fica colada à peça mesmo que ela rode). */
function toCar(o) {
  if (o.userData.toCar) return o.userData.toCar;
  let m = toCarCache.get(o); if (m) return m;
  m = new THREE.Matrix4(); let n = o, found = false; const chain = [];
  while (n && !n.isScene) { if (n.userData.carSpace) { found = true; break; } chain.push(n); n = n.parent; }
  if (found) for (let i = chain.length - 1; i >= 0; i--) m.multiply(_m.compose(chain[i].position, chain[i].quaternion, chain[i].scale)); else m.compose(o.position, o.quaternion, o.scale);
  toCarCache.set(o, m); return m;
}
function hookToCar(mat) {
  let last = null; const u = mat.userData.uniforms.uToCar;
  mat.onBeforeRender = (r, s, c, g, o) => { const m = toCar(o); if (m !== last) { u.value = m; last = m; push(r, mat, 'uToCar'); } };
}
/** Centro/extensão da geometria, para projetar sem UVs. */
function hookBounds(mat) {
  let last = null; const u = mat.userData.uniforms;
  mat.onBeforeRender = (r, s, c, g) => { if (g === last) return; last = g; if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getCenter(u.uCenter.value); g.boundingBox.getSize(u.uExtent.value).multiplyScalar(0.5); push(r, mat, 'uCenter', 'uExtent'); };
}
// ------------------------------------------------------------------ acabamentos
const FINISH = {
  gloss: { metalness: 0.0, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, f: [0.0, 0.0036], uno: [0.15, 0] },
  metallic: { metalness: 0.62, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.035, f: [0.30, 0.0034], uno: [0.24, 0.45] },
  satin: { metalness: 0.35, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.3, f: [0.10, 0.003], uno: [0.34, 0.3] },
  matte: { metalness: 0.0, roughness: 0.62, clearcoat: 0.14, clearcoatRoughness: 0.5, f: [0.0, 0.0], uno: [0.6, 0] },
};
// Material único: [cor linear, rugosidade, metal] pela ordem de COD em model.js; halo, fato, luva, capacete e jante vêm da equipa
const PECAS = [[0.5, 0.5, 0.5, 0.4, 0], [0.0165, 0.017, 0.0185, 0.38, 0], [0.012, 0.012, 0.013, 0.95, 0], [0.018, 0.018, 0.019, 0.82, 0], [0.55, 0.55, 0.57, 0.28, 1], [0, 0, 0, 0.34, 0.35], [0, 0, 0, 0.82, 0], [0, 0, 0, 0.7, 0], [0.05, 0.05, 0.06, 0.1, 1], [0, 0, 0, 0.15, 0], [0, 0, 0, 0.36, 0.75], [0, 0, 0, 0.36, 0.75], [0.0185, 0.0185, 0.019, 0.8, 0], [0.075, 0.072, 0.07, 0.45, 0.45], [0.12, 0.004, 0.004, 0.25, 0], [0, 0, 0, 0.5, 0.55]];
export const COMPOUNDS = { macio: '#e8121d', medio: '#ffc400', duro: '#f1f1f1' };

export function createCarMaterials(teamIndex, { quality = 'alta', compound = 'macio', dirt = 0.55, jogador = false } = {}) {
  if (!shared) { shared = buildShared(); if (!fontsReady()) console.warn('materials: chamar loadCarTextures() antes'); }
  const S = shared, U = (v) => ({ value: v }), Std = THREE.MeshStandardMaterial, Phy = THREE.MeshPhysicalMaterial, width = jogador && eMovel(quality) ? 1024 : por(ATLAS, quality), leve = quality !== 'alta';
  const uProbe = U(null), uProbeK = U(new THREE.Vector3(0, 256, 1)), uNoise = U(S.noise), wheelU = U(new THREE.Vector4(0, 0.232, 0.352, 1)), uFinP = U(new THREE.Vector4(0, 0.01, dirt, 0)), uFinC = U(new THREE.Vector4(0, 0, dirt, 0));
  const heat = new THREE.Vector4(); let team = -1, dorsal = -1, atlas = null, atlasB = null, helm = null;

  const paint = make('paint', leve ? 'paintLeve' : 'paint', leve ? Std : Phy, { color: '#fff' }, { uLivery: U(null), uLiveryB: U(null), uWipe: U(1), uNoise, uFlakes: U(S.flakes), uFinish: uFinP, uProbe, uProbeK }); hookToCar(paint);
  const carbon = make('carbon', 'carbon', Phy, { color: new THREE.Color(0.017, 0.0175, 0.019), metalness: 0, roughness: 0.46, clearcoat: 0.28, clearcoatRoughness: 0.24 }, { uCarbon: U(S.carbon), uNoise, uFinish: uFinC, uProbe, uProbeK }); hookToCar(carbon);
  const tyre = make('tyre', 'tyre', Std, { color: '#fff', metalness: 0, roughness: 0.8 }, { uTyre: U(S.tyre), uTyreAvg: U(S.tyreAvg), uNoise, uCompound: U(lin(COMPOUNDS[compound] || compound)), uWheel: wheelU });
  const rim = make('rim', 'rim', Std, { color: new THREE.Color(0.03, 0.031, 0.034), metalness: 0.75, roughness: 0.36 }, { uRing: U(lin('#fff')), uRing2: U(lin('#fff')), uWheel: wheelU });
  const disc = make('disc', 'disc', Std, { color: new THREE.Color(0.075, 0.072, 0.07), metalness: 0.45, roughness: 0.45 }, { uHeat: U(heat), uNoise });
  const cores = PECAS.map((p) => new THREE.Vector4(p[0], p[1], p[2], p[3])), uLamp = U(0);
  const uno = make('uno', 'uno', Std, { color: '#fff' }, { uLivery: paint.userData.uniforms.uLivery, uTyreAvg: U(S.tyreAvg), uCompound: tyre.userData.uniforms.uCompound, uRing: rim.userData.uniforms.uRing, uWheel: wheelU, uHeat: U(heat), uLamp, uCor: U(cores), uMet: U(PECAS.map((p) => p[4])), uPinta: U(new THREE.Vector2()) });
  const metal = make('metal', 'plain', Std, { color: new THREE.Color(0.55, 0.55, 0.57), metalness: 1, roughness: 0.28 });
  const halo = make('halo', 'plain', Std, { metalness: 0.35, roughness: 0.34 });
  const rubber = make('rubber', 'plain', Std, { color: new THREE.Color(0.018, 0.018, 0.019), metalness: 0, roughness: 0.82 });
  const matte = make('matte', 'plain', Std, { color: new THREE.Color(0.012, 0.012, 0.013), metalness: 0, roughness: 0.95 });
  const visor = make('visor', 'plain', Phy, { color: new THREE.Color(0.05, 0.05, 0.06), metalness: 1, roughness: 0.06, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [260, 420] });
  const helmet = make('helmet', 'helmet', Phy, { metalness: 0.1, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 }, { uHelmet: U(null), uCenter: U(new THREE.Vector3()), uExtent: U(new THREE.Vector3(0.13, 0.13, 0.13)) }); hookBounds(helmet);
  const suit = make('suit', 'cloth', Std, { metalness: 0, roughness: 0.82 }, { uNoise, uTrim: U(lin('#fff')) });
  const glove = make('glove', 'cloth', Std, { metalness: 0, roughness: 0.7 }, { uNoise, uTrim: U(lin('#fff')) });
  const rainlight = make('rainlight', 'lamp', Std, { color: new THREE.Color(0.12, 0.004, 0.004), metalness: 0, roughness: 0.25 }, { uLamp });
  const display = make('display', 'display', Std, { color: new THREE.Color(0.004, 0.004, 0.005), metalness: 0, roughness: 0.18 }, { uScreen: U(S.blankDisplay), uCenter: U(new THREE.Vector3()), uExtent: U(new THREE.Vector3(0.05, 0.03, 0.01)) }); hookBounds(display);

  let screen = null, sctx = null, lastDraw = -1e9, lastKey = '';
  const api = {
    paint, carbon, tyre, rim, disc, metal, halo, visor, helmet, suit, glove, rainlight, display, rubber, matte, uno,
    get teamIndex() { return team; },
    /** Troca de equipa no próprio lugar (sem recompilar). wipe: true guarda a decoração anterior para a transição (ver setWipe). */
    setTeam(i, { wipe = false } = {}) {
      if (i === team && TEAMS[i].number === dorsal) return; dorsal = TEAMS[i].number; const T = TEAMS[i], st = STYLE[T.id], f = FINISH[T.finish] || FINISH.gloss, u = paint.userData.uniforms, next = acquireLivery(i, width), nextH = acquireHelmet(i, eMovel(quality) && !jogador ? 256 : fraco(quality) ? 512 : 1024);
      if (atlasB) { releaseLivery(atlasB); atlasB = null; } if (wipe && atlas) atlasB = atlas; else if (atlas) releaseLivery(atlas); if (helm) releaseHelmet(helm);
      atlas = next; helm = nextH; team = i; u.uLivery.value = atlas.texture; u.uLiveryB.value = (atlasB || atlas).texture; u.uWipe.value = atlasB ? 0 : 1;
      if (leve) [paint.roughness, paint.metalness] = f.uno; else for (const k of ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness']) paint[k] = f[k]; uFinP.value.x = f.f[0]; uFinP.value.y = f.f[1];
      helmet.userData.uniforms.uHelmet.value = helm.texture; halo.color.set(st.halo); rim.color.set(st.rim); rim.userData.uniforms.uRing.value.set(st.ring); rim.userData.uniforms.uRing2.value.set(st.hub || st.ring); suit.color.set(st.suit); glove.color.set(st.glove);
      const cor = (k, c) => { _c.set(c); cores[k].x = _c.r; cores[k].y = _c.g; cores[k].z = _c.b; }; cor(5, st.halo); cor(6, st.suit); cor(7, st.glove); cor(9, st.helmet[0]); cor(0, st.helmet[1]); cor(10, st.rim); cor(11, st.rim); for (const e of ['x', 'y', 'z']) cores[15][e] = cores[11][e] * 0.62 + 0.004; uno.userData.uniforms.uPinta.value.fromArray(f.uno);
    },
    /** 0..1: varrimento do bico para a traseira entre a decoração anterior e a nova. */
    setWipe(k) { paint.userData.uniforms.uWipe.value = k; if (k >= 1 && atlasB) { releaseLivery(atlasB); atlasB = null; paint.userData.uniforms.uLiveryB.value = atlas.texture; } },
    setBrakeTemp(i, t) { heat.setComponent(i, t); },
    setWheelBlur(v) { wheelU.value.x = Math.min(1, Math.max(0, v)); },
    /** Raio interior/exterior do flanco (m), se a malha não tiver os valores por omissão. */
    setTyreRadii(inner, outer) { wheelU.value.y = inner; wheelU.value.z = outer; },
    setCompound(c) { tyre.userData.uniforms.uCompound.value.set(COMPOUNDS[c] || c); },
    setDirt(k) { uFinP.value.z = uFinC.value.z = k; },
    setRain(on) { rainlight.userData.uniforms.uLamp.value = on === true ? 7 : +on * 7 || 0; },
    /** Só para o carro cujo volante se vê. No máximo 15 Hz e só quando muda. */
    setDisplay({ gear = 0, speedKmh = 0, rpmNorm = 0 } = {}) {
      const now = performance.now(), leds = Math.round(Math.min(1, Math.max(0, (rpmNorm - 0.35) / 0.6)) * 15), kmh = Math.round(speedKmh), key = gear + '|' + kmh + '|' + leds;
      if (key === lastKey || now - lastDraw < 1000 / 15) return; lastKey = key; lastDraw = now;
      if (!screen) { const cv = document.createElement('canvas'); cv.width = 320; cv.height = 200; sctx = cv.getContext('2d'); screen = new THREE.CanvasTexture(cv); screen.colorSpace = THREE.SRGBColorSpace; display.userData.uniforms.uScreen.value = screen; }
      drawDisplay(sctx, gear, kmh, leds, rpmNorm); screen.needsUpdate = true;
    },
    /** Reflexo dinâmico no verniz: cubo (WebGLCubeRenderTarget.texture, com mipmaps) misturado com a IBL. alpha = 0 deixa ver a IBL. */
    setProbe(cube, k = 1, intensity = 1) { uProbe.value = cube || null; uProbeK.value.set(cube ? k : 0, cube?.image?.width || cube?.images?.[0]?.width || 256, intensity); },
    dispose() { for (const m of [paint, carbon, tyre, rim, disc, metal, halo, visor, helmet, suit, glove, rainlight, display, rubber, matte, uno]) m.dispose(); if (atlas) releaseLivery(atlas); if (atlasB) releaseLivery(atlasB); if (helm) releaseHelmet(helm); screen?.dispose(); atlas = atlasB = helm = null; },
  };
  api.setTeam(teamIndex);
  return api;
}

function drawDisplay(g, gear, kmh, leds, rpm) {
  const W = 320, H = 200; g.fillStyle = '#020304'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 15; i++) { const on = i < leds, c = i < 5 ? '#19ff5a' : i < 10 ? '#ff2418' : '#4b6dff'; g.fillStyle = on ? c : '#12161b'; g.beginPath(); g.roundRect(8 + i * 20.4, 6, 16, 16, 5); g.fill(); }
  g.fillStyle = '#0b1016'; g.fillRect(8, 32, 92, 74); g.fillRect(8, 114, 92, 78); g.fillRect(220, 32, 92, 74); g.fillRect(220, 114, 92, 78);
  const T = (s, x, y, f, c, a = 'center') => { g.font = f; g.fillStyle = c; g.textAlign = a; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  T(gear > 0 ? String(gear) : gear === 0 ? 'N' : 'R', 160, 104, '138px "teko-700"', leds >= 15 ? '#7f97ff' : '#ffffff');
  T(String(kmh), 54, 74, '52px "teko-700"', '#ffffff'); T('KM/H', 54, 46, '15px "barlow-700"', '#7f8b98');
  T(String(Math.round(4500 + rpm * 8000)), 54, 158, '40px "teko-700"', '#ffd23a'); T('RPM', 54, 128, '15px "barlow-700"', '#7f8b98');
  T('ERS', 266, 46, '15px "barlow-700"', '#7f8b98'); g.fillStyle = '#17e0c0'; g.fillRect(230, 62, 72, 32); T('100', 266, 80, '30px "teko-700"', '#04110f');
  T('MAPA', 266, 128, '15px "barlow-700"', '#7f8b98'); T('S2', 266, 160, '44px "teko-700"', '#ff5fb0');
}
