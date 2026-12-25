#!/usr/bin/env node
// O que cada vista mostra, triângulo a triângulo, para comparar duas versões do mundo sem gráfica: RAIZ=<pasta> node tools/igual_mundo.mjs [--nivel baixa] [id ...]
// Por família: quantos triângulos (ou pessoas, ou árvores) desenhados têm algum vértice dentro da vista, e a soma das posições deles. Duas versões iguais dão os mesmos números.
import { importa, rendererFalso } from './semgl.mjs';
const arg = process.argv.slice(2), iN = arg.indexOf('--nivel'), nivel = iN >= 0 ? arg.splice(iN, 2)[1] : 'baixa', log = console.log; console.log = () => {};
const THREE = await importa('node_modules/three/build/three.module.js'), { getTrack } = await importa('src/core/track.js'), { resolveLighting } = await importa('src/core/lighting.js'), { createWorld } = await importa('src/world/index.js'), { fitFov } = await importa('src/fx/cameras.js');
const P = { ...(await importa('src/world/road/index.js')), ...(await importa('src/world/structures/index.js')), ...(await importa('src/world/nature/index.js')) }, renderer = rendererFalso(THREE), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), v = new THREE.Vector3();
const fam = (n) => (/^est-|^longe-/.test(n) ? 'solidos' : /^(pista|berma|terreno|rede|serra|bandeiras|publico|impostores)/.exec(n)?.[1]);
const dentro = (x, y, z) => { for (let k = 0; k < 6; k++) { const p = fr.planes[k]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < 0) return false; } return true; };
for (const id of arg.length ? arg : ['cabo', 'monaco', 'spa']) {
  const track = getTrack(id), w = await createWorld({ track, renderer, quality: nivel, lighting: resolveLighting('tarde'), onProgress() {}, parts: P }), c = new THREE.PerspectiveCamera(fitFov(68, 3.2), 3.2, 0.25, 9000), a = {}, b = {}; w.scene.updateMatrixWorld(true); const R1 = { alta: 165, media: 115, baixa: 75 }[nivel];
  for (let k = 0; k < 8; k++) {
    const s = track.wrap((k + 0.3) / 8 * track.length); track.toWorld(s, 0, a, 1.75); track.toWorld(s + 14, 0, b, 0.7); c.position.set(a.x, a.y, a.z); c.lookAt(b.x, b.y, b.z); c.updateMatrixWorld(); w.update(0.016, k, [c]); w.scene.updateMatrixWorld(); w.scene.onBeforeRender(renderer, w.scene, c, null); pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    const S = {}, L = [], zk = Math.max(0.75, Math.min(2.4, 0.5774 * c.projectionMatrix.elements[5])), limite = R1 * zk - 16; w.scene.traverseVisible((o) => { if (o.isMesh && fam(o.name) && (!o.frustumCulled || fr.intersectsObject(o))) L.push(o); });
    for (const o of L) { const g = o.geometry, f = fam(o.name), q = (S[f] ||= [0, 0]), M = o.matrixWorld.elements; o.onBeforeRender(renderer, w.scene, c, g, o.material, null);
      const troços = o.C ? Array.from({ length: o.m }, (_, j) => [j ? o.I[j] / o.bytes : o.I[0] / o.bytes, o.C[j]]) : [[Math.max(0, g.drawRange.start), Math.min(g.index.count - g.drawRange.start, g.drawRange.count)]], I = g.index.array, soma = (x, y, z) => { q[0]++; q[1] += x + y * 3 + z * 7; };
      if (f === 'impostores') { const poe = (x, y, z, S0, sp) => { if (sp < 9.5 && Math.hypot(x - c.position.x, z - c.position.z) <= limite) return; if (dentro(x, y + S0 * 0.4, z)) soma(x, y, z); };
        if (o.C) { const u = { uniforms: {}, vertexShader: '', fragmentShader: '' }; o.material.onBeforeCompile(u); const D = u.uniforms.uArv.value.image.data; for (const [i0, n] of troços) for (let i = i0, ant = -1; i < i0 + n; i += 6) { const t = Math.floor(I[i] / 12) * 12; if (t !== ant) poe(D[t], D[t + 1], D[t + 2], D[t + 3], D[t + 5]); ant = t; } }
        else { const A = g.attributes.iPos.array, D = g.attributes.iDat.array; for (let i = 0; i < g.instanceCount; i++) poe(A[i * 4], A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3], D[i * 4 + 1]); } }
      else if (f === 'publico') { const A = g.attributes.iPos.array, poe = (i) => { const x = A[i * 3] + M[12], y = A[i * 3 + 1] + M[13], z = A[i * 3 + 2] + M[14]; if (dentro(x, y + 0.7, z)) soma(x, y, z); }; if (o.C) { for (const [i0, n] of troços) for (let i = i0; i < i0 + n; i += 6) poe(I[i]); } else for (let i = 0; i < g.instanceCount; i++) poe(i); }
      else { const A = g.attributes.position.array, V = new Float64Array(9); for (const [i0, n] of troços) for (let i = i0; i < i0 + n; i += 3) { let d = false, t = 0; for (let j = 0; j < 3; j++) { const p = I[i + j] * 3; v.set(A[p], A[p + 1], A[p + 2]).applyMatrix4(o.matrixWorld); if (dentro(v.x, v.y, v.z)) d = true; t += v.x + v.y * 3 + v.z * 7; } if (d) { q[0]++; q[1] += t / 3; } } }
      o.onAfterRender(renderer, w.scene, c, g, o.material, null); }
    w.scene.onAfterRender(renderer, w.scene, c); log(`${id} ${nivel} ${k} ` + Object.keys(S).sort().filter((f) => S[f][0]).map((f) => `${f}:${S[f][0]}/${Math.round(S[f][1] / 100)}`).join(' '));
  }
  w.dispose();
}
process.exit(0);
