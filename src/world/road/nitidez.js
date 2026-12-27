// Texturas nítidas do chão (só computador). A pista constrói-se com as pequenas, que chegam num instante; estas vêm por trás e trocam-se no sítio, uma camada
// de cada vez e só quando ninguém está a conduzir (carregamento, apresentação, pausa, resultados). A descodificação é feita noutro núcleo (nitidez.worker.js).
import { NITIDOS } from '../../core/fortes.js';
import { descarrega } from '../../core/assets.js';

export class Nitidez {
  constructor() { this.faltam = []; this.prontas = []; this.morta = false; }
  /** Camada k da textura t (size x size): imagens a e b e a maneira de juntar os canais ('asf' = a.rg + b.rg; 'cor' = a.rgb + b.r). */
  junta(t, k, size, a, b, tipo) { const A = NITIDOS[a]?.[size], B = NITIDOS[b]?.[size]; if (A && B) this.faltam.push({ t, k, size, a: A, b: B, tipo }); }
  async busca() {
    if (!this.faltam.length || typeof Worker === 'undefined' || navigator.connection?.saveData) return; const w = (this.w = new Worker(new URL('./nitidez.worker.js', import.meta.url), { type: 'module' })), espera = new Map();
    w.onmessage = ({ data: { n, px, erro } }) => { if (erro) console.warn('textura nítida', erro); espera.get(n)?.(px); espera.delete(n); }; w.onerror = (e) => { console.warn('texturas nítidas desligadas', e.message); for (const f of espera.values()) f(null); this.dispose(); };
    let n = 0; const um = async () => { for (let f; !this.morta && (f = this.faltam.shift());) try {
      const [a, b] = await Promise.all([f.a, f.b].map(([p]) => descarrega(p, { priority: 'low' }))); if (this.morta) return; const eu = n++;
      f.px = await new Promise((ok) => { espera.set(eu, ok); w.postMessage({ n: eu, size: f.size, a, b, ca: f.a[1], cb: f.b[1], tipo: f.tipo }); }); if (f.px && !this.morta) this.prontas.push(f);
    } catch (e) { console.warn('sem a textura nítida', f.a[0], e?.message); } }; // fica a pequena
    await Promise.all([um(), um()]); w.terminate();
  }
  /** Põe no sítio uma camada das que já chegaram. Devolve false se não houver nenhuma. */
  aplica() { const f = this.prontas.shift(); if (!f) return false; f.t.image.data.set(f.px, f.k * f.px.length); f.t.addLayerUpdate(f.k); f.t.needsUpdate = true; return true; }
  dispose() { this.morta = true; this.faltam = []; this.prontas = []; this.w?.terminate(); }
}
