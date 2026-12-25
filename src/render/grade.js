// Tone mapping + correção de cor, cozidos numa LUT 3D (entrada em log2, saída já em sRGB): uma leitura por pixel, aspeto livre por preset.
// Curva por canal com troço central linear, pé em potência e ombro exponencial; o resultado mistura-se com uma versão que mantém o
// croma original em ICtCp, para os vermelhos e laranjas vivos não virarem amarelo nem as luzes altas ficarem com cor de néon.
const N = 36, LO = -11, HI = 6.5;
export const LUT = { N, LO, HI };

// exposicao multiplica a de lighting; contraste em torno do cinzento médio; sat = saturação; sombras/luzes = tonalidade (linear, ~1)
export const GRADES = {
  tarde: { exposicao: 2.45, contraste: 1.13, sat: 1.10, sombras: [0.985, 1.0, 1.02], luzes: [1.03, 1.0, 0.955], preto: 0.004, veu: 0.045 },
  sunset: { exposicao: 1.75, contraste: 1.12, sat: 1.10, sombras: [0.95, 0.985, 1.09], luzes: [1.045, 1.0, 0.93], preto: 0.004, veu: 0.06 },
  noite: { exposicao: 2.4, contraste: 1.16, sat: 1.12, sombras: [0.95, 0.985, 1.07], luzes: [1.0, 1.0, 1.0], preto: 0.004, veu: 0.08 },
  neutro: { exposicao: 2.1, contraste: 1.06, sat: 1.05, sombras: [1, 1, 1], luzes: [1, 1, 1], preto: 0.003, veu: 0.04 }, // showroom
};

const M1 = 0.1593017578125, M2 = 78.84375, C1 = 0.8359375, C2 = 18.8515625, C3 = 18.6875;
const pq = (x) => { const p = Math.pow(Math.max(x, 0) * 0.01, M1); return Math.pow((C1 + C2 * p) / (1 + C3 * p), M2); };
const ipq = (x) => { const p = Math.pow(Math.max(x, 0), 1 / M2); return 100 * Math.pow(Math.max(p - C1, 0) / (C2 - C3 * p), 1 / M1); };
function paraICC(r, g, b, o) { // sRGB linear -> Rec.2020 -> LMS -> ICtCp
  const R = 0.627404 * r + 0.329283 * g + 0.043313 * b, G = 0.069097 * r + 0.919540 * g + 0.011362 * b, B = 0.016391 * r + 0.088013 * g + 0.895595 * b;
  const l = pq((1688 * R + 2146 * G + 262 * B) / 4096), m = pq((683 * R + 2951 * G + 462 * B) / 4096), s = pq((99 * R + 309 * G + 3688 * B) / 4096);
  o[0] = 0.5 * l + 0.5 * m; o[1] = (6610 * l - 13613 * m + 7003 * s) / 4096; o[2] = (17933 * l - 17390 * m - 543 * s) / 4096;
}
function deICC(i, t, p, o) {
  const l = ipq(i + 0.008609037 * t + 0.111029625 * p), m = ipq(i - 0.008609037 * t - 0.111029625 * p), s = ipq(i + 0.560031336 * t - 0.320627175 * p);
  const R = 3.436606694 * l - 2.506452119 * m + 0.069845424 * s, G = -0.791329556 * l + 1.983600452 * m - 0.192270896 * s, B = -0.025949900 * l - 0.098913715 * m + 1.124863614 * s;
  o[0] = 1.660491 * R - 0.587641 * G - 0.072850 * B; o[1] = -0.124550 * R + 1.132900 * G - 0.008349 * B; o[2] = -0.018151 * R - 0.100579 * G + 1.118730 * B;
}
const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const PICO = 2.5, LIN = 0.44, MEIO = 0.54, K = (LIN - 1) / (0.25 - 1), KA = PICO * LIN + PICO * K, KB = -PICO * K * Math.exp(LIN / K), KC = -1 / (K * PICO);
function curva(x) { if (x <= 0) return 0; if (x >= LIN * PICO) return KA + KB * Math.exp(x * KC); const w = suave(0, MEIO, x); return (1 - w) * MEIO * Math.pow(x / MEIO, 1.3) + w * x; }
const srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

export function criaLUT(g) {
  const out = new Uint16Array(N * N * N * 4), h = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], q = [0, 0, 0], picoI = (paraICC(PICO, PICO, PICO, a), a[0]);
  const eixo = Array.from({ length: N }, (_, i) => Math.pow(2, LO + (HI - LO) * i / (N - 1)) - Math.pow(2, LO)), P = 0.45;
  for (let z = 0, k = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) {
    h[0] = eixo[x]; h[1] = eixo[y]; h[2] = eixo[z];
    // tonalidade por zonas e contraste em log, em torno do cinzento médio
    const lum = 0.2126 * h[0] + 0.7152 * h[1] + 0.0722 * h[2], zona = suave(0.05, 2.2, lum);
    for (let i = 0; i < 3; i++) { const t = g.sombras[i] + (g.luzes[i] - g.sombras[i]) * zona; h[i] = P * Math.pow(Math.max(h[i] * t, 0) / P, g.contraste); }
    const l2 = 0.2126 * h[0] + 0.7152 * h[1] + 0.0722 * h[2]; for (let i = 0; i < 3; i++) h[i] = Math.max(0, l2 + (h[i] - l2) * g.sat);
    for (let i = 0; i < 3; i++) q[i] = curva(h[i]);
    paraICC(h[0], h[1], h[2], a); paraICC(q[0], q[1], q[2], b);
    const croma = 1 - suave(0.96, 1.16, a[0] / picoI); deICC(b[0], a[1] * croma, a[2] * croma, c);
    for (let i = 0; i < 3; i++) out[k + i] = Math.round(65535 * Math.min(1, Math.max(0, srgb(Math.min(1, Math.max(0, (0.42 * q[i] + 0.58 * c[i]) / PICO)) * (1 + g.preto) - g.preto * 0.5))));
    out[k + 3] = 65535;
  }
  return out;
}
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const meio = (v) => { f32[0] = v; const x = u32[0], e = ((x >> 23) & 255) - 112; return v <= 6e-5 ? Math.round(v / 5.960464e-8) : (e << 10) | ((x >> 13) & 1023); };
export function texturaLUT(gl, state, dados, tex = null) {
  const t = tex || gl.createTexture(), d = new Uint16Array(dados.length); for (let i = 0; i < d.length; i++) d[i] = meio(dados[i] / 65535);
  state.bindTexture(gl.TEXTURE_3D, t, gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, N, N, N, 0, gl.RGBA, gl.HALF_FLOAT, d);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t;
}
