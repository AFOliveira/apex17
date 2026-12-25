// Luz ambiente barata para todos os materiais standard/physical da cena do circuito, sem lhes tocar.
// A three lê o PMREM 4 vezes por píxel (difusa + especular), com escolha de faces por ramos. Aqui o mapa é reduzido uma vez a harmónicos
// esféricos L2, que seguem para os shaders no uniform lightProbe das luzes: a difusa e o especular rugoso passam a contas, sem leituras.
// Só o especular mais liso do que R1 continua a ler o PMREM. Sem a sonda na cena (showroom) fica tudo como na three.
import * as THREE from 'three';
import { Programa, Alvo, formatoLeitura } from './gl.js';

const C = THREE.ShaderChunk, R0 = 0.62, R1 = 0.74; // entre R0 e R1 mistura-se, para não haver costura
if (!C.lights_pars_begin.includes('APEX_AMB')) {
  const falhas = [], troca = (nome, de, para) => { if (C[nome].includes(de)) C[nome] = C[nome].replace(de, () => para); else falhas.push(nome); };
  C.envmap_physical_pars_fragment = `
#if defined( USE_LIGHT_PROBES ) && defined( ENVMAP_TYPE_CUBE_UV ) && defined( STANDARD )
  #define LUZ_SH
  vec3 ambienteSH( const in vec3 d, const in float k1, const in float k2 ); // radiância já desfocada na direção d (mundo)
#endif
` + C.envmap_physical_pars_fragment;
  troca('envmap_physical_pars_fragment', 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );', `
      #ifdef LUZ_SH
        return PI * ambienteSH( worldNormal, 1.0, 1.0 ) * envMapIntensity;
      #endif
      vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );`);
  troca('envmap_physical_pars_fragment', 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );', `
      #ifdef LUZ_SH
        vec3 rugoso = vec3( 0.0 ); float kLiso = 1.0;
        if ( roughness > ${R0.toFixed(3)} ) {
          float t = 1.0 - roughness; t *= t; rugoso = ambienteSH( reflectVec, 1.0 + 1.4 * t, 1.0 + 4.4 * t ); // menos desfoque: bandas 1 e 2 mais fortes (medido no PMREM)
          kLiso = 1.0 - smoothstep( ${R0.toFixed(3)}, ${R1.toFixed(3)}, roughness ); if ( kLiso <= 0.0 ) return rugoso * envMapIntensity;
        }
        return mix( rugoso, textureCubeUV( envMap, envMapRotation * reflectVec, roughness ).rgb, kLiso ) * envMapIntensity;
      #endif
      vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );`);
  C.lights_pars_begin = '// APEX_AMB\n' + C.lights_pars_begin + `
