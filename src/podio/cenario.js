// Cenário do pódio: painel LED, palco, degraus, treliças, céu, público, bandeiras, feixes de luz e gotas na lente. Tudo em poucos desenhos.
import * as THREE from 'three';
import { Malha } from './malha.js';
import { AW, AH, FRENTE, DEGRAU } from './texturas.js';
import { LUGAR, PARQUE } from './pilotos.js';
import { PAINEL, GLSL_PAINEL, SAIDA, premul, criaMaterial } from './materiais.js';

const lin = (h, k = 1) => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; };
const fixa = (m, nome, ordem = 0) => { m.name = nome; m.renderOrder = ordem; m.matrixAutoUpdate = false; m.updateMatrix(); m.frustumCulled = false; return m; };
const instancia = (g) => { const q = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); return q; };
const acaso = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

// ---------- painel LED com asas laterais e frente do palco ----------
export function criaParede(U) {
  const m = new Malha(), { w, h, z } = PAINEL; m.material(0); m.caixa(0, h / 2, z, w, h, 0.1, [0, 0], { faces: 'Z', uvZ: [0, 0, 1, 1] });
  m.material(1); for (const s of [-1, 1]) { const a = [s * w / 2, z], b = [s * (w / 2 + 2.7), z + 2.1], q = s < 0 ? [b, a] : [a, b], n = [s * -0.61, 0, 0.79], i0 = m.nv; m.v(q[0][0], 0, q[0][1], ...n, 0, 0); m.v(q[1][0], 0, q[1][1], ...n, 1, 0); m.v(q[1][0], h, q[1][1], ...n, 1, 1); m.v(q[0][0], h, q[0][1], ...n, 0, 1); m.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); }
  m.material(2); for (const s of [-1, 1]) { const x = s * 5.75, z0 = 2.5, z1 = 13.5, y0 = PARQUE.y, i0 = m.nv, [a, b] = s < 0 ? [z1, z0] : [z0, z1]; m.v(x, y0, a, -s, 0, 0, 0, 0); m.v(x, y0, b, -s, 0, 0, 1, 0); m.v(x, y0 + 0.72, b, -s, 0, 0, 1, 1); m.v(x, y0 + 0.72, a, -s, 0, 0, 0, 1); m.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); } // barreiras do parque fechado
  m.material(3); for (const [y, z] of [[-0.045, 1.352], [-0.245, 1.702], [-0.445, 2.052]]) m.caixa(0, y, z, 18, 0.03, 0.01, [0, 0], { faces: 'Z' });
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'attribute vec4 aMat; varying vec2 vQ; varying float vK; void main() { vQ = uv; vK = aMat.x; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: `uniform float uT; varying vec2 vQ; varying float vK; ${GLSL_PAINEL}
    void main() { vec3 c;
      if ( vK < 0.5 ) c = corPainel( vQ, - 0.35 );
      else if ( vK < 1.5 ) { vec2 g = vec2( vQ.x * 6.0, vQ.y * 11.0 ), a = fwidth( g ); g.y += 0.35 * sin( g.x * 0.9 + uT * 2.2 ) * vQ.x; vec2 f = abs( fract( g * 0.5 ) - 0.5 ) * 2.0 - 0.5, s = clamp( f / max( a, vec2( 0.001 ) ), - 1.0, 1.0 ); float x = 0.5 - 0.5 * s.x * s.y, o = 0.70 + 0.30 * cos( g.x * 0.9 + uT * 2.2 ); c = mix( uCor1 * 0.10 + 0.004, vec3( 0.34, 0.35, 0.38 ), x ) * o; }
      else if ( vK > 2.5 ) c = uCor1 * 0.85 + 0.03;
      else { vec3 m = texture2D( uPainel, vec2( vQ.x, vQ.y * 0.125 ) ).rgb; c = vec3( 0.008, 0.010, 0.016 ) + uCor1 * 0.05 + vec3( 0.55 ) * m.r + uCor2 * 0.6 * m.g + uCor1 * 0.8 * smoothstep( 0.955, 0.965, vQ.y ); }
      gl_FragColor = vec4( c, 1.0 ); ${SAIDA} }` });
  return fixa(new THREE.Mesh(m.geometria(), mat), 'painel');
}

// ---------- estrutura fixa: luz já cozida na cor dos vértices ----------
export function criaEstrutura() {
  const m = new Malha(), ACO = lin('#8a93a0', 0.5), ESC = lin('#14171d'), L = [0.25, 0.8, 0.55];
  const trel = (x0, y0, z0, x1, y1, z1, n, r = 0.17) => { const v = Math.abs(x1 - x0) > 0.1, c = v ? [[0, r, r], [0, r, -r], [0, -r, r], [0, -r, -r]] : [[r, 0, r], [r, 0, -r], [-r, 0, r], [-r, 0, -r]]; m.cor = ACO; for (const o of c) m.barra(x0 + o[0], y0 + o[1], z0 + o[2], x1 + o[0], y1 + o[1], z1 + o[2], 0.028); const p = (i, o) => [x0 + (x1 - x0) * i / n + o[0], y0 + (y1 - y0) * i / n + o[1], z0 + (z1 - z0) * i / n + o[2]]; for (let i = 0; i < n; i++) for (const [a, b] of [[0, 1], [2, 3], [0, 2], [1, 3]]) m.barra(...p(i, c[i % 2 ? a : b]), ...p(i + 1, c[i % 2 ? b : a]), 0.014); };
  trel(-7.6, 6.2, 1.6, 7.6, 6.2, 1.6, 22); trel(-7.6, 6.1, -2.5, 7.6, 6.1, -2.5, 22); for (const s of [-1, 1]) { trel(s * 7.75, -0.6, 1.6, s * 7.75, 6.4, 1.6, 11); trel(s * 7.75, 0, -2.5, s * 7.75, 6.4, -2.5, 10); }
  m.cor = ESC; for (const [y, z] of [[-0.1, 1.35], [-0.3, 1.70], [-0.5, 2.05]]) m.caixa(0, y, z - 0.01, 18, 0.2, 0.02, [0, 0], { faces: 'Z' }); m.caixa(0, PAINEL.h / 2, PAINEL.z - 0.1, PAINEL.w + 0.3, PAINEL.h + 0.3, 0.12, [0, 0]);
  for (const s of [-1, 1]) { m.cor = ESC; for (let k = 0; k < 4; k++) { m.caixa(s * 8.7, 0.35 + k * 0.62, 0.3 + k * 0.05, 1.1, 0.56, 0.7); } } // colunas de som
  for (let i = 0; i < 9; i++) { const x = (i - 4) * 1.55; for (const [z, y, d] of [[1.6, 5.82, 1], [-2.5, 5.75, -1]]) { m.cor = lin('#22262e'); m.tubo([[y + 0.12, 0.05, 0.05, x, z], [y + 0.05, 0.13, 0.13, x, z], [y - 0.16, 0.15, 0.15, x, z]], 8, [0, 0], { suave: false }); m.cor = [5, 4.8, 4.4]; m.esfera(x, y - 0.13, z + 0.03 * d, 0.115, 0.05, 0.115, 8, 4, [0, 0]); } }
  // luz fixa por normal
  for (let k = 0; k < m.nv; k++) { const e = m.c[k * 3] > 2, d = e ? 1 : 0.35 + 0.85 * Math.max(0, m.n[k * 3] * L[0] + m.n[k * 3 + 1] * L[1] + m.n[k * 3 + 2] * L[2]) + 0.5 * Math.max(0, -m.n[k * 3 + 2]); for (let q = 0; q < 3; q++) m.c[k * 3 + q] *= d; }
  return fixa(new THREE.Mesh(m.geometria({ cor: true, mat: false, uv: false }), new THREE.MeshBasicMaterial({ vertexColors: true })), 'estrutura');
}

// ---------- degraus e chão ----------
export function criaDegraus(U) {
  const m = new Malha(), P = 0.75; DEGRAU.forEach(([w, h], i) => {
    const x = LUGAR[i][0], [fx, fy, fw, fh] = FRENTE[i], uv = [fx / AW, 1 - (fy + fh) / AH, (fx + fw) / AW, 1 - fy / AH], liso = [(fx + fw * 0.2) / AW, 1 - (fy + fh * 0.12) / AH], branco = [(256 + 3 * 32 + 16) / AW, 1 - (448 + 16) / AH]; m.grupo(h);
    m.material(0.30, 0, 0.55).caixa(x, h / 2 - 0.03, 0, w, h - 0.06, P * 2, liso, { faces: 'Z', uvZ: uv }); m.material(0.4).caixa(x, h / 2 - 0.03, 0, w, h - 0.06, P * 2, liso, { faces: 'xX' });
    m.material(0.42).caixa(x, h - 0.03, 0, w + 0.03, 0.06, P * 2 + 0.03, branco, { faces: 'xXYZ' }); m.material(0.4, 0, 2.4).caixa(x, h - 0.052, 0.012, w + 0.034, 0.014, P * 2 + 0.03, branco, { faces: 'xXZ' });
  });
  const o = new THREE.Mesh(m.geometria(), criaMaterial('podio', U)); o.castShadow = o.receiveShadow = true; return fixa(o, 'degraus');
}
export function criaChao(U) { // palco, dois lanços e o parque fechado em baixo
  const m = new Malha(), plano = (y, z0, z1) => m.caixa(0, y, (z0 + z1) / 2, 18, 0, z1 - z0, [0, 0], { faces: 'Y' }); plano(0, -3, 1.35); plano(-0.2, 1.35, 1.70); plano(-0.4, 1.70, 2.05); plano(PARQUE.y, 2.05, 15); const o = new THREE.Mesh(m.geometria({ mat: false, uv: false }), criaMaterial('chao', U)); o.receiveShadow = true; return fixa(o, 'chao', 1);
}

// ---------- céu ao anoitecer, bancadas ao longe ----------
export function criaCeu(U) {
  const g = new THREE.SphereGeometry(70, 24, 16), mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: /* glsl */`
    uniform float uT; uniform sampler2D uRuido; varying vec3 vP;
    float h1( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
    void main() { vec3 d = normalize( vP ); float a = atan( d.x, d.z ), y = d.y;
      vec3 c = mix( vec3( 0.42, 0.17, 0.12 ), vec3( 0.10, 0.075, 0.20 ), smoothstep( 0.0, 0.20, y ) ); c = mix( c, vec3( 0.010, 0.020, 0.065 ), smoothstep( 0.12, 0.62, y ) ); c *= 0.62;
      float n = texture2D( uRuido, vec2( a * 0.55, y * 2.6 ) ).r; c += vec3( 0.16, 0.06, 0.07 ) * smoothstep( 0.48, 0.8, n ) * smoothstep( 0.45, 0.08, y );
      float topo = 0.115 + 0.020 * sin( a * 3.0 ) + 0.03 * step( 0.4, sin( a * 7.0 ) ); // bancada cheia de luzes
      if ( y < topo ) { c = vec3( 0.012, 0.014, 0.024 ); vec2 q = vec2( a * 46.0, y * 62.0 ), i = floor( q ), f = fract( q ) - 0.5; float r = h1( i ), l = smoothstep( 0.42, 0.10, length( f - ( vec2( h1( i + 3.0 ), h1( i + 7.0 ) ) - 0.5 ) * 0.5 ) ); c += l * step( 0.42, r ) * mix( vec3( 1.0, 0.72, 0.42 ), vec3( 0.55, 0.75, 1.0 ), step( 0.8, r ) ) * ( 0.10 + 0.5 * pow( h1( i + 11.0 ), 6.0 ) ) * ( 0.7 + 0.3 * sin( uT * 3.0 + r * 50.0 ) ); c += vec3( 0.9, 0.85, 0.75 ) * smoothstep( 0.006, 0.0, abs( y - topo + 0.008 ) ) * 0.5; }
      gl_FragColor = vec4( c, 1.0 ); ${SAIDA} }` });
  return fixa(new THREE.Mesh(g, mat), 'ceu', 20);
}

// ---------- público ----------
export function criaPublico(U, n) {
  const m = new Malha(); // tipo em aMat.x: 0 corpo, 1 cabeça, 2 braço esquerdo, 3 braço direito, 4 telemóvel, 5 boné
  m.material(0).tubo([[0.62, 0.17, 0.12], [1.0, 0.18, 0.125], [1.30, 0.20, 0.125], [1.42, 0.13, 0.09], [1.50, 0.055, 0.055]], 8, [0, 0], { nv: 5 }); m.material(1).esfera(0, 1.62, 0, 0.092, 0.12, 0.105, 8, 6, [0, 0]); m.material(5).sup(8, 3, (u, v, o) => { const a = u * Math.PI * 2, f = v * 1.57; o[0] = Math.cos(a) * Math.cos(f) * 0.106; o[1] = 1.645 + Math.sin(f) * 0.105; o[2] = -Math.sin(a) * Math.cos(f) * 0.118; }, [0, 0]);
  for (const s of [1, -1]) { m.material(s > 0 ? 2 : 3); m.barra(s * 0.19, 1.36, 0, s * 0.30, 1.62, -0.06, 0.048); m.barra(s * 0.30, 1.62, -0.06, s * 0.26, 1.90, -0.12, 0.038); m.esfera(s * 0.255, 1.945, -0.125, 0.042, 0.055, 0.03, 5, 4, [1, 0]); } m.material(4).caixa(-0.255, 2.0, -0.13, 0.085, 0.155, 0.012);
  const g = instancia(m.geometria()), r = acaso(4021), P = new Float32Array(n * 4), C = new Float32Array(n * 3), cores = ['#c22a2a', '#e8e6e0', '#1f3f9a', '#f0b91e', '#20262e', '#e8641e', '#1b7f5c', '#7d2a86', '#d5d9dd', '#2c86c9'];
  const D = new Float32Array(n), FILAS = 6, porFila = Math.ceil(n / 2 / FILAS); for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, k = i >> 1, f = k % FILAS, c = k / FILAS | 0; P[i * 4] = s * (6.35 + f * 0.72 + (r() - 0.5) * 0.25); P[i * 4 + 1] = 2.7 + (c + 0.5 + (f % 2) * 0.5 + (r() - 0.5) * 0.5) * 10.5 / porFila; P[i * 4 + 2] = 0.92 + r() * 0.16; P[i * 4 + 3] = r(); D[i] = PARQUE.y + f * 0.36; const q = lin(cores[r() * cores.length | 0]); C.set(q, i * 3); }
  g.setAttribute('iY', new THREE.InstancedBufferAttribute(D, 1));
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 3)); g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: /* glsl */`
    attribute vec4 aMat, iP; attribute vec3 iC; attribute float iY; uniform float uT; uniform vec3 uCor1; varying vec3 vC;
    void main() { float k = aMat.x, s = iP.w, f = fract( s * 7.13 ), t = uT * ( 6.5 + 3.0 * f ) + s * 40.0; vec3 p = position, n = normal; float modo = fract( s * 13.7 );
      if ( k > 1.5 && k < 4.5 ) { float l = k < 2.5 ? 1.0 : - 1.0; vec3 o = vec3( l * 0.19, 1.36, 0.0 ); float an = modo < 0.55 ? 0.38 * sin( t * 0.5 + l * 0.3 ) : modo < 0.78 ? ( l < 0.0 ? 0.05 * sin( t * 0.3 ) : - 2.5 ) : l * 0.22 * sin( t ); // acenar, filmar, aplaudir
        float c = cos( an ), q = sin( an ); p -= o; p.xy = vec2( c * p.x - q * p.y, q * p.x + c * p.y ); n.xy = vec2( c * n.x - q * n.y, q * n.x + c * n.y ); p += o; if ( modo >= 0.78 ) p.y += 0.06 * abs( sin( t ) ); }
      if ( k > 3.5 && k < 4.5 && ! ( modo >= 0.55 && modo < 0.78 ) ) p = vec3( 0.0, 1.0, 0.0 ); if ( k > 4.5 && f < 0.45 ) p = vec3( 0.0, 1.6, 0.0 );
      p *= iP.z; p.y += ( modo < 0.55 ? 0.10 : 0.03 ) * abs( sin( t * 0.5 ) ) + iY; float vi = atan( - iP.x, - ( 0.5 - iP.y ) ), cv = cos( vi ), sv = sin( vi ); p.xz = vec2( cv * p.x + sv * p.z, - sv * p.x + cv * p.z ); n.xz = vec2( cv * n.x + sv * n.z, - sv * n.x + cv * n.z ); p.x += iP.x + 0.03 * sin( t * 0.4 ); p.z += iP.y; // todos virados para os degraus
      vec3 v = normalize( cameraPosition - p ); float o2 = 1.0 - abs( dot( n, v ) ), palco = max( dot( n, normalize( vec3( - p.x, 4.0, 1.0 - p.z ) ) ), 0.0 );
      vec3 cor = k > 0.5 && k < 1.5 ? ( f < 0.6 ? vec3( 0.05, 0.03, 0.02 ) : vec3( 0.22, 0.13, 0.07 ) ) : k > 4.5 ? iC.zxy * 0.8 + 0.05 : uv.x > 0.5 ? vec3( 0.42, 0.24, 0.16 ) : iC * 0.8;
      vC = cor * ( vec3( 0.10, 0.11, 0.17 ) + vec3( 1.0, 0.94, 0.88 ) * palco * 0.75 + uCor1 * palco * 0.25 ) + ( vec3( 0.55, 0.62, 0.8 ) * 0.10 + uCor1 * 0.10 ) * o2 * o2 * o2 * smoothstep( - 0.2, 0.6, n.y + 0.3 ); if ( k > 3.5 && k < 4.5 ) vC = normal.z > 0.5 ? vec3( 0.50, 0.62, 0.85 ) : vec3( 0.02 ); 
      gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`, fragmentShader: `varying vec3 vC; void main() { gl_FragColor = vec4( vC, 1.0 ); ${SAIDA} }` });
  return fixa(new THREE.Mesh(g, mat), 'publico', 3);
}

// ---------- bandeiras ----------
export function criaBandeiras(U, n = 16) {
  const m = new Malha(); m.material(0).barra(0, 0, 0, 0, 2.3, 0, 0.017); m.material(1).sup(14, 7, (u, v, o) => { o[0] = u * 1.25; o[1] = 1.42 + v * 0.84; o[2] = 0; }, (u, v) => [u, v]);
  const g = instancia(m.geometria()), r = acaso(977), P = new Float32Array(n * 4), A = new Float32Array(n * 4), B = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, f = r(); P.set([s * (6.5 + f * 3.4), 2.8 + ((i >> 1) + r() * 0.7) * 9.5 / (n / 2), (r() - 0.5) * 0.5, r()], i * 4); }
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 3)); g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U, vertexShader: /* glsl */`
    attribute vec4 aMat, iP, iA; attribute vec3 iB; uniform float uT; varying vec2 vQ; varying vec3 vA, vB; varying float vK, vL;
    void main() { vec3 p = position; vQ = uv; vK = aMat.x > 0.5 ? iA.w : - 1.0; vA = iA.rgb; vB = iB; float t = uT * ( 5.0 + iP.w * 2.0 ) + iP.w * 30.0, w = 0.0; vL = 1.0;
      if ( aMat.x > 0.5 ) { float u = uv.x, f = u * 7.0 - t; w = sin( f ) * 0.13 * u + sin( f * 1.7 + uv.y * 2.0 ) * 0.05 * u; p.z += w; p.y -= 0.16 * u * u + 0.03 * sin( f * 0.8 ) * u; p.x -= 0.10 * u * u; vL = 0.72 + 0.42 * cos( f ) * u; }
      float a = 0.32 * sin( uT * 1.7 + iP.w * 20.0 ), c = cos( a ), s = sin( a ); p.xy = vec2( c * p.x - s * p.y, s * p.x + c * p.y ); float y = iP.z + ( iP.x > 0.0 ? 3.14159 : 0.0 ); p.xz = vec2( cos( y ) * p.x + sin( y ) * p.z, - sin( y ) * p.x + cos( y ) * p.z ); p += vec3( iP.x, 0.35 + ( abs( iP.x ) - 6.35 ) * 0.5 + 0.08 * sin( t * 0.6 ), iP.y ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`, fragmentShader: /* glsl */`
    varying vec2 vQ; varying vec3 vA, vB; varying float vK, vL;
    void main() { vec3 c = vec3( 0.10 ); if ( vK > - 0.5 ) { vec2 q = vQ; if ( vK < 0.5 ) c = q.y > 0.5 ? vA : vB; else if ( vK < 1.5 ) c = mix( vA, vB, smoothstep( - 0.012, 0.012, 0.13 - abs( q.x * 0.7 - q.y + 0.15 ) ) ); else { vec2 f = floor( vec2( q.x * 6.0, q.y * 4.0 ) ); c = mod( f.x + f.y, 2.0 ) < 0.5 ? vec3( 0.85 ) : vec3( 0.015 ); } c *= 0.55 * vL; } gl_FragColor = vec4( c, 1.0 ); ${SAIDA} }` });
  const o = fixa(new THREE.Mesh(g, mat), 'bandeiras', 4); o.userData.cores = (pares) => { for (let i = 0; i < n; i++) { const [a, b] = pares[i % pares.length]; A.set([a.r, a.g, a.b, i % 5 === 4 ? 2 : i % 2], i * 4); B.set([b.r, b.g, b.b], i * 3); } g.attributes.iA.needsUpdate = g.attributes.iB.needsUpdate = true; }; return o;
}

// ---------- luz visível: feixes, brilhos das lâmpadas, flashes, foco e anel do jogador (tudo aditivo, um desenho) ----------
export class LuzVisivel {
  constructor(U, { flashes = 26 } = {}) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const L = [], r = acaso(311);
    const poe = (tipo, a, b, cor, k, w0, w1, s) => L.push([...a, tipo, ...b, s, ...lin(cor), k, w0, w1, 0, 0]);
    for (let i = 0; i < 3; i++) poe(3, [0, 0, 0], [0, 0, 0], '#ffe2a0', 0, 0.62, 0.62, i); for (let i = 0; i < 3; i++) poe(0, [0, 7.6, 3.4], [0, 0, 0], '#ffeccc', 0, 0.10, 0.62, -1); // 0..2 anéis, 3..5 focos
    for (let i = 0; i < 9; i++) { const x = (i - 4) * 1.55; poe(1, [x, 5.64, 1.65], [0, 0, 0], '#fff2dc', 0.42, 0.55, 0, i); poe(1, [x, 5.60, -2.45], [0, 0, 0], i % 2 ? '#a8d0ff' : '#ffd9a8', 0.62, 0.8, 0, i); }
    for (let i = 0; i < 8; i++) { const s = i % 2 ? 1 : -1, j = i >> 1; poe(0, [s * (1.5 + j * 1.75), 5.65, -2.45], [s * (2.6 + j * 3.6), 13.5 - j * 1.2, -4 + j * 2.4], j % 2 ? '#ffb070' : '#78b4ff', 0.105, 0.10, 0.85, i + 1); }
    for (let i = 0; i < flashes; i++) poe(2, [(i % 2 ? 1 : -1) * (6.2 + (i % 6) * 0.72), 1.1 + (i % 6) * 0.36 + r() * 0.3, 2.8 + r() * 9], [0, 0, 0], '#e8f0ff', 1.6, 0.30, 0, r());
    const D = this.dados = new Float32Array(L.flat()), B = this.buf = new THREE.InstancedInterleavedBuffer(D, 16); ['a0', 'a1', 'a2', 'a3'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(B, 4, i * 4))); g.instanceCount = L.length; this.uFlash = { value: 0 };
    this.mesh = fixa(new THREE.Mesh(g, new THREE.ShaderMaterial({ ...premul, side: THREE.DoubleSide, uniforms: { ...U, uFlash: this.uFlash }, vertexShader: /* glsl */`
      attribute vec4 a0, a1, a2, a3; uniform float uT, uFlash; varying vec2 vQ; varying vec3 vC; varying float vK;
      void main() { vK = a0.w; float k = a2.w; vQ = position.xy; vec4 fora = vec4( 2.0, 2.0, 2.0, 1.0 );
        if ( vK < 0.5 ) { vec3 b = a1.xyz; if ( a1.w > 0.0 ) b += vec3( sin( uT * 0.9 + a1.w * 1.9 ) * 2.6, 0.0, cos( uT * 0.7 + a1.w ) * 2.0 ); vec4 A = viewMatrix * vec4( a0.xyz, 1.0 ), B = viewMatrix * vec4( b, 1.0 ); vec3 d = B.xyz - A.xyz, n = normalize( cross( d, mix( A.xyz, B.xyz, position.y ) ) ); vec4 P = mix( A, B, position.y ); P.xyz += n * position.x * mix( a3.x, a3.y, position.y ); gl_Position = projectionMatrix * P; }
        else if ( vK < 2.5 ) { vQ.y = vQ.y * 2.0 - 1.0; float s = a3.x; if ( vK > 1.5 ) { float t = uT * 1.6 + a1.w * 31.0, i = floor( t ), h = fract( sin( i * 12.9898 + a1.w * 78.233 ) * 43758.5453 ); k *= step( h, uFlash ) * exp( - fract( t ) * 9.0 ); } vec4 P = viewMatrix * vec4( a0.xyz, 1.0 ); P.xy += vQ * s; gl_Position = projectionMatrix * P; }
        else { vQ.y = vQ.y * 2.0 - 1.0; k *= 0.8 + 0.2 * sin( uT * 6.0 ); gl_Position = projectionMatrix * viewMatrix * vec4( a0.xyz + vec3( vQ.x, 0.0, vQ.y ) * a3.x, 1.0 ); }
        vC = a2.rgb * k; if ( k <= 0.0005 ) gl_Position = fora; }`, fragmentShader: /* glsl */`
      varying vec2 vQ; varying vec3 vC; varying float vK;
      void main() { float a; if ( vK < 0.5 ) { float x = 1.0 - vQ.x * vQ.x; a = x * x * ( 1.0 - vQ.y ) * ( 0.35 + 0.65 * ( 1.0 - vQ.y ) ); } else { float r = length( vQ ); if ( r > 1.0 ) discard; if ( vK < 2.5 ) { float q = 1.0 - r; a = q * q * q * 0.8 + 0.05 / ( r * r * 40.0 + 0.05 ) * q + 0.35 * exp( - abs( vQ.y ) * 38.0 ) * q * q; } else a = smoothstep( 0.72, 0.86, r ) * smoothstep( 1.0, 0.92, r ) + 0.16 * smoothstep( 1.0, 0.2, r ); }
        gl_FragColor = vec4( vC * a, 1.0 ); ${SAIDA} gl_FragColor.a = 0.0; }` })), 'luz', 30);
  }
  /** Foco e anel do lugar k: intensidade f, pés em (x, y, z). */
  foco(k, f, x, y, z) { const D = this.dados, a = k * 16, b = (k + 3) * 16; D[a] = x; D[a + 1] = y + 0.014; D[a + 2] = z; D[a + 11] = f * 1.5; D[b] = x * 0.55 + (x < 0 ? -1.2 : 1.2); D[b + 4] = x; D[b + 5] = y - 0.05; D[b + 6] = z; D[b + 11] = f * 0.34; this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, 96); this.buf.needsUpdate = true; }
}

// ---------- gotas e espuma na lente ----------
export class Lente {
  constructor(U, flocos, n = 30) {
    this.n = n; this.d = new Float32Array(n * 8); this.h = 0; this.ate = -1; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.buf = new THREE.InstancedInterleavedBuffer(this.d, 8); this.buf.setUsage(THREE.DynamicDrawUsage); g.setAttribute('a0', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); g.setAttribute('a1', new THREE.InterleavedBufferAttribute(this.buf, 4, 4)); g.instanceCount = n; this.asp = { value: 1.6 };
    this.mesh = fixa(new THREE.Mesh(g, new THREE.ShaderMaterial({ ...premul, depthTest: false, uniforms: { ...U, uAsp: this.asp, uFl: { value: flocos } }, vertexShader: /* glsl */`
      attribute vec4 a0, a1; uniform float uT, uAsp; varying vec2 vQ, vS; varying vec4 vK; // centro, raio, nascimento | vida, semente, tipo, queda
      void main() { float t = uT - a0.w, x = t / max( a1.x, 0.001 ); if ( a1.x <= 0.0 || x < 0.0 || x >= 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; } vQ = position.xy; float r = a0.z * ( a1.z > 0.5 ? 0.72 + 0.28 * smoothstep( 0.0, 0.12, t ) : smoothstep( 0.0, 0.05, t ) ); vec2 c = a0.xy; c.y -= a1.w * t * t; vS = c; vK = vec4( x, a1.y, a1.z, t ); gl_Position = vec4( c + position.xy * vec2( r / uAsp, r * ( 1.0 + 0.35 * min( 1.0, a1.w * t * 4.0 ) ) ), 0.0, 1.0 ); }`, fragmentShader: /* glsl */`
      uniform sampler2D uPainel, uFl; uniform vec3 uCor1; varying vec2 vQ, vS; varying vec4 vK;
      void main() { float s = vK.y, fim = smoothstep( 1.0, 0.7, vK.x ); vec3 c; float a;
        if ( vK.z < 0.5 ) { float an = atan( vQ.y, vQ.x ), r = length( vQ ) * ( 1.0 + 0.10 * sin( an * 3.0 + s * 20.0 ) + 0.05 * sin( an * 5.0 + s * 50.0 ) ); if ( r > 1.0 ) discard; // a gota mostra a cena virada ao contrário
          vec2 n = vQ * r; float z = sqrt( 1.0 - r * r ); vec3 m = texture2D( uPainel, vec2( 0.5 + vS.x * 0.1 - n.x * 0.32, 0.55 - n.y * 0.40 ), 2.5 ).rgb; c = mix( vec3( 0.02, 0.03, 0.06 ), uCor1 * 0.22 + vec3( 0.10, 0.12, 0.18 ), smoothstep( 0.6, - 0.8, vQ.y ) ) + m.r * 0.5; c += vec3( 1.0, 0.95, 0.85 ) * ( 1.6 * smoothstep( 0.26, 0.10, length( vQ - vec2( - 0.32, 0.40 ) ) ) + 0.35 * smoothstep( 0.75, 0.98, r ) * smoothstep( 0.1, - 0.7, vQ.y ) ); c *= 0.55 + 0.45 * smoothstep( 1.0, 0.72, r ); a = smoothstep( 1.0, 0.82, r ) * mix( 0.72, 0.34, z ) * fim; }
        else { float q = floor( s * 3.99 ); vec4 t = texture2D( uFl, ( vQ * 0.5 + 0.5 ) * 0.5 + vec2( mod( q, 2.0 ), floor( q * 0.5 ) ) * 0.5 ); float er = mix( 0.02, 0.85, vK.x ); a = t.a * smoothstep( er, er + 0.35, t.b ) * 0.80; if ( a < 0.004 ) discard; vec2 n = t.rg * 2.0 - 1.0; c = vec3( 0.95, 0.91, 0.82 ) * ( 0.70 + 0.40 * max( dot( n, vec2( - 0.4, 0.8 ) ), 0.0 ) + 0.15 * t.b ); }
        gl_FragColor = vec4( c, 1.0 ); ${SAIDA} gl_FragColor = vec4( gl_FragColor.rgb * a, a ); }` })), 'lente', 60);
  }
  /** Uma gota (tipo 0) ou floco (1) em coordenadas de ecrã -1..1. */
  poe(t, x, y, r, vida, s, tipo, queda) { const o = this.h * 8, d = this.d; this.h = (this.h + 1) % this.n; d[o] = x; d[o + 1] = y; d[o + 2] = r; d[o + 3] = t; d[o + 4] = vida; d[o + 5] = s; d[o + 6] = tipo; d[o + 7] = queda; this.ate = Math.max(this.ate, t + vida); this.sujo = true; }
  atualiza(t) { if (this.sujo) { this.sujo = false; this.buf.needsUpdate = true; } this.mesh.visible = t < this.ate; }
  limpa() { this.d.fill(0); this.h = 0; this.ate = -1; this.sujo = true; }
}
