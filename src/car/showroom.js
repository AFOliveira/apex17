// Estúdio do menu: chão escuro refletor, softboxes compridas, contraluz, prato a rodar. Cada câmara vê só o seu carro (camadas).
//   const s = await createShowroom({ renderer, quality }); s.setPlayers([0, 3]); s.update(dt, time); desenhar s.scene com s.cameras[i]
// A câmara lê o próprio `aspect` em update(): quem chama só tem de o acertar ao rect (largo ou alto).
import * as THREE from 'three';
import { loadCarTextures } from './materials.js';
import { loadCarAssets, createCarVisual } from './index.js';
import { createCarState } from '../core/carState.js';
import { TEAMS } from '../core/config.js';
import { eMovel, por } from '../render/nivel.js';
import { temHdr } from '../render/gl.js';

const LAYER = 10; // camadas: carro i = 10 + i
const ease = (x) => 1 - Math.pow(1 - x, 3), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/** Softbox com queda suave nas pontas (textura gerada) para as linhas de luz não acabarem a direito. */
function softboxTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d'), d = g.createImageData(256, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) { const u = Math.min(x, 255 - x) / 255, v = Math.min(y, 63 - y) / 63, f = THREE.MathUtils.smoothstep(u, 0, 0.1) * THREE.MathUtils.smoothstep(v, 0, 0.16) * (0.82 + 0.36 * v), i = (y * 256 + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.min(255, f * 255); d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return new THREE.CanvasTexture(cv);
}

function buildLamps() {
  const g = new THREE.Group(), map = softboxTexture(), plane = new THREE.PlaneGeometry(1, 1);
  const lamp = (w, h, x, y, z, k, tint = [1, 1, 1], tx = 0, ty = 0.4, tz = 0) => { const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(tint[0] * k, tint[1] * k, tint[2] * k), side: THREE.DoubleSide, fog: false, toneMapped: false })); m.position.set(x, y, z); m.lookAt(tx, ty, tz); m.scale.set(w, h, 1); g.add(m); return m; };
  const along = (x, y, w, len, k, tint) => { const m = lamp(len, w, x, y, 0, k, tint, 0, 0.4, 0); m.rotation.set(0, 0, 0); m.up.set(0, 0, 1); m.lookAt(0, 0.4, 0); m.rotateZ(Math.PI / 2); return m; };
  along(0, 7.2, 1.5, 15, 7.5); //                     teto: linha central
  along(-4.6, 5.4, 0.55, 15, 13, [1, 0.96, 0.9]); //   duas réguas quentes/frias a desenhar os ombros
  along(4.6, 5.4, 0.55, 15, 13, [0.88, 0.95, 1]);
  lamp(13, 0.42, -9, 2.1, 0, 6, [0.85, 0.93, 1]); lamp(13, 0.42, 9, 2.1, 0, 6, [1, 0.95, 0.88]); // laterais baixas: traço no flanco
  lamp(9, 1.6, 0, 3.4, -10, 5.5, [0.8, 0.9, 1]); //    contraluz atrás
  lamp(5, 0.5, 0, 2.6, 11, 2.2, [1, 0.97, 0.92]); //   frente, fraca
  lamp(15, 3.4, -12, 2.9, 2, 0.55, [0.8, 0.88, 1]); lamp(15, 3.4, 12, 2.9, 2, 0.55, [1, 0.94, 0.88]); // painéis grandes e fracos: enchimento dos flancos
  return g;
}

