import { SOL_N } from '../../render/nivel.js';
// Luz barata da natureza: difusa do sol com uma leitura de sombra + ambiente do céu em harmónicas de 1.ª ordem. Sem especular nem IBL por píxel.
export const RUIDO = 'float ruidoT(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }\n';
const PARS = `
uniform vec4 uAmb[3]; uniform vec3 uSolW;
vec3 ambiente(vec3 n){ vec4 h = vec4(n,1.); return max(vec3(dot(uAmb[0],h),dot(uAmb[1],h),dot(uAmb[2],h)), vec3(0.)); }
`;
// uma leitura (o filtro de comparação já é bilinear): na folhagem não se distingue das 4 a 9 do resto da cena
const SOMBRA_UMA = `
float sombraVeg(){
#if defined(USE_SHADOWMAP) && (NUM_DIR_LIGHT_SHADOWS == 1)
  vec3 c = vSolCoord[0]; vec2 e = abs(c.xy-.5); float m = max(e.x,e.y); if (m > .485) return 1.;
  return mix(1., textureLod(directionalShadowMap[0], vec3(c.xy, c.z+directionalLightShadows[0].shadowBias), 0.), directionalLightShadows[0].shadowIntensity*(1.-smoothstep(.36,.485,m)));
#else
  return 1.;
#endif
}
`;
const SOMBRA = SOL_N === 1 ? SOMBRA_UMA : `
float sombraVeg(){
#if defined(USE_SHADOWMAP) && (NUM_DIR_LIGHT_SHADOWS == 3)
  vec3 c = vSolCoord[0]; vec2 e = abs(c.xy-.5); float s = 1.;
  if (max(e.x,e.y) < .47) s = textureLod(directionalShadowMap[0], vec3(c.xy, c.z+directionalLightShadows[0].shadowBias), 0.);
  else { c = vSolCoord[1]; e = abs(c.xy-.5); if (max(e.x,e.y) < .48) s = textureLod(directionalShadowMap[1], vec3(c.xy, c.z+directionalLightShadows[1].shadowBias), 0.);
    else { c = vSolCoord[2]; e = abs(c.xy-.5); if (max(e.x,e.y) < .48) s = textureLod(directionalShadowMap[2], vec3(c.xy, c.z+directionalLightShadows[2].shadowBias), 0.); } }
  return mix(1., s, directionalLightShadows[0].shadowIntensity);
#elif defined(USE_SHADOWMAP) && (NUM_DIR_LIGHT_SHADOWS > 0)
  return getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
#else
  return 1.;
#endif
}
`;
// difusa envolvente + luz que atravessa a folha contra o sol
const FOLHA = `
vec3 luzFolha(vec3 alb, float nl, float contra, float folha, float longe, float transl, vec3 E, vec3 amb, float ao, float aoD){
  float k = 1.-longe*.62*smoothstep(-.1,.9,contra), c2 = contra*contra, w = mix(saturate(nl), saturate((nl+.2)/1.2), folha);
  vec3 c = alb*(w + vec3(1.25,1.4,.5)*(folha*k*(.2*saturate(.55-nl*.6) + 1.3*c2*c2*contra*transl))) + .009*k*saturate(nl)*(1.-.45*folha);
  return (E*aoD*c + amb*ao*(alb+ao*mix(.03,.012,folha)))*RECIPROCAL_PI;
}
`;
/** Troca a iluminação física de um MeshStandardMaterial por `codigo`, que devolve a cor em vec3 saida. */
export function luzLeve(s, amb, sol, codigo, { pars = '', sombra = true } = {}) {
  s.uniforms.uAmb = { value: amb }; s.uniforms.uSolW = { value: sol }; let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + RUIDO + PARS + pars).replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + (sombra ? SOMBRA : '') + FOLHA)
    .replace('#include <normal_fragment_begin>', 'vec3 normal = vec3(0.,0.,1.), nonPerturbedNormal = normal;').replace('#include <lights_physical_fragment>', codigo + '\nreflectedLight.directDiffuse = saida;');
  for (const c of ['lights_fragment_begin', 'lights_fragment_maps', 'lights_fragment_end']) f = f.replace(`#include <${c}>`, ''); s.fragmentShader = f;
}
export const PARS_VERTICE = PARS;
