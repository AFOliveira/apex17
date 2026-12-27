// Abre duas imagens e junta-as numa camada RGBA de size x size. Os mapas de dados vêm com os canais uns por cima dos outros, em cinzento (tools/ficheiros_pc.py).
async function pixels(blob, size, canais) {
  const b = await createImageBitmap(blob, { colorSpaceConversion: 'none' }), n = canais || 1, c = new OffscreenCanvas(size, size * n), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, size, size * n); b.close();
  return { d: g.getImageData(0, 0, size, size * n).data, passo: canais ? size * size * 4 : 1 }; // canal c do píxel i: d[i * 4 + c * passo]
}
onmessage = async ({ data: { n, size, a, b, ca, cb, tipo } }) => {
  try {
    const [A, B] = await Promise.all([pixels(a, size, ca), pixels(b, size, cb)]), o = new Uint8Array(size * size * 4), x = A.d, y = B.d, p = A.passo, q = B.passo;
    if (tipo === 'asf') for (let i = 0; i < o.length; i += 4) { o[i] = x[i]; o[i + 1] = x[i + p]; o[i + 2] = y[i]; o[i + 3] = y[i + q]; }
    else for (let i = 0; i < o.length; i += 4) { o[i] = x[i]; o[i + 1] = x[i + p]; o[i + 2] = x[i + 2 * p]; o[i + 3] = y[i]; }
    postMessage({ n, px: o }, [o.buffer]);
  } catch (e) { postMessage({ n, erro: String(e?.message || e) }); }
};
