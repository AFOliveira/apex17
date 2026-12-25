// Palco comum para testar módulos isolados com a mesma luz do jogo.
//   const st = await createStage({ preset: 'tarde' }); st.scene.add(...); st.start((dt, t) => {...});
// Globais para o tools/shot.mjs:  cam(x,y,z, tx,ty,tz, fov)   camTrack(s, d, h, lookAhead, lookD, fov)   sunAt(x,y,z, raio)
import * as THREE from 'three';
import { loadHDR } from '../src/core/assets.js';
import { getTrack } from '../src/core/track.js';
import { resolveLighting } from '../src/core/lighting.js';

export async function createStage({ preset = new URLSearchParams(location.search).get('preset') || 'tarde', background = true, fog = true, antialias = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping; document.body.style.margin = 0; document.body.append(renderer.domElement);
  const lighting = resolveLighting(preset), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 9000);
  renderer.toneMappingExposure = lighting.exposure;
  const hdr = await loadHDR(lighting.hdri), pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentRotation.y = lighting.rotY; scene.environmentIntensity = lighting.envIntensity;
  if (background) { scene.background = hdr; scene.backgroundRotation.y = lighting.rotY; scene.backgroundIntensity = lighting.envIntensity; }
  if (fog) scene.fog = new THREE.FogExp2(lighting.fogColor, lighting.fogDensity);
  const sun = new THREE.DirectionalLight(lighting.sunColor, lighting.sunIntensity); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target);
  const sunAt = (x, y, z, r = 60) => { sun.target.position.set(x, y, z); sun.position.copy(lighting.sunDir).multiplyScalar(400).add(sun.target.position); Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 900 }); sun.shadow.camera.updateProjectionMatrix(); };
  sunAt(0, 0, 0, 8);
  const cam = (x, y, z, tx, ty, tz, fov = 50) => { camera.position.set(x, y, z); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(tx, ty, tz); };
  const camTrack = (s, d = 0, h = 1.6, ahead = 40, lookD = d, fov = 60, lookH = 1) => { const T = getTrack(), a = T.toWorld(s, d, {}, h), b = T.toWorld(s + ahead, lookD, {}, lookH); cam(a.x, a.y, a.z, b.x, b.y, b.z, fov); const c = T.toWorld(s + Math.sign(ahead) * 45, d); sunAt(c.x, c.y, c.z, 110); };
  Object.assign(window, { cam, camTrack, sunAt, THREE, stage: { renderer, scene, camera, sun, lighting } });
  cam(4, 2, 6, 0, 0.5, 0);
  let last = performance.now(), t = 0;
  return { renderer, scene, camera, sun, lighting, cam, camTrack, sunAt,
    start(update) { renderer.setAnimationLoop((now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; update?.(dt, t); renderer.render(scene, camera); if (!window.__READY__) { window.__READY__ = true; console.log('tri', renderer.info.render.triangles, 'draws', renderer.info.render.calls, 'tex', renderer.info.memory.textures); } }); } };
}
window.stats = () => { const r = window.stage.renderer.info; return { tri: r.render.triangles, draws: r.render.calls, geo: r.memory.geometries, tex: r.memory.textures, programs: r.programs.length }; };
