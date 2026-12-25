// Champanhe: jatos de espuma e gotas em anel de instâncias, simulados no vertex shader (gravidade com atrito do ar em forma fechada). Um só desenho.
import * as THREE from 'three';
import { Ring } from '../fx/particles.js';
import { premul, SAIDA } from './materiais.js';

export class Champanhe {
  constructor(U, flocos, n) {
    this.ring = new Ring(n, 16); const g = new THREE.InstancedBufferGeometry(), r = this.ring; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 1; ['a0', 'a1', 'a2', 'a3'].forEach((k, i) => g.setAttribute(k, r.attr(4, i * 4)));
    const mat = new THREE.ShaderMaterial({ ...premul, uniforms: { ...U, uFl: { value: flocos } }, vertexShader: /* glsl */`
      attribute vec4 a0, a1, a2, a3; // posição+nascimento | velocidade+vida | tamanho inicial e final, semente, tipo | chão, atrito, alfa, esticar
      uniform float uT; varying vec2 vQ, vUv; varying vec4 vK; varying vec2 vD; varying vec3 vL;
      void main() {
        float t = uT - a0.w, x = t / max( a1.w, 1e-3 ); if ( x < 0.0 || x >= 1.0 || a1.w <= 0.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        float k = max( a3.y, 0.05 ), e = exp( - k * t ), G = 9.0 / k, s = a2.z; vec3 p = a0.xyz + a1.xyz * ( 1.0 - e ) / k; p.y += G * ( ( 1.0 - e ) / k - t ); vec3 v = a1.xyz * e; v.y -= G * ( 1.0 - e );
        if ( a2.w < 0.5 ) p += vec3( sin( s * 61.0 + t * 7.0 ), cos( s * 47.0 + t * 6.0 ), sin( s * 83.0 + t * 5.0 ) ) * 0.10 * x; float pousa = 0.0; if ( p.y < a3.x ) { p.y = a3.x; v *= 0.0; pousa = 1.0; }
        vec4 mv = viewMatrix * vec4( p, 1.0 ); float z = - mv.z; if ( z < 0.25 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec3 vv = ( viewMatrix * vec4( v, 0.0 ) ).xyz; vec2 d = vv.xy - mv.xy * ( vv.z / mv.z ); float l = length( d ); d = l > 0.05 ? d / l : vec2( cos( s * 40.0 ), sin( s * 40.0 ) );
        float r = mix( a2.x, a2.y, sqrt( x ) ), px = 0.0011 * z; float fina = min( 1.0, r / px ); r = max( r, px ); vec2 q = position.xy; vec2 o = d * q.x * ( r + min( l, 12.0 ) * a3.w ) + vec2( - d.y, d.x ) * q.y * r * mix( 1.0, 0.45, pousa ); mv.xy += o; gl_Position = projectionMatrix * mv;
        float a = a3.z * fina * smoothstep( 0.0, 0.05, x ) * pow( 1.0 - x, a2.w < 0.5 ? 0.75 : 0.5 ) * smoothstep( 0.3, 1.3, z ) * mix( 1.0, 0.6, pousa );
        float c = floor( fract( s * 7.31 ) * 4.0 ); vec2 w = fract( s * 13.7 ) < 0.5 ? q : vec2( q.x, - q.y ); vUv = ( w * 0.5 + 0.5 ) * 0.5 + vec2( mod( c, 2.0 ), floor( c * 0.5 ) ) * 0.5; vQ = q; vD = d; vK = vec4( x, a2.w, a, fract( s * 13.7 ) < 0.5 ? 1.0 : - 1.0 ); vL = normalize( ( viewMatrix * vec4( - 0.40, 0.75, 0.52, 0.0 ) ).xyz );
      }`, fragmentShader: /* glsl */`
      uniform sampler2D uFl; uniform vec3 uCor1; varying vec2 vQ, vUv; varying vec4 vK; varying vec2 vD; varying vec3 vL;
      void main() { vec3 c; float a;
        if ( vK.y < 0.5 ) { vec4 t = texture2D( uFl, vUv ); float er = mix( 0.0, 0.55, vK.x ); a = vK.z * t.a * ( vK.y < 0.2 ? smoothstep( er, er + 0.40, t.b ) : 1.0 ); if ( vK.y > 0.2 ) { float q = max( 0.0, 1.0 - dot( vQ, vQ ) ); a = vK.z * q * q * ( 0.4 + 0.6 * t.b ); } if ( a < 0.006 ) discard; vec2 m = t.rg * 2.0 - 1.0; m.y *= vK.w; vec3 n = vec3( vD.x * m.x - vD.y * m.y, vD.y * m.x + vD.x * m.y, 0.0 ); n.z = sqrt( max( 0.05, 1.0 - dot( n.xy, n.xy ) ) );
          float l = max( dot( n, vL ) * 0.75 + 0.25, 0.0 ), orla = 1.0 - n.z; c = mix( vec3( 1.0, 0.84, 0.60 ), vec3( 1.0, 0.97, 0.91 ), smoothstep( 0.05, 0.45, t.b ) ) * ( 0.62 + 0.62 * l ) + vec3( 0.75, 0.88, 1.0 ) * orla * 0.35; }
        else { float w = exp( - vQ.y * vQ.y * 3.5 ) * smoothstep( 1.0, 0.55, abs( vQ.x ) ); a = vK.z * w; if ( a < 0.01 ) discard; c = mix( vec3( 1.0, 0.78, 0.42 ), vec3( 1.0, 0.97, 0.90 ), w * w ) * 1.7; }
        gl_FragColor = vec4( c, 1.0 ); ${SAIDA} gl_FragColor = vec4( gl_FragColor.rgb * a, a ); }` });
    const m = this.mesh = new THREE.Mesh(g, mat); m.name = 'champanhe'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 40; this.resto = [0, 0, 0]; this.s = 17;
  }
  rnd() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; }
  /** tipo 0 = espuma, 0.4 = névoa, 1 = gota */
  nasce(t, x, y, z, vx, vy, vz, vida, r0, r1, tipo, chao, atrito, alfa, estica) { const o = this.ring.push(t + vida), d = this.ring.data; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = t; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = vida; d[o + 8] = r0; d[o + 9] = r1; d[o + 10] = this.rnd(); d[o + 11] = tipo; d[o + 12] = chao; d[o + 13] = atrito; d[o + 14] = alfa; d[o + 15] = estica; }
  /** Jato contínuo de p.bocaAnt a p.boca durante dt, com força f (0..1) e densidade q (nível gráfico). */
  jato(t, dt, p, f, q) {
    let n = this.resto[p.i] + dt * 560 * q * (0.35 + 0.65 * f); const N = n | 0; this.resto[p.i] = n - N; const e = p.eixo; let ux = e.y, uy = -e.x; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l; const wx = -e.z * uy, wy = e.z * ux, wz = e.x * uy - e.y * ux;
    for (let i = 0; i < N; i++) { // veio central a direito, gotas em leque, tufos de espuma e névoa
      const u = (i + this.rnd()) / N, x = p.bocaAnt.x + (p.boca.x - p.bocaAnt.x) * u, y = p.bocaAnt.y + (p.boca.y - p.bocaAnt.y) * u, z = p.bocaAnt.z + (p.boca.z - p.bocaAnt.z) * u, tt = t - dt * (1 - u), chao = Math.abs(z) < 0.75 ? 0.02 : -0.55, k = this.rnd(), s = this.rnd(), ab = k < 0.36 ? 0.035 : k < 0.52 ? 0.09 : k < 0.62 ? 0.12 : s < 0.7 ? 0.15 : 0.34;
      const a = this.rnd() * 6.283, r = ab * Math.sqrt(this.rnd()), v = (6.6 + 3.0 * f) * (0.78 + 0.32 * this.rnd()) * (1 - r * 0.8), ca = Math.cos(a) * r, sa = Math.sin(a) * r, dx = (e.x + ux * ca + wx * sa) * v, dy = (e.y + uy * ca + wy * sa) * v, dz = (e.z + wz * sa) * v;
      if (k < 0.36) this.nasce(tt, x, y, z, dx * 1.08, dy * 1.08, dz * 1.08, 0.45 + 0.45 * s, 0.013 + 0.010 * f, 0.006, 1, chao, 1.0, 0.75, 0.022); else if (k < 0.52) this.nasce(tt, x, y, z, dx, dy, dz, 0.5 + 0.45 * s, 0.022, 0.06 + 0.07 * s, 0, chao, 1.5, 0.85, 0.016); else if (k < 0.62) this.nasce(tt, x, y, z, dx * 0.8, dy * 0.8, dz * 0.8, 0.6 + 0.4 * s, 0.05, 0.34 + 0.24 * s, 0.4, chao, 2.0, 0.20, 0.02); else this.nasce(tt, x, y, z, dx * 1.12, dy * 1.12, dz * 1.12, 0.55 + 0.6 * this.rnd(), 0.004 + 0.006 * this.rnd(), 0.003, 1, chao, 0.7, 0.95, 0.009);
    }
    // espuma que transborda do gargalo
    if (this.rnd() < dt * 26 * f) this.nasce(t, p.boca.x, p.boca.y - 0.03, p.boca.z, (this.rnd() - 0.5) * 0.7, 0.2, (this.rnd() - 0.5) * 0.7, 0.8, 0.028, 0.07, 0, -1, 0.8, 0.95, 0);
  }
  /** Rebentamento à volta de um ponto (rolha a saltar, espuma a bater em alguém). */
  estoiro(t, x, y, z, ex, ey, ez, n, v, r) { for (let i = 0; i < n; i++) { const a = this.rnd() * 6.283, c = this.rnd() * 2 - 1, s = Math.sqrt(1 - c * c), k = v * (0.35 + 0.65 * this.rnd()), g = i % 4 !== 0; this.nasce(t, x, y, z, (Math.cos(a) * s + ex) * k, (c * 0.8 + ey) * k, (Math.sin(a) * s + ez) * k, 0.35 + 0.45 * this.rnd(), g ? 0.005 + 0.006 * this.rnd() : r * 0.4, g ? 0.003 : r * (0.7 + 0.8 * this.rnd()), g ? 1 : 0, -0.5, 1.4, 0.85, 0.008); } }
  limpa() { this.ring.clear(); this.resto.fill(0); }
}
