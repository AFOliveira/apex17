// Código QR para o link da sala (versão 4, correção L: até 78 letras). Quem está ao lado aponta a câmara do telemóvel e entra.
const N = 33, DADOS = 80, EC = 20, FORMATO = 0b111011111000100; // correção L, máscara 0
const EXP = new Uint8Array(512), LOG = new Uint8Array(256); for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 0x11d : x << 1; }
const vezes = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function correcao(d) { let g = [1]; for (let i = 0; i < EC; i++) { const n = new Array(g.length + 1).fill(0); g.forEach((c, k) => { n[k] ^= c; n[k + 1] ^= vezes(c, EXP[i]); }); g = n; } const r = [...d, ...new Array(EC).fill(0)]; for (let i = 0; i < d.length; i++) { const f = r[i]; if (f) for (let k = 0; k < g.length; k++) r[i + k] ^= vezes(g[k], f); } return r.slice(d.length); }

/** Matriz [linha][coluna] de verdadeiro (escuro) e falso; null se o texto não couber. */
export function qr(texto) {
  const b = new TextEncoder().encode(texto); if (b.length > DADOS - 2) return null; let bits = '0100' + b.length.toString(2).padStart(8, '0'); for (const x of b) bits += x.toString(2).padStart(8, '0'); bits += '0000'; bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0'); const d = bits.match(/.{8}/g).map((x) => parseInt(x, 2)); for (let k = 0; d.length < DADOS; k++) d.push(k % 2 ? 0x11 : 0xec);
  const m = Array.from({ length: N }, () => new Array(N).fill(false)), fixo = Array.from({ length: N }, () => new Array(N).fill(false)), poe = (x, y, v) => { if (x < 0 || y < 0 || x >= N || y >= N) return; m[y][x] = !!v; fixo[y][x] = true; };
  for (let i = 0; i < N; i++) { poe(6, i, i % 2 === 0); poe(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [N - 4, 3], [3, N - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const r = Math.max(Math.abs(x), Math.abs(y)); poe(cx + x, cy + y, r !== 2 && r !== 4); }
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) poe(26 + x, 26 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  const f = (i) => (FORMATO >> i) & 1; for (let i = 0; i < 6; i++) poe(8, i, f(i)); poe(8, 7, f(6)); poe(8, 8, f(7)); poe(7, 8, f(8)); for (let i = 9; i < 15; i++) poe(14 - i, 8, f(i)); for (let i = 0; i < 8; i++) poe(N - 1 - i, 8, f(i)); for (let i = 8; i < 15; i++) poe(8, N - 15 + i, f(i)); poe(8, N - 8, 1);
  const tudo = [...d, ...correcao(d)]; let k = 0; for (let dir = N - 1; dir >= 1; dir -= 2) { if (dir === 6) dir = 5; for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) { const x = dir - j, y = ((dir + 1) & 2) === 0 ? N - 1 - v : v; if (fixo[y][x]) continue; const bit = k < tudo.length * 8 ? (tudo[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++; m[y][x] = (bit ^ ((x + y) % 2 === 0 ? 1 : 0)) === 1; } }
  return m;
}
/** O mesmo, como desenho para um <path> num quadro de 37x37 (com margem). */
export function qrTraco(texto) { const m = qr(texto); if (!m) return ''; let d = ''; m.forEach((l, y) => { for (let x = 0; x < N; x++) if (l[x]) { let n = 1; while (l[x + n]) n++; d += `M${x + 2} ${y + 2}h${n}v1h-${n}z`; x += n; } }); return d; }
