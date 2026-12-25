// Nível 'movel': a neblina e a cor do ar entram já nos materiais (pelos pedaços fog_* da three), em vez de num passe de ecrã.
// Assim a profundidade nunca precisa de sair dos mosaicos da gráfica, que é o que mais custa num telemóvel. O modelo é o de ATMOSFERA (shaders.js).
//   uAr[0..4] = cor do horizonte em harmónicas; [5] = luz espalhada, densidade à altura da câmara; [6] = sol, 1/altura de escala; [7].x = ligado
import * as THREE from 'three';

const D = new Float32Array(32), C = THREE.ShaderChunk;
export const U_AR = { value: D };
/** Para os ShaderMaterial do céu: corAr(direção, cosseno com o sol) e arCeu(cor, direção). */
export const AR_GLSL = `
uniform vec4 uAr[ 8 ];
vec3 corAr( vec3 d, float mu ) {
  vec2 a = d.xz / max( length( d.xz ), 1e-4 ); vec3 c = uAr[ 0 ].rgb + uAr[ 1 ].rgb * a.x + uAr[ 2 ].rgb * a.y + uAr[ 3 ].rgb * ( a.x * a.x - a.y * a.y ) + uAr[ 4 ].rgb * ( 2. * a.x * a.y );
  float m = max( mu, 0. ), m4 = m * m; m4 *= m4; float m32 = m4 * m4; m32 *= m32; m32 *= m32; return max( c, vec3( .02 ) ) + uAr[ 5 ].rgb * ( .10 * m4 + .30 * m32 );
}
vec3 arCeu( vec3 c, vec3 d ) { // mesma conta do passe 'ar' para os píxeis do céu
  float mu = max( dot( d, uAr[ 6 ].xyz ), 0. ), h = .85 * exp( - max( d.y, 0. ) * 17. ) * uAr[ 7 ].x; c = mix( c, corAr( d, mu ), h );
  return c + uAr[ 5 ].rgb * uAr[ 7 ].x * ( 1.2 * pow( mu, 3000. ) + .07 * pow( mu, 140. ) );
}`;

let feito = false;
/** Troca os pedaços de neblina da three. Só mexe em programas com scene.fog, que no computador nunca existe. */
export function preparaAr() {
  if (feito) return; feito = true;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vArP;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\n vArP = ( vec4( mvPosition.xyz, 0. ) * viewMatrix ).xyz;\n#endif'; // da câmara ao ponto, em eixos do mundo
  C.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vArP;${AR_GLSL}\n#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  { float D = max( length( vArP ), 1e-3 ); vec3 d = vArP / D; float ky = vArP.y * uAr[ 6 ].w, f = abs( ky ) > 1e-3 ? ( 1. - exp( - ky ) ) / ky : 1. - .5 * ky;
    vec3 T = exp( - uAr[ 5 ].w * D * f * vec3( .74, 1., 1.42 ) ); gl_FragColor.rgb = gl_FragColor.rgb * T + corAr( d, dot( d, uAr[ 6 ].xyz ) ) * ( 1. - T ); }
#endif`;
  for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical', 'toon', 'points']) THREE.ShaderLib[k].uniforms.uAr = U_AR; // um Float32Array passa por referência ao clonar: todos leem o mesmo
}
export const NEBLINA = new THREE.FogExp2(0xffffff, 1); // só para a three definir USE_FOG
/** Uma vez por vista, antes de desenhar a cena. */
export function atualizaAr(l, hor, y, ligado) {
  for (let i = 0; i < 5; i++) { D[i * 4] = hor[i * 3]; D[i * 4 + 1] = hor[i * 3 + 1]; D[i * 4 + 2] = hor[i * 3 + 2]; }
  const s = l.scatterColor, d = l.sunDir; D[20] = s.r; D[21] = s.g; D[22] = s.b; D[23] = l.fogDensity * Math.exp(-Math.max(y, 0) / 210) * ligado; D[24] = d.x; D[25] = d.y; D[26] = d.z; D[27] = 1 / 210; D[28] = ligado;
}
