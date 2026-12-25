import { defineConfig } from 'vite';

// PROVISORIO=render,road,... npm run build → deixa esses módulos de fora (o jogo usa a peça provisória de src/stubs).
const fora = (process.env.VITE_PROVISORIO || '').split(',').filter(Boolean);
const caminho = { 'car-showroom': '/src/car/showroom.js', road: '/src/world/road/index.js', structures: '/src/world/structures/index.js', nature: '/src/world/nature/index.js' };
const ignorar = { name: 'provisorio', enforce: 'pre', load(id) { if (fora.some((m) => id.split('?')[0].endsWith(caminho[m] || `/src/${m}/index.js`))) return 'export default null;'; } };

// HMR desligado de propósito: vários harnesses headless correm em paralelo e não podem recarregar a meio.
export default defineConfig({
  base: './',
  plugins: [ignorar],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  build: { target: 'es2022', outDir: 'dist', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
});
