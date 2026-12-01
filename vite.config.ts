import tailwindcss from '@tailwindcss/vite';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';

function normalizeBase(raw?: string): string {
  const value = (raw || '/').trim();
  if (!value || value === '/') return '/';
  const withLeading = value.startsWith('/') ? value : `/${value}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function buildManifest(base: string) {
  return {
    id: base,
    name: 'Prospecto by XivIoT — Prospectos oficiales de medicamentos',
    short_name: 'Prospecto by XivIoT',
    description:
      'Consulta los prospectos oficiales de medicamentos (CIMA AEMPS) en lectura clara con Prospecto by XivIoT, incluso sin conexión.',
    lang: 'es',
    start_url: base,
    scope: base,
    display: 'standalone',
    orientation: 'portrait-primary',
    theme_color: '#0f0f0f',
    background_color: '#0f0f0f',
    categories: ['medical', 'health', 'utilities'],
    icons: [
      {
        src: `${base}pwa-192x192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${base}pwa-512x512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${base}pwa-maskable-512x512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: `${base}icon.svg`,
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}

function buildRobotsTxt(siteOrigin: string, base: string): string {
  const baseUrl = `${siteOrigin.replace(/\/$/, '')}${base}`;
  return `User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}sitemap.xml\n`;
}

function buildSitemapXml(siteOrigin: string, base: string): string {
  const baseUrl = `${siteOrigin.replace(/\/$/, '')}${base}`;
  const today = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
}

function prospectoPwaAssetsPlugin(base: string, siteOrigin: string): Plugin {
  return {
    name: 'prospecto-pwa-seo-assets',
    transformIndexHtml(html) {
      const canonical = `${siteOrigin.replace(/\/$/, '')}${base}`;
      return html
        .replace(/__BASE__/g, base)
        .replace(/__CANONICAL_URL__/g, canonical);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = (req.url || '').split('?')[0];
        if (reqPath === `${base}manifest.webmanifest` || reqPath === '/manifest.webmanifest') {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.end(JSON.stringify(buildManifest(base), null, 2));
          return;
        }
        if (reqPath === `${base}robots.txt` || reqPath === '/robots.txt') {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(buildRobotsTxt(siteOrigin, base));
          return;
        }
        if (reqPath === `${base}sitemap.xml` || reqPath === '/sitemap.xml') {
          res.setHeader('Content-Type', 'application/xml; charset=utf-8');
          res.end(buildSitemapXml(siteOrigin, base));
          return;
        }
        next();
      });
    },
    closeBundle(error?: Error) {
      if (error) return;
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;
      fs.writeFileSync(
        path.join(distDir, 'manifest.webmanifest'),
        JSON.stringify(buildManifest(base), null, 2),
        'utf-8',
      );
      fs.writeFileSync(path.join(distDir, 'robots.txt'), buildRobotsTxt(siteOrigin, base), 'utf-8');
      fs.writeFileSync(path.join(distDir, 'sitemap.xml'), buildSitemapXml(siteOrigin, base), 'utf-8');
    },
  };
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = normalizeBase(process.env.VITE_BASE_PATH || env.VITE_BASE_PATH || '/');
  const isGhPages = base === '/prospecto/';
  const siteOrigin = (
    process.env.VITE_SITE_URL ||
    env.VITE_SITE_URL ||
    (!isGhPages ? process.env.APP_URL || env.APP_URL : '') ||
    'https://xivitoo.github.io'
  ).replace(/\/$/, '');

  return {
    base,
    plugins: [
      tailwindcss(),
      prospectoPwaAssetsPlugin(base, siteOrigin),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