export async function createShowroom({ renderer, quality = 'alta' }) {
  await Promise.all([loadCarTextures(), loadCarAssets()]);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0.0028, 0.0032, 0.0042);
  const trash = [], own = (o) => (trash.push(o), o);

  // ---- ambiente: cena só de luzes → PMREM (superfícies rugosas) + cubo nítido (verniz)
  const lampScene = new THREE.Scene(), lamps = buildLamps(); lampScene.background = new THREE.Color(0.022, 0.025, 0.031); lampScene.add(lamps);
  const floorGlow = new THREE.Mesh(own(new THREE.CircleGeometry(16, 48)), own(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.052, 0.058), toneMapped: false }))); floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.y = -0.02; lampScene.add(floorGlow);
  const pm = new THREE.PMREMGenerator(renderer), hdr = temHdr(renderer.getContext()), env = hdr ? own(pm.fromScene(lampScene, 0, 0.1, 100)) : { texture: null }, meia = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType; if (!hdr) scene.add(new THREE.HemisphereLight('#dfe8ff', '#1a1c22', 1.2)); /* sem meia precisão não há mapa de reflexos */ scene.environment = env.texture; scene.environmentIntensity = 1; pm.dispose();
  const cube = own(new THREE.WebGLCubeRenderTarget(por({ alta: 1024, media: 1024, baixa: 512, movel: 256 }, quality), { type: meia, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
  { const cc = new THREE.CubeCamera(0.1, 100, cube), tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; cc.position.set(0, 0.55, 0); cc.update(renderer, lampScene); renderer.toneMapping = tm; }

  // ---- fundo: cilindro com degradê e halo de luz atrás do carro
  const back = new THREE.Mesh(own(new THREE.CylinderGeometry(42, 42, 26, 64, 1, true)), own(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { uTint: { value: new THREE.Color(0.10, 0.13, 0.19) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'varying vec3 vP; uniform vec3 uTint; void main(){ float h = vP.y + 13.0; float g = exp( - h * 0.30 ) * ( 0.55 + 0.45 * smoothstep( -0.2, -1.0, normalize( vP.xz ).y ) ); float n = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); gl_FragColor = vec4( vec3( 0.0028, 0.0032, 0.0042 ) + uTint * g * 0.55 + ( n - 0.5 ) * 0.0012, 1.0 ); }' }))); back.position.y = 13; back.renderOrder = -10; scene.add(back);

  // ---- luzes diretas: recorte e sombra de contacto
  const spot = (x, y, z, k, col, ang, shadow) => { const l = new THREE.SpotLight(col, k, 0, ang, 0.8, 2); l.position.set(x, y, z); l.target.position.set(0, 0.2, 0); scene.add(l, l.target); if (shadow) { l.castShadow = true; l.shadow.mapSize.setScalar(eMovel(quality) ? 1024 : 2048); l.shadow.camera.near = 2; l.shadow.camera.far = 16; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; l.shadow.radius = 7; } return l; };
  spot(0.6, 8.5, 0.8, 260, '#fff6ea', 0.5, true); spot(-4.2, 5.6, 8.5, 480, '#fffaf2', 0.36); spot(6.0, 3.4, 8.0, 300, '#e6eeff', 0.36); spot(-6.5, 3.6, -6.5, 170, '#9fc4ff', 0.42); spot(6.5, 3.2, -6.0, 130, '#ffd2a0', 0.42);

  // ---- chão refletor
  const floor = createFloor(renderer, quality, own); scene.add(floor); if (eMovel(quality)) { const reflete = floor.onBeforeRender; floor.onBeforeRender = () => {}; scene.userData.antes = (r, cam) => reflete.call(floor, r, scene, cam); }

  // ---- carros: todos na origem, um por camada
  const slots = [], cameras = [], state = createCarState(0, 0), probeTex = cube.texture;
  function makeSlot(i, team) {
    const car = createCarVisual(team, { number: undefined, isPlayer: true, quality }), pivot = new THREE.Group(), cam = new THREE.PerspectiveCamera(26, 16 / 9, 0.2, 120); const api = car.materials?.setProbe ? car.materials : null;
    pivot.add(car.root); scene.add(pivot); cam.layers.enable(LAYER + i); cam.name = 'showroom' + i; const st = createCarState(i, team); st.pos.set(0, 0, -0.25); // roda em torno do centro do carro
    pivot.traverse((o) => o.layers.set(LAYER + i));
    api?.setProbe(probeTex, 1, 1); api?.setDirt?.(0); return { car, pivot, cam, api, st, team, next: -1, t: 1, spin: 0, yaw: 0.62 + i * 0.35, swing: 0, on: 0, look: new THREE.Vector3(0, 0.42, 0) };
  }

  const api = {
    scene, cameras,
    /** Equipas a mostrar (1 ou 2). A troca é imediata: a pintura nova varre o carro do bico à traseira. */
    setPlayers(teams) {
      teams.slice(0, 2).forEach((t, i) => {
        let s = slots[i]; if (!s) { s = slots[i] = makeSlot(i, t); cameras[i] = s.cam; s.on = 0; }
        s.pivot.visible = true; const n = TEAMS[t].number; if (s.team === t && s.num === n) return; s.team = t; s.num = n; s.t = 0; s.spin += 1.5;
        if (s.api?.setWipe) s.api.setTeam(t, { wipe: true }); else s.car.setTeam(t);
      });
      for (let i = teams.length; i < slots.length; i++) slots[i].pivot.visible = false; cameras.length = Math.min(slots.length, teams.length); slots.slice(0, teams.length).forEach((s, i) => (cameras[i] = s.cam));
    },
    update(dt, time) {
      slots.forEach((s, i) => {
        if (!s.pivot.visible) return;
        s.spin = damp(s.spin, 0, 2.6, dt); s.yaw += dt * (0.16 + s.spin * 1.5); s.pivot.rotation.y = s.yaw;
        if (s.t < 1) { s.t = Math.min(1, s.t + dt / 0.75); s.api?.setWipe(s.t < 1 ? ease(s.t) * 1.08 - 0.03 : 1); if (s.t === 1) s.car.setTeam(s.team); }
        s.on = Math.min(1, s.on + dt / 1.1); s.car.update(s.st, dt); frame(s, time + i * 9);
        s.car.prepareForView?.(s.cam, { cockpit: false, maxLod: 0 });
      });
    },
    /** Telemóveis, durante a corrida: larga os alvos (reflexo do chão e sombras); voltam a criar-se sozinhos quando o menu aparece. */
    dorme() { if (!eMovel(quality)) return; floor.userData.alvo.dispose(); scene.traverse((o) => { if (o.shadow?.map) { o.shadow.map.dispose(); o.shadow.map = null; } }); },
    dispose() { slots.forEach((s) => { s.car.dispose(); scene.remove(s.pivot); }); lamps.traverse((o) => o.material?.dispose()); trash.forEach((o) => o.dispose()); },
  };
  const right = new THREE.Vector3();
  /** Enquadra o carro inteiro para qualquer proporção do rect, com uma deriva lenta. */
  function frame(s, t) {
    const c = s.cam, a = Math.max(0.3, c.aspect || 1.6), tall = THREE.MathUtils.smoothstep(1.35 - a, 0, 0.8); c.fov = 26 + 14 * tall; const tv = Math.tan(c.fov * Math.PI / 360), k = 1.35 - 0.35 * ease(s.on);
    const d = Math.max(3.0 / (tv * a), 1.25 / tv) * k + 0.9, h = 1.0 + 0.55 * tall + 0.12 * Math.sin(t * 0.21), az = 0.1 * Math.sin(t * 0.13);
    c.position.set(Math.sin(az) * d, h + (k - 1) * 2.4, Math.cos(az) * d); c.lookAt(s.look); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  return api;
}

// ------------------------------------------------------------------ chão
function createFloor(renderer, quality, own) {
  const mv = eMovel(quality), RW = por({ alta: 1536, media: 1024, baixa: 768, movel: 512 }, quality), NR = mv ? 6 : 12, RH = Math.round(RW * 0.5625), rt = own(new THREE.WebGLRenderTarget(RW, RH, { type: temHdr(renderer.getContext()) ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthTexture: new THREE.DepthTexture(RW, RH) }));
  const U = { uRefl: { value: rt.texture }, uReflDepth: { value: rt.depthTexture }, uTexM: { value: new THREE.Matrix4() }, uNF: { value: new THREE.Vector4() }, uTexel: { value: new THREE.Vector2(1 / RW, 1 / RH) } };
  const mat = own(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.0125, 0.0132, 0.015), roughness: 0.5, metalness: 0, envMapIntensity: 0.02 }));
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vRefl; varying vec3 vWP; uniform mat4 uTexM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wp0 = modelMatrix * vec4( position, 1.0 ); vWP = wp0.xyz; vRefl = uTexM * wp0;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec4 vRefl; varying vec3 vWP; uniform sampler2D uRefl; uniform sampler2D uReflDepth; uniform vec4 uNF; uniform vec2 uTexel;
      float vz( vec2 uv ) { float d = texture2D( uReflDepth, uv ).x; return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
      vec3 reflection() {
        vec2 uv = vRefl.xy / vRefl.w; float zp = vRefl.w, best = 60.0; // distância do chão ao objeto refletido: nítido no contacto, desfocado ao longe
        for ( int i = 0; i < 5; i ++ ) { vec2 o = ( i == 0 ? vec2( 0.0 ) : vec2( i == 1 ? 1.0 : i == 2 ? -1.0 : 0.0, i == 3 ? 1.0 : i == 4 ? -1.0 : 0.0 ) ) * 0.012; best = min( best, max( vz( uv + o ) - zp, 0.0 ) ); } best = min( best, 5.0 );
        float r = 0.0072 * best / ( zp + best ) * uNF.z + 0.0003, n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853, lod = clamp( log2( r / uTexel.y * 0.75 ), 0.0, 5.0 );
        vec3 c = vec3( 0.0 ); for ( int i = 0; i < ${NR}; i ++ ) { float q = sqrt( ( float( i ) + 0.5 ) / ${NR}.0 ), a = float( i ) * 2.39996323 + n; c += min( textureLod( uRefl, uv + vec2( cos( a ) * uNF.w, sin( a ) * 1.7 ) * q * r, lod ).rgb, vec3( 12.0 ) ); }
        return c / ${NR}.0; }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      float fr = length( vWP.xz ), aa = fwidth( fr ); float ring = smoothstep( 0.014 + aa, 0.004, abs( fr - 3.32 ) ), groove = smoothstep( 0.02 + aa, 0.006, abs( fr - 3.42 ) );
      diffuseColor.rgb *= ( 1.0 - 0.8 * groove ) * ( fr < 3.4 ? 1.35 : 1.0 ); totalEmissiveRadiance += vec3( 0.55, 0.74, 1.0 ) * ring * 0.55;`)
      
      .replace('#include <aomap_fragment>', '{ float pool = exp( - fr * fr * 0.055 ); reflectedLight.directDiffuse *= 0.42 * pool; reflectedLight.directSpecular *= 0.05 * pool; reflectedLight.indirectSpecular *= 0.03; reflectedLight.indirectDiffuse *= 0.5; }\n#include <aomap_fragment>')
      .replace('#include <opaque_fragment>', /* glsl */`
      { float nv = saturate( dot( geometryNormal, geometryViewDir ) ), f = mix( 0.12, 0.72, pow( 1.0 - nv, 2.2 ) ); outgoingLight += reflection() * f * ( fr < 3.4 ? 1.0 : 0.8 ); outgoingLight = mix( outgoingLight, vec3( 0.0105, 0.0128, 0.0175 ), smoothstep( 9.0, 34.0, fr ) ); }
      #include <opaque_fragment>`);
  };
  const mesh = new THREE.Mesh(own(new THREE.CircleGeometry(42, 96).rotateX(-Math.PI / 2)), mat); mesh.receiveShadow = true; mesh.name = 'chao'; mesh.userData.alvo = rt;
  // câmara espelhada em y = 0 (como o Reflector, mas com profundidade para a rugosidade)
  const vc = new THREE.PerspectiveCamera(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), flip = new THREE.Matrix4().makeScale(1, -1, 1), flipY = new THREE.Matrix4().makeScale(1, -1, 1); let busy = false;
  mesh.onBeforeRender = (r, scene, camera) => {
    if (busy || camera.position.y < 0) return; busy = true;
    vc.matrixAutoUpdate = false; vc.matrixWorldAutoUpdate = false; vc.matrixWorld.multiplyMatrices(flip, camera.matrixWorld).multiply(flipY); vc.matrixWorldInverse.copy(vc.matrixWorld).invert(); vc.projectionMatrix.copy(camera.projectionMatrix); vc.projectionMatrixInverse.copy(camera.projectionMatrixInverse); vc.near = camera.near; vc.far = camera.far; vc.layers.mask = camera.layers.mask;
    // a dupla inversão (chão e eixo y da câmara) mantém a orientação dos triângulos; a imagem fica invertida em y
    U.uTexM.value.copy(bias).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse); const p = camera.projectionMatrix.elements; U.uNF.value.set(camera.near, camera.far, p[5] * 0.5 * 2, p[0] / p[5]);
    const old = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), sh = r.shadowMap.autoUpdate, tm = r.toneMapping, cs = r.outputColorSpace; mesh.visible = false; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); if (r.autoClear === false) r.clear(); r.render(scene, vc);
    r.setRenderTarget(old, face, mip); mesh.visible = true; r.shadowMap.autoUpdate = sh; r.toneMapping = tm; r.outputColorSpace = cs; if (camera.viewport) r.state.viewport(camera.viewport); busy = false;
  };
  return mesh;
}
