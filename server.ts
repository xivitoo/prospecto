import express, {type Request, type Response} from 'express';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CIMA_BASE_URL = 'https://cima.aemps.es/cima/rest';
const ALLOWED_CIMA_PATHS = new Set([
  '/medicamentos',
  '/medicamento',
  '/docSegmentado/contenido/2',
]);
const ALLOWED_QUERY_PARAMS = new Set([
  'nombre',
  'practiv1',
  'cn',
  'nregistro',
  'pagina',
  'tamanioPagina',
  'comerc',
]);

function validateAndBuildCimaUrl(subPath: string, query: Request['query']): URL | null {
  const normalizedPath = subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (!ALLOWED_CIMA_PATHS.has(normalizedPath)) {
    return null;
  }

  const target = new URL(`${CIMA_BASE_URL}${normalizedPath}`);

  for (const [key, rawVal] of Object.entries(query)) {
    if (!ALLOWED_QUERY_PARAMS.has(key)) continue;
    const value = Array.isArray(rawVal) ? String(rawVal[0] ?? '') : String(rawVal ?? '');
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 120) continue;

    if (key === 'nregistro' && !/^[0-9A-Za-z_-]{1,24}$/.test(trimmed)) {
      return null;
    }
    if (key === 'cn' && !/^[0-9]{4,8}$/.test(trimmed)) {
      return null;
    }
    if ((key === 'pagina' || key === 'tamanioPagina') && !/^[0-9]{1,4}$/.test(trimmed)) {
      return null;
    }
    target.searchParams.set(key, trimmed);
  }

  return target;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');

  // Strict CIMA AEMPS local proxy
  app.get('/api/cima/*', async (req: Request, res: Response) => {
    const subPath = req.path.replace(/^\/api\/cima/, '');
    const upstreamUrl = validateAndBuildCimaUrl(subPath, req.query);

    if (!upstreamUrl) {
      res.status(400).json({error: 'Ruta o parámetros no permitidos.'});
      return;
    }

    try {
      const upstream = await fetch(upstreamUrl.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Prospecto-PWA/1.0',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) {
        res.status(upstream.status).json({error: 'No se pudo completar la consulta oficial.'});
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
      const bodyText = await upstream.text();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.status(200).send(bodyText);
    } catch {
      res.status(502).json({error: 'Sin respuesta del servicio oficial.'});
    }
  });

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, {index: false}));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Prospecto server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
