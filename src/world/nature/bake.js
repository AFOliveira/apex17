// Cozedura em GPU (no arranque, com o renderer do jogo): tufos -> cartões de folhagem; árvores -> impostores (cor+alfa, normal+translucidez).
import * as THREE from 'three';
import { LAYERS, LAYER, buildTufts } from './trees.js';

const V = `precision highp float; in vec3 position; in vec3 normal; in vec3 color; uniform mat4 projectionMatrix, viewMatrix; out vec3 vN, vC; void main(){ vN = normal; vC = color; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`;
const F = `precision highp float; in vec3 vN, vC; uniform float uModo; out vec4 o; void main(){ vec3 n = normalize(vN); if (uModo < .5) o = vec4(sqrt(clamp(vC,0.,1.)),1.); else o = vec4(n.xy*.5+.5, dot(vC,vec3(3.)), 1.); }`;
const QV = `precision highp float; in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;
// redução 4x4 com cobertura; fora da silhueta a cor vem dos mipmaps pré-multiplicados (dilatação sem orlas)
const QF = `precision highp float; uniform sampler2D uT; uniform vec2 uPx; uniform float uAlfa; in vec2 vUv; out vec4 o; void main(){ vec4 s = vec4(0.); for (int i=0;i<2;i++) for (int j=0;j<2;j++) s += textureLod(uT, vUv + (vec2(i,j)*2.-1.)*uPx, 0.); s *= .25; float a = s.a; vec4 c = s;
 for (int l=2;l<11 && c.a<.35;l++) { vec4 m = textureLod(uT, vUv, float(l)); c += m*(1.-c.a); } o = vec4(c.rgb/max(c.a,1e-3), a); }`;
const BF = `precision highp float; uniform sampler2D uT; uniform float uModo; uniform vec3 uGanho; in vec2 vUv; out vec4 o; void main(){ vec3 c = texture(uT, vUv).rgb; if (uModo < .5) { c = pow(c, vec3(2.2))*uGanho; o = vec4(sqrt(c),1.); } else o = vec4(c.xy, 0., 1.); }`;
const TV = `precision highp float; in vec3 position, normal; in vec2 uv; in vec4 aData; uniform mat4 projectionMatrix, viewMatrix; out vec3 vN, vT; out vec2 vI; out vec3 vP; void main(){ vN = normal; vT = vec3(uv, aData.x); vI = vec2(aData.y, aData.w); vP = position; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`;
const TF = `precision highp float; precision highp sampler2DArray; uniform sampler2DArray uCor, uNor; uniform float uModo; in vec3 vN, vT, vP; in vec2 vI; out vec4 o;
void main(){ vec4 t = texture(uCor, vT), k = texture(uNor, vT); if (vI.y > .5 && t.a < .42) discard; vec3 n = normalize(vN);
 vec3 q0 = dFdx(vP), q1 = dFdy(vP); vec2 s0 = dFdx(vT.xy), s1 = dFdy(vT.xy); vec3 a = cross(q1,n), b = cross(n,q0), T = a*s0.x+b*s1.x, B = a*s0.y+b*s1.y; float d = max(dot(T,T),dot(B,B)); d = d > 0. ? inversesqrt(d) : 0.; vec2 m = k.xy*2.-1.; n = normalize(n + (T*m.x+B*m.y)*d*(vI.y>.5?.55:.9));
 if (uModo < .5) o = vec4(sqrt(t.rgb*t.rgb*vI.x), 1.); else o = vec4(n.xy*.5+.5, n.z >= 0. ? .5+.5*(.02+.98*n.z)*1. : .5+.5*n.z, 1.); }`;

const mat = (v, f, u, side = THREE.DoubleSide) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: f, uniforms: u, side, blending: THREE.NoBlending, toneMapped: false });
const arr = (n, d) => new THREE.WebGLArrayRenderTarget(n, n, d, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, depthBuffer: false });

/** AZ vistas ao nível do chão (linhas 0-2) + 4 vistas a 42° (linha 3) por espécie. */
export const IMP = { az: 12, elevLow: 3, elevHigh: 42 };

export function bakeNature(renderer, species, barks, { size = 512, imp = 768, grande = 2048, folhas = 1 } = {}) {
  const Q = grande / 4, old = { rt: renderer.getRenderTarget(), c: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), ac: renderer.autoClear, sh: renderer.shadowMap.enabled }; renderer.autoClear = false; renderer.shadowMap.enabled = false;
  const big = new THREE.WebGLRenderTarget(grande, grande, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10), quadS = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; quadS.add(quad); cam.position.z = 3;
  const cor = arr(size, LAYERS), nor = arr(size, LAYERS), impCor = arr(imp, species.length), impNor = arr(imp / 2, species.length);
  const down = mat(QV, QF, { uT: { value: big.texture }, uPx: { value: new THREE.Vector2() }, uAlfa: { value: 0 } }), bark = mat(QV, BF, { uT: { value: null }, uModo: { value: 0 }, uGanho: { value: new THREE.Vector3(1, 1, 1) } });
  const blit = (rt, layer, m) => { quad.material = m; renderer.setRenderTarget(rt, layer); renderer.render(quadS, qc); };
  const clear = (r, g, b) => { renderer.setRenderTarget(big); renderer.setClearColor(new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace), 0); renderer.clear(true, true, false); };
  // cascas
  for (const [l, i, g] of [[LAYER.cascaPinheiro, 0, [0.74, 0.56, 0.44]], [LAYER.cascaSobreiro, 1, [0.8, 0.78, 0.74]], [LAYER.cascaOliveira, 2, [0.75, 0.75, 0.72]], [LAYER.cortica, 1, [0.95, 0.46, 0.26]]]) { bark.uniforms.uGanho.value.set(...g); bark.uniforms.uModo.value = 0; bark.uniforms.uT.value = barks[i][0]; blit(cor, l, bark); bark.uniforms.uModo.value = 1; bark.uniforms.uT.value = barks[i][1]; blit(nor, l, bark); }
  // tufos
  const tm = mat(V, F, { uModo: { value: 0 } }), mesh = new THREE.Mesh(undefined, tm); mesh.frustumCulled = false; scene.add(mesh); let leafTris = 0;
  for (const t of buildTufts(folhas)) { mesh.geometry = t.geometry; leafTris += t.geometry.attributes.position.count / 3; for (const m of [0, 1]) { tm.uniforms.uModo.value = m; clear(0, 0, 0); renderer.render(scene, cam); down.uniforms.uPx.value.setScalar(1 / grande); blit(m ? nor : cor, t.layer, down); } t.geometry.dispose(); }
  // impostores: 16 vistas por espécie numa grelha 4x4
  const im = mat(TV, TF, { uModo: { value: 0 }, uCor: { value: cor.texture }, uNor: { value: nor.texture } }); mesh.material = im; const oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  species.forEach((sp, l) => { mesh.geometry = sp.lod[0]; const S = sp.size, C = S / 2 - 0.12;
    for (const m of [0, 1]) { im.uniforms.uModo.value = m; clear(0, 0, 0); renderer.setRenderTarget(big);
      for (let k = 0; k < 16; k++) { const hi = k >= 12, a = hi ? (k - 12) * Math.PI / 2 : (k / 12) * Math.PI * 2, e = (hi ? IMP.elevHigh : IMP.elevLow) * Math.PI / 180, x = (k % 4) * Q, y = (k >> 2) * Q; Object.assign(oc, { left: -S / 2, right: S / 2, top: S / 2, bottom: -S / 2 }); oc.updateProjectionMatrix(); oc.position.set(Math.cos(a) * Math.cos(e) * 60, C + Math.sin(e) * 60, Math.sin(a) * Math.cos(e) * 60); oc.lookAt(0, C, 0); big.viewport.set(x, y, Q, Q); big.scissor.set(x, y, Q, Q); big.scissorTest = true; renderer.setRenderTarget(big); renderer.render(scene, oc); }
      big.viewport.set(0, 0, grande, grande); big.scissorTest = false; down.uniforms.uPx.value.setScalar((m ? 1 : 0.5) / grande); blit(m ? impNor : impCor, l, down); } });
  for (const t of [impCor, impNor]) t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping;
  big.dispose(); quad.geometry.dispose(); for (const m of [down, bark, tm, im]) m.dispose();
  renderer.setRenderTarget(old.rt); renderer.setClearColor(old.c, old.a); renderer.autoClear = old.ac; renderer.shadowMap.enabled = old.sh;
  const vram = (size * size * LAYERS * 2 + imp * imp * species.length * 1.25) * 4 * 1.333;
  return { cor: cor.texture, nor: nor.texture, impCor: impCor.texture, impNor: impNor.texture, size, imp, vram, leafTris, dispose() { for (const t of [cor, nor, impCor, impNor]) t.dispose(); } };
}
