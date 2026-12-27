// Pipeline de imagem do jogo. Importar ANTES de criar materiais (csm.js altera os ShaderChunk da three).
//   const p = new RenderPipeline(canvas, { quality: 'auto' }); p.setLighting(resolveLighting('tarde')); p.attach(scene);
//   p.resize(w, h, dpr); p.render(scene, [{ camera, rect: { x, y, w, h }, speed, onBefore, scene, focus, dof }], dt, time);
// Por vista: cena em HDR com MSAA -> resolve -> AO (meia resolução) -> ar e neblina -> bloom -> motion blur + lente + LUT -> ampliação e nitidez.
// Extras: p.efeitos (liga/desliga), p.setCars([root]) (velocidade própria no motion blur; sem isto deteta-os), await p.prewarm(scene, camera[, { depressa }]), p.medir = true (custo por passe em p.custos()).
// Para os shaders dos outros módulos (materiais standard/physical na cena do circuito); nomes estáveis:
//   float sombraSol()                   sombra do sol 0..1, já com as cascatas (fragment shader, depois de shadowmap_pars_fragment; testar receiveShadow antes)
//   vec3 getIBLIrradiance(normal)       luz do céu difusa por harmónicos: sem leituras de textura. normal em espaço de vista
//   vec3 getIBLRadiance(v, n, rugos.)   reflexo do céu: sem leituras acima de 0,74 de rugosidade; 2 leituras abaixo
//   LUZ_SH                              definido quando os harmónicos estão ativos; uniform vec3 lightProbe[9] (ver ambiente.js)
//   vSolCoord[3], directionalShadowMap[3] (sampler2DShadow), directionalLightShadows[i].{shadowBias,shadowMapSize,shadowIntensity}
//   Quem troca RE_Direct por outra função recebe sempre a sombra; com a da three, de costas para o sol não há sombra nem BRDF.
import * as THREE from 'three';
import { SolCascata } from './csm.js';
import { Ambiente } from './ambiente.js';
import { Programa, Alvo, Cronometro, textura, formatoCor, amostras } from './gl.js';
import { criaLUT, texturaLUT, GRADES, LUT } from './grade.js';
import { Escala, EscalaMovel, Ritmo, Calor } from './scaler.js';
import { APARELHO } from '../core/aparelho.js';
import { NEBLINA, atualizaAr, preparaAr } from './ar.js';
import { poupado, trataPerda } from './perda.js';
import { Recorte } from './recorte.js';
import * as S from './shaders.js';
export { ReflectionProbe } from './probe.js';

// bloom: divisor de cada nível da cadeia; pesos: quanto do nível mais largo entra em cada mistura (mesmo véu com 5 passes em vez de 9)
const VEU = [4, 8, 32], VEU_P = [0.36, 0.48];
const NIVEIS = {
  alta: { msaa: 4, sombras: [2048, 1536, 2048], suave: true, ao: 3, blur: 12, bloom: [2, 4, 8, 16, 32, 64], pesos: [0.6, 0.6, 0.6, 0.6, 0.6], escala: [0.5, 1], dpr: 1.5 },
  media: { msaa: 4, sombras: [1536, 1536, 1536], ao: 2, blur: 8, bloom: VEU, pesos: VEU_P, escala: [0.47, 0.9], dpr: 1 },
  baixa: { msaa: 2, sombras: [1536, 1024, 1024], ao: 0, blur: 6, bloom: VEU, pesos: VEU_P, escala: [0.42, 0.8], dpr: 1 },
  // Telemóveis: uma cascata de sombra, o ar feito nos materiais (ar.js) e só dois passes grandes: a cena com MSAA e o ecrã. `mp` = máximo de megapíxeis do canvas.
  movel: { movel: true, msaa: 4, sombras: [1024], ao: 0, blur: 0, bloom: [4, 16], pesos: [0.45], escala: [0.5, 1], dpr: 2, mp: 1.15 },
};
const FRACO = APARELHO.movel && (navigator.deviceMemory || 8) <= 3, POUPA = APARELHO.movel && poupado(); // pouca memória, ou a gráfica já se foi abaixo uma vez
NIVEIS.bonito = { ...NIVEIS.movel, sombras: [1536], escala: [0.6, 1], mp: 1.9 }; // escolha 'Bonitos' num telemóvel: o mesmo caminho, com mais píxeis (o mundo é sempre o 'movel', por causa da memória)
if (FRACO || POUPA) Object.assign(NIVEIS.movel, { msaa: 2, mp: 0.8, sombras: [768] });
// Modo quente (só em automático): com a gráfica travada pelo calor, menos píxeis e menos leituras. Só muda números: não compila nem pede memória.
const QUENTE = { alta: { escala: [0.48, 0.75], blur: 6 }, media: { escala: [0.42, 0.66], blur: 4 }, baixa: { escala: [0.42, 0.6], blur: 3 } };
const TETO = 10.5, TETO_AUTO = 9, TETO_QUENTE = 7; // ms de gráfica por quadro
const DESCIDA = { alta: 'media', media: 'baixa' }, SUBIDA = { baixa: 'media', media: 'alta' };
let chave = 'apex17-nv-1';
function le(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }
const guarda = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* sem armazenamento */ } };
const lembra = (n) => { if (n) { guarda(chave, n); return ''; } const v = le(chave); return NIVEIS[v] ? v : ''; };
const LOTE = 28, nada = () => {}; // camada usada só durante o prewarm
const DIVISORIA = new THREE.Color(0x050608), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _box = new THREE.Box3(), _box2 = new THREE.Box3();

