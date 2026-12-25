// Memória em telemóveis: o Safari conta os canvas, as imagens descodificadas e as cópias em JavaScript tanto como a gráfica, e fecha a página quando passa do limite.
// Aqui largam-se as cópias logo que a gráfica fica com os dados. Se o contexto se perder a página recarrega (index.js), por isso não voltam a ser precisas.
import { APARELHO } from '../core/aparelho.js';

/** Depois do envio, o canvas de origem fica com 1 px (a memória dele só se solta assim no Safari). A textura não pode voltar a ser redesenhada. */
export function soltaCanvas(t) {
  if (!APARELHO.movel) return t;
  t.onUpdate = () => { const c = t.image; t.onUpdate = null; if (c?.getContext) { t.image = { width: c.width, height: c.height }; c.width = c.height = 1; } else if (c?.close) { t.image = { width: c.width, height: c.height }; c.close(); } }; return t;
}
/** O mesmo para texturas feitas de números: larga o array. */
export function soltaDados(t) { if (APARELHO.movel) t.onUpdate = () => { const i = t.image; t.onUpdate = null; t.image = { width: i.width, height: i.height, depth: i.depth, data: null }; }; return t; }
/** Geometria que não volta a mudar nem a ser lida: larga posições, normais e índices depois do envio. Os limites têm de estar calculados. */
export function soltaGeometria(g) {
  if (!APARELHO.movel) return g; if (!g.boundingSphere) g.computeBoundingSphere(); const larga = function () { this.array = new this.array.constructor(0); };
  for (const a of [g.index, ...Object.values(g.attributes)]) if (a && !a.isInterleavedBufferAttribute && a.usage === 35044) a.onUpload(larga); return g;
}
/** Imagem maior do que `lado`: passa por um canvas mais pequeno (acima de 4096 há telemóveis que nem a aceitam). */
export function encolhe(t, lado) {
  const im = t.image, w = im?.width || 0, h = im?.height || 0, k = lado / Math.max(w, h, 1); if (k >= 1) return t;
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k)); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, cv.width, cv.height); im.close?.(); t.image = cv; t.needsUpdate = true; return soltaCanvas(t);
}
/** Alvo com MSAA que só se desenha uma vez: a three guarda para sempre os buffers de amostras e de profundidade. Fica só a textura. */
export function soltaMsaa(renderer, rt) {
  if (!APARELHO.movel) return rt; const p = renderer.properties.get(rt), gl = renderer.getContext();
  if (Array.isArray(p.__webglColorRenderbuffer)) p.__webglColorRenderbuffer.forEach((b, i, a) => { if (b) gl.deleteRenderbuffer(b); a[i] = null; }); for (const k of ['__webglDepthRenderbuffer', '__webglDepthbuffer']) if (p[k] && !Array.isArray(p[k])) { gl.deleteRenderbuffer(p[k]); p[k] = undefined; }
  if (p.__webglMultisampledFramebuffer) { gl.deleteFramebuffer(p.__webglMultisampledFramebuffer); p.__webglMultisampledFramebuffer = undefined; } renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null); return rt;
}
/** Malhas fundidas do mundo (fusao.js): os vértices já estão na gráfica e ninguém os volta a ler. */
export function soltaMundo(raiz) { if (APARELHO.movel) raiz.traverse((o) => { if (o.isMesh && o.C && o.K) soltaGeometria(o.geometry); }); }
