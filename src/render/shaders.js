// GLSL dos passes de imagem. Convenções: v = 0..1 dentro da vista; uE* = escala de v para a textura (a vista ocupa só parte do alvo
// quando a resolução dinâmica baixa); uL* = uv máximo válido; profundidade linear L = uLin.y / (d + uLin.x), em metros à frente da câmara.
const LINEAR = `
uniform vec2 uLin; uniform float uCeu;
float linear(float d) { return uLin.y / (d + uLin.x); }
bool eCeu(float d) { return abs(d - uCeu) < 1e-7; }
`;
const RUIDO = `float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }\n`;

export const MEIA = LINEAR + `
uniform sampler2D tProf; layout(location=0) out float o;
void main() { float d = texelFetch(tProf, ivec2(gl_FragCoord.xy) * 2, 0).r; o = eCeu(d) ? 1e5 : linear(d); }`;

// Oclusão por horizontes (GTAO): 2 fatias x 2 lados x N passos, em meia resolução
export const AO = RUIDO + `
#define PI 3.14159265
in vec2 v; layout(location=0) out vec2 o;
uniform sampler2D tZ; uniform vec2 uEM, uLM, uPx; uniform vec4 uProj; uniform vec4 uAO; // raio m, px por m a 1 m, potência, distância máxima
vec3 P(vec2 t) { return vec3((t * 2. - 1.) * uProj.xy + uProj.zw, -1.) * textureLod(tZ, min(t * uEM, uLM), 0.).r; }
float acosR(float x) { float a = abs(x), r = (-.156583 * a + 1.570796) * sqrt(max(1. - a, 0.)); return x >= 0. ? r : PI - r; }
void main() {
  float z = texelFetch(tZ, ivec2(gl_FragCoord.xy), 0).r; o = vec2(1., min(z, 6e4)); if (z > uAO.w) return;
  vec3 p = vec3((v * 2. - 1.) * uProj.xy + uProj.zw, -1.) * z;
  vec3 r = P(v + vec2(uPx.x, 0.)) - p, l = p - P(v - vec2(uPx.x, 0.)), t = P(v + vec2(0., uPx.y)) - p, b = p - P(v - vec2(0., uPx.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)), V = normalize(-p);
  float rpx = clamp(uAO.x * uAO.y / z, 2.5, 42.), raio = max(uAO.x, 2.5 * z / uAO.y), r1 = ign(gl_FragCoord.xy), r2 = fract(r1 * 13.7 + .31), vis = 0.;
  for (int s = 0; s < 2; s++) {
    float phi = (float(s) + r1) * PI * .5; vec2 w = vec2(cos(phi), sin(phi)); vec3 D = vec3(w, 0.), orto = D - dot(D, V) * V, eixo = normalize(cross(orto, V)), pn = n - eixo * dot(n, eixo);
    float len = length(pn) + 1e-5, cn = clamp(dot(pn, V) / len, 0., 1.), an = sign(dot(orto, pn)) * acosR(cn), sn = sin(an), h0 = -sn, h1 = sn, b0 = h0, b1 = h1;
    for (int k = 0; k < PASSOS; k++) {
      float f = (float(k) + r2) / float(PASSOS); vec2 off = w * uPx * (1. + f * f * rpx);
      vec3 d0 = P(v + off) - p, d1 = P(v - off) - p; float l0 = length(d0) + 1e-5, l1 = length(d1) + 1e-5;
      h0 = max(h0, mix(b0, dot(d0, V) / l0, clamp(1.6 - 1.6 * l0 / raio, 0., 1.))); h1 = max(h1, mix(b1, dot(d1, V) / l1, clamp(1.6 - 1.6 * l1 / raio, 0., 1.)));
    }
    float H0 = -acosR(h1), H1 = acosR(h0);
    vis += len * .25 * ((cn + 2. * H0 * sn - cos(2. * H0 - an)) + (cn + 2. * H1 * sn - cos(2. * H1 - an)));
  }
  o.x = mix(pow(clamp(vis * .5, 0., 1.), uAO.z), 1., smoothstep(uAO.w * .55, uAO.w, z));
}`;
export const AO_BLUR = `
layout(location=0) out vec2 o; uniform sampler2D tAO; uniform vec2 uDir, uMax;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), m = ivec2(uMax), d = ivec2(uDir); vec2 c = texelFetch(tAO, q, 0).xy; float s = c.x, w = 1., tol = 1. / (c.y * .035 + .03);
  for (int i = -2; i <= 2; i++) { if (i == 0) continue; vec2 a = texelFetch(tAO, clamp(q + d * i, ivec2(0), m), 0).xy; float k = (abs(i) == 1 ? .85 : .5) * max(0., 1. - abs(a.y - c.y) * tol); s += a.x * k; w += k; }
  o = vec2(s / w, c.y);
}`;