export class RenderPipeline {
  constructor(canvas, { quality = 'auto', reversedDepth = true, hdr = 'r11f' } = {}) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', reversedDepthBuffer: reversedDepth });
    r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; r.setPixelRatio(1); this.canvas = r.domElement;
    const gl = this.gl = r.getContext(); this.st = r.state; gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend'); gl.getExtension('OES_texture_float_linear');
    this.invertido = r.state.buffers.depth.getReversed();
    this.zInv = this.invertido; // Z invertido só na cena do circuito; as outras (showroom) usam o Z normal
    if (this.invertido) { // a r180 não inverte o polygonOffset nem a ordem de desenho quando o Z é invertido
      const po = gl.polygonOffset.bind(gl); let pf = 0, pu = 0; gl.polygonOffset = (f, u) => { pf = f; pu = u; const k = this.zInv ? -1 : 1; po(f * k, u * k); };
      this.reenviaOffset = () => gl.polygonOffset(pf, pu); const ordem = (a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder;
      r.setOpaqueSort((a, b) => ordem(a, b) || a.material.id - b.material.id || (this.zInv ? b.z - a.z : a.z - b.z) || a.id - b.id); r.setTransparentSort((a, b) => ordem(a, b) || (this.zInv ? a.z - b.z : b.z - a.z) || a.id - b.id);
    }
    this.fmtCor = APARELHO.movel ? formatoCor(gl) : hdr === 'r11f' ? gl.R11F_G11F_B10F : gl.RGBA16F; this.vao = gl.createVertexArray(); this.crono = new Cronometro(gl);
    this.efeitos = { sombras: 1, ao: 1, neblina: 1, bloom: 1, blur: 1, lente: 1, nitidez: 1, grao: 1, vinheta: 1, velocidade: 1 };
    this.stats = { scale: 1, frameMs: 16.7, gpuMs: 0, quente: false, draws: 0, tris: 0, sombraDraws: 0, sombraTris: 0, quality: '' };
    this.escala = APARELHO.movel ? new EscalaMovel() : new Escala(this.crono.existe); this.ritmo = APARELHO.movel ? new Ritmo(this.escala) : null; this.gpuFrame = 0; this.crono.aoLer = (nome, ms) => { if (nome === 'vista0') { if (this.gpuFrame) this.escala.mede(this.gpuFrame); this.gpuFrame = ms; } else if (nome.startsWith('vista')) this.gpuFrame += ms; };
    this.calor = new Calor(!!le('apex17-quente')); this.quente = false; this.forcaAO = 1; this.recorte = new Recorte(); this.guardados = []; this.aos = {}; this.p = {};
    this.medir = false; this.quadro = 0; this.vistas = []; this.carros = []; this.carrosManuais = false; this.uHor = new Float32Array(15); this.ceuLido = null; this.lighting = null; this.grade = GRADES.neutro; this.lut = null; this.lutDe = null;
    this.W = 0; this.H = 0; this.w = 2; this.h = 2; this.alvos = null; this.qualidade = quality; this.nivel = '';
    this.sol = new SolCascata(r, { tamanhos: NIVEIS[quality]?.sombras || NIVEIS.alta.sombras });
    this.ambiente = new Ambiente(r); this.sol.grupo.add(this.ambiente.sonda);
    this.setQuality(quality); this.#lut(GRADES.neutro);
    canvas?.addEventListener?.('webglcontextlost', (e) => { e.preventDefault(); if (APARELHO.movel && !this.perdido) trataPerda(); this.perdido = true; }); canvas?.addEventListener?.('webglcontextrestored', () => { if (!APARELHO.movel) location.reload(); });
  }

