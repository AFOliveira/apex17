// Medidor de fluidez: só no computador de casa (127.0.0.1). De 10 em 10 s de corrida manda um resumo ao servidor local, que o guarda num ficheiro.
// Serve para saber onde estão os engasgos de quem joga mesmo, em vez de adivinhar. Não aloca nada por quadro.
const N = 900, T = new Float32Array(N), C = new Float32Array(N);
export class Medidor {
  constructor(on) { this.on = on; this.n = 0; this.t = 0; this.piores = []; this.longas = 0; if (on && window.PerformanceObserver) try { new PerformanceObserver((l) => { for (const e of l.getEntries()) this.longas += e.duration; }).observe({ type: 'longtask' }); } catch { /* sem suporte */ } }
  /** Quadro: raw = ms desde o anterior; cpu = ms gastos em JavaScript neste. */
  quadro(raw, cpu, info) {
    if (!this.on || raw > 1500) return; if (this.n < N) { T[this.n] = raw; C[this.n++] = cpu; } this.t += raw;
    if (raw > 25 && this.piores.length < 12) this.piores.push([Math.round(this.t), +raw.toFixed(1), +cpu.toFixed(1), info.evento || '']);
    if (this.t >= 10000) this.#manda(info);
  }
  #manda(info) {
    const n = this.n, a = T.slice(0, n).sort(), c = C.slice(0, n).sort(), q = (v, p) => +v[Math.min(n - 1, Math.floor(n * p))].toFixed(1); let s = 0, l25 = 0, l50 = 0; for (let i = 0; i < n; i++) { s += a[i]; if (a[i] > 25) l25++; if (a[i] > 50) l50++; }
    const r = { ...info.dados(), fps: +(1000 * n / s).toFixed(1), ms: [q(a, 0.5), q(a, 0.95), q(a, 0.99), q(a, 1)], cpu: [q(c, 0.5), q(c, 0.95), q(c, 0.99), q(c, 1)], l25, l50, longas: Math.round(this.longas), piores: this.piores, mem: Math.round((performance.memory?.usedJSHeapSize || 0) / 1e6) };
    this.n = 0; this.t = 0; this.piores = []; this.longas = 0; fetch('/medida', { method: 'POST', body: JSON.stringify(r) }).catch(() => {});
  }
}
