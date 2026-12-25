// Carregador com cache partilhada. Caminhos relativos a public/ (ex.: 'assets/textures/road/asphalt.jpg').
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

export const manager = new THREE.LoadingManager();
export const url = (p) => new URL(p, document.baseURI.replace(/\/dev\/[^/]*$/, '/')).href;
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const tex = new THREE.TextureLoader(manager), gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder), hdr = new RGBELoader(manager);

/** Textura com mipmaps e anisotropia. srgb: true para cor/albedo; false para normal/roughness/AO. */
export function loadTexture(path, { srgb = false, repeat = true, aniso = 8, flipY = true } = {}) {
  return once(`t:${path}:${srgb}:${repeat}:${flipY}`, async () => { const t = await tex.loadAsync(url(path)); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.flipY = flipY; t.needsUpdate = true; return t; });
}
export const loadGLB = (path) => once('g:' + path, () => gltf.loadAsync(url(path)));
/** HDRI equiretangular. clampMax retira o disco solar da IBL (o sol é uma DirectionalLight; sem isto contava a dobrar). */
export const loadHDR = (path, { clampMax = 18 } = {}) => once(`h:${path}:${clampMax}`, async () => {
  const t = await hdr.loadAsync(url(path)); t.mapping = THREE.EquirectangularReflectionMapping;
  if (clampMax) { const a = t.image.data, m = THREE.DataUtils.toHalfFloat(clampMax); for (let i = 0; i < a.length; i++) if (i % 4 !== 3 && a[i] > m) a[i] = m; }
  t.needsUpdate = true; return t;
});
export const loadJSON = (path) => once('j:' + path, async () => (await fetch(url(path))).json());
/** Tira da cache o que já não faz falta em memória (telemóveis); se voltar a ser pedido, carrega-se outra vez. */
export const esquece = (p) => { for (const k of cache.keys()) if (k.includes(p)) cache.delete(k); };
