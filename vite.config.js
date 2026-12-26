import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// PROVISORIO=render,road,... npm run build → deixa esses módulos de fora (o jogo usa a peça provisória de src/stubs).
const fora = (process.env.VITE_PROVISORIO || '').split(',').filter(Boolean);
const caminho = { 'car-showroom': '/src/car/showroom.js', road: '/src/world/road/index.js', structures: '/src/world/structures/index.js', nature: '/src/world/nature/index.js' };
const ignorar = { name: 'provisorio', enforce: 'pre', load(id) { if (fora.some((m) => id.split('?')[0].endsWith(caminho[m] || `/src/${m}/index.js`))) return 'export default null;'; } };

// ---------- telemóvel: ficheiros com impressão digital na morada, pedidos adiantados e service worker ----------
const raiz = fileURLToPath(new URL('.', import.meta.url)), publico = raiz + 'public/', digital = (b) => createHash('sha1').update(b).digest('hex').slice(0, 8);
const anda = (d) => (existsSync(publico + d) ? readdirSync(publico + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? anda(`${d}/${e.name}`) : [`${d}/${e.name}`])) : []);
/** Só o que o telemóvel pede: versões pequenas, letras dos carros e o índice do modelo leve. */
const versoes = () => Object.fromEntries([...anda('m'), ...anda('assets/textures/car/fonts'), 'assets/models/f1_leve.bin'].map((f) => [f, digital(readFileSync(publico + f))]));
const CARTAO = [
  ['<html lang="pt-PT">', '<html lang="en">'], ['content="pt_PT"', 'content="en_GB"'], ['/convite.jpg', '/convite-en.jpg'], ['APEX 17: vem correr', 'APEX 17: come and race'],
  ['Corridas de monolugares em 3D: sozinho, a dois no mesmo teclado ou com amigos, cada um no seu computador ou telemóvel.', '3D single-seater racing: solo, two players on one keyboard, or online with friends, each on their own computer or phone.'],
  ['Corridas em 3D no browser, no computador ou no telemóvel. Abre o link, escolhe o carro e entra.', '3D racing in your browser, on computer or phone. Open the link, pick a car and join.'],
];
function telemovel(V) {
  return {
    name: 'telemovel', apply: 'build',
    transformIndexHtml: { order: 'post', handler(html, { bundle }) {
      // no telemóvel cada pedido em cadeia custa uma ida e volta: o código e o carro pedem-se todos ao mesmo tempo, logo no início
      const js = Object.keys(bundle || {}).filter((f) => f.endsWith('.js') && !/\/(podio|noite|RoomEnvironment|index)-/.test(f)), carro = 'm/models/f1.glb.gz', l = [...js, ...(V[carro] ? [`${carro}?v=${V[carro]}`] : [])];
      return html.replace('</title>', `</title>\n  <script>(function(q){if(q==='0'||(q!=='1'&&!(navigator.maxTouchPoints&&matchMedia('(pointer: coarse)').matches)))return;${JSON.stringify(l)}.forEach(function(f){if(!/js$/.test(f)){window.__cedo={};window.__cedo[new URL(f,location.href).href]=fetch(f).catch(function(){});return}var l=document.createElement('link');l.rel='modulepreload';l.crossOrigin='anonymous';l.href=f;document.head.appendChild(l)})})(new URLSearchParams(location.search).get('movel'))</script>`);
    } },
    generateBundle: { order: 'post', handler(_, bundle) {
      const codigo = Object.keys(bundle).filter((f) => /\.(js|css|woff2)$/.test(f)).sort(), letras = anda('assets/fonts').filter((f) => f.endsWith('.woff2')), entrada = Object.values(bundle).find((c) => c.isEntry)?.fileName, ficheiros = Object.entries(V).map(([f, v]) => `${f}?v=${v}`);
      const dados = { versao: digital(JSON.stringify([codigo, ficheiros, letras])), entrada, codigo, letras, ficheiros };
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync(raiz + 'src/core/sw.js', 'utf8').replace('/*DADOS*/ null', () => JSON.stringify(dados)) });
    } },
    // /en: a mesma página com o cartão do link em inglês. Ao abrir, a morada passa a ser a do costume e o jogo fica em inglês (src/core/lingua.js)
    writeBundle({ dir }) {
      let p = readFileSync(dir + '/index.html', 'utf8'); for (const [pt, en] of CARTAO) { if (!p.includes(pt)) throw new Error('index.html mudou: falta ' + pt); p = p.replaceAll(pt, en); }
      writeFileSync(dir + '/en.html', p.replace('</title>', "</title>\n  <script>history.replaceState(null,'','./'+location.search+location.hash)</script>"));
    },
  };
}

// HMR desligado de propósito: vários harnesses headless correm em paralelo e não podem recarregar a meio.
export default defineConfig(({ command }) => {
  const V = command === 'build' ? versoes() : {};
  return {
    base: './',
    define: { __VERSOES__: JSON.stringify(V) },
    plugins: [ignorar, telemovel(V)],
    server: { host: '127.0.0.1', port: 5173, strictPort: true, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    build: { target: 'es2022', outDir: 'dist', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  };
});
