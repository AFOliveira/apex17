// Sol único com sombras em três cascatas, para todos os materiais da three, sem lhes tocar.
// Três DirectionalLight iguais levam as matrizes e os mapas aos shaders pelos uniforms normais das luzes; os ShaderChunk
// alterados aqui contam o sol uma só vez e escolhem a primeira cascata que contém o fragmento, com mistura nas fronteiras.
// Os mapas são texturas de profundidade com comparação por hardware (PCF bilinear barato). Cenas com outro número de luzes
// direcionais com sombra (ex.: showroom) seguem o caminho normal da three.
//   perto  redesenhada em cada frame          média  parte imóvel em cache + objetos móveis (se os houver) em cada frame
//   longe  só a parte imóvel, em cache
import * as THREE from 'three';
import { toca, cabe, zona } from './recorte.js';
import { SOL_N } from './nivel.js';

const N = SOL_N, UMA = N === 1, C = THREE.ShaderChunk, SOL = `defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS == ${N} )`; // UMA: telemóveis, só a cascata próxima, que se esbate ao longe

// ---------- ShaderChunk (corre na importação) ----------
const falhas = [];
function troca(nome, de, para) { if (C[nome].includes(de)) C[nome] = C[nome].replace(de, () => para); else falhas.push(nome); }
if (!C.lights_pars_begin.includes('APEX_SOL')) {
  C.lights_pars_begin = '// APEX_SOL\n' + C.lights_pars_begin;
  const coord = 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', mapa = 'uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];';
  for (const c of ['shadowmap_pars_vertex', 'shadowmap_pars_fragment']) troca(c, coord, `\n#if NUM_DIR_LIGHT_SHADOWS == ${N}\nvarying vec3 vSolCoord[ ${N} ];\n#else\n${coord}\n#endif\n`);
  troca('shadowmap_pars_fragment', mapa, `\n#if NUM_DIR_LIGHT_SHADOWS == ${N}\nuniform highp sampler2DShadow directionalShadowMap[ ${N} ];\n#else\n${mapa}\n#endif\n`);
  troca('shadowmap_vertex', '#if NUM_DIR_LIGHT_SHADOWS > 0', `
#if NUM_DIR_LIGHT_SHADOWS == ${N}
  #pragma unroll_loop_start
  for ( int i = 0; i < ${N}; i ++ ) {
    shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
    vSolCoord[ i ] = ( directionalShadowMatrix[ i ] * shadowWorldPosition ).xyz;
  }
  #pragma unroll_loop_end
#elif NUM_DIR_LIGHT_SHADOWS > 0`);
  const SO_UMA = `float sombraSol() {
  vec3 c = vSolCoord[ 0 ]; float m = solBorda( c.xy ); if ( m > 0.485 ) return 1.0;
  float s = solPCF3( directionalShadowMap[ 0 ], vec3( c.xy, c.z + directionalLightShadows[ 0 ].shadowBias ), directionalLightShadows[ 0 ].shadowMapSize.x );
  return mix( 1.0, s, directionalLightShadows[ 0 ].shadowIntensity * ( 1.0 - smoothstep( 0.36, 0.485, m ) ) );
}`;
  C.shadowmap_pars_fragment += `
#if ${SOL}
// tendas PCF de 5x5 (9 leituras) e 3x3 (4 leituras) com filtro bilinear de hardware
float solPCF5( highp sampler2DShadow m, const in vec3 c, const in float tam ) {
  vec2 uv = c.xy * tam, b = floor( uv + 0.5 ), f = uv + 0.5 - b; float i = 1.0 / tam; b = ( b - 0.5 ) * i;
  vec3 wx = vec3( 4.0 - 3.0 * f.x, 7.0, 1.0 + 3.0 * f.x ), wy = vec3( 4.0 - 3.0 * f.y, 7.0, 1.0 + 3.0 * f.y );
  vec3 x = b.x + i * vec3( ( 3.0 - 2.0 * f.x ) / wx.x - 2.0, ( 3.0 + f.x ) / 7.0, f.x / wx.z + 2.0 );
  vec3 y = b.y + i * vec3( ( 3.0 - 2.0 * f.y ) / wy.x - 2.0, ( 3.0 + f.y ) / 7.0, f.y / wy.z + 2.0 );
  vec3 l0 = vec3( textureLod( m, vec3( x.x, y.x, c.z ), 0.0 ), textureLod( m, vec3( x.y, y.x, c.z ), 0.0 ), textureLod( m, vec3( x.z, y.x, c.z ), 0.0 ) );
  vec3 l1 = vec3( textureLod( m, vec3( x.x, y.y, c.z ), 0.0 ), textureLod( m, vec3( x.y, y.y, c.z ), 0.0 ), textureLod( m, vec3( x.z, y.y, c.z ), 0.0 ) );
  vec3 l2 = vec3( textureLod( m, vec3( x.x, y.z, c.z ), 0.0 ), textureLod( m, vec3( x.y, y.z, c.z ), 0.0 ), textureLod( m, vec3( x.z, y.z, c.z ), 0.0 ) );
  return dot( vec3( dot( l0, wx ), dot( l1, wx ), dot( l2, wx ) ), wy ) / 144.0;
}
float solPCF3( highp sampler2DShadow m, const in vec3 c, const in float tam ) {
  vec2 uv = c.xy * tam, b = floor( uv + 0.5 ), f = uv + 0.5 - b; float i = 1.0 / tam; b = ( b - 0.5 ) * i;
  vec2 wx = vec2( 3.0 - 2.0 * f.x, 1.0 + 2.0 * f.x ), wy = vec2( 3.0 - 2.0 * f.y, 1.0 + 2.0 * f.y );
  vec2 x = b.x + i * vec2( ( 2.0 - f.x ) / wx.x - 1.0, f.x / wx.y + 1.0 ), y = b.y + i * vec2( ( 2.0 - f.y ) / wy.x - 1.0, f.y / wy.y + 1.0 );
  vec2 l0 = vec2( textureLod( m, vec3( x.x, y.x, c.z ), 0.0 ), textureLod( m, vec3( x.y, y.x, c.z ), 0.0 ) );
  vec2 l1 = vec2( textureLod( m, vec3( x.x, y.y, c.z ), 0.0 ), textureLod( m, vec3( x.y, y.y, c.z ), 0.0 ) );
  return dot( vec2( dot( l0, wx ), dot( l1, wx ) ), wy ) / 16.0;
}
float solBorda( const in vec2 p ) { vec2 e = abs( p - 0.5 ); return max( e.x, e.y ); }
${UMA ? SO_UMA : `float solLonge() {
  vec3 c = vSolCoord[ 2 ]; float m = solBorda( c.xy ); if ( m > 0.495 ) return 1.0;
  return mix( solPCF3( directionalShadowMap[ 2 ], vec3( c.xy, c.z + directionalLightShadows[ 2 ].shadowBias ), directionalLightShadows[ 2 ].shadowMapSize.x ), 1.0, smoothstep( 0.42, 0.49, m ) );
}
float solMedia() {
  vec3 c = vSolCoord[ 1 ]; float m = solBorda( c.xy ); if ( m > 0.49 ) return solLonge();
  float s = solPCF3( directionalShadowMap[ 1 ], vec3( c.xy, c.z + directionalLightShadows[ 1 ].shadowBias ), directionalLightShadows[ 1 ].shadowMapSize.x );
  float f = smoothstep( 0.44, 0.488, m ); return f > 0.0 ? mix( s, solLonge(), f ) : s;
}
float sombraSol() {
  vec3 c = vSolCoord[ 0 ]; float m = solBorda( c.xy ), s;
  if ( m > 0.49 ) s = solMedia();
  else {
    vec3 p = vec3( c.xy, c.z + directionalLightShadows[ 0 ].shadowBias ); float T = directionalLightShadows[ 0 ].shadowMapSize.x;
    if ( directionalLightShadows[ 0 ].shadowRadius > 1.5 ) s = solPCF5( directionalShadowMap[ 0 ], p, T ); else s = solPCF3( directionalShadowMap[ 0 ], p, T );
    float f = smoothstep( 0.41, 0.485, m ); if ( f > 0.0 ) s = mix( s, solMedia(), f );
  }
  return mix( 1.0, s, directionalLightShadows[ 0 ].shadowIntensity );
}`}
IncidentLight solComSombra( IncidentLight l ) { if ( receiveShadow ) l.color *= sombraSol(); return l; }
#endif
`;
  const abre = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  troca('lights_fragment_begin', abre, `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && ${SOL}
  DirectionalLight directionalLight = directionalLights[ 0 ];
  getDirectionalLightInfo( directionalLight, directLight );
  // de costas para o sol não há luz direta: nem sombra nem BRDF. A macro só apanha a equação da three; quem a substitui
  // (folhagem, que deixa passar luz por trás) recebe sempre a sombra.
  #define RE_Direct_Physical( L, a, b, c, d, e, f ) if ( max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0 ) { RE_Direct_Physical( L, a, b, c, d, e, f ); }
  RE_Direct( solComSombra( directLight ), geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #undef RE_Direct_Physical
  #pragma unroll_loop_start
  for ( int i = ${N}; i < NUM_DIR_LIGHTS; i ++ ) {
    directionalLight = directionalLights[ i ];
    getDirectionalLightInfo( directionalLight, directLight );
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  #pragma unroll_loop_end
#elif ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )`);
  troca('shadowmask_pars_fragment', '#if NUM_DIR_LIGHT_SHADOWS > 0', `
  #if NUM_DIR_LIGHT_SHADOWS == ${N}
  shadow *= receiveShadow ? sombraSol() : 1.0;
  #elif NUM_DIR_LIGHT_SHADOWS > 0`);
  // limita brilhos especulares absurdos do sol, que o MSAA não consegue suavizar; max() primeiro apaga NaN de varyings extrapolados nas arestas
  troca('opaque_fragment', 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'gl_FragColor = vec4( min( max( outgoingLight, vec3( 0.0 ) ), vec3( 32.0 ) ), diffuseColor.a );');
  if (falhas.length) console.error('[render] ShaderChunk diferente do esperado:', falhas.join(', '));
}

