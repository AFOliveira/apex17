// Imita os limites de um telemóvel num browser do computador: esconde as extensões que lá não há, baixa os máximos e regista o que o jogo pede à gráfica.
//   import { limita, PERFIS } from './movel_limites.mjs'; await page.evaluateOnNewDocument(limita, PERFIS.iphone)   (no Playwright: addInitScript)
//   No fim, window.__LIMITES.relatorio() devolve { falhas: [...], ... }. Os números são de referência (sítios de estatísticas WebGL2), não lidos de um aparelho.
const SEM = ['OES_texture_float_linear', 'EXT_float_blend', 'EXT_disjoint_timer_query_webgl2', 'EXT_clip_control', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb', 'EXT_texture_compression_bptc', 'EXT_texture_compression_rgtc', 'EXT_texture_norm16'];
export const PERFIS = {
  iphone: { nome: 'iphone', unidades: 16, varyings: 30, amostras: 4, textura: 8192, uniformsF: 224, uniformsV: 512, canvas: 16777216, sem: [...SEM, 'WEBGL_polygon_mode', 'WEBGL_provoking_vertex'] },
  android: { nome: 'android', unidades: 16, varyings: 15, amostras: 4, textura: 8192, uniformsF: 224, uniformsV: 256, canvas: 268435456, sem: SEM },
};

/** Corre dentro da página, antes de tudo. Não pode usar nada de fora. */
export function limita(P) {
  const L = (window.__LIMITES = { perfil: P.nome, erros: [], programas: new Map(), texturas: new Map(), buffers: new Map(), rbs: new Map(), telas: [], pico: 0 }), proto = window.WebGL2RenderingContext?.prototype;
  const erro = (t) => { if (L.erros.length < 60 && !L.erros.includes(t)) L.erros.push(t); };
  // telas 2D: o iPhone recusa acima de 16,7 milhões de píxeis (fica em branco, sem erro) e tem um total limitado para todas
  const cria = Document.prototype.createElement; Document.prototype.createElement = function (n, ...r) { const e = cria.call(this, n, ...r); if (String(n).toLowerCase() === 'canvas') L.telas.push(new WeakRef(e)); return e; };
  if (!proto) { erro('sem WebGL2'); return; }
  const G = proto, de = (n) => G[n], ativa = { 32873: 34016 }; void ativa;
  const max = { [0x8872]: P.unidades, [0x8DFC]: P.varyings, [0x8D57]: P.amostras, [0x0D33]: P.textura, [0x851C]: P.textura, [0x84E8]: P.textura, [0x8DFD]: P.uniformsF, [0x8DFB]: P.uniformsV, [0x8B4C]: 16, [0x8B4D]: 32 };
  const gp = de('getParameter'); G.getParameter = function (k) { const v = gp.call(this, k); return max[k] !== undefined && typeof v === 'number' ? Math.min(v, max[k]) : v; };
  const ge = de('getExtension'); G.getExtension = function (n) { return P.sem.includes(n) ? null : ge.call(this, n); };
  const gs = de('getSupportedExtensions'); G.getSupportedExtensions = function () { return (gs.call(this) || []).filter((n) => !P.sem.includes(n)); };
  const onde = () => (new Error().stack || '').split('\n').filter((l) => !/limita|__LIMITES/.test(l)).slice(1, 5).map((l) => l.trim().replace(/https?:\/\/[^/]+/, '').slice(0, 90)).join(' < ');
  // ---- texturas: memória e filtro linear em 32 bits (sem a extensão a textura lê-se a preto, sem nenhum erro)
  const BY = { 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x822E: 4, 0x8230: 8, 0x822F: 4, 0x822D: 2, 0x8229: 1, 0x822B: 2, 0x8C3A: 4, 0x8C3D: 4, 0x8059: 4, 0x8CAC: 4, 0x81A5: 2, 0x81A6: 4, 0x88F0: 4, 0x8CAD: 8, 0x8051: 3, 0x8C41: 3, 0x8D62: 2, 0x8D70: 16, 0x8D76: 8, 0x8236: 4, 0x823C: 8 }, F32 = new Set([0x8814, 0x822E, 0x8230]);
  const alvo = (t) => (t >= 0x8515 && t <= 0x851A ? 0x8513 : t), presas = new Map(); let unidade = 0x84C0;
  const atual = (t) => presas.get(unidade + ':' + alvo(t)), info = (x) => { let i = L.texturas.get(x); if (!i) L.texturas.set(x, (i = { b: 0, n: '', min: 9986, mag: 9729, f32: false })); return i; };
  const at = de('activeTexture'); G.activeTexture = function (u) { unidade = u; return at.call(this, u); };
  const bt = de('bindTexture'); G.bindTexture = function (t, x) { presas.set(unidade + ':' + t, x); return bt.call(this, t, x); };
  const soma = () => { let s = 0; for (const m of [L.texturas, L.buffers, L.rbs]) for (const v of m.values()) s += v.b; if (s > L.pico) L.pico = s; return s; };
  const poe = (t, b, n, f) => { const x = atual(t); if (!x) return; const i = info(x); i.b = b; i.n = n; i.f = f; i.f32 = F32.has(f); if (i.f32) i.onde = onde(); soma(); };
  const mips = (w, h, d, n) => { let s = 0; for (let i = 0; i < n; i++) { s += Math.max(1, w >> i) * Math.max(1, h >> i) * d; } return s; };
  const t2 = de('texStorage2D'); G.texStorage2D = function (t, n, f, w, h) { if (Math.max(w, h) > P.textura) erro(`textura ${w}x${h} acima do máximo (${P.textura})`); const r = t2.call(this, t, n, f, w, h); poe(t, mips(w, h, t === 0x8513 ? 6 : 1, n) * (BY[f] || 1), `${w}x${h}${n > 1 ? ' mips' : ''}${t === 0x8513 ? ' cubo' : ''}`, f); return r; };
  const t3 = de('texStorage3D'); G.texStorage3D = function (t, n, f, w, h, d) { const r = t3.call(this, t, n, f, w, h, d); poe(t, mips(w, h, d, n) * (BY[f] || 1), `${w}x${h}x${d}${n > 1 ? ' mips' : ''}`, f); return r; };
  const ti = de('texImage2D'); G.texImage2D = function (...a) { const r = ti.apply(this, a); if (a[1] === 0) { const w = a.length > 6 ? a[3] : a[5]?.width || a[5]?.videoWidth || 1, h = a.length > 6 ? a[4] : a[5]?.height || a[5]?.videoHeight || 1; if (Math.max(w, h) > P.textura) erro(`textura ${w}x${h} acima do máximo`); poe(a[0], w * h * (BY[a[2]] || 4), `${w}x${h}`, a[2]); } return r; };
  const tp = de('texParameteri'); G.texParameteri = function (t, k, v) { const x = atual(t); if (x) { if (k === 0x2801) info(x).min = v; if (k === 0x2800) info(x).mag = v; } return tp.call(this, t, k, v); };
  const dt = de('deleteTexture'); G.deleteTexture = function (x) { L.texturas.delete(x); return dt.call(this, x); };
  const bb = de('bindBuffer'); G.bindBuffer = function (t, x) { presas.set('b' + t, x); return bb.call(this, t, x); };
  const bd = de('bufferData'); G.bufferData = function (t, a, ...r) { const x = presas.get('b' + t); if (x) L.buffers.set(x, { b: typeof a === 'number' ? a : a?.byteLength || 0 }); soma(); return bd.call(this, t, a, ...r); };
  const db = de('deleteBuffer'); G.deleteBuffer = function (x) { L.buffers.delete(x); return db.call(this, x); };
  const br = de('bindRenderbuffer'); G.bindRenderbuffer = function (t, x) { presas.set('rb', x); return br.call(this, t, x); };
  const rs = de('renderbufferStorageMultisample'); G.renderbufferStorageMultisample = function (t, n, f, w, h) { const x = presas.get('rb'); if (n > P.amostras) erro(`${n} amostras pedidas; o máximo é ${P.amostras}`); if (x) L.rbs.set(x, { b: w * h * n * (BY[f] || 4), n: `${w}x${h} x${n}` }); soma(); return rs.call(this, t, n, f, w, h); };
  const r1 = de('renderbufferStorage'); G.renderbufferStorage = function (t, f, w, h) { const x = presas.get('rb'); if (x) L.rbs.set(x, { b: w * h * (BY[f] || 4), n: `${w}x${h}` }); soma(); return r1.call(this, t, f, w, h); };
  const dr = de('deleteRenderbuffer'); G.deleteRenderbuffer = function (x) { L.rbs.delete(x); return dr.call(this, x); };
  // ---- programas: só se guardam; contam-se no relatório, para não obrigar a compilação a parar
  const lk = de('linkProgram'); G.linkProgram = function (p) { L.programas.set(p, { gl: this, sh: this.getAttachedShaders(p).map((s) => ({ s, src: this.getShaderSource(s) })) }); return lk.call(this, p); };
  // a three apaga os shaders depois de ligar o programa: guarda-se antes o código traduzido, onde só está o que é mesmo usado
  const traduz = (gl, s) => { const d = ge.call(gl, 'WEBGL_debug_shaders'); return (gl.getShaderParameter(s, 0x8B4F) === 0x8B30 && d?.getTranslatedShaderSource(s)) || ''; };
  const ds = de('deleteShader'); G.deleteShader = function (s) { if (s) for (const i of L.programas.values()) for (const x of i.sh) if (x.s === s && !x.morto) { x.morto = true; x.tr = traduz(this, s); x.log = gsl.call(this, s) || ''; } return ds.call(this, s); }; const gsl = de('getShaderInfoLog');
  const dp = de('deleteProgram'); G.deleteProgram = function (p) { L.programas.delete(p); return dp.call(this, p); };
  const AMOSTRADORES = new Set([0x8B5E, 0x8B5F, 0x8B60, 0x8B62, 0x8DC1, 0x8DC4, 0x8DC5, 0x8DCA, 0x8DCB, 0x8DCC, 0x8DCF, 0x8DD2, 0x8DD3, 0x8DD4, 0x8DD7]), MAT = { 0x8B5C: 4, 0x8B5B: 3, 0x8B5A: 2 };
  L.relatorio = () => {
    const maxs = { amostradores: 0, uniforms: 0, varyings: 0 }, falhas = [];
    for (const [p, i] of L.programas) { const { gl } = i, nome = (/#define SHADER_NAME (.*)/.exec(i.sh.map((s) => s.src).join('\n')) || [])[1] || (i.sh[1]?.src || '').replace(/#[^\n]*|precision[^;]*;/g, '').trim().slice(0, 60);
      if (!gl.getProgramParameter(p, 0x8B82)) { falhas.push(`programa ${nome} não compila: ${(gl.getProgramInfoLog(p) || '').slice(0, 300)} ${i.sh.map((s) => (s.morto ? s.log : gl.getShaderInfoLog(s.s)) || '').join(' ').slice(0, 400)}`); continue; }
      let am = 0, un = 0; const n = gl.getProgramParameter(p, 0x8B86); for (let k = 0; k < n; k++) { const u = gl.getActiveUniform(p, k); if (AMOSTRADORES.has(u.type)) am += u.size; else un += u.size * (MAT[u.type] || 1); }
      const tr = i.sh.map((x) => (x.morto ? x.tr : traduz(gl, x.s))).join('\n'); let va = 0;
      for (const m of tr.matchAll(/^\s*(?:layout\([^)]*\) *)?(?:flat |smooth |centroid |noperspective )*(?:in|varying) +(?:highp |mediump |lowp )?(\w+) +\w+(?:\[(\d+)\])?;/gm)) va += (+m[2] || 1) * (/mat(\d)/.exec(m[1])?.[1] | 0 || 1);
      maxs.amostradores = Math.max(maxs.amostradores, am); maxs.uniforms = Math.max(maxs.uniforms, un); maxs.varyings = Math.max(maxs.varyings, va);
      if (am > P.unidades) falhas.push(`programa ${nome}: ${am} texturas (máximo ${P.unidades})`); if (un > P.uniformsF && un > P.uniformsV) falhas.push(`programa ${nome}: ${un} vetores de uniforms`); if (va > P.varyings) falhas.push(`programa ${nome}: ${va} varyings (máximo ${P.varyings})`); }
    for (const i of L.texturas.values()) if (i.f32 && (i.mag !== 9728 || (i.min !== 9728 && i.min !== 9984))) falhas.push(`textura de 32 bits com filtro linear ${i.n} (lê-se a preto no telemóvel): ${i.onde}`);
    const telas = L.telas.map((w) => w.deref()).filter(Boolean).map((c) => [c.width, c.height]), area = telas.reduce((s, [w, h]) => s + w * h, 0); for (const [w, h] of telas) if (w * h > P.canvas) falhas.push(`tela 2D ${w}x${h}: acima da área máxima`);
    const MB = (m) => Math.round([...m.values()].reduce((s, v) => s + v.b, 0) / 1048576), maiores = [...L.texturas.values(), ...L.rbs.values()].sort((a, b) => b.b - a.b).slice(0, 10).map((i) => `${i.n} ${(i.b / 1048576).toFixed(1)} MB`);
    return { perfil: P.nome, falhas: [...L.erros, ...falhas], programas: L.programas.size, maximos: maxs, MB: { texturas: MB(L.texturas), geometria: MB(L.buffers), alvos: MB(L.rbs), pico: Math.round(L.pico / 1048576) }, telas2D: { vivas: telas.length, milhoesDePixeis: +(area / 1e6).toFixed(1), MB: Math.round(area * 4 / 1048576) }, maiores };
  };
}
