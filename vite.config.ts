import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** In dev, serve the Studio at /admin and /admin/ (Netlify already does this in production). */
const adminIndex = (): Plugin => ({
  name: 'admin-index',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/admin\/?(\?.*)?$/.test(req.url)) req.url = '/admin/index.html';
      next();
    });
  },
});

/**
 * In dev, POST /api/rewrite runs the Studio's AI helper locally (on Cloudflare Pages
 * the function in functions/api/rewrite.ts does this). The dev server only
 * listens on this computer, so no login check here. Key: ANTHROPIC_API_KEY in
 * .env.local (never committed), or an `ant auth login` profile.
 */
const aiRewriteDev = (): Plugin => ({
  name: 'ai-rewrite-dev',
  configureServer(server) {
    server.middlewares.use('/api/rewrite', async (req, res) => {
      const send = (status: number, data: unknown) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
      };
      if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
      try {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const { rewriteDescription } = (await server.ssrLoadModule('/server/rewrite.ts')) as typeof import('./server/rewrite');
        const result = await rewriteDescription(JSON.parse(raw || '{}'));
        if ('error' in result) send(result.status, { error: result.error });
        else send(200, result);
      } catch (err) {
        server.config.logger.error(`[ai-rewrite] ${String(err)}`);
        send(500, { error: 'The AI helper hit an error — see the terminal.' });
      }
    });
  },
});

export default defineConfig(({ mode }) => {
  // Make ANTHROPIC_API_KEY from .env.local available to the dev helper (not to the browser).
  const env = loadEnv(mode, process.cwd(), '');
  if (env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_API_KEY) process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY;

  return {
    // GitHub Pages serves the site from /<repo>/ — the deploy workflow sets BASE_PATH.
    base: process.env.BASE_PATH || '/',
    plugins: [react(), adminIndex(), aiRewriteDev()],
    define: {
      // Set IMAGE_CDN=cloudflare in the Cloudflare Pages project once Image Transformations are on.
      __IMAGE_CDN__: JSON.stringify(process.env.IMAGE_CDN === 'cloudflare'),
      // Set by GitHub Actions; empty locally. Used by src/lib/live.ts to spot newer publishes.
      __BUILD_SHA__: JSON.stringify(process.env.GITHUB_SHA ?? ''),
      __GH_REPO__: JSON.stringify(process.env.GITHUB_REPOSITORY ?? ''),
      __GH_BRANCH__: JSON.stringify(process.env.GITHUB_REF_NAME ?? 'main'),
    },
  };
});
