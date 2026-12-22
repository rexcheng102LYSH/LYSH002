import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { GitControlService } from './server/git-service.mjs';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function gitControlVitePlugin(repoRoot) {
  const gitService = new GitControlService(repoRoot);

  return {
    name: 'lysh-in-game-git-control',
    configureServer(server) {
      server.middlewares.use('/api/git', async (req, res, next) => {
        if (!req.url) {
          next();
          return;
        }
        const url = new URL(req.url, 'http://localhost');
        const route = url.pathname;

        const sendJson = (statusCode, data) => {
          res.statusCode = statusCode;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(data));
        };

        try {
          if (req.method === 'GET' && route === '/status') {
            sendJson(200, await gitService.getStatus());
            return;
          }
          if (req.method === 'GET' && route === '/history') {
            const limit = Number(url.searchParams.get('limit') || 30);
            sendJson(200, await gitService.getHistory(limit));
            return;
          }
          if (req.method === 'POST' && route === '/snapshot') {
            const body = await readJsonBody(req);
            sendJson(200, await gitService.createSnapshot(body));
            return;
          }
          if (req.method === 'POST' && route === '/pull') {
            const body = await readJsonBody(req);
            sendJson(200, await gitService.pullUpdate(body));
            return;
          }
          if (req.method === 'GET' && route === '/rollback-preview') {
            const targetHash = url.searchParams.get('targetHash') || '';
            sendJson(200, await gitService.getRollbackPreview({ targetHash }));
            return;
          }
          if (req.method === 'POST' && route === '/rollback') {
            const body = await readJsonBody(req);
            sendJson(200, await gitService.rollback(body));
            return;
          }
          if (req.method === 'POST' && route === '/remote') {
            const body = await readJsonBody(req);
            sendJson(200, await gitService.setRemote(body));
            return;
          }
          if (req.method === 'POST' && route === '/push') {
            const body = await readJsonBody(req);
            sendJson(200, await gitService.pushCurrent(body));
            return;
          }
          if (req.method === 'POST' && route === '/checkout') {
            const body = await readJsonBody(req);
            sendJson(200, await gitService.checkoutBranch(body));
            return;
          }
          sendJson(404, { ok: false, error: `Unknown git endpoint: ${route}` });
        } catch (err) {
          sendJson(500, { ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), gitControlVitePlugin(process.cwd())],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