// Velocidade própria dos carros: caixa por carro, posição reconstruída da profundidade
export const CAIXA_VS = `
uniform mat4 uMVP; uniform vec3 uC, uH; out vec2 v;
void main() { int i = gl_VertexID; int b = 1 << i; // tira de 14 vértices
  vec3 p = vec3((0x287a & b) != 0, (0x02af & b) != 0, (0x31e3 & b) != 0) * 2. - 1.; gl_Position = uMVP * vec4(uC + p * uH, 1.); }`;
export const CAIXA = `
uniform sampler2D tProf; uniform mat4 uInv, uAnt; uniform vec3 uC, uH; uniform vec2 uTam; uniform vec2 uZ; layout(location=0) out vec2 o; // uInv: clip -> carro; uAnt: carro -> clip anterior
void main() {
  float d = texelFetch(tProf, ivec2(gl_FragCoord.xy), 0).r; vec2 s = gl_FragCoord.xy / uTam * 2. - 1.;
  vec4 h = uInv * vec4(s, d * uZ.x + uZ.y, 1.); vec3 p = h.xyz / h.w, e = abs(p - uC) - uH; if (max(e.x, max(e.y, e.z)) > 0.) discard;
  vec4 a = uAnt * vec4(p, 1.); o = (s - a.xy / a.w) * .5;
}`;

// Luz do ar: AO, neblina com altura, sol. Alfa da saída = 1 onde o objeto tem velocidade própria (carros)
export const ATMOSFERA = LINEAR + `
in vec2 v; in vec3 raio; layout(location=0) out vec4 o;
uniform sampler2D tCor, tProf, tAO, tVel; uniform vec2 uTM; uniform vec3 uCam, uSol, uEspalha; uniform vec3 uHor[5]; uniform vec4 uNev; uniform vec4 uCfg; uniform vec3 uExt;
// uNev: densidade, 1/altura de escala, cota base, mistura no horizonte; uCfg: AO, neblina, disco do sol, com velocidades
vec3 corAr(vec3 d, float mu) {
  vec2 a = d.xz / max(length(d.xz), 1e-4); vec2 a2 = vec2(a.x * a.x - a.y * a.y, 2. * a.x * a.y);
  vec3 c = uHor[0] + uHor[1] * a.x + uHor[2] * a.y + uHor[3] * a2.x + uHor[4] * a2.y; float m = max(mu, 0.), m4 = m * m * m * m;
  return max(c, vec3(.02)) + uEspalha * (.10 * m4 + .30 * pow(m4, 8.));
}
float lerAO(float z) {
  vec2 t = v * uTM - .5; ivec2 q = ivec2(floor(t)), m = ivec2(uTM) - 1; vec2 f = t - vec2(q); float s = 0., w = 0.;
  for (int i = 0; i < 4; i++) { ivec2 k = ivec2(i & 1, i >> 1); vec2 a = texelFetch(tAO, clamp(q + k, ivec2(0), m), 0).xy, b = mix(1. - f, f, vec2(k)); float p = (b.x * b.y + .01) / (abs(a.y - z) / z * 24. + .02); s += a.x * p; w += p; }
  return s / w;
}
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); float d = texelFetch(tProf, q, 0).r, rl = length(raio); vec3 c = texelFetch(tCor, q, 0).rgb, dir = raio / rl; float mu = dot(dir, uSol);
  o.a = uCfg.w > 0. && texelFetch(tVel, q, 0).x < 4. ? 1. : 0.;
  if (eCeu(d)) {
    float h = exp(-max(dir.y, 0.) * 17.) * uNev.w; if (dir.y < 0.) h = max(h, uNev.w); c = mix(c, corAr(dir, mu), h * uCfg.y);
    c += uEspalha * uCfg.z * (60. * smoothstep(.999980, .999991, mu) + 1.2 * pow(max(mu, 0.), 3000.) + .07 * pow(max(mu, 0.), 140.));
  } else {
    float L = linear(d);
    if (uCfg.x > 0. && L < 400.) { float a = lerAO(L), y = dot(c, vec3(.2126, .7152, .0722)); a = mix(1., mix(a, 1., smoothstep(.35, 2.5, y) * .55), uCfg.x); c *= mix(vec3(a), vec3(1.), (1. - a) * a * vec3(.18, .12, .08)); }
    float D = L * rl, ky = dir.y * D * uNev.y, f = abs(ky) > 1e-3 ? (1. - exp(-ky)) / ky : 1. - .5 * ky;
    float tau = uNev.x * exp(-max(uCam.y - uNev.z, 0.) * uNev.y) * D * f * uCfg.y; vec3 T = exp(-tau * uExt); c = c * T + corAr(dir, mu) * (1. - T);
  }
  o.rgb = min(max(c, 0.), vec3(512.));
}`;
export const ATMOSFERA_VS = `
out vec2 v; out vec3 raio; uniform mat4 uVista; uniform vec4 uProj;
void main() { v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vec2 p = v * 2. - 1.; raio = mat3(uVista) * vec3(p * uProj.xy + uProj.zw, -1.); gl_Position = vec4(p, 0., 1.); }`;

