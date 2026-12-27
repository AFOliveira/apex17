// Carregador com cache partilhada. Caminhos relativos a public/ (ex.: 'assets/textures/road/asphalt.jpg').
// Vai buscar as versões pequenas: no telemóvel as de leves.js (tools/ficheiros_movel.py), no computador as de fortes.js (tools/ficheiros_pc.py); se alguma faltar, a original.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { APARELHO } from './aparelho.js';
import { LEVES as DO_MOVEL } from './leves.js';
import { BASE } from './fortes.js';

export const manager = new THREE.LoadingManager();
const VERSAO = typeof __VERSOES__ === 'object' ? __VERSOES__ : {}; // impressão digital de cada ficheiro (vite.config.js): na morada, para poder ficar guardado para sempre
export const url = (p) => new URL(p, document.baseURI.replace(/\/dev\/[^/]*$/, '/')).href + (VERSAO[p] ? '?v=' + VERSAO[p] : '');
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const tex = new THREE.TextureLoader(manager), gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder), hdr = new RGBELoader(manager);

// ---------- versões pequenas ----------
const LEVES = APARELHO.movel ? DO_MOVEL : BASE, LEVE = !new URLSearchParams(location.search).has('grandes'); // ?grandes usa os originais, para comparar
const pedidos = new Map(); // comprimidos, ficam em memória (uns 4 MB): mudar de circuito não volta à rede
const pede = async (p, opt) => { const u = url(p), cedo = globalThis.__cedo?.[u]; if (cedo) delete globalThis.__cedo[u]; // já vem a caminho desde o <head> (vite.config.js)
  const r = (await cedo) || await fetch(u, opt); if (!r.ok) throw new Error('ficheiro em falta: ' + p); return r.blob(); };
function pequeno(p, opt) { const f = LEVES[p][0]; if (!pedidos.has(f)) { const b = pede(f, opt); b.catch(() => pedidos.delete(f)); pedidos.set(f, b); } return pedidos.get(f); }
/** faz(blob, canais) com a versão pequena; se faltar ou vier estragada, original(). */
async function leve(p, faz, original) {
  if (LEVE && LEVES[p]) try { return await faz(await pequeno(p), LEVES[p][1]); } catch (e) { console.warn('sem versão pequena, vai a grande:', p, e?.message); }
  return original();
}
/** Ficheiro solto, sem guardar em memória. */
export const descarrega = (p, opt) => pede(p, opt);
async function comMorada(blob, f) { const u = URL.createObjectURL(blob); try { return await f(u); } finally { URL.revokeObjectURL(u); } }
const desenho = (b) => createImageBitmap(b, { colorSpaceConversion: 'none' });
/** Os mapas de dados vêm com os canais uns por cima dos outros, em cinzento: volta a pô-los em R, G e B. */
function junta(b, n) {
  const w = b.width, h = b.height / n, c = document.createElement('canvas'); c.width = w; c.height = b.height; let g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close();
  const s = g.getImageData(0, 0, w, h * n).data, o = g.createImageData(w, h), d = o.data, px = d.length;
  for (let i = 0; i < px; i += 4) { d[i] = s[i]; d[i + 1] = s[px + i]; d[i + 2] = n > 2 ? s[2 * px + i] : 0; d[i + 3] = 255; }
  c.height = h; g = c.getContext('2d', { willReadFrequently: true }); g.putImageData(o, 0, 0); return c;
}
/** Versão pequena para drawImage (ImageBitmap ou canvas), com os canais no sítio do original. null se faltar: usa-se o original. */
export const imagemLeve = (p) => leve(p, async (b, n) => { const i = await desenho(b); return n ? junta(i, n) : i; }, () => null);
/** Conteúdo do ficheiro, descomprimido se vier em gzip. */
async function abre(b) { const a = await b.arrayBuffer(), m = new Uint8Array(a, 0, 2); return m[0] === 0x1f && m[1] === 0x8b ? new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : a; }
const modelo = async (b) => gltf.parseAsync(await abre(b), '');
/** Enquanto se escolhe o carro: vai buscando o que a corrida precisa, a quatro e quatro e com prioridade baixa. */
export function precarrega(ceu = 'tarde', hdri = '') {
  if (!LEVE || navigator.connection?.saveData) return;
  const l = Object.keys(LEVES).filter((p) => !p.includes('/hdri/') || p.includes(`/${ceu}_`) || p === hdri), um = async () => { for (let p; (p = l.shift());) await pequeno(p, { priority: 'low' }).catch(() => {}); };
  for (let i = 0; i < 4; i++) um();
}
/** Moradas de todas as versões pequenas: o service worker guarda-as para se jogar sem rede. */
export const moradasLeves = () => Object.values(LEVES).map(([f]) => url(f));

// ---------- carregadores ----------
/** Textura com mipmaps e anisotropia. srgb: true para cor/albedo; false para normal/roughness/AO. */
export function loadTexture(path, { srgb = false, repeat = true, aniso = 8, flipY = true } = {}) {
  return once(`t:${path}:${srgb}:${repeat}:${flipY}`, async () => { const t = await leve(path, (b) => comMorada(b, (u) => tex.loadAsync(u)), () => tex.loadAsync(url(path))); await t.image.decode?.().catch(() => {}); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.flipY = flipY; t.needsUpdate = true; return t; });
}
export const loadGLB = (path) => once('g:' + path, () => leve(path, modelo, () => gltf.loadAsync(url(path))));
/** HDRI equiretangular. clampMax retira o disco solar da IBL (o sol é uma DirectionalLight; sem isto contava a dobrar). */
export const loadHDR = (path, { clampMax = 18 } = {}) => once(`h:${path}:${clampMax}`, async () => {
  const t = await leve(path, async (b) => comMorada(new Blob([await abre(b)]), (u) => hdr.loadAsync(u)), () => hdr.loadAsync(url(path))); t.mapping = THREE.EquirectangularReflectionMapping;
  if (clampMax) { const a = t.image.data, m = THREE.DataUtils.toHalfFloat(clampMax); for (let i = 0; i < a.length; i++) if (i % 4 !== 3 && a[i] > m) a[i] = m; }
  t.needsUpdate = true; return t;
});
export const loadJSON = (path) => once('j:' + path, async () => (await fetch(url(path))).json());
/** Tira da cache o que já não faz falta em memória (telemóveis); se voltar a ser pedido, carrega-se outra vez. */
export const esquece = (p) => { for (const k of cache.keys()) if (k.includes(p)) cache.delete(k); };
