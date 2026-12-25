// Luz e materiais do pódio. Os reflexos do estúdio são contas no shader (sem mapa de ambiente), por isso saem baratos e não há nada a pré-filtrar.
import * as THREE from 'three';
import { por } from '../render/nivel.js';

export const PAINEL = { w: 12.4, h: 5.43, z: -2.7 };
export const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
export const SAIDA = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/** Uniforms partilhados por todos os materiais da cena. */
export const criaUniformes = () => ({ uT: { value: 0 }, uRuido: { value: null }, uPainel: { value: null }, uAtlas: { value: null }, uFoco: { value: [0, 0, 0] }, uEsp: { value: [0, 0, 0, 0] }, uCor1: { value: new THREE.Color(1, 0.1, 0.05) }, uCor2: { value: new THREE.Color(1, 0.8, 0.2) }, uClarao: { value: 0 } });

/** Cor do painel LED: máscara (branco, destaque, módulos) + cores do vencedor + faixas de luz a passar. */
export const GLSL_PAINEL = /* glsl */`
  uniform sampler2D uPainel; uniform vec3 uCor1, uCor2; uniform float uClarao;
  vec3 corPainel( vec2 q, float lod ) { // q = 0..1 no painel
    vec3 m = texture2D( uPainel, vec2( q.x, 0.125 + q.y * 0.875 ), lod ).rgb;
    float d = q.x * 2.4 + q.y * 0.55 - uT * 0.42, f = fract( d ), faixa = smoothstep( 0.66, 0.68, f ) * smoothstep( 0.90, 0.88, f ) + smoothstep( 0.93, 0.945, f ) * smoothstep( 0.985, 0.97, f );
    vec3 c = mix( vec3( 0.006, 0.009, 0.022 ), uCor1 * 0.10 + vec3( 0.004, 0.006, 0.014 ), smoothstep( 0.0, 1.0, abs( q.x - 0.5 ) * 1.5 + 0.35 - q.y * 0.35 ) );
    c += uCor1 * faixa * ( 0.05 + 0.10 * abs( q.x - 0.5 ) * 2.0 ); c *= 1.0 - 0.35 * m.b;
    return c * ( 1.0 + uClarao ) + vec3( 0.62, 0.64, 0.68 ) * m.r + ( uCor2 * 0.75 + 0.04 ) * m.g * ( 1.0 + 0.25 * sin( uT * 5.0 - q.x * 14.0 ) );
  }`;

const ESTUDIO = /* glsl */`
  uniform vec3 uLuz1, uLuz2;
  float sg( vec3 r, vec3 d, float l ) { return exp( ( dot( r, d ) - 1.0 ) * l ); }
  vec3 estudio( vec3 r, float k ) { // luz refletida: caixas de luz à frente, contraluz e brilho do painel atrás
    float q = 1.0 - k, l = 2.0 + 160.0 * q * q * q * q, a = mix( 0.30, 1.0, q * q );
    vec3 c = mix( vec3( 0.10, 0.10, 0.12 ), vec3( 0.34, 0.40, 0.55 ), smoothstep( - 0.6, 0.9, r.y ) ) + vec3( 0.42, 0.40, 0.38 ) * smoothstep( 0.05, 0.6, r.z ) * smoothstep( - 0.55, 0.1, r.y );
    c += vec3( 1.0, 0.95, 0.88 ) * a * ( 3.2 * sg( r, vec3( - 0.485, 0.566, 0.667 ), l * 0.35 ) + 2.6 * sg( r, vec3( 0.0, 0.94, 0.34 ), l * 0.4 ) );
    c += vec3( 0.75, 0.88, 1.0 ) * a * 1.7 * sg( r, vec3( 0.77, 0.22, 0.60 ), l * 0.5 );
    c += a * ( vec3( 0.6, 0.8, 1.0 ) * 3.0 * sg( r, vec3( - 0.66, 0.42, - 0.62 ), l * 0.5 ) + vec3( 1.0, 0.84, 0.62 ) * 3.0 * sg( r, vec3( 0.66, 0.42, - 0.62 ), l * 0.5 ) );
    return c + uLuz1 * 0.25 * smoothstep( 0.1, - 0.7, r.z ) * smoothstep( 0.75, 0.1, abs( r.y - 0.1 ) );
  }`;

