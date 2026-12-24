import { resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';

// One public listener. Socket.IO owns /socket.io, Nest owns /api and Next serves the UI.
export async function attachSite(app: NestExpressApplication) {
  const dir = resolve(__dirname, '../../web');
  const createNext = require('next');
  const web = createNext({
    dir,
    dev: false,
    hostname: '0.0.0.0',
    port: Number(process.env.PORT || 4000),
  });
  await web.prepare();
  const handle = web.getRequestHandler();
  app.setGlobalPrefix('api');
  app.use((req: IncomingMessage, res: ServerResponse, dispatch: () => void) => {
    const path = (req.url || '/').split('?')[0];
    if (path === '/health') req.url = '/api/health';
    if (path === '/health' || path === '/api' || path.startsWith('/api/'))
      return dispatch();
    if (path.startsWith('/kb-api/')) {
      res.statusCode = 404;
      res.end();
      return;
    }
    void Promise.resolve(handle(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('Website request failed');
    });
  });
}