// Bloom: cadeia dual-filter (5 leituras a descer, 8 a subir)
export const DESCE = `
in vec2 v; layout(location=0) out vec3 o; uniform sampler2D t; uniform vec2 uE, uL, uPx; uniform float uKaris;
vec3 le(vec2 p) { return textureLod(t, min(p, uL), 0.).rgb; }
float w(vec3 c) { return uKaris > 0. ? 1. / (1. + dot(c, vec3(.3, .5, .2)) * uKaris) : 1.; }
void main() {
  vec2 p = v * uE; vec3 c = le(p), a = le(p + uPx), b = le(p - uPx), d = le(p + vec2(uPx.x, -uPx.y)), e = le(p + vec2(-uPx.x, uPx.y));
  float wc = 4. * w(c), wa = w(a), wb = w(b), wd = w(d), we = w(e); o = (c * wc + a * wa + b * wb + d * wd + e * we) / (wc + wa + wb + wd + we);
}`;
export const SOBE = `
in vec2 v; layout(location=0) out vec3 o; uniform sampler2D t, tB; uniform vec2 uE, uL, uPx, uEB; uniform float uPeso; // t = nível mais largo; tB = nível atual
vec3 le(vec2 p) { return textureLod(t, min(p, uL), 0.).rgb; }
void main() {
  vec2 p = v * uE, h = uPx; vec3 s = le(p + vec2(-2. * h.x, 0.)) + le(p + vec2(2. * h.x, 0.)) + le(p + vec2(0., 2. * h.y)) + le(p - vec2(0., 2. * h.y));
  s += 2. * (le(p + h) + le(p - h) + le(p + vec2(h.x, -h.y)) + le(p + vec2(-h.x, h.y))); o = mix(textureLod(tB, v * uEB, 0.).rgb, s / 12., uPeso);
}`;

