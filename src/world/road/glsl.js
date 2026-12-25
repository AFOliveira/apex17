// GLSL partilhado pelos materiais do chão. Coordenadas: T = (s local, d) na pista, W = (x, z) mod 400 m no mundo.
export const COMMON = /* glsl */`
#define SOLO_RELVA 0.
#define SOLO_BRAVA 1.
#define SOLO_GRAVILHA 2.
#define SOLO_TERRA 3.
#define SOLO_AREIA 4.
#define SOLO_ROCHA 5.
#define SOLO_ENCOSTA 6.
#define SOLO_BETAO 7.
#define N_RELVA 0.
#define N_BRAVA 1.
#define N_GRAVILHA 2.
#define N_ROCHA 3.
#define N_BETAO 4.
// cobertura de uma faixa [a, b] com filtro de caixa de largura fw (nunca cintila ao longe)
float faixa(float x, float a, float b, float fw) { return clamp((min(x + .5 * fw, b) - max(x - .5 * fw, a)) / fw, 0., 1.); }
float xadrez(vec2 p, vec2 w) { vec2 i = 2. * (abs(fract((p - .5 * w) * .5) - .5) - abs(fract((p + .5 * w) * .5) - .5)) / w; return .5 - .5 * i.x * i.y; }
vec2 roda53(vec2 p) { return vec2(.6 * p.x + .8 * p.y, -.8 * p.x + .6 * p.y); }
vec2 desroda53(vec2 p) { return vec2(.6 * p.x - .8 * p.y, .8 * p.x + .6 * p.y); }
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

// Cor da relva: usada pelo chão E pelas lâminas 3D, para baterem certo. c = cor da textura já lida (média ~ relva)
export const RELVA = /* glsl */`
uniform sampler2D uRuido;
const vec3 RELVA_COR = vec3(.060, .084, .0245); // tom médio da relva cortada
const vec3 BRAVA_COR = vec3(.086, .092, .036); // relva alta e seca
// w = (x, z) absolutos; períodos sem divisores comuns para o padrão nunca se alinhar. No vertex shader não há mips automáticos.
#ifdef RELVA_VS
#define RUI(u, l) textureLod(uRuido, u, l)
#else
#define RUI(u, l) texture2D(uRuido, u)
#endif
#ifdef LEVE
// versão leve: x = ruído de 617 m (o chão lê-o já cozido no mapa do terreno), z e w saem da mesma leitura
vec4 relvaRuidoX(vec2 w, float x) { vec4 q = RUI(roda53(w) / 37. + .37, 1.); return vec4(x, RUI(roda53(w) / 231. + .2, 1.).g, q.g, q.r); }
vec4 relvaRuido(vec2 w) { return relvaRuidoX(w, RUI(w / 617., 0.).r); }
#else
vec4 relvaRuido(vec2 w) { return vec4(RUI(w / 617., 0.).r, RUI(roda53(w) / 231. + .2, 1.).g, RUI(w / 53. + .37, 1.).g, RUI(roda53(w) / 17.3 + .11, 1.).r); }
#endif
// tom multiplicativo + secura; corte: 0 = brava, 1 = cortada; dl = |d| para as faixas de corte
vec3 relvaTom(vec4 n, float corte, float faixaCorte) {
  float seco = smoothstep(.45, .95, n.x * .6 + n.z * .45 + (1. - corte) * .12);
  vec3 c = mix(BRAVA_COR, RELVA_COR, corte);
  c = mix(c, mix(vec3(.135, .112, .050), vec3(.100, .102, .036), corte), seco * mix(.75, .5, corte));
  c *= .80 + .24 * n.w + .22 * n.y;
  return c * (1. + corte * faixaCorte * .16);
}
float faixasCorte(float e, float fw) { float p = e / 2.6, k = fw / 2.6; float w = clamp(.09 + k, 0., .5), t = fract(p * .5) * 2.; float tri = abs(t - 1.); return clamp((tri - .5) / w, -1., 1.) * clamp(1.3 - k * 1.2, 0., 1.); }
`;

// Leito da escapatória: distância assinada (m) à borda, com cantos arredondados. a = ao longo de s, e = à borda interior, m = ao muro
export const LEITO = /* glsl */`
float leito(float a, float e, float m, float r) { vec2 p = vec2(r) - vec2(a, min(e, m)); return r - length(max(p, 0.)) - min(max(p.x, p.y), 0.); }
`;
