// Sistemas de partículas em anel, simulados no vertex shader: a CPU só escreve o nascimento de cada partícula.
// Os billboards usam a viewMatrix de cada passagem, por isso ficam certos com duas câmaras no mesmo frame.
// Transparentes em alfa pré-multiplicado, saída HDR linear (os chunks de tone mapping só atuam a desenhar direto no ecrã).
import * as THREE from 'three';
import { fbm } from '../core/track.js';

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };

/** Anel de instâncias: `n` partículas com `stride` floats, enviado à GPU só no que mudou. */
export class Ring {
  constructor(n, stride) { this.n = n; this.stride = stride; this.data = new Float32Array(n * stride); this.buf = new THREE.InstancedInterleavedBuffer(this.data, stride); this.buf.setUsage(THREE.DynamicDrawUsage); this.head = 0; this.used = 0; this.first = 0; this.count = 0; this.until = -1; this.buf.onUpload(() => { this.count = 0; }); }
  attr(size, offset) { return new THREE.InterleavedBufferAttribute(this.buf, size, offset); }
  /** Devolve o índice (em floats) da próxima vaga. until = instante em que esta partícula morre. */
  push(until) { const i = this.head; if (!this.count) this.first = i; this.count++; this.head = (i + 1) % this.n; if (this.used < this.n) this.used++; if (until > this.until) this.until = until; return i * this.stride; }
  /** Marca as gamas alteradas; chamado uma vez por frame. Acumulam até a GPU as receber (pode haver frames sem desenho). */
  flush(mesh, now) {
    if (this.count) {
      const b = this.buf, st = this.stride; b.clearUpdateRanges();
      if (this.count >= this.n) b.addUpdateRange(0, this.n * st); else if (this.first + this.count <= this.n) b.addUpdateRange(this.first * st, this.count * st); else { b.addUpdateRange(this.first * st, (this.n - this.first) * st); b.addUpdateRange(0, (this.first + this.count - this.n) * st); }
      b.needsUpdate = true;
    }
    mesh.geometry.instanceCount = this.used; mesh.visible = this.used > 0 && now < this.until;
    if (!mesh.visible && this.until >= 0 && now >= this.until) { this.used = this.head = this.count = 0; this.until = -1; }
  }
  clear() { this.data.fill(0); this.head = this.used = this.first = 0; this.count = this.n; this.until = -1; this.buf.clearUpdateRanges(); this.buf.needsUpdate = true; }
}

function quadGeo() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 1; return g; }
/** Octógono à volta do círculo de raio 1: os tufos acabam nesse círculo, por isso os cantos do quadrado (17% da área) eram píxeis pagos sem se verem. */
function octoGeo() { const t = Math.SQRT2 - 1, g = quadGeo(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([1, -t, 0, 1, t, 0, t, 1, 0, -t, 1, 0, -1, t, 0, -1, -t, 0, -t, -1, 0, t, -1, 0]), 3)); g.setIndex([0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7, 0, 0, 2, 4, 0, 4, 6]); return g; }
// Nasce visível com uma instância degenerada: os shaders compilam no ecrã de carregamento e não na primeira faísca.
function mesh(geo, mat, order) { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.renderOrder = order; m.matrixAutoUpdate = false; return m; }

