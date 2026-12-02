import { defineConfig, loadEnv, type Plugin } from 'vite';
import { resolve } from 'node:path';

/** `/world` sert la page du village (world.html), comme la réécriture de vercel.json. */
const worldPage = (): Plugin => {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url && /^\/world(\/|\?|$)/.test(req.url) && !req.url.startsWith('/world.html')) {
      req.url = '/world.html' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '');
    }
    next();
  };
  return {
    name: 'world-page',
    configureServer: (server) => void server.middlewares.use(rewrite),
    configurePreviewServer: (server) => void server.middlewares.use(rewrite),
  };
};

// En développement, l'API Breign est servie via un proxy local (`/breign-api`) pour éviter
// les soucis de CORS depuis le navigateur. La cible se règle avec BREIGN_API_TARGET.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.BREIGN_API_TARGET || 'https://api.breign.eu';
  return {
    plugins: [worldPage()],
    // 127.0.0.1 plutôt que localhost : c'est l'adresse de retour de « Se connecter avec Breign »
    // (loopback OAuth, RFC 8252), et Node peut sinon n'écouter que sur ::1.
    server: {
      host: '127.0.0.1',
      proxy: {
        '/breign-api': {
          target,
          changeOrigin: true,
          secure: true,
          ws: true, // web socket des applications (/apps/{appId}/…/sockets)
          rewrite: (path) => path.replace(/^\/breign-api/, ''),
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      proxy: {
        '/breign-api': {
          target,
          changeOrigin: true,
          ws: true,
          rewrite: (path) => path.replace(/^\/breign-api/, ''),
        },
      },
    },
    optimizeDeps: { include: ['@breign/client'] },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 2000,
      // Deux pages : l'avatar (/) et le village (/world).
      rollupOptions: { input: { main: resolve(__dirname, 'index.html'), world: resolve(__dirname, 'world.html') } },
    },
  };
});
