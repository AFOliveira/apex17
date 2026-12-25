// Conta-rotações: uma reta que entra em curva. Os últimos 15 segmentos são os LEDs de passagem; o corretor marca o limite.
const W = 430, H = 190, M = 13, R = 98, N = 46, FIRST_LED = N - 15;
const L1 = W - 2 * M - R, L2 = (Math.PI * R) / 2, L3 = H - 2 * M - R, L = L1 + L2 + L3;
export const TACHO = { W, H };

function at(q) { // ponto e direção a q unidades do início
  if (q < L1) return [M + q, H - M, 0];
  if (q < L1 + L2) { const a = (q - L1) / R; return [W - M - R + Math.sin(a) * R, H - M - R + Math.cos(a) * R, -a]; }
  return [W - M, H - M - R - (q - L1 - L2), -Math.PI / 2];
}
const SEG = Array.from({ length: N }, (_, i) => { const t = i / (N - 1), [x, y, a] = at(((i + 0.5) / N) * L); return { x, y, a, w: L / N - (i > FIRST_LED - 1 ? 3 : 3.6), t: 7 + 13 * t ** 1.4 }; });
const LED = ['#2fe36f', '#ff2b3d', '#4b8dff'];

export class Tacho {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.base = document.createElement('canvas'); this.last = this.modo = -1; this.lit = 0; }
  /** Tudo o que não muda (segmentos apagados e corretor) fica desenhado uma vez em this.base. */
  resize(u) {
    const d = Math.min(devicePixelRatio || 1, 2); this.k = u * d; for (const c of [this.c, this.base]) { c.width = Math.round(W * this.k); c.height = Math.round(H * this.k); } this.last = this.modo = -1;
    const g = this.base.getContext('2d'); for (let i = 0; i < N; i++) {
      const s = SEG[i]; this.#em(g, s); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(-s.w / 2, -s.t, s.w, s.t);
      if (i >= N - 14) { g.fillStyle = (i & 1) ? '#fff' : '#e5142b'; g.fillRect(-s.w / 2 - 1.5, 3, s.w + 3, 4.5); } // corretor do lado de fora
    }
  }
  #em(g, s) { const c = Math.cos(s.a) * this.k, n = Math.sin(s.a) * this.k; g.setTransform(c, n, -n, c, s.x * this.k, s.y * this.k); }
  draw(rpm, time) {
    const lit = Math.round(Math.max(0, Math.min(1, rpm)) * N), limit = rpm > 0.965, blink = limit && (time * 14) % 2 < 1, modo = limit ? (blink ? 1 : 2) : 0, code = modo ? modo * 1000 : lit;
    if (code === this.last) return; this.last = code;
    // a subir de rotação só se acrescentam os segmentos novos; a descer ou a piscar refaz-se a partir da base
    const g = this.g; let i = 0, cor = ''; if (modo === 0 && this.modo === 0 && lit > this.lit) i = this.lit; else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); g.drawImage(this.base, 0, 0); }
    this.modo = modo; this.lit = lit;
    for (const fim = modo === 1 ? N : modo === 2 ? FIRST_LED : lit; i < fim; i++) {
      const s = SEG[i], c = i < FIRST_LED ? '#fff' : blink ? '#4b8dff' : LED[((i - FIRST_LED) / 5) | 0]; if (c !== cor) g.fillStyle = cor = c;
      this.#em(g, s); g.fillRect(-s.w / 2, -s.t, s.w, s.t);
    }
  }
}
