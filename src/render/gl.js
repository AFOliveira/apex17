// Camada fina sobre WebGL2 para os passes de imagem. Usa o estado da three (renderer.state), para as caches dela ficarem certas.
const VS = `#version 300 es
out vec2 v; void main(){ v = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(v*2.-1., 0., 1.); }`;
const CAB = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
`;

export class Programa {
  constructor(gl, nome, fs, { vs = VS, defs = '' } = {}) {
    this.gl = gl; this.nome = nome; this.pronto = false; this.u = {}; this.t = {}; this.v = {};
    const cria = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    this.vs = cria(gl.VERTEX_SHADER, vs.startsWith('#version') ? vs : CAB + defs + vs); this.fs = cria(gl.FRAGMENT_SHADER, CAB + defs + fs);
    this.p = gl.createProgram(); gl.attachShader(this.p, this.vs); gl.attachShader(this.p, this.fs); gl.linkProgram(this.p); // o estado só se lê no 1.º uso (compilação em paralelo)
  }
  /** Já acabou de compilar? Sem a extensão não há forma de saber sem esperar: diz que sim. */
  acabou() { const x = this.gl.getExtension('KHR_parallel_shader_compile'); return this.pronto || !x || this.gl.getProgramParameter(this.p, x.COMPLETION_STATUS_KHR) === true; }
  usa(state) {
    const { gl } = this;
    if (!this.pronto) {
      this.pronto = true;
      if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) console.error(`[render] passe "${this.nome}":`, gl.getProgramInfoLog(this.p), gl.getShaderInfoLog(this.vs), gl.getShaderInfoLog(this.fs));
      state.useProgram(this.p); let un = 0;
      const n = gl.getProgramParameter(this.p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(this.p, i), nome = a.name.replace('[0]', ''), loc = gl.getUniformLocation(this.p, a.name); this.u[nome] = loc; if (a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_3D) { gl.uniform1i(loc, un); this.t[nome] = un++; } }
    }
    state.useProgram(this.p); return this;
  }
  tex(state, nome, t, tipo = 3553) { const un = this.t[nome]; if (un !== undefined) state.bindTexture(tipo, t, 33984 + un); return this; }
  // o que já lá está não se manda outra vez: as duas vistas e os quadros seguidos repetem quase todas as constantes
  #novo(n, a, b, c, d) { let v = this.v[n]; if (!v) v = this.v[n] = [NaN, NaN, NaN, NaN]; if (v[0] === a && v[1] === b && v[2] === c && v[3] === d) return false; v[0] = a; v[1] = b; v[2] = c; v[3] = d; return true; }
  f1(n, a) { if (this.u[n] && this.#novo(n, a, 0, 0, 0)) this.gl.uniform1f(this.u[n], a); return this; }
  f2(n, a, b) { if (this.u[n] && this.#novo(n, a, b, 0, 0)) this.gl.uniform2f(this.u[n], a, b); return this; }
  f3(n, a, b, c) { if (this.u[n] && this.#novo(n, a, b, c, 0)) this.gl.uniform3f(this.u[n], a, b, c); return this; }
  f4(n, a, b, c, d) { if (this.u[n] && this.#novo(n, a, b, c, d)) this.gl.uniform4f(this.u[n], a, b, c, d); return this; }
  m4(n, arr) { if (this.u[n]) this.gl.uniformMatrix4fv(this.u[n], false, arr); return this; }
  v3(n, arr) { if (this.u[n]) this.gl.uniform3fv(this.u[n], arr); return this; }
  apaga() { const { gl } = this; gl.deleteProgram(this.p); gl.deleteShader(this.vs); gl.deleteShader(this.fs); }
}

/** Alvo de uma textura (ou várias) com framebuffer próprio. */
export class Alvo {
  constructor(gl, state, w, h, formatos, filtro = gl.LINEAR) {
    this.gl = gl; this.w = w; this.h = h; this.texs = []; this.fbo = gl.createFramebuffer(); state.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    const lista = Array.isArray(formatos) ? formatos : [formatos], buf = [];
    lista.forEach((f, i) => { const t = textura(gl, state, w, h, f, filtro); this.texs.push(t); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); buf.push(gl.COLOR_ATTACHMENT0 + i); });
    gl.drawBuffers(buf); this.tex = this.texs[0];
    const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s !== gl.FRAMEBUFFER_COMPLETE) console.error('[render] framebuffer incompleto', w, h, s.toString(16));
  }
  apaga() { for (const t of this.texs) this.gl.deleteTexture(t); this.gl.deleteFramebuffer(this.fbo); }
}
export function textura(gl, state, w, h, formato, filtro) {
  const t = gl.createTexture(); state.bindTexture(gl.TEXTURE_2D, t, gl.TEXTURE0); gl.texStorage2D(gl.TEXTURE_2D, 1, formato, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
}

/** Melhor formato HDR em que esta gráfica desenha mesmo: 11-11-10, meia precisão ou, em último caso, 10 bits sem brilhos acima de 1. */
export function formatoCor(gl) {
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
  for (const f of [gl.R11F_G11F_B10F, gl.RGBA16F]) {
    const t = gl.createTexture(), b = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, 4, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(b); gl.deleteTexture(t); while (gl.getError()); if (ok) return f;
  }
  return gl.RGB10_A2;
}
/** Consegue desenhar em texturas de meia precisão? (o mapa de reflexos da three precisa) */
export const temHdr = (gl) => !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
/** Alvo de onde se leem números com vírgula. */
export const formatoLeitura = (gl) => (gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_color_buffer_half_float') ? gl.RGBA32F : gl.RGBA16F);
/** Amostras de MSAA que o formato aceita, até n (há gráficas de telemóvel que não fazem MSAA em todos os formatos HDR). */
export function amostras(gl, formato, n) { const s = gl.getInternalformatParameter(gl.RENDERBUFFER, formato, gl.SAMPLES); let m = 0; for (const x of s || []) if (x <= n && x > m) m = x; return m; }

/** Tempo de GPU por troço (EXT_disjoint_timer_query_webgl2). As leituras chegam 2-4 frames depois, sem bloquear. */
export class Cronometro {
  constructor(gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.livres = []; this.fila = []; this.atual = null; this.ms = {}; this.aoLer = null; }
  get existe() { return !!this.ext; }
  inicio(nome) { if (!this.ext || this.atual || this.fila.length > 120) return; const q = this.livres.pop() || { q: this.gl.createQuery(), nome: '' }; q.nome = nome; this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q.q); this.atual = q; }
  fim() { if (!this.atual) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.fila.push(this.atual); this.atual = null; }
  /** { nome: [mínimo, mediana] } em ms, das últimas 90 leituras. */
  resumo() { const o = {}; for (const k in this.ms) { const { v, n } = this.ms[k], x = Array.from(v.subarray(0, n)).sort((a, b) => a - b); o[k] = [+x[0].toFixed(2), +x[n >> 1].toFixed(2)]; } return o; }
  limpa() { this.ms = {}; }
  recolhe() {
    const { gl } = this;
    while (this.fila.length && gl.getQueryParameter(this.fila[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.fila.shift(), ms = gl.getQueryParameter(q.q, gl.QUERY_RESULT) / 1e6; this.livres.push(q); if (!(ms >= 0 && ms < 500)) continue;
      (this.ms[q.nome] ||= { v: new Float32Array(90), i: 0, n: 0 }); const a = this.ms[q.nome]; a.v[a.i] = ms; a.i = (a.i + 1) % 90; if (a.n < 90) a.n++; this.aoLer?.(q.nome, ms);
    }
  }
}
