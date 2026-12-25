// Comprime public/assets/models/f1.glb para telemóvel em public/m/models/f1.glb.gz (EXT_meshopt_compression + gzip; o jogo descomprime).
//   npm install --ignore-scripts --prefix <pasta> meshoptimizer ; node tools/modelo_movel.mjs <pasta>
// Os vértices ficam na mesma ordem e em número igual: o f1_leve.bin continua a servir. Precisão: posição 0,1 mm, normais ~0,1°, oclusão 8 bits.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { gzipSync } from 'node:zlib'; import { pathToFileURL } from 'node:url';
const { MeshoptEncoder: E } = await import(pathToFileURL(join(resolve(process.argv[2] || '.'), 'node_modules/meshoptimizer/meshopt_encoder.js')).href); await E.ready;
const raiz = new URL('../', import.meta.url), orig = 'assets/models/f1.glb', novo = 'm/models/f1.glb.gz', b = readFileSync(new URL('public/' + orig, raiz));
const nj = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + nj)), bin = b.subarray(28 + nj), usos = J.bufferViews.map(() => new Set());
for (const m of J.meshes) for (const p of m.primitives) { usos[J.accessors[p.indices].bufferView].add('indices'); for (const k in p.attributes) usos[J.accessors[p.attributes[k]].bufferView].add(k); }
const partes = [], iguais = new Map(); let pos = 0, cheio = 0; const cresce = (n) => Math.ceil(n / 4) * 4;
J.bufferViews.forEach((v, i) => {
  const [uso, ...mais] = usos[i], A = J.accessors.filter((a) => a.bufferView === i); if (!uso || mais.length || A.length !== 1 || A[0].byteOffset) throw new Error('vista ' + i + ' não é simples');
  const a = A[0], n = a.count, comp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], bytes = { 5123: 2, 5125: 4, 5126: 4 }[a.componentType], stride = comp * bytes, src = Uint8Array.prototype.slice.call(bin, v.byteOffset || 0, (v.byteOffset || 0) + n * stride); let modo = 'ATTRIBUTES', filtro, dados = src;
  if (uso === 'indices') modo = 'TRIANGLES';
  else if (a.componentType === 5126) { // arredonda para uma grelha fixa: os bits de baixo ficam a zero e comprimem
    const f = new Float32Array(src.buffer), g = uso === 'POSITION' ? 8192 : uso === 'NORMAL' ? 512 : 4096; for (let k = 0; k < f.length; k++) f[k] = Math.round(f[k] * g) / g;
    filtro = 'EXPONENTIAL'; dados = E.encodeFilterExp(f, n, stride, uso === 'POSITION' ? 15 : uso === 'NORMAL' ? 10 : 14, 'SharedComponent');
  } else if (uso === 'COLOR_0') { const c = new Uint16Array(src.buffer); for (let k = 0; k < c.length; k++) c[k] = Math.round(c[k] / 257) * 257; }
  const e = E.encodeGltfBuffer(dados, n, stride, modo, 0), chave = Buffer.from(e).toString('latin1'), igual = iguais.get(chave), onde = igual ?? pos; if (igual === undefined) { iguais.set(chave, pos); partes.push([pos, e]); pos = cresce(pos + e.length); } // peças iguais (rodas) só vão uma vez
  J.bufferViews[i] = { buffer: 1, byteOffset: cheio, byteLength: n * stride, ...(modo === 'ATTRIBUTES' ? { byteStride: stride } : {}), target: v.target, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: onde, byteLength: e.length, byteStride: stride, count: n, mode: modo, ...(filtro ? { filter: filtro } : {}) } } };
  cheio = cresce(cheio + n * stride);
});
J.buffers = [{ byteLength: pos }, { byteLength: cheio, extensions: { EXT_meshopt_compression: { fallback: true } } }];
J.extensionsUsed = [...new Set([...(J.extensionsUsed || []), 'EXT_meshopt_compression'])]; J.extensionsRequired = [...new Set([...(J.extensionsRequired || []), 'EXT_meshopt_compression'])];
let js = JSON.stringify(J); js += ' '.repeat(cresce(Buffer.byteLength(js)) - Buffer.byteLength(js)); const jb = Buffer.from(js), out = Buffer.alloc(28 + jb.length + pos);
out.write('glTF', 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(jb.length, 12); out.write('JSON', 16); jb.copy(out, 20); out.writeUInt32LE(pos, 20 + jb.length); out.write('BIN\0', 24 + jb.length); for (const [p, e] of partes) out.set(e, 28 + jb.length + p); const gz = gzipSync(out, { level: 9 });
mkdirSync(new URL('public/m/models/', raiz), { recursive: true }); writeFileSync(new URL('public/' + novo, raiz), gz);
const L = new URL('src/core/leves.js', raiz), t = readFileSync(L, 'utf8'); if (!t.includes(`'${orig}'`)) writeFileSync(L, t.replace('LEVES = {\n', `LEVES = {\n  '${orig}': ['${novo}', 0],\n`));

// confere: mesma forma depois de descodificar
globalThis.self ??= globalThis; const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const le = (x) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(x.buffer.slice(x.byteOffset, x.byteOffset + x.length), ''), ma = [], mb = [], erro = {}; (await le(b)).scene.traverse((o) => o.isMesh && ma.push(o)); (await le(out)).scene.traverse((o) => o.isMesh && mb.push(o)); if (ma.length !== mb.length) throw new Error('faltam peças');
ma.forEach((o, i) => { const g = o.geometry, h = mb[i].geometry; if (o.name !== mb[i].name || g.index.count !== h.index.count) throw new Error('peça diferente: ' + o.name); for (const k in g.attributes) { const p = g.attributes[k], q = h.attributes[k]; if (p.count !== q.count || p.itemSize !== q.itemSize) throw new Error('vértices diferentes'); for (let j = 0; j < p.array.length; j++) erro[k] = Math.max(erro[k] || 0, Math.abs(p.array[j] - q.array[j])); } });
console.log(`carro: ${(b.length / 1024).toFixed(0)} -> ${(gz.length / 1024).toFixed(0)} KB, ${ma.length} peças, erro máximo`, erro);