// Revelação: motion blur, bloom, reflexos de lente, exposição, vinheta e LUT
export const REVELA_VS = `
out vec2 v; flat out float vSol; uniform sampler2D tProf; uniform vec2 uE; uniform vec4 uSolT; uniform vec2 uLin; uniform float uCeu; // uSolT: xy no ecrã, z = à frente, w = proporção
void main() {
  v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); vSol = 0.;
  if (uSolT.z > 0.) { for (int i = 0; i < 20; i++) { float r = sqrt((float(i) + .5) / 20.) * .013, a = float(i) * 2.39996; vec2 p = uSolT.xy + r * vec2(cos(a) / uSolT.w, sin(a)); vec2 f = smoothstep(vec2(-.02), vec2(.01), p) * smoothstep(vec2(1.02), vec2(.99), p);
    vSol += (abs(textureLod(tProf, clamp(p, 0., 1.) * uE, 0.).r - uCeu) < 1e-7 ? 1. : 0.) * f.x * f.y; } vSol /= 20.; }
}`;
export const REVELA = LINEAR + RUIDO + `
in vec2 v; flat in float vSol; layout(location=0) out vec4 o;
uniform sampler2D tCena, tProf, tVel, tBloom; uniform sampler3D tLUT; uniform vec2 uE, uL, uEB, uLB; uniform vec4 uSolT; uniform mat4 uReproj; uniform vec2 uZ;
uniform vec4 uBlur; uniform vec4 uCfg; uniform vec3 uEspalha; uniform vec4 uFoco; uniform float uQuadro, uAmostras;
// uBlur: obturador, limite (fração da altura), blur radial, aberração; uCfg: exposição, bloom, lente, vinheta; uFoco: distância, força, ativo
vec3 lut(vec3 c) { vec3 t = (log2(c + exp2(LO)) - LO) / (HI - LO); return textureLod(tLUT, clamp(t, 0., 1.) * ((NLUT - 1.) / NLUT) + .5 / NLUT, 0.).rgb; }
float disco(vec2 p, float r, float s) { return smoothstep(r, r * s, length(p)); }
vec3 lente(vec2 p) { // p = pixel relativo ao centro, proporção corrigida
  vec2 s = (uSolT.xy - .5) * vec2(uSolT.w, 1.), e = p - s; float r = length(e), a = atan(e.y, e.x);
  vec3 c = uEspalha * (.055 / (.06 + r * r * 9.) + .5 * exp(-r * 26.) * (1. + .35 * sin(a * 6. + 1.2) * sin(a * 14.))); // véu e estrela
  c += vec3(.35, .55, 1.) * .020 * disco(p + s * .42, .055, .75) + vec3(1., .55, .25) * .016 * disco(p + s * .78, .035, .6) + vec3(.4, 1., .6) * .010 * disco(p + s * 1.25, .11, .9);
  float an = length(p + s * .15); c += vec3(1., .7, .45) * .010 * smoothstep(.02, 0., abs(an - .30)); return c;
}
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); vec4 c0 = texelFetch(tCena, q, 0); vec3 c = c0.rgb; vec2 vel = vec2(0.), cen = v - .5;
  float d = texelFetch(tProf, q, 0).r;
  if (uBlur.x > 0.) {
    if (c0.a > .5) vel = texelFetch(tVel, q, 0).xy; else { vec4 a = uReproj * vec4(v * 2. - 1., d * uZ.x + uZ.y, 1.); vel = v - (a.xy / a.w * .5 + .5); }
    vel *= uBlur.x;
  }
  vel += cen * dot(cen, cen) * uBlur.z * (1. - c0.a); vec2 pv = vel * vec2(uSolT.w, 1.); float n = length(pv); if (n > uBlur.y) { vel *= uBlur.y / n; n = uBlur.y; }
  if (n > .0012) {
    float j = ign(gl_FragCoord.xy + uQuadro * 5.588) - .5, w = 1.; int N = int(clamp(n * 420., 3., uAmostras));
    for (int i = 0; i < N; i++) { float f = (float(i) + .5 + j) / float(N) - .5; vec4 a = textureLod(tCena, clamp((v + vel * f) * uE, vec2(0.), uL), 0.); float k = step(abs(a.a - c0.a), .5); c += a.rgb * k; w += k; }
    c /= w;
  }
  if (uFoco.z > 0.) { // profundidade de campo leve
    float L = min(linear(d), 2000.), coc = clamp(abs(L - uFoco.x) / max(L, .1) * uFoco.y, 0., 1.) * .011;
    if (coc > .0008) { float j = ign(gl_FragCoord.xy) * 6.2832; vec3 s = c; float w = 1.; for (int i = 0; i < 18; i++) { float r = sqrt((float(i) + .5) / 18.) * coc, a = float(i) * 2.39996 + j; vec2 p = v + r * vec2(cos(a) / uSolT.w, sin(a)); vec3 x = textureLod(tCena, clamp(p * uE, vec2(0.), uL), 0.).rgb; float k = 1. + min(dot(x, vec3(.33)), 6.); s += x * k; w += k; } c = s / w; }
  }
  if (uBlur.w > 0.) { vec2 k = cen * dot(cen, cen) * uBlur.w; c.r = mix(c.r, textureLod(tCena, clamp((v + k) * uE, vec2(0.), uL), 0.).r, .8 * step(n, .0012)); c.b = mix(c.b, textureLod(tCena, clamp((v - k) * uE, vec2(0.), uL), 0.).b, .8 * step(n, .0012)); }
  if (uCfg.y > 0.) c = mix(c, textureLod(tBloom, min(v * uEB, uLB), 0.).rgb, uCfg.y);
  if (vSol > 0. && uCfg.z > 0.) c += lente((v - .5) * vec2(uSolT.w, 1.)) * vSol * uCfg.z;
  vec2 g = cen * vec2(mix(1., uSolT.w, .35), 1.); float vin = 1. / (1. + dot(g, g) * uCfg.w); c *= vin * vin * uCfg.x;
  o = vec4(lut(max(c, 0.)), 1.);
}`;

