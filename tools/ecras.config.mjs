// Compila só o banco de ensaio da interface, para tools/ecras.mjs.
import { fileURLToPath } from 'node:url';
export default { root: fileURLToPath(new URL('..', import.meta.url)), base: './', build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000, rollupOptions: { input: fileURLToPath(new URL('../dev/ui.html', import.meta.url)) } } };