// ---------- quem é móvel e quem é imóvel ----------
const L_MOVEL = 30, L_FIXO = 29, B_MOVEL = 1 << L_MOVEL, B_FIXO = 1 << L_FIXO;
const assina = (o) => { const e = o.matrixWorld.elements; return e[12] + e[13] * 3.17 + e[14] * 7.31 + e[0] * 0.53 + e[2] * 1.37 + e[5] * 2.11 + (o.isInstancedMesh ? o.instanceMatrix.version * 0.77 : 0); };
class Elenco {
  constructor() { this.lista = []; this.cena = null; this.versao = 0; this.espera = 0; this.moveis = []; this.fixos = []; this.vez = 0; }
  atualizar(cena) {
    const L = this.lista; let a = this.vez, b = a + (L.length >> 3) + 1; // um oitavo da lista por quadro chega para dar por quem começou a mexer-se
    if (cena !== this.cena || --this.espera <= 0) { if (cena !== this.cena) { this.versao++; this.moveis.length = 0; } this.cena = cena; this.espera = 90; const n = L.length; L.length = 0; cena.traverse(this.#junta); if (L.length !== n) this.versao++; this.fixos = L.filter((o) => !o._movel); a = 0; b = L.length; }
    let mudou = false;
    for (let i = a; i < b && i < L.length; i++) {
      const o = L[i]; if (o._movel) continue; const h = assina(o);
      if (o._pose !== undefined && Math.abs(o._pose - h) > 1e-4 || o.userData.dynamic === true) { o._movel = true; o._caixa = null; o.layers.disable(L_FIXO); o.layers.enable(L_MOVEL); this.versao++; this.moveis.push(o); mudou = true; }
      o._pose = h;
    }
    this.vez = b >= L.length ? 0 : b; if (mudou) this.fixos = L.filter((o) => !o._movel);
  }
  #junta = (o) => { if (!o.castShadow || !(o.isMesh || o.isLine || o.isPoints)) return; if (!o._movel) o.layers.enable(L_FIXO); else if (!this.moveis.includes(o)) this.moveis.push(o); this.lista.push(o); };
}

// ---------- cascatas ----------
// As partes imóveis (média e longe) refazem-se num mapa de reserva, uma fatia por vista e por quadro, e só entram ao serviço quando estão prontas:
// nenhum quadro paga a cascata inteira. O centro novo é posto à frente, no sentido em que a câmara (ou a curva) o leva, para durar mais.
const FATIA_TRIS = 25000, FATIA_N = 6, NUCLEO = 0.405; // NUCLEO: até aqui a cascata próxima responde sozinha (a mistura começa em 0,41)
const nada = () => {}, _p = new THREE.Vector3(), _f = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), CIMA = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3();
const raizFalsa = { visible: true, layers: { test: () => false }, children: null }; // a three percorre children: recebe só quem interessa, não a cena toda
const aVista = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const peso = (o) => { const g = o.geometry; return (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? Math.min(g.instanceCount, 1e6) : 1); };
export class SolCascata {
  constructor(renderer, { tamanhos = [2048, 2048, 2048], vistas = 2 } = {}) {
    this.renderer = renderer; this.gl = renderer.getContext(); this.invertido = renderer.state.buffers.depth.getReversed();
    this.elenco = new Elenco(); this.dir = new THREE.Vector3(0.4, 0.8, 0.4).normalize(); this.quat = new THREE.Quaternion(); this.dirQ = new THREE.Vector3(1, 0, 0); this.dirU = new THREE.Vector3(0, 1, 0); this.versaoSol = 0;
    this.grupo = new THREE.Group(); this.grupo.name = 'sol'; this.luzes = []; this.lista = [null]; this.outras = []; this.quem = []; this.ligado = true; this.congelado = false; this.vista = 0; this.quadro = 0; this.credito = 1; this.suave = true; /* PCF de 9 leituras na cascata próxima (nível alta); senão 4 */ this.lote = 0; this.poupa = 1; /* > 1: as caches duram mais (modo quente) */
    for (let i = 0; i < N; i++) { const l = new THREE.DirectionalLight(0xffffff, 1); l.castShadow = true; l.name = 'sol' + i; l.layers.enableAll(); this.luzes.push(l); this.grupo.add(l); }
    this.stats = { draws: 0, tris: 0, fixos: 0, inteiras: 0 };
    this.original = renderer.shadowMap.render; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.render = (luzes, cena, camera) => this.#sombras(luzes, cena, camera);
    this.nVistas = UMA ? 1 : vistas; this.setTamanhos(tamanhos);
  }
  setTamanhos(t) {
    t = t.slice(0, N); if (this.vistas && t.every((x, i) => x === this.tamanhos[i])) return;
    this.tamanhos = t; if (this.vistas) for (const v of this.vistas) for (const c of v) this.#apaga(c);
    this.vistas = []; for (let v = 0; v < this.nVistas; v++) this.vistas.push(t.map((T, i) => this.#cria(i, T)));
    this.setDirecao(this.dir); for (let i = 0; i < N; i++) this.luzes[i].shadow = this.vistas[0][i].sombra;
  }
  #mapa(T) {
    const { gl, renderer } = this, tex = gl.createTexture(), st = renderer.state; st.bindTexture(gl.TEXTURE_2D, tex, gl.TEXTURE0); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, T, T);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, this.invertido ? gl.GEQUAL : gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer(); st.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.clearDepth(this.invertido ? 0 : 1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.clearDepth(this.invertido ? 0 : 1); st.bindFramebuffer(gl.FRAMEBUFFER, null);
    const rt = new THREE.WebGLRenderTarget(T, T, { depthBuffer: true }); renderer.setRenderTargetFramebuffer(rt, fbo);
    return { tex, fbo, rt, fachada: { texture: new THREE.ExternalTexture(tex), dispose: nada } };
  }
  /** Pose de uma cascata: câmara, matriz e centro. As que têm cache levam duas, a que está à vista e a que se está a construir. */
  #pose(T) { const s = new THREE.DirectionalLight().shadow; s.mapSize.set(T, T); s.autoUpdate = false; s.updateMatrices = nada; s.camera._reversedDepth = this.invertido; s.centro = new THREE.Vector3(1e9, 0, 0); s.u = s.v = 0; return s; }
  #cria(i, T) {
    const fixo = this.#mapa(T), vivo = i === 1 ? this.#mapa(T) : fixo, sombra = this.#pose(T); sombra.map = vivo.fachada;
    // raio = meia largura (m); frente = distância do centro à câmara; margem = quanto a câmara anda até redesenhar a cache
    return { i, T, sombra, mostra: sombra, fixo, vivo, reserva: i ? this.#mapa(T) : null, nova: i ? this.#pose(T) : null, raio: UMA ? 34 : [20, 88, 430][i], frente: UMA ? 26 : [13, 62, 320][i], margem: [0, 15, 64][i], valido: false, versao: -1, versaoN: -1, idade: 0, texel: 0, obra: false, lista: [], ausentes: [], ausentesN: [], pos: 0, ant: new THREE.Vector3(1e9, 0, 0), vel: new THREE.Vector3(), copia: true, suja: new Float64Array(4) };
  }
  #apaga(c) { const { gl } = this; for (const m of new Set([c.fixo, c.vivo, c.reserva])) if (m) { gl.deleteTexture(m.tex); gl.deleteFramebuffer(m.fbo); m.fachada.texture.dispose(); } }
  setDirecao(dir) {
    this.dir.copy(dir).normalize(); _m.lookAt(this.dir, ZERO, CIMA); this.quat.setFromRotationMatrix(_m); this.dirQ.setFromMatrixColumn(_m, 0); this.dirU.setFromMatrixColumn(_m, 1); this.versaoSol++;
    for (const l of this.luzes) { l.position.copy(this.dir); l.updateMatrixWorld(); }
    const sen = Math.max(0.16, this.dir.y), cot = Math.sqrt(1 - sen * sen) / sen;
    for (const v of this.vistas) for (const c of v) {
      c.texel = 2 * c.raio / c.T; c.valido = c.obra = false;
      c.sobe = Math.min(1400, c.raio * cot + 75 / sen + 20); c.desce = c.raio * cot + 40 + c.raio * 0.25; // folga em direção ao sol (objetos altos) e para lá do chão
      for (const s of [c.sombra, c.nova]) { if (!s) continue; const cam = s.camera;
        cam.left = cam.bottom = -c.raio; cam.right = cam.top = c.raio; cam.near = 0; cam.far = c.sobe + c.desce; cam.quaternion.copy(this.quat); cam.updateProjectionMatrix();
        s.normalBias = c.texel * [1.9, 1.6, 1.5][c.i] * Math.max(0.45, Math.sqrt(1 - sen * sen)); s.bias = (this.invertido ? 1 : -1) * (c.texel * 0.6 + 0.012) / cam.far; }
    }
  }
  setCor(cor, intensidade) { for (const l of this.luzes) { l.color.copy(cor); l.intensity = intensidade; } }
  invalidar() { for (const v of this.vistas) for (const c of v) c.valido = c.obra = false; }
  #ajusta(c, s, alvo) { // centra a pose s em alvo, encaixada em texels para a sombra não tremer
    const g = c.texel * 4, x = Math.round(alvo.dot(this.dirQ) / g) * g, y = Math.round(alvo.dot(this.dirU) / g) * g, z = Math.round(alvo.dot(this.dir)), cam = s.camera;
    cam.position.set(0, 0, 0).addScaledVector(this.dirQ, x).addScaledVector(this.dirU, y).addScaledVector(this.dir, z + c.sobe); cam.updateMatrixWorld(true);
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); s._frustum.setFromProjectionMatrix(_m, cam.coordinateSystem, cam.reversedDepth);
    if (cam.reversedDepth) s.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1); else s.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    s.matrix.multiply(_m); s.centro.copy(alvo); s.u = x; s.v = y;
  }
  #desenha(c, s, alvo, mascara, limpa, raiz, camera) {
    const r = this.renderer, luz = this.luzes[c.i], m = camera.layers.mask, limpar = r.clear; camera.layers.mask = mascara; s.map = alvo.rt; s.needsUpdate = true; luz.shadow = s; this.lista[0] = luz; if (Array.isArray(raiz)) { raizFalsa.children = raiz; raiz = raizFalsa; }
    if (!limpa) r.clear = nada;
    this.original.call(r.shadowMap, this.lista, raiz, camera);
    r.clear = limpar; s.map = alvo.fachada; camera.layers.mask = m;
  }
  #sombras(luzes, cena, camera) { this.#faz(luzes, cena, camera); this.crono?.inicio('cena'); }
  /** Quem projeta sombra no quadrado da pose s, da lista L. Os que lá cabem mas estão escondidos (muros longe das câmaras) vão para ausentes. */
  #junta(out, L, s, r, ausentes) { for (let i = 0; i < L.length; i++) { const o = L[i]; if (toca(o, this.dirQ, this.dirU, this.versaoSol, s.u, s.v, r)) if (aVista(o)) out.push(o); else ausentes?.push(o); } return out; }
  /** Peças que estavam escondidas quando a cache se fez e apareceram entretanto: junta-as ao que lá está. */
  #chegadas(c, camera) {
    const A = c.ausentes, L = this.quem, D = c.suja; if (!A.length) return; L.length = 0; for (let i = A.length - 1; i >= 0; i--) if (A[i].visible && aVista(A[i])) { L.push(A[i]); A[i] = A[A.length - 1]; A.pop(); } if (!L.length) return;
    this.#desenha(c, c.sombra, c.fixo, B_FIXO, false, L, camera); if (c.i !== 1) return;
    for (const o of L) { const r = zona(o, c.sombra.matrix, _d) / (2 * c.raio) * c.T + 3, x = _d.x * c.T, y = _d.y * c.T; if (!(r < 1e6)) { c.copia = true; return; } D[0] = Math.min(D[0], x - r); D[1] = Math.min(D[1], y - r); D[2] = Math.max(D[2], x + r); D[3] = Math.max(D[3], y + r); } // a cópia com os carros leva-as também
  }
  #comeca(c, alvo) { this.#ajusta(c, c.nova, alvo); c.lista.length = c.ausentesN.length = 0; this.#junta(c.lista, this.elenco.fixos, c.nova, c.raio, c.ausentesN); c.obra = true; c.pos = 0; c.versaoN = this.elenco.versao; }
  /** Desenha uma fatia (ou tudo) da cascata em construção; no fim troca-a com a que estava à vista. */
  #avanca(c, tudo, camera) {
    const L = this.quem; L.length = 0; let t = 0; const a = c.pos; while (c.pos < c.lista.length && (tudo || L.length < FATIA_N && (t < FATIA_TRIS || !L.length))) { const o = c.lista[c.pos++]; if (!aVista(o)) { c.ausentesN.push(o); continue; } L.push(o); t += peso(o); }
    this.crono?.inicio(c.i === 1 ? 'sombra média (cache)' : 'sombra longe (cache)'); if (L.length || !a) this.#desenha(c, c.nova, c.reserva, B_FIXO, !a, L, camera); this.crono?.fim();
    if (c.pos < c.lista.length) return; const m = c.fixo, s = c.sombra, A = c.ausentes; c.ausentes = c.ausentesN; c.ausentesN = A; c.fixo = c.reserva; c.reserva = m; c.sombra = c.nova; c.nova = s; if (c.i === 2) c.vivo = c.fixo; c.copia = true; c.obra = false; c.valido = true; c.versao = c.versaoN; c.idade = 0; c.lista.length = 0; this.stats.fixos++;
  }
  /** Mantém a parte imóvel de uma cascata a servir o ponto p. perto: distância à cascata da outra vista, se também serve. */
  #cache(c, p, perto, camera) {
    if (p.distanceToSquared(c.ant) < 900) c.vel.lerp(_d.subVectors(p, c.ant), 0.2); else c.vel.set(0, 0, 0); c.ant.copy(p); c.idade++;
    if (!c.valido) { this.#comeca(c, p); this.stats.inteiras++; this.#avanca(c, true, camera); return; }
    const margem = c.margem * this.poupa, dist = Math.min(p.distanceTo(c.sombra.centro), perto * 1.3);
    if (c.obra && p.distanceTo(c.nova.centro) > margem * 1.9) c.obra = false; // já não serve: recomeça noutro sítio
    if (!c.obra && (dist > margem || c.versao !== this.elenco.versao && perto > margem || c.idade > 900 && perto > margem)) { const v = c.vel.length(); _d.copy(p); if (v > 0.02) _d.addScaledVector(c.vel, Math.min(margem * 0.9, v * 60) / v); this.#comeca(c, _d); }
    if (!c.obra) return; const longe = dist > margem * 2.2;
    if (longe && c.i === 1) { this.stats.inteiras++; this.#avanca(c, true, camera); } else if (longe) { this.#avanca(c, false, camera); if (c.obra) this.#avanca(c, false, camera); } // corte de câmara: a de longe chega em poucos quadros, sem parar a imagem
    else if (this.credito > 0) { this.credito--; this.#avanca(c, false, camera); }
  }
  /** Carros por cima da parte imóvel da cascata média. Os que cabem no núcleo da próxima não fazem falta aqui; sem nenhum, usa-se a cache tal e qual. */
  #moveis(c, perto, camera) {
    const { gl } = this, st = this.renderer.state, s = c.sombra, Q = this.dirQ, U = this.dirU, L = this.quem, M = this.elenco.moveis, D = c.suja; L.length = 0;
    for (let i = 0; i < M.length; i++) { const o = M[i]; if (toca(o, Q, U, this.versaoSol, s.u, s.v, c.raio) && !cabe(o, Q, U, perto.sombra.u, perto.sombra.v, perto.raio * 2 * NUCLEO) && aVista(o)) L.push(o); }
    if (!L.length) { s.map = c.fixo.fachada; return; }
    this.crono?.inicio('sombra média (móveis)'); // repõe só a zona onde os carros estavam (tudo, se a cache mudou)
    const x0 = c.copia ? 0 : Math.max(0, Math.floor(D[0])), y0 = c.copia ? 0 : Math.max(0, Math.floor(D[1])), x1 = c.copia ? c.T : Math.min(c.T, Math.ceil(D[2])), y1 = c.copia ? c.T : Math.min(c.T, Math.ceil(D[3]));
    if (x1 > x0 && y1 > y0) { st.bindFramebuffer(gl.READ_FRAMEBUFFER, c.fixo.fbo); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, c.vivo.fbo); st.setScissorTest(false); gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.DEPTH_BUFFER_BIT, gl.NEAREST); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null); }
    c.copia = false; D[0] = D[1] = 1e9; D[2] = D[3] = -1e9; for (let i = 0; i < L.length; i++) { const r = zona(L[i], s.matrix, _d) / (2 * c.raio) * c.T + 3, x = _d.x * c.T, y = _d.y * c.T; if (!(r < 1e6)) { D[0] = D[1] = 0; D[2] = D[3] = c.T; break; } D[0] = Math.min(D[0], x - r); D[1] = Math.min(D[1], y - r); D[2] = Math.max(D[2], x + r); D[3] = Math.max(D[3], y + r); }
    this.#desenha(c, s, c.vivo, B_MOVEL, false, L, camera); this.crono?.fim();
  }
  #faz(luzes, cena, camera) {
    let nossas = false; this.outras.length = 0; for (let i = 0; i < luzes.length; i++) if (this.luzes.includes(luzes[i])) nossas = true; else this.outras.push(luzes[i]);
    if (this.outras.length) this.original.call(this.renderer.shadowMap, this.outras, cena, camera);
    if (!nossas) return;
    if (this.lote) { const c = this.vistas[0][0], e = camera.matrixWorld.elements; for (let i = 0; i < N; i++) this.luzes[i].shadow = this.vistas[0][i].sombra; this.#ajusta(c, c.sombra, _p.set(e[12], e[13], e[14])); this.#desenha(c, c.sombra, c.vivo, this.lote, true, cena, camera); return; } // prewarm: só a sombra deste lote
    const V = this.vistas[Math.min(this.vista, this.vistas.length - 1)]; if (this.congelado) { for (let i = 0; i < N; i++) this.luzes[i].shadow = V[i].mostra; return; }
    const info = this.renderer.info.render, d0 = info.calls, t0 = info.triangles, e = camera.matrixWorld.elements;
    if (this.vista === 0) { this.elenco.atualizar(cena); this.quadro++; } this.credito = 1;
    if (!this.ligado) { for (let i = 0; i < N; i++) { V[i].mostra = this.luzes[i].shadow = V[i].sombra; V[i].sombra.intensity = 0; } return; }
    _f.set(-e[8], 0, -e[10]); if (_f.lengthSq() < 1e-4) _f.set(-e[4], 0, -e[6]); _f.normalize();
    // teleobjetiva: a cascata próxima segue o ponto enquadrado (câmaras de TV)
    const zoom = camera.isPerspectiveCamera ? Math.max(1, 0.36 / Math.tan(camera.fov * Math.PI / 360)) : 1, foco = this.foco > 0 ? this.foco : 0;
    for (let i = 0; i < N; i++) {
      const c = V[i]; _p.set(e[12], e[13], e[14]);
      if (foco > 45 && i < 2) { _p.x -= e[8] * foco; _p.y -= e[9] * foco; _p.z -= e[10] * foco; } else _p.addScaledVector(_f, c.frente * (i === 0 ? Math.min(zoom, 2.2) : 1));
      if (i === 0) { this.crono?.inicio('sombra perto'); this.#ajusta(c, c.sombra, _p); const L = this.quem; L.length = 0; this.#junta(L, this.elenco.fixos, c.sombra, c.raio); this.#junta(L, this.elenco.moveis, c.sombra, c.raio); this.#desenha(c, c.sombra, c.vivo, B_FIXO | B_MOVEL, true, L, camera); this.crono?.fim(); }
      else if (i === 1) { this.#cache(c, _p, 1e9, camera); this.#chegadas(c, camera); this.#moveis(c, V[0], camera); }
      c.mostra = c.sombra;
      if (i === 2) { // jogadores lado a lado: a de longe da outra vista serve para os dois
        const o = this.vista === 1 ? this.vistas[0][2] : null, perto = o?.valido && o.versao === this.elenco.versao ? _p.distanceTo(o.sombra.centro) : 1e9;
        this.#cache(c, _p, perto, camera); this.#chegadas(c, camera); c.mostra = perto < c.margem * this.poupa && perto < _p.distanceTo(c.sombra.centro) ? o.sombra : c.sombra;
      }
      c.mostra.intensity = 1; c.mostra.radius = this.suave ? 2 : 1;
    }
    for (let i = 0; i < N; i++) this.luzes[i].shadow = V[i].mostra;
    this.stats.draws += info.calls - d0; this.stats.tris += info.triangles - t0;
  }
  dispose() { this.grupo.removeFromParent(); for (const v of this.vistas) for (const c of v) this.#apaga(c); this.renderer.shadowMap.render = this.original; }
}