// Ampliação para o ecrã: Catmull-Rom (5 leituras) + nitidez adaptativa ao contraste local, grão e dithering
export const ECRA = RUIDO + `
in vec2 v; layout(location=0) out vec4 o; uniform sampler2D t; uniform vec2 uE, uL, uTam, uPx; uniform vec4 uCfg; // nitidez, grão, quadro, ampliar
vec3 le(vec2 p) { return textureLod(t, clamp(p, uPx * .5, uL), 0.).rgb; }
vec3 bicubica(vec2 uv) {
  vec2 p = uv * uTam, c = floor(p - .5) + .5, f = p - c, f2 = f * f, f3 = f2 * f, w0 = -.5 * f3 + f2 - .5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1., w2 = -1.5 * f3 + 2. * f2 + .5 * f, w3 = .5 * f3 - .5 * f2, w12 = w1 + w2;
  vec2 t0 = (c - 1.) * uPx, t12 = (c + w2 / w12) * uPx, t3 = (c + 2.) * uPx; float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  return (le(vec2(t12.x, t0.y)) * a + le(vec2(t0.x, t12.y)) * b + le(t12) * m + le(vec2(t3.x, t12.y)) * d + le(vec2(t12.x, t3.y)) * e) / (a + b + m + d + e);
}
void main() {
  vec2 uv = v * uE; vec3 c = uCfg.w > 0. ? bicubica(uv) : le(uv);
  vec3 n = le(uv + vec2(0., uPx.y)), s = le(uv - vec2(0., uPx.y)), l = le(uv + vec2(uPx.x, 0.)), w = le(uv - vec2(uPx.x, 0.));
  vec3 mn = min(c, min(min(n, s), min(l, w))), mx = max(c, max(max(n, s), max(l, w)));
  if (uCfg.x > 0.) { // peso limitado pela folga até ao mínimo/máximo locais, sem halos
    vec3 a = min(mn, 1. - mx) / max(mx, vec3(1e-3)); float k = -sqrt(clamp(min(a.r, min(a.g, a.b)), 0., 1.)) * uCfg.x;
    c = clamp((c + (n + s + l + w) * k) / (1. + 4. * k), mn - .03, mx + .03);
  } else c = clamp(c, mn, mx);
  float y = dot(c, vec3(.3, .6, .1)); vec2 fc = gl_FragCoord.xy + uCfg.z * vec2(5.588, 3.17); float r = ign(fc) + ign(fc.yx + 71.3) - 1.;
  o = vec4(c + r * (1. / 255. + uCfg.y * (1. - y) * sqrt(max(y, .0))), 1.);
}`;

// Telemóveis: tudo o que falta depois da cena numa só passagem (nitidez limitada ao contraste local, brilho, vinheta, exposição e LUT), já à resolução do ecrã.
export const MOVEL = RUIDO + `
in vec2 v; layout(location=0) out mediump vec4 o; uniform mediump sampler2D tCena, tBloom; uniform mediump sampler3D tLUT; uniform vec2 uE, uL, uPx, uEB, uLB; uniform vec4 uCfg; uniform float uAsp; // exposição, brilho, nitidez, vinheta
void main() {
  vec2 uv = min(v * uE, uL); mediump vec3 c = textureLod(tCena, uv, 0.).rgb;
  if (uCfg.z > 0.) {
    mediump vec3 a = textureLod(tCena, min(uv + vec2(uPx.x, 0.), uL), 0.).rgb, b = textureLod(tCena, uv - vec2(uPx.x, 0.), 0.).rgb, d = textureLod(tCena, min(uv + vec2(0., uPx.y), uL), 0.).rgb, e = textureLod(tCena, uv - vec2(0., uPx.y), 0.).rgb;
    c = clamp(c + (c - (a + b + d + e) * .25) * uCfg.z, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e))));
  }
  if (uCfg.y > 0.) c = mix(c, textureLod(tBloom, min(v * uEB, uLB), 0.).rgb, uCfg.y);
  vec2 g = (v - .5) * vec2(mix(1., uAsp, .35), 1.); float vin = 1. / (1. + dot(g, g) * uCfg.w); highp vec3 h = max(c, 0.) * (vin * vin * uCfg.x);
  vec3 t = clamp((log2(h + exp2(LO)) - LO) / (HI - LO), 0., 1.); c = textureLod(tLUT, t * ((NLUT - 1.) / NLUT) + .5 / NLUT, 0.).rgb;
  o = vec4(c + (ign(gl_FragCoord.xy) - .5) / 255., 1.);
}`;