  // ---------- configuração ----------
  setQuality(q, vistas = 1) {
    const mudou = chave !== (chave = 'apex17-nv-' + vistas); // um nível por número de jogadores: duas vistas custam mais
    if (APARELHO.movel) { this.qualidade = q; this.#nivel(q === 'auto' || q === 'movel' || !NIVEIS[q] ? 'movel' : 'bonito'); this.#calor(false); return; }
    if (NIVEIS[q]) { this.qualidade = q; this.#nivel(q); this.#calor(false); return; }
    // automático: começa no nível que este computador aguentou da última vez. Só sobe se a última corrida andou sempre fresca: 60 fps certos valem mais do que nitidez
    const e = this.escala, folga = !mudou && this.qualidade === 'auto' && this.nivel && !this.desceu && !this.calor.quente && this.calor.t > 60 && this.calor.lento < 3 && this.calor.pior < 4 && e.valor >= e.max - 0.01; this.qualidade = 'auto';
    const n = folga && SUBIDA[this.nivel] ? SUBIDA[this.nivel] : lembra() || (vistas > 1 ? 'baixa' : 'media'); if (folga) lembra(n); this.calor.corrida(); this.#nivel(n); this.#calor(this.calor.quente);
  }
  /** emCorrida: descer sem soluço. Não compila nada nem troca os mapas de sombra; esses ficam para a próxima vez que se escolher o nível. */
  #nivel(n, emCorrida = false) {
    if (n === this.nivel && (emCorrida || !this.porTrocar)) return; this.nivel = n; const c = this.cfg = NIVEIS[n]; this.stats.quality = n; this.porTrocar = emCorrida; if (!emCorrida) { this.sol.setTamanhos(c.sombras); this.forcaAO = 1; } this.sol.suave = !!c.suave; if (c.movel) preparaAr(); this.#limites(); this.#programas();
    if (this.lw && !emCorrida) this.resize(this.lw, this.lh, this.ldpr);
  }
  #calor(on) { this.quente = this.stats.quente = on; this.sol.poupa = on ? 1.35 : 1; this.#limites(); }
  #limites() { const q = this.quente && QUENTE[this.nivel]; this.escala.limites(...(q || this.cfg).escala, q ? TETO_QUENTE : this.qualidade === 'auto' ? TETO_AUTO : TETO); }
  /** Só compila o que falta: mudar de nível não deita fora os programas iguais, e sem oclusão ambiente os três passes dela nem existem. */
  #programas() {
    const { gl, cfg, p } = this, P = (nome, fs, vs, passos = 1) => new Programa(gl, nome, fs, { vs, defs: `#define PASSOS ${passos}\n#define NLUT ${LUT.N}.\n#define LO ${LUT.LO.toFixed(2)}\n#define HI ${LUT.HI.toFixed(2)}\n` });
    if (cfg.movel) { p.desce ||= P('desce', S.DESCE); p.sobe ||= P('sobe', S.SOBE); p.movel ||= P('movel', S.MOVEL); return; }
    p.caixa ||= P('caixa', S.CAIXA, S.CAIXA_VS); p.ar ||= P('ar', S.ATMOSFERA, S.ATMOSFERA_VS); p.desce ||= P('desce', S.DESCE); p.sobe ||= P('sobe', S.SOBE); p.revela ||= P('revela', S.REVELA, S.REVELA_VS); p.ecra ||= P('ecra', S.ECRA);
    if (!cfg.ao) return; p.meia ||= P('meia', S.MEIA); p.aoBlur ||= P('aoBlur', S.AO_BLUR); const abaixo = NIVEIS[DESCIDA[this.nivel]]; // o AO do nível de baixo fica já compilado, para se poder descer a meio
    for (const n of [cfg.ao, abaixo?.ao]) if (n) this.aos[n] ||= P('ao', S.AO, undefined, n); p.ao = this.aos[cfg.ao];
  }
  setLighting(l) {
    this.lighting = l; this.sol.setDirecao(l.sunDir); this.sol.setCor(l.sunColor, l.sunIntensity); this.ceuLido = null; this.grade = GRADES[l.preset] || GRADES.tarde; this.#lut(this.grade);
  }
  #lut(g) { if (this.lutDe === g) return; this.lutDe = g; this.lut = texturaLUT(this.gl, this.st, criaLUT(g), this.lut); }
  attach(scene) { this.sol.grupo.removeFromParent(); scene.add(this.sol.grupo); this.cena = scene; if (this.cfg.movel) scene.fog = NEBLINA; else if (scene.fog) scene.fog = null; this.sol.elenco.espera = 0; this.sol.invalidar(); this.recorte.repoe(); this.recorte.cena = null; this.recorte.itens.length = 0; this.ceuLido = null; for (const v of this.vistas) v.nova = true; if (!this.carrosManuais) this.carros.length = 0; }
  /** Raízes dos carros (Object3D em pose de mundo). Opcional: sem isto os objetos móveis são detetados sozinhos. */
  setCars(raizes) { this.carrosManuais = !!raizes; this.carros = (raizes || []).map((o) => this.#carro(o)); }
  resize(w, h, dpr = 1) {
    this.lw = w; this.lh = h; this.ldpr = dpr; const d = Math.min(dpr, this.cfg.dpr, this.cfg.mp ? Math.sqrt(this.cfg.mp * 1e6 / Math.max(1, w * h)) : 9), W = Math.max(2, Math.round(w * d)), H = Math.max(2, Math.round(h * d));
    if (W !== this.canvas.width || H !== this.canvas.height) { this.renderer.setSize(W, H, false); this.#apagaAlvos(); }
    if (this.canvas.style) { this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px'; } this.escala.reinicia();
  }

  // ---------- alvos ----------
  #apaga(a) { const { gl } = this; for (const k of ['cor', 'vel', 'z', 'ao', 'ao2', 'cena', 'ldr']) a[k]?.apaga(); for (const b of [...a.desce, ...a.sobe]) b.apaga(); gl.deleteTexture(a.prof); gl.deleteFramebuffer(a.ms); gl.deleteRenderbuffer(a.rc); gl.deleteRenderbuffer(a.rd); }
  #apagaAlvos() { for (const a of this.guardados) this.#apaga(a); this.guardados.length = 0; this.alvos = null; }
  /** Alvos para vistas até W x H. Guarda os dois últimos tamanhos: passar de ecrã inteiro a dividido não volta a pedir memória. */
  #usaAlvos(W, H) {
    const G = this.guardados, c = this.cfg; if (c.movel) this.#apagaAlvos(); /* nunca dois ao mesmo tempo */ let k = G.findIndex((x) => x.W === W && x.H === H), a = G[k]; if (a && a.bloom !== c.bloom) { this.#apaga(a); a = null; } if (k >= 0) G.splice(k, 1); a ||= this.#criaAlvos(W, H);
    this.#msaa(a); if (c.ao && !a.ao) { a.ao = new Alvo(this.gl, this.st, a.z.w, a.z.h, this.gl.RG16F, this.gl.NEAREST); a.ao2 = new Alvo(this.gl, this.st, a.z.w, a.z.h, this.gl.RG16F, this.gl.NEAREST); }
    a.cfg = c; G.unshift(a); while (G.length > (c.movel ? 1 : 2)) this.#apaga(G.pop()); this.alvos = a; this.falso = a.falso; this.st.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  }
  #msaa(a) { // só isto depende do número de amostras
    const { gl, st } = this, n = this.cfg.movel ? amostras(gl, this.fmtCor, this.cfg.msaa) : Math.min(this.cfg.msaa, gl.getParameter(gl.MAX_SAMPLES)); if (a.ms && a.n === n) return; if (a.ms) { gl.deleteFramebuffer(a.ms); gl.deleteRenderbuffer(a.rc); gl.deleteRenderbuffer(a.rd); } a.n = n;
    a.ms = gl.createFramebuffer(); a.rc = gl.createRenderbuffer(); a.rd = gl.createRenderbuffer(); st.bindFramebuffer(gl.FRAMEBUFFER, a.ms);
    gl.bindRenderbuffer(gl.RENDERBUFFER, a.rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, this.fmtCor, a.W, a.H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, a.rc);
    gl.bindRenderbuffer(gl.RENDERBUFFER, a.rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, this.cfg.movel && !this.invertido ? gl.DEPTH_COMPONENT24 : gl.DEPTH_COMPONENT32F, a.W, a.H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, a.rd); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s !== gl.FRAMEBUFFER_COMPLETE) console.error('[render] framebuffer MSAA incompleto', s.toString(16)); this.renderer.setRenderTargetFramebuffer(a.falso, a.ms);
  }
  #criaAlvos(W, H) {
    const { gl, st, cfg } = this, a = { W, H, desce: [], sobe: [], bloom: cfg.bloom, n: 0, falso: new THREE.WebGLRenderTarget(W, H, { depthBuffer: true }) }; // falso: a three desenha a cena no nosso framebuffer com MSAA
    if (cfg.movel) { a.cor = new Alvo(gl, st, W, H, this.fmtCor); cfg.bloom.forEach((d, i) => { const w = Math.max(2, Math.ceil(W / d)), h = Math.max(2, Math.ceil(H / d)); a.desce.push(new Alvo(gl, st, w, h, this.fmtCor)); if (i < cfg.bloom.length - 1) a.sobe.push(new Alvo(gl, st, w, h, this.fmtCor)); }); return a; }
    a.cor = new Alvo(gl, st, W, H, this.fmtCor, gl.NEAREST); a.prof = textura(gl, st, W, H, gl.DEPTH_COMPONENT32F, gl.NEAREST); st.bindFramebuffer(gl.FRAMEBUFFER, a.cor.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, a.prof, 0);
    a.z = new Alvo(gl, st, (W + 1) >> 1, (H + 1) >> 1, gl.R32F, gl.NEAREST); a.vel = new Alvo(gl, st, W, H, gl.RG16F, gl.NEAREST); a.cena = new Alvo(gl, st, W, H, gl.RGBA16F); a.ldr = new Alvo(gl, st, W, H, gl.RGB10_A2);
    cfg.bloom.forEach((d, i) => { const w = Math.max(2, Math.ceil(W / d)), h = Math.max(2, Math.ceil(H / d)); a.desce.push(new Alvo(gl, st, w, h, gl.R11F_G11F_B10F)); if (i < cfg.bloom.length - 1) a.sobe.push(new Alvo(gl, st, w, h, gl.R11F_G11F_B10F)); }); return a;
  }

  // ---------- carros com velocidade própria ----------
  #carro(obj) { // caixa local, medida uma vez
    obj.updateWorldMatrix(true, true); _m.copy(obj.matrixWorld).invert(); _box.makeEmpty();
    obj.traverse((o) => { if (!o.isMesh || !o.geometry || o.isInstancedMesh || o.name === 'contacto' || o.name === 'sombra') return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); _box2.copy(o.geometry.boundingBox).applyMatrix4(_m2.multiplyMatrices(_m, o.matrixWorld)); _box.union(_box2); });
    if (obj.userData.carSpace) { _box.min.y = 0.05; _box.min.x = Math.max(_box.min.x, -1.04); _box.max.x = Math.min(_box.max.x, 1.04); } // o asfalto por baixo do carro fica de fora: senão aparece um retângulo nítido no chão desfocado
    const c = _box.getCenter(new THREE.Vector3()), h = _box.getSize(new THREE.Vector3()).multiplyScalar(0.5); return { obj, c, h, y0: c.y - h.y, ant: obj.matrixWorld.clone(), atual: obj.matrixWorld.clone(), raio: h.length() };
  }
  #detetaCarros() {
    const lista = this.sol.elenco.moveis; if (this.nVistos === lista.length && this.cenaVista === this.sol.elenco.cena) return; this.nVistos = lista.length; this.cenaVista = this.sol.elenco.cena;
    for (const o of lista) { // raiz = antepassado mais alto que ainda tem pose própria
      let r = o; while (r.parent && r.parent !== this.cena && !this.#neutra(r.parent.matrixWorld)) r = r.parent; if (this.carros.some((c) => c.obj === r)) continue;
      const c = this.#carro(r); if (c.h.z > 0.8 && c.h.z < 6 && c.h.x < 4 && c.h.y < 3) this.carros.push(c);
    }
  }
  #neutra(m) { const e = m.elements; return e[12] === 0 && e[13] === 0 && e[14] === 0 && Math.abs(e[0] - 1) < 1e-6 && Math.abs(e[10] - 1) < 1e-6; }

  // ---------- cor do ar no horizonte, medida no próprio céu ----------
  #horizonte(scene) {
    const bg = scene.background; if (this.ceuLido === bg && this.ceuLido !== undefined) return; this.ceuLido = bg; const l = this.lighting, o = this.uHor; o.fill(0); if (!l) return;
    l.hazeColor.toArray(o, 0); const im = bg?.isTexture && bg.mapping === THREE.EquirectangularReflectionMapping && bg.image?.data ? bg.image : null; if (!im) return;
    const meio = im.data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat : (x) => x, W = im.width, H = im.height, ch = im.data.length / (W * H), k = (scene.backgroundIntensity ?? 1), A = 48, soma = new Float64Array(15), rot = scene.backgroundRotation?.y || 0;
    for (let i = 0; i < A; i++) { // equiretangular da three: u = atan2(z, x)/2π + 0,5; v = asin(y)/π + 0,5 (dados com a linha 0 em cima ou em baixo conforme flipY)
      const az = (i / A) * Math.PI * 2, nat = az + rot, u = ((nat / (2 * Math.PI) + 0.5) % 1 + 1) % 1; let c0 = 0, c1 = 0, c2 = 0, n = 0;
      for (let e = 1; e <= 5; e++) for (let q = -3; q <= 3; q++) { const vv = 0.5 + (e * 1.1) / 180, x = Math.floor((((u + q * 0.006) % 1 + 1) % 1) * W), y = Math.min(H - 1, Math.floor((bg.flipY ? 1 - vv : vv) * H)), p = (y * W + x) * ch; c0 += Math.min(6, meio(im.data[p])); c1 += Math.min(6, meio(im.data[p + 1])); c2 += Math.min(6, meio(im.data[p + 2])); n++; }
      const b = [1 / A, 2 * Math.cos(az) / A, 2 * Math.sin(az) / A, 2 * Math.cos(2 * az) / A, 2 * Math.sin(2 * az) / A]; for (let j = 0; j < 5; j++) { soma[j * 3] += c0 / n * k * b[j]; soma[j * 3 + 1] += c1 / n * k * b[j]; soma[j * 3 + 2] += c2 / n * k * b[j]; }
    }
    for (let j = 0; j < 15; j++) o[j] = soma[j];
  }

  // ---------- frame ----------
  render(scene, views, dt = 1 / 60, time = 0) {
    if (this.perdido) return; if (this.ritmo) { const v = views[0]?.scene || scene; if (v !== this.aVista) { this.aVista = v; this.escala.comeca(); } } // cada cena tem o seu custo
    if (!this.ritmo && this.qualidade === 'auto' && scene === this.cena && dt > 0) {
      if (this.calor.passo(dt, this.escala.gpu, this.escala.taxa)) { this.#calor(this.calor.quente); guarda('apex17-quente', this.quente ? '1' : ''); }
      if (this.escala.aperto > 3 && DESCIDA[this.nivel]) { this.desceu = true; lembra(DESCIDA[this.nivel]); this.#nivel(DESCIDA[this.nivel], true); } // nem na escala mínima chega
    }
    const { renderer: r, st, gl, crono } = this, info = r.info, cw = this.canvas.width, chh = this.canvas.height; this.quadro++;
    crono.recolhe(); this.stats.frameMs += (dt * 1000 - this.stats.frameMs) * 0.08; const esc = this.escala.passo(dt); this.stats.scale = esc; this.stats.gpuMs = this.escala.gpu;
    info.reset(); this.sol.stats.draws = this.sol.stats.tris = 0; this.sol.ligado = !!this.efeitos.sombras; this.dt = dt;
    let mw = 2, mh = 2; const n = views.length;
    for (let i = 0; i < n; i++) { const q = views[i].rect; mw = Math.max(mw, Math.ceil(q.w * cw)); mh = Math.max(mh, Math.ceil(q.h * chh)); }
    if (!this.alvos || this.alvos.W !== mw || this.alvos.H !== mh || this.alvos.cfg !== this.cfg) this.#usaAlvos(mw, mh);
    const alvoAO = this.cfg.ao && !this.quente ? 1 : 0; if (this.forcaAO !== alvoAO) this.forcaAO = Math.max(0, Math.min(1, this.forcaAO + (alvoAO ? dt : -dt))); // aparece e desaparece num segundo
    for (let i = 0; i < this.carros.length; i++) { const c = this.carros[i]; c.ant.copy(c.atual); c.obj.updateWorldMatrix(true, false); c.atual.copy(c.obj.matrixWorld); if (_v.setFromMatrixPosition(c.ant).distanceToSquared(_v2.setFromMatrixPosition(c.atual)) > 144) c.ant.copy(c.atual); }
    for (let i = 0; i < n; i++) {
      const q = views[i].rect; // retângulo em píxeis, com 1 px de folga nas arestas interiores (a linha divisória é o fundo)
      let x0 = Math.round(q.x * cw), x1 = Math.round((q.x + q.w) * cw), y0 = Math.round(q.y * chh), y1 = Math.round((q.y + q.h) * chh); if (x0 > 0) x0++; if (x1 < cw) x1--; if (y0 > 0) y0++; if (y1 < chh) y1--;
      if (!this.medir && !this.cfg.movel) crono.inicio(i ? 'vista1' : 'vista0'); this.#vista(views[i].scene || scene, views[i], i, x0, chh - y1, Math.max(2, x1 - x0), Math.max(2, y1 - y0), esc, n > 1); if (!this.medir) crono.fim();
    }
    if (n > 1) this.#linhas(views, cw, chh);
    this.stats.draws = info.render.calls; this.stats.tris = info.render.triangles; this.stats.sombraDraws = this.sol.stats.draws; this.stats.sombraTris = this.sol.stats.tris;
  }
  #linhas(views, cw, chh) {
    const { gl, st } = this; st.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.SCISSOR_TEST); gl.clearColor(DIVISORIA.r, DIVISORIA.g, DIVISORIA.b, 1);
    for (let i = 0; i < views.length; i++) { const q = views[i].rect; if (q.x > 0) { const x = Math.round(q.x * cw); gl.scissor(x - 1, 0, 2, chh); gl.clear(gl.COLOR_BUFFER_BIT); } if (q.y > 0) { const y = Math.round(q.y * chh); gl.scissor(0, chh - y - 1, cw, 2); gl.clear(gl.COLOR_BUFFER_BIT); } }
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); st.buffers.color.reset(); st.scissor(_tudo.set(0, 0, cw, chh)); st.scissor(_tudo.set(0, 0, cw + 1, chh));
  }
  #passe(nome, prog, alvo, w, h) { // prepara programa, destino e viewport de um passe de ecrã inteiro
    if (this.medir) this.crono.inicio(nome); const { gl, st } = this; st.bindFramebuffer(gl.FRAMEBUFFER, alvo ? alvo.fbo : null); st.viewport(_vp.set(0, 0, w, h)); return prog.usa(st);
  }
  #tri() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); if (this.medir) this.crono.fim(); }

  #vista(scene, view, i, x, y, w, h, esc, dupla) {
    const { renderer: r, gl, st, cfg, p, efeitos: ef } = this, a = this.alvos, cam = view.camera, comSol = scene === this.cena && !!this.lighting, V = (this.vistas[i] ||= { vp: new THREE.Matrix4(), pos: new THREE.Vector3(), quat: new THREE.Quaternion(), nova: true, cam: null, cena: null });
    const asp = w / h; if (Math.abs(cam.aspect - asp) > 1e-3) { cam.aspect = asp; cam.updateProjectionMatrix(); }
    const inv = this.invertido && scene === this.cena; this.#sentido(inv); if (cam.reversedDepth !== inv) { cam._reversedDepth = inv; cam.updateProjectionMatrix(); }
    if (cam.parent === null) cam.updateMatrixWorld(); view.onBefore?.(cam); scene.userData.antes?.(r, cam); // o que precise de outro alvo desenha-se antes: trocar de alvo a meio da cena obriga a gráfica a guardar e a repor tudo
    // resolução interna (par, para a meia resolução coincidir)
    const iw = Math.max(2, Math.round(w * esc / 2) * 2) > a.W ? w : Math.max(2, Math.round(w * esc / 2) * 2), ih = Math.max(2, Math.round(h * esc / 2) * 2) > a.H ? h : Math.max(2, Math.round(h * esc / 2) * 2), mw = (iw + 1) >> 1, mh = (ih + 1) >> 1;
    // 1. cena
    if (cfg.movel) { if (comSol) { this.#horizonte(scene); atualizaAr(this.lighting, this.uHor, cam.matrixWorld.elements[13], ef.neblina > 0 ? 1 : 0); if (scene.fog !== NEBLINA) scene.fog = NEBLINA; } } else if (scene.fog && comSol) scene.fog = null; if (comSol) { this.#horizonte(scene); this.ambiente.atualiza(scene, this.vao); } this.sol.vista = Math.min(i, 1); this.sol.foco = view.focus || view.dof?.focus || 0;
    this.falso.viewport.set(0, 0, iw, ih); this.falso.scissor.set(0, 0, iw, ih); r.setRenderTarget(this.falso); this.sol.crono = this.medir ? this.crono : null;
    // matrizes do mundo uma vez por quadro (entre vistas só muda o que se vê) e recorte justo do que é imóvel
    const auto = scene.matrixWorldAutoUpdate, nossa = scene === this.cena; if (auto && !(nossa && i > 0 && this.matrizes === this.quadro)) scene.updateMatrixWorld(); if (nossa) { this.matrizes = this.quadro; this.recorte.vista(scene, cam); }
    scene.matrixWorldAutoUpdate = false; try { r.render(scene, cam); } finally { scene.matrixWorldAutoUpdate = auto; this.recorte.repoe(); } if (this.medir) this.crono.fim();
    if (comSol && !cfg.movel && !this.carrosManuais && i === 0 && this.quadro % 20 === 1) this.#detetaCarros();
    if (cfg.movel) return this.#fimMovel(x, y, w, h, iw, ih, comSol, esc);
    // 2. resolve do MSAA só na zona usada
    if (this.medir) this.crono.inicio('resolve'); st.bindFramebuffer(gl.READ_FRAMEBUFFER, a.ms); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, a.cor.fbo); st.setScissorTest(false);
    gl.blitFramebuffer(0, 0, iw, ih, 0, 0, iw, ih, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, _anexos); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null); if (this.medir) this.crono.fim();
    gl.bindVertexArray(this.vao); st.disable(gl.DEPTH_TEST); st.disable(gl.CULL_FACE); st.disable(gl.BLEND); st.disable(gl.POLYGON_OFFSET_FILL); st.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); st.disable(gl.STENCIL_TEST); st.buffers.color.setMask(true);
    // câmara: constantes para os shaders
    const P = cam.projectionMatrix.elements, linA = inv ? P[10] : (P[10] - 1) / 2, linB = inv ? P[14] : P[14] / 2, ceu = inv ? 0 : 1, zx = inv ? 1 : 2, zy = inv ? 0 : -1, px = 1 / P[0], py = 1 / P[5], ox = P[8] / P[0], oy = P[9] / P[5];
    const uw = iw / a.W, uh = ih / a.H, mW = a.z.w, mH = a.z.h, e = cam.matrixWorld.elements; _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); cam.getWorldPosition(_v);
    const salto = V.nova || V.cam !== cam || V.cena !== scene || V.pos.distanceToSquared(_v) > 225 || Math.abs(V.quat.dot(cam.quaternion)) < 0.985; if (salto) V.vp.copy(_m); V.nova = false; V.cam = cam; V.cena = scene; V.pos.copy(_v); V.quat.copy(cam.quaternion);
    _m2.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); // clip -> mundo
    const comAO = ef.ao > 0 && cfg.ao > 0 && this.forcaAO > 0, comBlur = ef.blur > 0 && !salto && this.dt > 0;
    // 3-5. oclusão ambiente em meia resolução
    if (comAO) {
      this.#passe('profundidade ½', p.meia, a.z, mw, mh).tex(st, 'tProf', a.prof).f2('uLin', linA, linB).f1('uCeu', ceu); this.#tri();
      this.#passe('AO', p.ao, a.ao, mw, mh).tex(st, 'tZ', a.z.tex).f2('uEM', mw / mW, mh / mH).f2('uLM', (mw - 0.5) / mW, (mh - 0.5) / mH).f2('uPx', 1 / mw, 1 / mh).f4('uProj', px, py, ox, oy).f4('uAO', 1.15, mh * 0.5 / py, 1.35, 260); this.#tri();
      this.#passe('AO blur', p.aoBlur, a.ao2, mw, mh).tex(st, 'tAO', a.ao.tex).f2('uDir', 1, 0).f2('uMax', mw - 1, mh - 1); this.#tri();
      this.#passe('AO blur', p.aoBlur, a.ao, mw, mh).tex(st, 'tAO', a.ao2.tex).f2('uDir', 0, 1).f2('uMax', mw - 1, mh - 1); this.#tri();
    }
    // 6. velocidade própria dos carros
    let nCar = 0;
    if (comBlur && comSol && this.carros.length) {
      this.#passe('velocidades', p.caixa, a.vel, iw, ih).tex(st, 'tProf', a.prof).f2('uTam', iw, ih).f2('uZ', zx, zy); gl.clearBufferfv(gl.COLOR, 0, _longe); _m3.copy(cam.matrixWorldInverse);
      for (let k = 0; k < this.carros.length; k++) {
        const c = this.carros[k]; if (c.obj.visible === false) continue; _v2.setFromMatrixPosition(c.atual).applyMatrix4(_m3); if (-_v2.z < -c.raio || -_v2.z > 160) continue; nCar++;
        _m4.multiplyMatrices(_m, c.atual); p.caixa.m4('uMVP', _m4.elements); _m5.copy(_m4).invert(); p.caixa.m4('uInv', _m5.elements); _m5.multiplyMatrices(V.vp, c.ant); p.caixa.m4('uAnt', _m5.elements).f3('uC', c.c.x, c.c.y, c.c.z).f3('uH', c.h.x + 0.05, c.h.y, c.h.z + 0.05); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 14);
      }
      if (this.medir) this.crono.fim();
    }
    // 7. ar, AO e sol
    const l = this.lighting, nev = comSol && ef.neblina > 0 ? 1 : 0, lente = comSol && ef.lente > 0 ? 1 : 0; this.#passe('ar', p.ar, a.cena, iw, ih).tex(st, 'tCor', a.cor.tex).tex(st, 'tProf', a.prof).tex(st, 'tVel', a.vel.tex).f2('uLin', linA, linB).f1('uCeu', ceu).f4('uProj', px, py, ox, oy).m4('uVista', cam.matrixWorld.elements).f2('uTM', mw, mh).f3('uCam', e[12], e[13], e[14]);
    p.ar.tex(st, 'tAO', comAO ? a.ao.tex : a.z.tex).f4('uCfg', comAO ? ef.ao * 0.9 * this.forcaAO : 0, nev, lente, nCar ? 1 : 0).v3('uHor', this.uHor); if (l) p.ar.f3('uSol', l.sunDir.x, l.sunDir.y, l.sunDir.z).f3('uEspalha', l.scatterColor.r, l.scatterColor.g, l.scatterColor.b).f4('uNev', l.fogDensity, 1 / 210, 0, 0.85).f3('uExt', 0.74, 1, 1.42); this.#tri();
    // 8. bloom
    const nb = a.bloom.length, comBloom = ef.bloom > 0;
    if (comBloom) {
      if (this.medir) this.crono.inicio('bloom'); const med = this.medir; this.medir = false; let sw = iw, sh = ih, src = a.cena;
      for (let k = 0; k < nb; k++) { const d = a.desce[k], dw = Math.min(d.w, Math.ceil(iw / a.bloom[k])), dh = Math.min(d.h, Math.ceil(ih / a.bloom[k])); this.#passe('', p.desce, d, dw, dh).tex(st, 't', src.tex).f2('uE', sw / src.w, sh / src.h).f2('uL', (sw - 0.5) / src.w, (sh - 0.5) / src.h).f2('uPx', 1 / src.w, 1 / src.h).f1('uKaris', k === 0 ? 0.6 * this.grade.exposicao : 0); this.#tri(); sw = dw; sh = dh; src = d; _bw[k] = dw; _bh[k] = dh; }
      // sobe misturando cada nível com o mais largo: os largos dão o véu, os estreitos o brilho junto à fonte
      src = a.desce[nb - 1];
      for (let k = nb - 2; k >= 0; k--) {
        const d = a.sobe[k], dw = _bw[k], dh = _bh[k]; sw = _bw[k + 1]; sh = _bh[k + 1];
        this.#passe('', p.sobe, d, dw, dh).tex(st, 't', src.tex).tex(st, 'tB', a.desce[k].tex).f2('uEB', dw / d.w, dh / d.h).f2('uE', sw / src.w, sh / src.h).f2('uL', (sw - 0.5) / src.w, (sh - 0.5) / src.h).f2('uPx', 0.5 / src.w, 0.5 / src.h).f1('uPeso', cfg.pesos[k]); this.#tri(); src = d;
      }
      this.medir = med; if (med) this.crono.fim();
    }
    // 9. revelação
    let sx = 0, sy = 0, sz = 0; if (l && comSol) { _v2.copy(l.sunDir).multiplyScalar(5000).add(_v).applyMatrix4(cam.matrixWorldInverse); if (_v2.z < 0) { sx = (-_v2.x / _v2.z / px - P[8]) * 0.5 + 0.5; sy = (-_v2.y / _v2.z / py - P[9]) * 0.5 + 0.5; if (sx > -0.05 && sx < 1.05 && sy > -0.05 && sy < 1.05) sz = 1; } }
    _m4.multiplyMatrices(V.vp, _m2); V.vp.copy(_m); const vel = ef.velocidade ? Math.min(1, Math.max(0, view.speed || 0)) : 0, vq = vel * vel, g = comSol ? this.grade : GRADES.neutro; if (g !== this.lutDe) this.#lut(g); const alvoB = comBloom ? a.sobe[0] : a.z, dof = view.dof;
    this.#passe('revelação', p.revela, a.ldr, iw, ih).tex(st, 'tCena', a.cena.tex).tex(st, 'tProf', a.prof).tex(st, 'tVel', a.vel.tex).tex(st, 'tBloom', alvoB.tex).tex(st, 'tLUT', this.lut, gl.TEXTURE_3D).f2('uE', uw, uh).f2('uL', (iw - 0.5) / a.W, (ih - 0.5) / a.H).f2('uEB', _bw[0] / alvoB.w, _bh[0] / alvoB.h).f2('uLB', (_bw[0] - 0.5) / alvoB.w, (_bh[0] - 0.5) / alvoB.h);
    p.revela.f4('uSolT', sx, sy, lente ? sz : 0, asp).m4('uReproj', _m4.elements).f2('uZ', zx, zy).f2('uLin', linA, linB).f1('uCeu', ceu).f4('uBlur', comBlur ? ef.blur * 0.55 * Math.min(1.5, (1 / 60) / Math.max(this.dt, 1 / 240)) : 0, 0.05, vq * 0.05, vq * 0.012).f4('uCfg', (comSol ? l.exposure : 1) * g.exposicao, comBloom ? ef.bloom * g.veu : 0, lente ? ef.lente : 0, ef.vinheta * 0.16);
    if (l) p.revela.f3('uEspalha', l.scatterColor.r, l.scatterColor.g, l.scatterColor.b); p.revela.f4('uFoco', dof?.focus || 1, dof?.strength ?? 1, dof ? 1 : 0, 0).f1('uQuadro', this.quadro % 32).f1('uAmostras', this.quente ? QUENTE[this.nivel].blur : cfg.blur); this.#tri();
    // 10. ampliação e nitidez para o canvas
    if (this.medir) this.crono.inicio('ecrã'); st.bindFramebuffer(gl.FRAMEBUFFER, null); st.viewport(_vp.set(x, y, w, h)); p.ecra.usa(st).tex(st, 't', a.ldr.tex).f2('uE', uw, uh).f2('uL', (iw - 0.5) / a.W, (ih - 0.5) / a.H).f2('uTam', a.W, a.H).f2('uPx', 1 / a.W, 1 / a.H).f4('uCfg', ef.nitidez * (esc < 0.99 ? 0.17 : 0.10), ef.grao * 0.012, this.quadro % 32, iw !== w || ih !== h ? 1 : 0); this.#tri();
    gl.bindVertexArray(null); r.setRenderTarget(null);
  }

  /** Fim do quadro nos telemóveis: a profundidade morre dentro dos mosaicos, a cor resolve-se, três passes minúsculos fazem o brilho e o último vai direto ao ecrã. */
  #fimMovel(x, y, w, h, iw, ih, comSol, esc) {
    const { gl, st, p, cfg, renderer: r, efeitos: ef } = this, a = this.alvos, l = this.lighting, g = comSol ? this.grade : GRADES.neutro; if (g !== this.lutDe) this.#lut(g);
    if (this.medir) this.crono.inicio('resolve'); st.bindFramebuffer(gl.READ_FRAMEBUFFER, a.ms); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, _soProf); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, a.cor.fbo); gl.invalidateFramebuffer(gl.DRAW_FRAMEBUFFER, _soCor); st.setScissorTest(false);
    gl.blitFramebuffer(0, 0, iw, ih, 0, 0, iw, ih, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, _soCor); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null); if (this.medir) this.crono.fim();
    gl.bindVertexArray(this.vao); st.disable(gl.DEPTH_TEST); st.disable(gl.CULL_FACE); st.disable(gl.BLEND); st.disable(gl.POLYGON_OFFSET_FILL); st.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); st.disable(gl.STENCIL_TEST); st.buffers.color.setMask(true);
    const nb = a.bloom.length, uw = iw / a.W, uh = ih / a.H, lx = (iw - 0.5) / a.W, ly = (ih - 0.5) / a.H, exp = (comSol ? l.exposure : 1) * g.exposicao, comBloom = ef.bloom > 0; let src = a.cor, sw = iw, sh = ih;
    if (comBloom) {
      if (this.medir) this.crono.inicio('bloom'); const med = this.medir; this.medir = false;
      for (let k = 0; k < nb; k++) { const d = a.desce[k], dw = Math.min(d.w, Math.ceil(iw / a.bloom[k])), dh = Math.min(d.h, Math.ceil(ih / a.bloom[k])); this.#passe('', p.desce, d, dw, dh).tex(st, 't', src.tex).f2('uE', sw / src.w, sh / src.h).f2('uL', (sw - 0.5) / src.w, (sh - 0.5) / src.h).f2('uPx', 1 / src.w, 1 / src.h).f1('uKaris', k === 0 ? 0.6 * g.exposicao : 0); gl.invalidateFramebuffer(gl.FRAMEBUFFER, _soCor); this.#tri(); sw = dw; sh = dh; src = d; _bw[k] = dw; _bh[k] = dh; }
      for (let k = nb - 2; k >= 0; k--) { const d = a.sobe[k], dw = _bw[k], dh = _bh[k]; sw = _bw[k + 1]; sh = _bh[k + 1]; this.#passe('', p.sobe, d, dw, dh).tex(st, 't', src.tex).tex(st, 'tB', a.desce[k].tex).f2('uEB', dw / d.w, dh / d.h).f2('uE', sw / src.w, sh / src.h).f2('uL', (sw - 0.5) / src.w, (sh - 0.5) / src.h).f2('uPx', 0.5 / src.w, 0.5 / src.h).f1('uPeso', cfg.pesos[k]); gl.invalidateFramebuffer(gl.FRAMEBUFFER, _soCor); this.#tri(); src = d; }
      this.medir = med; if (med) this.crono.fim();
    }
    const b = a.sobe[0]; if (this.medir) this.crono.inicio('ecrã'); st.bindFramebuffer(gl.FRAMEBUFFER, null); st.viewport(_vp.set(x, y, w, h));
    p.movel.usa(st).tex(st, 'tCena', a.cor.tex).tex(st, 'tBloom', b.tex).tex(st, 'tLUT', this.lut, gl.TEXTURE_3D).f2('uE', uw, uh).f2('uL', lx, ly).f2('uPx', 1 / a.W, 1 / a.H).f2('uEB', _bw[0] / b.w, _bh[0] / b.h).f2('uLB', (_bw[0] - 0.5) / b.w, (_bh[0] - 0.5) / b.h)
      .f4('uCfg', exp, comBloom ? ef.bloom * g.veu : 0, ef.nitidez * (esc < 0.99 ? 0.55 : 0.3), ef.vinheta * 0.16).f1('uAsp', w / h); this.#tri(); if (this.medir) this.crono.fim();
    gl.bindVertexArray(null); r.setRenderTarget(null);
  }

  // ---------- preparação ----------
  #sentido(inv) { if (inv === this.zInv) return; this.zInv = inv; this.st.buffers.depth.setReversed(inv); this.gl.clearDepth(inv ? 0 : 1); this.reenviaOffset(); } // a r180 troca o valor de limpeza ao alternar o Z invertido
  /** Corre f com o estado da cena posto (Z, alvo, câmara) e repõe-no no fim: entre fatias o menu desenha a garagem. */
  #fatia(scene, camera, f) {
    const r = this.renderer, antes = this.zInv, inv = this.invertido && scene === this.cena; if (!this.alvos) this.#usaAlvos(64, 64); this.#sentido(inv); if (camera.reversedDepth !== inv) { camera._reversedDepth = inv; camera.updateProjectionMatrix(); }
    r.setRenderTarget(this.falso); try { return f(r); } finally { r.setRenderTarget(null); this.#sentido(antes); }
  }
  /** Desenha só estes objetos (16x16 píxeis, com a sombra própria): o controlador acaba de compilar e a geometria segue para a gráfica. */
  #lote(scene, camera, objs, luzes) {
    this.#fatia(scene, camera, (r) => {
      const m = camera.layers.mask, mo = objs.map((o) => o.layers.mask), fc = objs.map((o) => o.frustumCulled), ml = luzes.map((l) => l.layers.mask); for (const o of objs) { o.layers.enable(LOTE); o.frustumCulled = false; } for (const l of luzes) l.layers.enable(LOTE);
      camera.layers.set(LOTE); this.sol.lote = 1 << LOTE; this.falso.viewport.set(0, 0, 16, 16);
      try { r.render(scene, camera); } finally { this.sol.lote = 0; camera.layers.mask = m; objs.forEach((o, i) => { o.layers.mask = mo[i]; o.frustumCulled = fc[i]; }); luzes.forEach((l, i) => { l.layers.mask = ml[i]; }); }
    });
  }
  /**
   * Compila todos os programas e envia geometria e texturas, para não haver engasgos em corrida. Resolve quando está tudo pronto.
   * Por omissão trabalha em fatias e cede quadros entre elas (o menu continua a desenhar). Se ninguém estiver a desenhar, não espera por quadros mas
   * espera sempre que a gráfica acabe o que já tem: mandar dezenas de programas de seguida deixava-a mais de 10 s sem responder e o browser matava-a.
   * { depressa: true }: de uma vez, para o ecrã de carregamento.
   */
  async prewarm(scene, camera, { depressa = false, vale = () => true } = {}) { // vale(): deixa de ser verdade se já não interessar; pára e devolve false
    const luz = () => { if (scene === this.cena) this.ambiente.atualiza(scene, this.vao); }; if (camera.parent === null) camera.updateMatrixWorld();
    const r = this.renderer, props = r.properties, luzes = [], todos = [], aDesenhar = []; scene.traverse((o) => { if (o.isLight) luzes.push(o); else if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material) todos.push(o); });
    if (depressa) {
      luz(); const m = this.#fatia(scene, camera, () => r.compileAsync(scene, camera)); try { await m; } catch (e) { console.warn('[render] compileAsync', e); }
      scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) aDesenhar.push(o); }); this.#lote(scene, camera, aDesenhar, luzes); this.sol.invalidar(); return;
    }
    const quadro = () => new Promise((ok) => { const t = setTimeout(ok, document.hidden ? 0 : 1000); requestAnimationFrame(() => { clearTimeout(t); ok(); }); }); // com o separador escondido não há quadros
    const gl = this.gl, dorme = (ms) => new Promise((ok) => setTimeout(ok, ms)), escoa = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!f) return; for (const t = performance.now(); gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - t < 8000;) await dorme(4); gl.deleteSync(f); };
    let parados = 0;
    const cede = async () => { const q = this.quadro; if (parados > 3) await escoa(); else { await quadro(); await quadro(); } parados = this.quadro === q ? parados + 1 : 0; };
    const pronto = async (f) => { for (const t = performance.now(); !f() && performance.now() - t < 8000;) await (parados > 3 ? dorme(5) : cede()); }; // compilação em paralelo: pergunta sem bloquear
    const lista = (o) => (Array.isArray(o.material) ? o.material : [o.material]);
    await cede(); await cede(); luz(); await cede(); // lê píxeis da gráfica: só depois de ela acabar o que a construção do circuito lá deixou
    if (scene === this.cena) await this.recorte.prepara(scene, cede);
    for (const p of new Set([...Object.values(this.p), ...Object.values(this.aos)])) if (!p.pronto) { await pronto(() => p.acabou()); p.usa(this.st); }
    // 1. um programa de cada vez se o menu estiver a desenhar; até VAGAS ao mesmo tempo se não houver nada a mexer (o browser compila em vários núcleos)
    const T = [performance.now()], VAGAS = APARELHO.movel ? 2 : 6; let emObra = []; const vaga = async (n) => { for (const t = performance.now(); (emObra = emObra.filter((p) => !p.isReady())).length > n && performance.now() - t < 8000;) await dorme(3); };
    const vistos = new Set(), P = r.info.programs; let t0 = performance.now();
    for (const o of todos) {
      if (!vale()) return false; const g = o.geometry, k = `${lista(o).map((m) => m.id)}|${o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0}|${o.isSkinnedMesh ? 1 : 0}|${g ? Object.keys(g.attributes) : ''}`; if (vistos.has(k)) continue; vistos.add(k);
      const n = P.length; this.#fatia(scene, camera, () => r.compile({ traverse: (f) => f(o), traverseVisible: nada }, camera, scene));
      if (P.length > n) { emObra.push(...P.slice(n)); const parado = parados > 3; if (!parado) await cede(); else await dorme(0); await vaga(parado ? VAGAS - 1 : 0); t0 = performance.now(); } else if (performance.now() - t0 > 12) { await cede(); t0 = performance.now(); }
    }
    await vaga(0); T.push(performance.now());
    // 2. texturas, uma a uma se forem grandes
    const texs = new Set(), junta = (v) => { if (v?.isTexture) texs.add(v); else if (Array.isArray(v) && v[0]?.isTexture) v.forEach(junta); };
    for (const o of todos) for (const m of [...lista(o), o.customDepthMaterial]) { if (!m) continue; for (const k in m) junta(m[k]); for (const u of [m.uniforms, props.get(m).uniforms]) if (u) for (const k in u) junta(u[k]?.value); }
    let peso = 0; for (const t of texs) {
      if (!(t.version > 0) || t.isRenderTargetTexture || t.isExternalTexture || !t.image || props.get(t).__version === t.version) continue; const im = t.image, b = (im.width || 1) * (im.height || 1) * (im.depth || 1) * 4;
      if (peso && peso + b > 6e6) { await cede(); peso = 0; } if (im.decode) await im.decode().catch(nada); this.#fatia(scene, camera, () => r.initTexture(t)); peso += b;
    }
    await cede(); T.push(performance.now());
    // 3. geometria e primeiro uso de cada programa (também os de profundidade das sombras): poucos MB e no máximo um programa novo por lote
    const enviadas = new Set(), usados = new Set(); let lote = [], mb = 0, novos = 0; const solta = async () => { this.#lote(scene, camera, lote, luzes); lote = []; mb = 0; novos = 0; await cede(); };
    await solta(); scene.traverseVisible((o) => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material) aDesenhar.push(o); });
    for (const o of aDesenhar) {
      if (!vale()) return false;
      const g = o.geometry, m = lista(o)[0], inst = o.isInstancedMesh ? 'i' : ''; let b = 0, n = 0; if (g && !enviadas.has(g)) { for (const k in g.attributes) b += (g.attributes[k].array || g.attributes[k].data?.array)?.byteLength || 0; b += g.index?.array?.byteLength || 0; } if (inst) b += o.instanceMatrix.array.byteLength;
      const ks = [props.get(m).currentProgram?.id + inst]; if (o.castShadow) ks.push('s' + (o.customDepthMaterial?.id ?? (m.alphaTest > 0 || m.alphaToCoverage ? 'm' + m.id : '')) + inst); for (const k of ks) if (!usados.has(k)) { n++; }
      if (lote.length && (mb + b > 3e6 || novos + n > 1 && n)) await solta(); for (const k of ks) usados.add(k); if (g) enviadas.add(g); lote.push(o); mb += b; novos += n;
    }
    if (lote.length) await solta(); this.sol.invalidar(); T.push(performance.now()); console.log(`tempo   compilar ${P.length} programas: ${T.slice(1).map((t, i) => Math.round(t - T[i])).join(' + ')} ms`); return true;
  }
  custos() { return this.crono.resumo(); }
  dispose() { this.sol.dispose(); this.#apagaAlvos(); for (const p of new Set([...Object.values(this.p), ...Object.values(this.aos)])) p.apaga(); this.gl.deleteTexture(this.lut); this.renderer.dispose(); }
}
const _m4 = new THREE.Matrix4(), _m5 = new THREE.Matrix4(), _vp = new THREE.Vector4(), _tudo = new THREE.Vector4(), _bw = new Int32Array(8), _bh = new Int32Array(8), _longe = new Float32Array([9, 9, 0, 0]), _anexos = [36064, 36096], _soCor = [36064], _soProf = [36096];
