// Ordem de desenho dos opacos: primeiro o que tapa e é barato (carros, muros, árvores), no fim o chão, que é o mais caro por píxel.
// Assim o teste de profundidade elimina quase todo o chão escondido. Só mexe em malhas opacas sem ordem própria.
const ORDEM = { structures: -3, nature: -1 };
const chao = (nome) => (/terreno/.test(nome) ? 3 : /berma/.test(nome) ? 2 : 1);
export function orderScene(parts, carRoots) {
  const aplica = (raiz, n) => raiz.traverse((o) => { if (!o.isMesh || o.renderOrder !== 0) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && !m.transparent) o.renderOrder = typeof n === 'function' ? n(o.name) : n; });
  for (const r of carRoots) aplica(r, -5);
  for (const k in ORDEM) if (parts[k]) aplica(parts[k].group, ORDEM[k]);
  if (parts.road) aplica(parts.road.group, chao);
}
