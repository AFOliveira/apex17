// Céu nítido (8k + mapa de ganho HDR) e IBL sem disco solar, com o chão iluminado no hemisfério inferior.
import * as THREE from 'three';
import { esquece, loadTexture, loadHDR } from '../../core/assets.js';
import { estrelas, mapaNoite, materialCupula, radiancia } from './noite.js';
import { AR_GLSL, U_AR } from '../../render/ar.js';
import { encolhe } from '../../render/memoria.js';
import { temHdr } from '../../render/gl.js';

const DIR = { tarde: { elev: 47.88 }, sunset: { elev: 7.264 } }; // elevação nativa do sol no HDRI
export async function createSky({ renderer, scene, lighting, movel = false }) { // movel: a neblina do horizonte e o clarão do sol fazem-se aqui (não há passe do ar)
  const noite = lighting.preset === 'noite', p = noite ? 'noite' : lighting.preset === 'sunset' ? 'sunset' : 'tarde', el = Math.asin(lighting.sunDir.y); if (noite) DIR.noite = { elev: el * 180 / Math.PI };
  const [ceu, ganho, hdr] = noite ? [null, null, mapaNoite()] : await Promise.all([loadTexture(`assets/hdri/${p}_ceu.jpg`, { srgb: true, aniso: 1 }), loadTexture(`assets/hdri/${p}_ganho.png`, { srgb: false, aniso: 1 }), loadHDR(lighting.hdri)]);
  for (const t of noite ? [] : [ceu, ganho]) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; if (movel) encolhe(t, 4096); }
  // irradiância do céu (hemisfério superior) medida no HDRI
  const { data, width: W, height: H } = hdr.image, f = THREE.DataUtils.fromHalfFloat, E = [0, 0, 0], hor = [0, 0, 0]; let hn = 0;
  for (let y = 0; y < H / 2; y += 8) { const th = ((y + 0.5) / H) * Math.PI, w = Math.cos(th) * Math.sin(th) * (Math.PI / H) * 8 * ((2 * Math.PI) / W) * 8; for (let x = 0; x < W; x += 8) { const k = (y * W + x) * 4; for (let c = 0; c < 3; c++) { const v = f(data[k + c]); E[c] += v * w; if (y > H / 2 - H / 45) { hor[c] += v; hn++; } } } }
  hn /= 3; const sun = lighting.sunColor, k = lighting.sunIntensity * lighting.sunDir.y / lighting.envIntensity, alb = [0.105, 0.118, 0.066], ground = new THREE.Vector3(...alb.map((a, i) => (a / Math.PI) * (E[i] + [sun.r, sun.g, sun.b][i] * k)));
  const horizon = new THREE.Color().setRGB(hor[0] / hn, hor[1] / hn, hor[2] / hn);
  const common = { uCeu: { value: ceu }, uGanho: { value: ganho }, uRot: { value: lighting.rotY }, uElSrc: { value: DIR[p].elev * Math.PI / 180 }, uElDst: { value: el }, uInt: { value: lighting.envIntensity }, uSol: { value: lighting.sunDir }, uNev: { value: lighting.fogColor.clone() }, uCorSol: { value: new THREE.Vector3(sun.r, sun.g, sun.b) } };
  // cúpula: azimute, elevação corrigida e cor da neblina vêm feitos nos vértices; por píxel ficam 2 leituras e a mistura no horizonte
  const sS = DIR[p].elev * Math.PI / 180, fonte = (e) => { const t = Math.min(1, Math.max(0, (e - el) / (1.35 - el))); return e - (el - sS) * (e < el ? e / el : 1 - t * t * (3 - 2 * t)); }, g57 = 180 / Math.PI; let e50 = 0.6; { let a = 0, b = 1.5; for (let i = 0; i < 40; i++) { e50 = (a + b) / 2; if (fonte(e50) * g57 < 50) a = e50; else b = e50; } }
  const aneis = [-90, -40, -12, -4, -1, 0, 1, 2, 3, 4.5, 6, 8, 10, 12.5, 15, 18, 21, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 65, 70, 76, 83, 90].map((d) => d / g57).concat(e50, el).sort((a, b) => a - b), nA = 72, vp = [], vu = [], vh = [], vi = [], fc = lighting.fogColor, sd = lighting.sunDir;
  aneis.forEach((e, j) => { for (let i = 0; i <= nA; i++) { const a = (i / nA - 0.5) * 2 * Math.PI, c = Math.cos(e), x = c * Math.cos(a), y = Math.sin(e), z = c * Math.sin(a), f0 = Math.max(0, fonte(Math.max(e, 0))), gr = f0 * g57, k = 1 + 0.35 * Math.pow(Math.max(0, x * sd.x + y * sd.y + z * sd.z), 6); vp.push(x, y, z); vu.push(i / nA + lighting.rotY / (2 * Math.PI), Math.min(0.999, Math.max(0.0008, gr < 50 ? gr * 0.016 : 0.8 + (gr - 50) * 0.005)), Math.min(0.999, Math.max(0.0006, f0 / (Math.PI / 2)))); if (noite) vh.push(...radiancia(x, y, z, [0, 0, 0])); else vh.push(fc.r * k, fc.g * k, fc.b * k); if (i < nA && j) { const b = j * (nA + 1) + i, d = b - nA - 1; vi.push(d, b, d + 1, d + 1, b, b + 1); } } });
  const geoCeu = new THREE.BufferGeometry(); geoCeu.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); geoCeu.setAttribute('aUE', new THREE.Float32BufferAttribute(vu, 3)); geoCeu.setAttribute('aH', new THREE.Float32BufferAttribute(vh, 3)); geoCeu.setIndex(vi);
  const matCeu = noite ? materialCupula(movel) : new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: true, uniforms: movel ? { ...common, uAr: U_AR } : common,
    vertexShader: `attribute vec3 aUE, aH; varying vec3 vUE, vH; varying vec3 vD; void main(){ vD = position; vUE = aUE; vH = aH; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position, 1.); 
      #ifdef USE_REVERSED_DEPTH_BUFFER
      gl_Position = vec4(p.xy, 0., p.w);
      #else
      gl_Position = vec4(p.xy, p.w*.9999999, p.w);
      #endif
    }`,
    fragmentShader: `${movel ? AR_GLSL : ''}varying vec3 vD, vUE, vH; uniform sampler2D uCeu, uGanho; uniform vec3 uSol, uCorSol; uniform float uInt; void main(){
      vec3 d = normalize(vD), c = min(textureLod(uCeu, vUE.xy, 0.).rgb*exp2(textureLod(uGanho, vUE.xz, 0.).rgb*10.-2.), vec3(90.)); c = mix(vH, c, smoothstep(-.002, .085, d.y)); // funde com a neblina
      gl_FragColor = vec4((c + uCorSol*20.*smoothstep(.999962,.999985,dot(d,uSol)))*uInt, 1.);${movel ? ' gl_FragColor.rgb = min(arCeu(gl_FragColor.rgb, d), vec3(512.));' : ''}
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const dome = new THREE.Mesh(geoCeu, matCeu);
  dome.name = 'ceu'; dome.frustumCulled = false; dome.renderOrder = 900; dome.layers.enable(2); if (noite) dome.add(estrelas());
  // IBL
  const envS = new THREE.Scene(), envM = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { ...common, uHdr: { value: hdr }, uChao: { value: ground } }, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform sampler2D uHdr; uniform vec3 uChao, uNev; uniform float uRot, uElSrc, uElDst; void main(){ vec3 d = normalize(vD); float el = max(asin(d.y),.004), D = uElDst-uElSrc, w = el < uElDst ? el/uElDst : 1.-smoothstep(uElDst,1.35,el); el -= D*w; vec3 c = textureLod(uHdr, vec2((atan(d.z,d.x)+uRot)*.15915494+.5, el*.31830989+.5), 0.).rgb;
      vec3 g = mix(uNev*.8, uChao, smoothstep(0.,.12,-d.y)); gl_FragColor = vec4(mix(g, c, smoothstep(-.01,.01,d.y)),1.); }` })); envS.add(envM);
  const tm = renderer.toneMapping, pm = new THREE.PMREMGenerator(renderer); renderer.toneMapping = THREE.NoToneMapping; const env = temHdr(renderer.getContext()) ? pm.fromScene(envS, 0, 0.1, 50) : { texture: null, dispose() {} }; /* sem reflexos: fica a luz ambiente em harmónicas (ambiente.js) */ renderer.toneMapping = tm; pm.dispose(); envM.geometry.dispose(); envM.material.dispose();
  scene.environment = env.texture; scene.environmentRotation.set(0, 0, 0); scene.environmentIntensity = lighting.envIntensity;
  // fundo: equiretangular pequeno (já em orientação de mundo) só para reflexos e para o render medir a cor do ar no horizonte; o céu nítido é a cúpula
  const bw = 256, bh = 128, bd = new Uint16Array(bw * bh * 4), toH = THREE.DataUtils.toHalfFloat, sEl = DIR[p].elev / 57.29578, st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, sx = W / bw;
  // ambiente difuso (harmónicas de 1.ª ordem) já em orientação de mundo: E(n) = xyz·n + w
  const amb = [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)), nev = lighting.fogColor.toArray(), soma = (cz, sy, sz, om, c, L) => { const a = amb[c], w = L * om * lighting.envIntensity; a.x += 0.5 * w * cz; a.y += 0.5 * w * sy; a.z += 0.5 * w * sz; a.w += 0.25 * w; };
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const v = 0.5 - (y + 0.5) / bh, e0 = v * Math.PI, o = (y * bw + x) * 4; bd[o + 3] = toH(1); const ce = Math.cos(e0), az = ((x + 0.5) / bw - 0.5) * 2 * Math.PI, dx = ce * Math.cos(az), dy = Math.sin(e0), dz = ce * Math.sin(az), om = ce * (Math.PI / bh) * (2 * Math.PI / bw);
    if (e0 <= 0) { const t = st(0, 0.12, -dy); for (let c = 0; c < 3; c++) { const gc = ground.getComponent(c); bd[o + c] = toH(gc); soma(dx, dy, dz, om, c, nev[c] * 0.8 * (1 - t) + gc * t); } continue; }
    const e = e0 - (el - sEl) * (e0 < el ? e0 / el : 1 - st(el, 1.35, e0)), u0 = ((x + 0.5) / bw + lighting.rotY / (2 * Math.PI)) % 1, ux = Math.floor(((u0 + 1) % 1) * W), uy = Math.min(H / 2 - 2, Math.floor((0.5 - e / Math.PI) * H)); for (let c = 0; c < 3; c++) { let q = 0; for (let k = 0; k < sx; k++) q += f(data[(uy * W + ((ux + k) % W)) * 4 + c]); bd[o + c] = toH(q / sx); soma(dx, dy, dz, om, c, q / sx); } }
  scene.userData.amb = amb; const bg = new THREE.DataTexture(bd, bw, bh, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter); bg.flipY = true; bg.colorSpace = THREE.LinearSRGBColorSpace; bg.needsUpdate = true; hdr.dispose(); // liberta a cópia na GPU
  if (movel) for (const c of [`assets/hdri/${p}_`, lighting.hdri]) if (c) esquece(c); // e as descodificadas, que valem dezenas de MB
  scene.background = bg; scene.backgroundRotation.set(0, 0, 0); scene.backgroundIntensity = lighting.envIntensity; scene.backgroundBlurriness = 0;
  // a cúpula já cobre o ecrã todo: durante o desenho o fundo sai da cena para não a encher duas vezes (quem lê scene.background fora do desenho continua a vê-lo)
  let guardado = null; scene.onBeforeRender = () => { if (scene.background === bg) { guardado = bg; scene.background = null; } }; scene.onAfterRender = () => { if (guardado) { scene.background = guardado; guardado = null; } };
  return { amb, dome, horizon, ground, irradiance: E, env: env.texture, dispose() { env.dispose(); dome.geometry.dispose(); dome.material.dispose(); ceu?.dispose(); ganho?.dispose(); for (const o of dome.children) { o.geometry.dispose(); o.material.dispose(); } bg.dispose(); scene.onBeforeRender = scene.onAfterRender = () => {}; if (scene.background === bg) scene.background = null; } };
}