/** Atlas 2x2 de tufos (esferas fundidas): RG = normal suave, B = densidade (corrói as bordas com a idade), A = máscara macia. */
function puffTexture(size = 384) {
  const h = size / 2, data = new Uint8Array(size * size * 4), H = new Float32Array(h * h), D = new Float32Array(h * h), N = 24, bl = new Float32Array(N * 4);
  let sd = 4177; const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) | 0; return (sd >>> 0) / 4294967296; };
  for (let q = 0; q < 4; q++) {
    for (let i = 0; i < N; i++) { const an = rnd() * 6.2832, r = Math.sqrt(rnd()) * 0.56, R = (0.40 - r * 0.32) * (0.75 + rnd() * 0.5); bl[i * 4] = Math.cos(an) * r; bl[i * 4 + 1] = Math.sin(an) * r; bl[i * 4 + 2] = 1 / (R * R); bl[i * 4 + 3] = R; }
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) {
      const u = (i / (h - 1)) * 2 - 1, v = (j / (h - 1)) * 2 - 1, wx = u + fbm(u * 2.3 + q * 9, v * 2.3 + 4, 3) * 0.16, wy = v + fbm(u * 2.3 - 7, v * 2.3 + q * 5, 3) * 0.16; let den = 0, top = 0;
      for (let k = 0; k < N * 4; k += 4) { const e = ((wx - bl[k]) ** 2 + (wy - bl[k + 1]) ** 2) * bl[k + 2]; if (e < 4) { const g = Math.exp(-e * 1.5); den += g; top += Math.exp(9 * g * bl[k + 3]) - 1; } }
      H[j * h + i] = Math.log(1 + top) / 9; D[j * h + i] = 1 - Math.exp(-den * 0.62);
    }
    const bx = (q & 1) * h, by = (q >> 1) * h, at = (i, j) => H[Math.min(h - 1, Math.max(0, j)) * h + Math.min(h - 1, Math.max(0, i))], w = 4;
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) {
      const k = (h / 2 / (2 * w)) * 1.15, nx = -(at(i + w, j) - at(i - w, j)) * k, ny = -(at(i, j + w) - at(i, j - w)) * k, l = Math.hypot(nx, ny, 1), u = (i / (h - 1)) * 2 - 1, v = (j / (h - 1)) * 2 - 1, rr = Math.hypot(u, v), edge = Math.min(1, Math.max(0, (1 - rr) / 0.3)), d = D[j * h + i], o = ((by + j) * size + bx + i) * 4;
      data[o] = 127.5 + (nx / l) * 127; data[o + 1] = 127.5 + (ny / l) * 127; data[o + 2] = d * 255; data[o + 3] = Math.min(1, d * 1.25) * edge * edge * (3 - 2 * edge) * 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---------- fumo e poeira ----------
export class Smoke {
  constructor(n, light, tufo = 384) {
    this.ring = new Ring(n, 20); const g = octoGeo(), r = this.ring;
    g.setAttribute('a0', r.attr(4, 0)); g.setAttribute('a1', r.attr(4, 4)); g.setAttribute('a2', r.attr(4, 8)); g.setAttribute('a3', r.attr(4, 12)); g.setAttribute('a4', r.attr(4, 16));
    this.uniforms = { uT: { value: 0 }, map: { value: puffTexture(tufo) }, uSun: { value: light.sunDir }, uSunCol: { value: light.sun }, uAmb: { value: light.amb }, uGnd: { value: light.ground }, uWind: { value: new THREE.Vector3(0.9, 0, 0.5) } };
    this.mesh = mesh(g, new THREE.ShaderMaterial({ ...premul, uniforms: this.uniforms, vertexShader: `
      attribute vec4 a0, a1, a2, a3, a4; // pos+nascimento | vel+vida | tam0 tam1 rot semente | cor+alfa | chão arrasto subida dureza
      uniform float uT; uniform vec3 uSun, uWind;
      varying vec2 vUv; varying vec4 vCol; varying vec4 vK; varying vec3 vSun; varying vec2 vRot; varying float vPh;
      void main() {
        float age = uT - a0.w, x = age / max(a1.w, 1e-3);
        if (x < 0. || x >= 1. || a1.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float k = max(a4.y, 0.05), s = a2.w, e = 1. - exp(-k * age);
        vec3 p = a0.xyz + a1.xyz * e / k; p.y += a4.z * age * (0.6 + 0.8 * s);
        p += uWind * age * smoothstep(0., 1.2, age) * (0.5 + s * 0.6);
        p += vec3(sin(s * 40. + age * 1.9), 0.5 * sin(s * 73. + age * 1.4), cos(s * 57. + age * 1.6)) * 0.12 * a2.y * x;
        float size = mix(a2.x, a2.y, 1. - pow(1. - x, 2.2)) * 0.5;
        p.y = max(p.y, a4.x + size * 0.34);
        vec4 mv = viewMatrix * vec4(p, 1.); float z = -mv.z;
        float near = smoothstep(0.5 + size * 0.35, 1.7 + size * 1.5, z), a = a3.a * smoothstep(0., .07, x) * pow(1. - x, 1.35) * near;
        float g = .022 * smoothstep(.05, .2, size / max(z, .2)); a *= smoothstep(g * .27, g + 1e-4, a); // tufo enorme no ecrã e quase transparente (até 2%): esbate até desaparecer, custava o ecrã inteiro sem se ver
        if (a < 0.004 || z < 0.2) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float an = a2.z + (s - 0.5) * 1.5 * age, c = cos(an), si = sin(an); vec2 q = position.xy, o = vec2(c * q.x - si * q.y, si * q.x + c * q.y) * size;
        mv.xy += o; mv.z += size * 0.25; // puxa um pouco para a câmara: menos cortes contra carros
        vec3 up = vec3(viewMatrix[1][0], viewMatrix[1][1], viewMatrix[1][2]); // vertical do mundo no espaço da câmara
        vK = vec4(x, (p.y + dot(vec3(o, 0.), up) - a4.x) / max(size * 0.55, 0.12), a4.w, up.y);
        vSun = normalize((viewMatrix * vec4(uSun, 0.)).xyz); vec3 vd = normalize(mv.xyz); float mu = dot(vd, vSun); vPh = 0.16 + 0.95 * pow(clamp(mu * 0.5 + 0.5, 0., 1.), 9.); // luz a atravessar o fumo
        vRot = vec2(c, si); vCol = vec4(a3.rgb, a); float t = floor(fract(s * 7.31) * 4.); vUv = (q * 0.5 + 0.5) * 0.5 + vec2(mod(t, 2.), floor(t * 0.5)) * 0.5;
        gl_Position = projectionMatrix * mv;
      }`, fragmentShader: `
      uniform sampler2D map; uniform vec3 uSunCol, uAmb, uGnd;
      varying vec2 vUv; varying vec4 vCol; varying vec4 vK; varying vec3 vSun; varying vec2 vRot; varying float vPh;
      void main() {
        vec4 t = texture2D(map, vUv); float er = mix(-0.25, 0.42, vK.x) * vK.z;
        float a = vCol.a * t.a * smoothstep(er, er + 0.62, t.b) * smoothstep(0., 1., vK.y);
        if (a < 0.003) discard;
        vec2 n2 = t.rg * 2. - 1.; vec3 n = vec3(vRot.x * n2.x - vRot.y * n2.y, vRot.y * n2.x + vRot.x * n2.y, 0.); n.z = sqrt(max(0.05, 1. - dot(n.xy, n.xy))); n = normalize(n);
        float nl = clamp(dot(n, vSun) * 0.5 + 0.5, 0., 1.), thick = mix(1., 0.78, t.b * vCol.a);
        vec3 L = uSunCol * (nl * nl * (0.35 + 0.65 * nl) + vPh * (1. - t.b * 0.55)) * thick + mix(uGnd, uAmb, clamp(n.y * vK.w * 0.5 + 0.55, 0., 1.));
        gl_FragColor = vec4(vCol.rgb * L, 1.); ${OUT} gl_FragColor = vec4(gl_FragColor.rgb * a, a);
      }` }), 5);
  }
  /** Nasce uma partícula. bt = nascimento. */
  spawn(bt, x, y, z, vx, vy, vz, life, s0, s1, seed, r, g, b, a, ground, drag, rise, hard) {
    const o = this.ring.push(bt + life), d = this.ring.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = bt; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1; d[o + 10] = seed * 6.283; d[o + 11] = seed; d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = a; d[o + 16] = ground; d[o + 17] = drag; d[o + 18] = rise; d[o + 19] = hard;
  }
}

// Trajetória balística com três ressaltos, em forma fechada (partilhada por faíscas e detritos)
const BALLISTIC = `
  float hop(float h0, float vy, float t, float e) { const float g = 9.81; float t1 = (vy + sqrt(max(0., vy * vy + 2. * g * h0))) / g; if (t < t1) return h0 + vy * t - .5 * g * t * t; t -= t1; vy = e * (g * t1 - vy); for (int i = 0; i < 3; i++) { t1 = 2. * vy / g; if (t < t1) return vy * t - .5 * g * t * t; t -= t1; vy *= e; } return 0.; }
`;

// ---------- faíscas ----------
export class Sparks {
  constructor(n) {
    this.ring = new Ring(n, 12); const g = quadGeo(), r = this.ring; g.setAttribute('a0', r.attr(4, 0)); g.setAttribute('a1', r.attr(4, 4)); g.setAttribute('a2', r.attr(4, 8));
    this.uniforms = { uT: { value: 0 }, uPx: { value: 1 / 500 } }; const vp = new THREE.Vector4();
    this.mesh = mesh(g, new THREE.ShaderMaterial({ ...premul, uniforms: this.uniforms, vertexShader: `
      attribute vec4 a0, a1, a2; // pos+nascimento | vel+vida | chão, largura, brilho, arrasto
      uniform float uT, uPx; varying vec2 vP; varying vec3 vC; ${BALLISTIC}
      vec3 at(float t) { float k = a2.w; vec3 p = a0.xyz + a1.xyz * (1. - exp(-k * t)) / k; p.y = a2.x + 0.008 + hop(max(a0.y - a2.x, 0.), a1.y, t, .42); return p; }
      void main() {
        float age = uT - a0.w, x = age / max(a1.w, 1e-3); if (x < 0. || x >= 1. || a1.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec4 A = viewMatrix * vec4(at(age), 1.), B = viewMatrix * vec4(at(max(age - 0.017, 0.)), 1.);
        if (A.z > -0.25 || B.z > -0.25) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec2 a = A.xy / -A.z, b = B.xy / -B.z, d = a - b; float l = length(d); d = l > 1e-5 ? d / l : vec2(1., 0.); vec2 nn = vec2(-d.y, d.x);
        float u = position.x * 0.5 + 0.5; vec4 P = mix(B, A, u); float z = -P.z, px = uPx / projectionMatrix[1][1] * z, w0 = a2.y * (1. - x * .5), w = max(w0, px * 1.1); // nunca mais fina do que ~1 px
        P.xy += nn * position.y * w * 2.2 + d * (position.x) * w * 1.5; gl_Position = projectionMatrix * P; vP = position.xy;
        float heat = 1. - x; vC = mix(vec3(1., .13, .012), vec3(1., .60, .20), heat * heat) * a2.z * (0.10 + heat * heat * 0.9) * clamp(w0 / w, .25, 1.);
      }`, fragmentShader: `
      varying vec2 vP; varying vec3 vC;
      void main() { float c = exp(-vP.y * vP.y * 7.) * smoothstep(1., .82, abs(vP.x)) * mix(.12, 1., vP.x * .5 + .5); gl_FragColor = vec4(vC * c, 1.); if (c < .01) discard; ${OUT} gl_FragColor.a = 0.; }` }), 7);
    this.mesh.onBeforeRender = (rd) => { const rt = rd.getRenderTarget(), h = rt ? rd.getCurrentViewport(vp).w || rt.height : rd.getCurrentViewport(vp).w; this.uniforms.uPx.value = 1 / Math.max(200, h); this.mesh.material.uniformsNeedUpdate = true; };
  }
  spawn(bt, x, y, z, vx, vy, vz, life, ground, width, bright, drag) { const o = this.ring.push(bt + life), d = this.ring.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = bt; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = ground; d[o + 9] = width; d[o + 10] = bright; d[o + 11] = drag; }
}

// ---------- pedras, tufos de relva, estilhaços de carbono e confetes (opacos, iluminados pela cena) ----------
export class Debris {
  constructor(n, { confetti = false } = {}) {
    this.ring = new Ring(n, 20); const r = this.ring, src = confetti ? new THREE.PlaneGeometry(2, 2) : new THREE.OctahedronGeometry(1, 0), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); if (src.index) g.setIndex(src.index); g.instanceCount = 1;
    g.setAttribute('a0', r.attr(4, 0)); g.setAttribute('a1', r.attr(4, 4)); g.setAttribute('a2', r.attr(4, 8)); g.setAttribute('a3', r.attr(4, 12)); g.setAttribute('a4', r.attr(4, 16));
    this.uT = { value: 0 }; const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: confetti ? 0.45 : 0.8, metalness: 0, side: confetti ? THREE.DoubleSide : THREE.FrontSide });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uT = this.uT;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 a0, a1, a2, a3, a4; // pos+nasc | vel+vida | escala+semente | cor+chão | arrasto, rotação, ressalto, brilho
        uniform float uT; varying vec3 vTint; varying float vGl; vec3 gP; mat3 gR; ${BALLISTIC}
        mat3 rotAx(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1. - c; return mat3(c + a.x * a.x * k, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s, a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.z * a.y * k + a.x * s, a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k); }
        bool place() { float age = uT - a0.w, x = age / max(a1.w, 1e-3); if (x < 0. || x >= 1. || a1.w <= 0.) return false; float k = max(a4.x, .02), s = a2.w;
          gP = a0.xyz + a1.xyz * (1. - exp(-k * age)) / k; float grow = smoothstep(0., .02, x) * smoothstep(1., .9, x), spin = a4.y * (1. - exp(-1.1 * age)) / 1.1;
          ${confetti ? `gP.y = max(a3.w + .012, a0.y + a1.y * (1. - exp(-k * age)) / k - 1.15 * (.7 + .6 * fract(s * 9.)) * max(0., age - .5)); gP += vec3(sin(age * 2.1 + s * 60.), 0., cos(age * 1.7 + s * 80.)) * .35 * step(a3.w + .02, gP.y); spin = age * a4.y;`
          : 'gP.y = a3.w + min(a2.x, a2.y) * .6 + hop(max(a0.y - a3.w, 0.), a1.y, age, a4.z);'}
          vec3 ax = normalize(vec3(sin(s * 91.), cos(s * 47.), sin(s * 23. + 1.))); gR = rotAx(ax, s * 6.28 + spin); ${confetti ? 'if (gP.y < a3.w + .02) gR = mat3(1.,0.,0., 0.,0.,-1., 0.,1.,0.);' : ''} gR[0] *= a2.x * grow; gR[1] *= a2.y * grow; gR[2] *= a2.z * grow; return true; }`)
        .replace('#include <beginnormal_vertex>', 'bool ok = place(); vTint = a3.rgb; vGl = a4.w; vec3 objectNormal = ok ? normalize(gR * (normal / max(a2.xyz * a2.xyz, vec3(1e-7)))) : normal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = ok ? gP + gR * position : vec3(0., -1e4, 0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vGl;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${confetti ? 'totalEmissiveRadiance += diffuseColor.rgb * .32;' : ''}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .22, vGl);');
    };
    mat.customProgramCacheKey = () => 'fx-debris-' + confetti; this.mesh = mesh(g, mat, 0); this.mesh.receiveShadow = true; src.dispose?.();
  }
  spawn(bt, x, y, z, vx, vy, vz, life, sx, sy, sz, seed, r, g, b, ground, drag, spin, bounce, gloss) { const o = this.ring.push(bt + life), d = this.ring.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = bt; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = sx; d[o + 9] = sy; d[o + 10] = sz; d[o + 11] = seed; d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = ground; d[o + 16] = drag; d[o + 17] = spin; d[o + 18] = bounce; d[o + 19] = gloss; }
}

// ---------- marcas no chão (borracha e rastos): multiplicam o que está por baixo, por isso respeitam sol e sombras ----------
export class Marks {
  constructor(n) {
    this.n = n; this.ring = new Ring(n, 20); const g = quadGeo(), r = this.ring;
    g.setAttribute('l0', r.attr(4, 0)); g.setAttribute('r0', r.attr(4, 4)); g.setAttribute('l1', r.attr(4, 8)); g.setAttribute('r1', r.attr(4, 12)); g.setAttribute('k', r.attr(4, 16)); // cantos + alfa; k = tipo, id, nascimento, livre
    this.uniforms = { uT: { value: 0 }, uHead: { value: 0 }, uN: { value: n } };
    this.mesh = mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, toneMapped: false, uniforms: this.uniforms, vertexShader: `
      attribute vec4 l0, r0, l1, r1, k; uniform float uT, uHead, uN; varying vec3 vW; varying vec2 vQ; varying float vA, vKind;
      void main() {
        vec4 a = position.y < 0. ? l0 : l1, b = position.y < 0. ? r0 : r1; vec3 p = position.x < 0. ? a.xyz : b.xyz; vW = p; vQ = position.xy; vKind = k.x;
        float ord = mod(k.y - uHead + uN, uN) / uN, age = uT - k.z; // 0 = a mais antiga do anel
        vec4 mv = viewMatrix * vec4(p, 1.); vA = a.w * smoothstep(0., .14, ord) * (1. - smoothstep(150., 210., age)) * (1. - smoothstep(180., 420., -mv.z)); gl_Position = projectionMatrix * mv;
      }`, fragmentShader: `
      varying vec3 vW; varying vec2 vQ; varying float vA, vKind;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float e = abs(vQ.x), edge = smoothstep(1., .72, e), n = ns(vW.xz * 5.) * .55 + ns(vW.xz * 23.) * .45; // o grão do asfalto fica por riscar nas zonas fracas
        float a = vA * edge; vec3 tint;
        if (vKind < .5) { a *= mix(.62, 1., smoothstep(.15, .85, e)) * smoothstep(-.35, .75, n + vA * .9 - .3); tint = vec3(.13, .13, .14); }
        else if (vKind < 1.5) { a *= .55 + .6 * n; tint = vec3(.40, .30, .20); } // relva arrancada
        else { a *= .45 + .75 * n; tint = vec3(.56, .50, .43); } // gravilha remexida
        gl_FragColor = vec4(mix(vec3(1.), tint, clamp(a, 0., 1.)), 1.);
      }` }), 1);
  }
  /** Segmento entre a borda anterior e a atual (l = esquerda, r = direita). */
  add(t, p, c, a0, a1, kind) { const id = this.ring.head, o = this.ring.push(t + 211), d = this.ring.data; d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = a0; d[o + 4] = p[3]; d[o + 5] = p[4]; d[o + 6] = p[5]; d[o + 7] = a0; d[o + 8] = c[0]; d[o + 9] = c[1]; d[o + 10] = c[2]; d[o + 11] = a1; d[o + 12] = c[3]; d[o + 13] = c[4]; d[o + 14] = c[5]; d[o + 15] = a1; d[o + 16] = kind; d[o + 17] = id; d[o + 18] = t; }
}

// ---------- sombra de contacto ----------
export class ContactShadows {
  constructor(n) {
    const g = new THREE.PlaneGeometry(1, 1, 3, 6).rotateX(-Math.PI / 2); this.mesh = new THREE.InstancedMesh(g, null, n); const S = 128, data = new Uint8Array(S * S * 2 * 4);
    // oclusão da cúpula do céu pelo fundo plano e pelas rodas; textura 128 x 256 que cobre 3.2 x 7 m
    const box = (x, z, cx, cz, hx, hz, r) => { const dx = Math.max(Math.abs(x - cx) - hx, 0), dz = Math.max(Math.abs(z - cz) - hz, 0), d = Math.hypot(dx, dz) / r; return Math.exp(-d * d * 1.6) * (d > 0 ? 1 / (1 + d * 0.8) : 1); };
    for (let j = 0; j < S * 2; j++) for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S - 0.5) * 3.2, z = ((j + 0.5) / (S * 2) - 0.5) * 7 + 0.25; let k = 1; // z cresce para a frente
      k *= 1 - 0.80 * box(x, z, 0, -0.35, 0.68, 1.45, 0.2); k *= 1 - 0.55 * box(x, z, 0, 1.9, 0.18, 0.8, 0.3); k *= 1 - 0.55 * box(x, z, 0, 2.72, 0.86, 0.2, 0.16); k *= 1 - 0.4 * box(x, z, 0, -2.25, 0.5, 0.25, 0.3);
      for (const [wx, wz, ww] of [[0.845, 1.8, 0.14], [-0.845, 1.8, 0.14], [0.795, -1.8, 0.19], [-0.795, -1.8, 0.19]]) { k *= 1 - 0.92 * box(x, z, wx, wz, ww, 0.05, 0.1); k *= 1 - 0.5 * box(x, z, wx, wz, ww, 0.2, 0.26); }
      const ex = Math.min(1, (1.6 - Math.abs(x)) / 0.35), ez = Math.min(1, (3.5 - Math.abs(z - 0.25)) / 0.4), o = (j * S + i) * 4; data[o] = data[o + 1] = data[o + 2] = data[o + 3] = Math.max(0, (1 - k) * Math.max(0, ex) * Math.max(0, ez)) * 255;
    }
    const map = new THREE.DataTexture(data, S, S * 2, THREE.RGBAFormat); map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 4; map.needsUpdate = true; this.map = map;
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('fade', this.fade);
    this.mesh.material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false, uniforms: { map: { value: map } },
      vertexShader: 'attribute float fade; varying vec2 vUv; varying float vF; void main() { vUv = vec2(position.x + .5, position.z + .5); vF = fade; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying float vF; void main() { float a = texture2D(map, vUv).a * vF; if (a < .004) discard; gl_FragColor = vec4(0., 0., 0., a); }' });
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.castShadow = this.mesh.receiveShadow = false; this.mesh.count = 1; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.fade.setUsage(THREE.DynamicDrawUsage);
  }
}

// ---------- vórtices da asa traseira: fita procedimental (arco de círculo do movimento), sem histórico na CPU ----------
export class Vortices {
  constructor(n, light) {
    const SEG = 26, pos = [], idx = []; for (let i = 0; i <= SEG; i++) pos.push(i / SEG, -1, 0, i / SEG, 1, 0); for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = 1; this.data = new Float32Array(n * 12); this.buf = new THREE.InstancedInterleavedBuffer(this.data, 12); this.buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('a0', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); g.setAttribute('a1', new THREE.InterleavedBufferAttribute(this.buf, 4, 4)); g.setAttribute('a2', new THREE.InterleavedBufferAttribute(this.buf, 4, 8)); this.count = 0; this.max = n;
    this.uniforms = { uT: { value: 0 }, uCol: { value: light.vapour } };
    this.mesh = mesh(g, new THREE.ShaderMaterial({ ...premul, side: THREE.DoubleSide, uniforms: this.uniforms, vertexShader: `
      attribute vec4 a0, a1, a2; // ponta+força | velocidade+guinada | semente, duração
      uniform float uT; varying float vS, vU, vA, vSeed;
      vec3 at(float u) { float t = u * a2.y, an = -a1.w * t * .5, c = cos(an), s = sin(an); vec3 v = vec3(c * a1.x + s * a1.z, a1.y, -s * a1.x + c * a1.z), p = a0.xyz - v * t; vec3 l = normalize(vec3(v.z, 0., -v.x)); float w = u * 7. - uT * 26. + a2.x * 9., r = .012 + .055 * u; return p + l * cos(w) * r + vec3(0., sin(w) * r + .10 * u * sin(uT * 3. + a2.x * 20.) * u, 0.); }
      void main() { if (a0.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; } vU = position.x; vS = position.y; vSeed = a2.x; vA = a0.w; vec4 A = viewMatrix * vec4(at(vU), 1.), B = viewMatrix * vec4(at(vU + .02), 1.); vec2 d = B.xy * -A.z - A.xy * -B.z; d = length(d) > 1e-6 ? normalize(d) : vec2(1., 0.); float w = mix(.008, .05, sqrt(vU)); vA *= smoothstep(.6, 1.8, -A.z); A.xy += vec2(-d.y, d.x) * vS * w; gl_Position = projectionMatrix * A; }`, fragmentShader: `
      uniform vec3 uCol; uniform float uT; varying float vS, vU, vA, vSeed;
      void main() { float n = .72 + .28 * sin(vU * 31. - uT * 40. + vSeed * 50.) * sin(vU * 13. + uT * 11.); float a = vA * exp(-vS * vS * 3.2) * (1. - smoothstep(.0, 1., vU)) * smoothstep(0., .035, vU) * n * smoothstep(1., .8, abs(vS)); if (a < .003) discard; gl_FragColor = vec4(uCol, 1.); ${OUT} gl_FragColor = vec4(gl_FragColor.rgb * a, a); }` }), 4);
  }
  /** Uma fita vazia, visível até ao próximo update (ver reset() dos efeitos). */
  arma() { this.data.fill(0); this.buf.clearUpdateRanges(); this.buf.needsUpdate = true; this.mesh.visible = true; this.mesh.geometry.instanceCount = 1; }
  begin() { this.count = 0; }
  add(x, y, z, k, vx, vy, vz, yaw, seed, dur) { if (this.count >= this.max) return; const o = this.count++ * 12, d = this.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = k; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = yaw; d[o + 8] = seed; d[o + 9] = dur; }
  end() { this.mesh.visible = this.count > 0; this.mesh.geometry.instanceCount = this.count; if (this.count) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.count * 12); this.buf.needsUpdate = true; } }
}