/**
 * Material iluminado (standard + estúdio). tipo: 'ator' (com pele), 'podio' (degraus) ou 'chao'.
 * aMat por vértice: rugosidade, metal, grupo (piloto, ou altura do topo nos degraus), emissão.
 */
export function criaMaterial(tipo, U, { sombra = true } = {}) {
  const chao = tipo === 'chao', m = new THREE.MeshStandardMaterial({ color: chao ? 0x0b0d12 : 0xffffff, roughness: chao ? 0.34 : 1, metalness: chao ? 0 : 1, map: chao ? null : U.uAtlas.value }); m.name = 'podio-' + tipo;
  m.defines = { ...m.defines, ['TIPO_' + tipo.toUpperCase()]: 1 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uLuz1: U.uCor1, uLuz2: U.uCor2 });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vLoc, vMundo; varying vec4 vMat; varying vec2 vPil;
      #ifndef TIPO_CHAO
      attribute vec4 aMat;
      #endif
      uniform float uFoco[ 3 ]; uniform float uEsp[ 4 ];`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      vMundo = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      #ifdef TIPO_ATOR
        int g = int( aMat.z + 0.5 ); vPil = vec2( uFoco[ g ], uEsp[ g ] ); if ( skinIndex.x - 21.0 * float( g ) > 19.5 ) vPil *= vec2( 0.35, 0.5 ); vMat = aMat; vLoc = position + vec3( 0.37, 0.61, 0.23 ) * skinIndex.x;
      #elif defined( TIPO_PODIO )
        vPil = vec2( 0.0, uEsp[ 3 ] ); vMat = aMat; vLoc = position;
      #else
        vPil = vec2( 0.0, uEsp[ 3 ] ); vMat = vec4( 0.0 ); vLoc = position;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLoc, vMundo; varying vec4 vMat; varying vec2 vPil; uniform float uT; uniform sampler2D uRuido; ${chao ? GLSL_PAINEL + ' uniform sampler2D uAtlas;' : ''} ${ESTUDIO}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 nW = inverseTransformDirection( normal, viewMatrix ); float espuma = 0.0;
      #ifdef TIPO_ATOR
        roughnessFactor = vMat.x; metalnessFactor = vMat.y;
        if ( vMat.x > 0.6 ) { vec2 w = texture2D( uRuido, vec2( vLoc.x + vLoc.z, vLoc.y * 0.55 ) * 2.3 ).rg - 0.5; normal = normalize( normal + vec3( w.x, w.y * 1.4, 0.0 ) * 0.55 ); nW = inverseTransformDirection( normal, viewMatrix ); } // pregas do tecido
        if ( vPil.y > 0.01 ) {
          float n = texture2D( uRuido, vec2( vLoc.x * 1.3 + vLoc.z * 1.1, vLoc.y * 0.7 + uT * 0.10 ) ).r * 0.62 + texture2D( uRuido, vec2( vLoc.x * 3.1 - vLoc.z * 2.7, vLoc.y * 1.9 + uT * 0.22 ) ).g * 0.38;
          float lim = 0.92 - vPil.y * ( 0.36 + 0.16 * max( nW.y, 0.0 ) ); espuma = smoothstep( lim, lim + 0.045, n ); roughnessFactor *= 1.0 - 0.45 * vPil.y * ( 1.0 - metalnessFactor ); diffuseColor.rgb *= 1.0 - 0.18 * vPil.y * ( 1.0 - metalnessFactor );
        }
      #elif defined( TIPO_PODIO )
        roughnessFactor = vMat.x; metalnessFactor = vMat.y;
        if ( vPil.y > 0.01 ) {
          float a = vMundo.x + vMundo.z * 0.7, n = texture2D( uRuido, vec2( a * 0.85, 0.13 ) ).r, c0 = a * 7.0, fc = fract( c0 ) - 0.5, hc = texture2D( uRuido, vec2( floor( c0 ) * 0.137, 0.71 ) ).b, d = vMat.z - vMundo.y;
          float l = vPil.y * ( 0.035 + 0.10 * smoothstep( 0.35, 0.7, n ) + ( hc > 0.35 ? hc * hc * 0.50 * ( 0.4 + n ) : 0.0 ) * sqrt( max( 0.0, 1.0 - fc * fc * 7.5 ) ) ); espuma = nW.y > 0.5 ? smoothstep( 0.62 - 0.22 * vPil.y, 0.66 - 0.2 * vPil.y, texture2D( uRuido, vMundo.xz * 0.55 ).r + 0.10 * texture2D( uRuido, vMundo.xz * 2.1 ).a ) : smoothstep( l + 0.007, l - 0.007, d );
        }
      #else
        { float r = texture2D( uRuido, vMundo.xz * 0.7 ).g; normal = normalize( normal + ( viewMatrix * vec4( texture2D( uRuido, vMundo.xz * 0.9 ).r - 0.5, 0.0, texture2D( uRuido, vMundo.zx * 0.9 + 0.4 ).r - 0.5, 0.0 ) ).xyz * 0.030 ); nW = inverseTransformDirection( normal, viewMatrix ); roughnessFactor = 0.26 + 0.2 * r;
          espuma = vPil.y > 0.01 ? smoothstep( 0.66 - 0.16 * vPil.y, 0.72 - 0.16 * vPil.y, texture2D( uRuido, vMundo.xz * 0.38 ).r ) * smoothstep( 3.6, 1.6, vMundo.z ) * smoothstep( 3.8, 2.2, abs( vMundo.x ) ) : 0.0; }
        if ( vMundo.y < - 0.5 ) { roughnessFactor += 0.18; diffuseColor.rgb = vec3( 0.022, 0.024, 0.028 ) * ( 0.75 + 0.5 * texture2D( uRuido, vMundo.xz * 3.1 ).b ); float x = abs( vMundo.x ); x = min( x, abs( x - 3.3 ) ); float dl = abs( max( x - 1.24, abs( vMundo.z - 5.0 ) - 2.95 ) ), al = fwidth( dl ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.62 ), smoothstep( 0.05 + al, 0.05 - al, dl ) * step( vMundo.z, 8.1 ) ); }
      #endif
      if ( espuma > 0.0 ) { float b = texture2D( uRuido, vLoc.xy * 4.0 + vLoc.zz * 3.0 ).a; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.90, 0.82 ) * ( 0.82 + 0.18 * b ), espuma ); roughnessFactor = mix( roughnessFactor, 0.42, espuma ); metalnessFactor *= 1.0 - espuma; }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        vec3 vW = inverseTransformDirection( geometryViewDir, viewMatrix ), rW = reflect( - vW, nW );
        vec3 amb = mix( vec3( 0.10, 0.09, 0.10 ), vec3( 0.20, 0.25, 0.36 ), nW.y * 0.5 + 0.5 ) + vec3( 0.34, 0.33, 0.32 ) * max( nW.z * 0.8 + 0.2, 0.0 ) + uLuz1 * 0.16 * max( - nW.z, 0.0 );
        reflectedLight.indirectDiffuse += amb * material.diffuseColor;
        #ifndef TIPO_CHAO
          #ifdef TIPO_ATOR
            reflectedLight.directSpecular *= 1.0 - 0.8 * smoothstep( 0.90, 0.995, nW.y ) * smoothstep( 0.0, - 0.1, vMundo.y ); // as contraluzes não têm sombra: não brilham no que está rente ao chão
          #endif
          vec3 F = EnvironmentBRDF( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness );
          reflectedLight.indirectSpecular += estudio( rW, material.roughness ) * F;
          float orla = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 ); reflectedLight.directDiffuse += vPil.x * ( material.diffuseColor + material.specularColor * 0.5 ) * vec3( 1.0, 0.95, 0.82 ) * ( 0.35 + 0.55 * max( nW.y * 0.6 + nW.z * 0.6, 0.0 ) ) + vPil.x * orla * vec3( 1.0, 0.86, 0.5 ) * 0.5;
          totalEmissiveRadiance += diffuseColor.rgb * vMat.w;
        #else
          reflectedLight.directSpecular *= vMundo.y < - 0.5 ? 0.10 : 0.25; vec3 c = vec3( 0.0 ); float t = - 1.0; // o chão molhado reflete os degraus e o painel (raio contra planos)
          if ( rW.z < - 0.001 ) {
            t = ( ${PAINEL.z.toFixed(2)} - vMundo.z ) / rW.z; vec3 h = vMundo + rW * t; vec2 q = vec2( h.x / ${PAINEL.w.toFixed(2)} + 0.5, h.y / ${PAINEL.h.toFixed(2)} ); if ( abs( q.x - 0.5 ) < 0.5 && q.y < 1.0 ) c = corPainel( q, 2.5 + min( t * 0.25, 2.0 ) );
            if ( vMundo.z > 0.76 ) { t = ( 0.76 - vMundo.z ) / rW.z; h = vMundo + rW * t; for ( int i = 0; i < 3; i ++ ) { vec4 z = i == 0 ? vec4( 0.0, 1.12, 0.0, 0.0 ) : i == 1 ? vec4( - 1.66, 0.8, 1.0, 0.0 ) : vec4( 1.66, 0.56, 2.0, 0.0 ); vec2 k = vec2( ( h.x - z.x ) / 1.62 + 0.5, h.y / z.y ); if ( abs( k.x - 0.5 ) < 0.5 && k.y < 1.0 ) c = texture2D( uAtlas, vec2( ( 4.0 + z.z * 682.0 + k.x * 676.0 ) / 2048.0, 1.0 - ( 516.0 + ( 1.0 - k.y ) * 676.0 * z.y / 1.62 ) / 1024.0 ), 1.5 ).rgb * 0.55; } }
          }
          c += estudio( rW, 0.35 ) * 0.10; float nv = saturate( dot( geometryNormal, geometryViewDir ) ); reflectedLight.indirectSpecular += c * mix( 0.20, 0.85, pow( 1.0 - nv, 2.5 ) ) * ( 1.0 - espuma ) * ( vMundo.y < - 0.5 ? 0.6 : 1.0 );
        #endif
      }`);
  };
  m.customProgramCacheKey = () => 'podio-' + tipo + sombra; return m;
}

/** Luzes da cena: um foco principal com sombra e duas contraluzes. */
export function criaLuzes(cena, quality) {
  const chave = new THREE.SpotLight('#fff1dd', 340, 0, 0.50, 0.5, 2); chave.position.set(-5.2, 9.4, 11); chave.target.position.set(0, 0.5, 1.9); chave.castShadow = true; const T = por({ alta: 1024, media: 1024, baixa: 768, movel: 512 }, quality); chave.shadow.mapSize.set(T, T); chave.shadow.camera.near = 6; chave.shadow.camera.far = 24; chave.shadow.bias = -0.0006; chave.shadow.normalBias = 0.02; chave.shadow.radius = 2.2;
  const fria = new THREE.DirectionalLight('#8fc4ff', 2.6); fria.position.set(-6, 5, -6); const quente = new THREE.DirectionalLight('#ffc888', 2.4); quente.position.set(6, 4.4, -5.5); cena.add(chave, chave.target, fria, fria.target, quente, quente.target); return { chave, fria, quente };
}
