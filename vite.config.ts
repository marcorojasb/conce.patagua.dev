import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// En Cloudflare, api/stop-arrivals.ts, api/route-vehicles.ts y api/card-balance.ts
// los monta el Worker (worker/index.ts). En `npm run dev` se montan los mismos handlers como
// middleware, así el visor local funciona igual; leen TRANSAPP_PHONE_ID y
// BUSAPP_BALANCE_LOOKUP del entorno o de un .env.local (nunca commiteado).
const API_HANDLERS = ['stop-arrivals', 'route-vehicles', 'card-balance'];
const API_METHODS = ['GET', 'POST'] as const;
const MAX_DEV_BODY_BYTES = 4_096;

function liveApi(env: Record<string, string>): Plugin {
  return {
    name: 'live-api',
    configureServer(server) {
      // Asignar `undefined` a process.env lo convierte en el texto "undefined".
      for (const name of ['TRANSAPP_PHONE_ID', 'BUSAPP_BALANCE_LOOKUP']) {
        if (!process.env[name] && env[name]) process.env[name] = env[name];
      }
      for (const name of API_HANDLERS) {
        server.middlewares.use(`/api/${name}`, async (req, res) => {
          try {
            const mod = await server.ssrLoadModule(`/api/${name}.ts`);
            // Como el Worker, que solo expone los métodos que exporta cada handler.
            const method = API_METHODS.find((m) => m === req.method && typeof mod[m] === 'function');
            if (!method) {
              res.statusCode = 405;
              res.setHeader('allow', API_METHODS.filter((m) => typeof mod[m] === 'function').join(', '));
              res.end();
              return;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            if (method === 'POST') {
              for await (const chunk of req) {
                size += (chunk as Buffer).length;
                if (size > MAX_DEV_BODY_BYTES) break;
                chunks.push(chunk as Buffer);
              }
            }
            const headers = new Headers();
            for (const [key, value] of Object.entries(req.headers)) {
              if (typeof value === 'string') headers.set(key, value);
            }
            const response: Response = await mod[method](
              new Request(`http://${req.headers.host ?? 'localhost'}${req.originalUrl}`, {
                method,
                headers,
                body: method === 'POST' ? Buffer.concat(chunks) : undefined,
              }),
            );
            res.statusCode = response.status;
            response.headers.forEach((value, key) => res.setHeader(key, value));
            res.end(await response.text());
          } catch (err) {
            res.statusCode = 500;
            res.end(String(err));
          }
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), liveApi(loadEnv(mode, process.cwd(), ''))],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}));