#ifdef LUZ_SH
vec3 ambienteSH( const in vec3 d, const in float k1, const in float k2 ) {
  vec3 b1 = lightProbe[ 1 ] * d.y + lightProbe[ 2 ] * d.z + lightProbe[ 3 ] * d.x;
  vec3 b2 = ( lightProbe[ 4 ] * d.x + lightProbe[ 5 ] * d.z ) * d.y + lightProbe[ 6 ] * ( d.z * d.z - 0.333333 ) + lightProbe[ 7 ] * ( d.x * d.z ) + lightProbe[ 8 ] * ( d.x * d.x - d.y * d.y );
  return max( lightProbe[ 0 ] + b1 * k1 + b2 * k2, vec3( 0.0 ) );
}
#endif
`;
  // a sonda já entra pelo caminho do IBL: não somar outra vez
  troca('lights_fragment_begin', '#if defined( USE_LIGHT_PROBES )', '#if defined( USE_LIGHT_PROBES ) && ! defined( LUZ_SH )');
  if (falhas.length) console.error('[render] ShaderChunk diferente do esperado:', falhas.join(', '));
}

const W = 48, H = 24, RUG = [1, 0.8, 0.7];
const AMOSTRA = `
#define texture2D texture
#define texture2DGradEXT textureGrad
#define ENVMAP_TYPE_CUBE_UV
in vec2 v; layout(location=0) out vec4 o; uniform sampler2D tEnv; uniform float uR;
${C.cube_uv_reflection_fragment}
void main() { float a = (v.x * 2. - 1.) * 3.14159265, e = (v.y - .5) * 3.14159265; o = textureCubeUV(tEnv, vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e)), uR); }`;

export class Ambiente {
  constructor(renderer) { this.renderer = renderer; this.sonda = new THREE.LightProbe(); this.sonda.name = 'ambiente'; this.sonda.layers.enableAll(); this.sonda.visible = false; this.de = null; this.banda = [1, 1, 1, 1]; }
  /** Sem mapa de reflexos (gráfica que não desenha em meia precisão): a mesma luz difusa do céu, pelo caminho normal das sondas da three. */
  #semReflexos(amb) { const c = this.sonda.sh.coefficients; for (const x of c) x.set(0, 0, 0); amb.forEach((v, i) => { c[0].setComponent(i, v.w / 0.886227); c[1].setComponent(i, v.y / 1.023328); c[2].setComponent(i, v.z / 1.023328); c[3].setComponent(i, v.x / 1.023328); }); this.sonda.visible = true; }
  /** Chamar antes de desenhar a cena: só trabalha quando scene.environment muda. */
  atualiza(cena, vao) {
    const env = cena.environment; if (env === this.de && (env || this.cenaSem === cena)) return; this.de = env; this.cenaSem = cena; const r = this.renderer, st = r.state, gl = r.getContext(), rot = cena.environmentRotation, tex = env && r.properties.get(env).__webglTexture;
    this.sonda.visible = !!tex && env.mapping === THREE.CubeUVReflectionMapping && !rot.x && !rot.y && !rot.z; if (!env && cena.userData.amb) { this.#semReflexos(cena.userData.amb); return; } if (!this.sonda.visible) return;
    const alt = env.image.height, mip = Math.log2(alt) - 2, defs = `#define CUBEUV_MAX_MIP ${mip.toFixed(1)}\n#define CUBEUV_TEXEL_HEIGHT ${(1 / alt).toFixed(10)}\n#define CUBEUV_TEXEL_WIDTH ${(1 / (3 * Math.max(2 ** mip, 112))).toFixed(10)}\n`;
    const p = new Programa(gl, 'ambiente', AMOSTRA, { defs }), alvo = new Alvo(gl, st, W, H, formatoLeitura(gl), gl.NEAREST), px = new Float32Array(W * H * 4), sh = RUG.map(() => new Float64Array(27));
    gl.bindVertexArray(vao); st.disable(gl.DEPTH_TEST); st.disable(gl.CULL_FACE); st.disable(gl.BLEND); st.setScissorTest(false); st.buffers.color.setMask(true);
    RUG.forEach((rug, k) => {
      st.bindFramebuffer(gl.FRAMEBUFFER, alvo.fbo); st.viewport(new THREE.Vector4(0, 0, W, H)); p.usa(st).tex(st, 'tEnv', tex).f1('uR', rug); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, px);
      const n = new Float64Array(9), s = sh[k]; // base ortogonal na esfera: cada coeficiente é uma projeção independente
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const a = ((i + 0.5) / W * 2 - 1) * Math.PI, e = ((j + 0.5) / H - 0.5) * Math.PI, w = Math.cos(e), x = Math.cos(a) * w, y = Math.sin(e), z = Math.sin(a) * w, q = (j * W + i) * 4, b = [1, y, z, x, x * y, y * z, z * z - 1 / 3, x * z, x * x - y * y];
        for (let m = 0; m < 9; m++) { n[m] += w * b[m] * b[m]; for (let c = 0; c < 3; c++) s[m * 3 + c] += w * b[m] * px[q + c]; }
      }
      for (let m = 0; m < 9; m++) for (let c = 0; c < 3; c++) s[m * 3 + c] /= n[m];
    });
    for (let m = 0; m < 9; m++) this.sonda.sh.coefficients[m].fromArray(sh[0], m * 3);
    const razao = (k, a, b) => { let x = 0, y = 0; for (let i = a * 3; i < b * 3; i++) { x += sh[k][i] * sh[0][i]; y += sh[0][i] ** 2; } return x / y; }; this.banda = [razao(1, 1, 4), razao(1, 4, 9), razao(2, 1, 4), razao(2, 4, 9)];
    gl.bindVertexArray(null); st.bindFramebuffer(gl.FRAMEBUFFER, null); alvo.apaga(); p.apaga();
  }
}
