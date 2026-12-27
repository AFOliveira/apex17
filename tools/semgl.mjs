// Ambiente falso para construir o mundo em Node, sem browser nem gráfica: canvas que não pinta, imagens só com medidas e um renderer que não desenha.
// Serve para contar malhas, triângulos e texturas (conta_mundo.mjs). Importar antes de tudo o resto. RAIZ=<pasta> escolhe a cópia do jogo a medir.
import { registerHooks } from 'node:module'; import { readFileSync, existsSync } from 'node:fs'; import { resolve } from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url';
export const RAIZ = resolve(process.env.RAIZ || fileURLToPath(new URL('..', import.meta.url))), PUB = RAIZ + '/public/';
registerHooks({ load(url, ctx, next) {
  if (!url.startsWith('file:') || !url.includes('/src/')) return next(url, ctx); const p = fileURLToPath(url); if (!/\.m?js$/.test(p)) return next(url, ctx); let s = readFileSync(p, 'utf8');
  if (s.includes('import.meta.glob')) s = s.replace(/import\.meta\.glob\('([^']+)'\)/g, (_, g) => `({ '${g}': () => import('${g}') })`);
  s = s.replace('new THREE.PMREMGenerator(renderer)', '({ fromScene: () => new THREE.WebGLRenderTarget(768, 1024, { type: THREE.HalfFloatType }), dispose() {} })');
  return { format: 'module', source: s, shortCircuit: true };
} });
const G = globalThis; G.self ??= G; G.location ??= { search: '' };
/** Medidas de um JPG ou PNG pelo cabeçalho. */
export function medidas(f) { const b = readFileSync(f); if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)]; let i = 2; while (i < b.length) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } return [1, 1]; }
const local = (u) => PUB + String(u).replace(/^.*?\/(?=(?:assets|m|p)\/)/, '').replace(/\?.*$/, '');
const ctx2d = (cv) => { const o = { canvas: cv, measureText: (t) => ({ width: String(t).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: String(t).length * 10 }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) }, grad = { addColorStop() {} }; for (const k of ['createLinearGradient', 'createRadialGradient', 'createPattern', 'createConicGradient']) o[k] = () => grad; return new Proxy(o, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }); };
class Tela { constructor(w = 300, h = 150) { this.width = w; this.height = h; this.style = {}; } getContext() { return (this.c ??= ctx2d(this)); } }
G.document = { baseURI: 'http://x/', fonts: { ready: Promise.resolve(), add() {}, load: async () => [] }, createElement: () => new Tela(), createElementNS: () => new Imagem() };
class Imagem { set src(u) { this._s = u; const f = local(u); [this.width, this.height] = existsSync(f) ? medidas(f) : [1, 1]; queueMicrotask(() => this._l?.()); } get src() { return this._s; } async decode() {} addEventListener(e, f) { if (e === 'load') this._l = () => f.call(this); } removeEventListener() {} }
G.Image = Imagem; G.OffscreenCanvas = Tela; G.FontFace = class { async load() { return this; } }; G.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
G.ProgressEvent ??= class { }; G.requestAnimationFrame ??= (f) => setTimeout(f, 0);
G.fetch = async (u) => { const f = local(u.url || u); if (!existsSync(f)) return new Response(null, { status: 404 }); return new Response(readFileSync(f), { status: 200 }); };
/** Renderer que aceita tudo e não desenha nada. */
export function rendererFalso(THREE) {
  const gl = new Proxy({ getContextAttributes: () => ({ antialias: false }) }, { get: (t, k) => (k in t ? t[k] : () => 0) }), alvo = { v: null };
  const r = { capabilities: { getMaxAnisotropy: () => 16, isWebGL2: true, maxTextures: 16, reversedDepthBuffer: true }, shadowMap: { enabled: true, autoUpdate: true }, getContext: () => gl, getRenderTarget: () => alvo.v, setRenderTarget: (x) => { alvo.v = x; }, getClearColor: (c) => c ?? new THREE.Color(), getClearAlpha: () => 0, info: { render: {}, update() {} }, extensions: { has: () => true, get: () => null }, getPixelRatio: () => 1, toneMapping: 0 };
  return new Proxy(r, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}
export const importa = (p) => import(pathToFileURL(RAIZ + '/' + p).href);
