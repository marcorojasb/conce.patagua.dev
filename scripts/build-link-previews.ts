// Vista previa del enlace de cada recorrido: después de `vite build`, dibuja
// para cada línea su pieza apaisada (paintLinkPreview, src/brand/share-card.ts)
// en dist/og/linea-<clave>.png y escribe dist/og/lineas.json, el índice que
// lee el Worker (worker/link-preview.ts) para poner título, descripción e
// imagen propios en `/?route=…`. Los rastreadores de WhatsApp, Telegram,
// Facebook o X no ejecutan JavaScript: lo que leen tiene que venir en el HTML.
//
// Corre dentro de `npm run build` (también en Workers Builds), así las
// imágenes salen siempre de los datos del build y no se guardan en el repo.
// El lienzo es @napi-rs/canvas (Skia, sin navegador) con Inter de inter-ui y
// JetBrains Mono y Roboto Condensed de @fontsource, las mismas letras del
// visor, sin red.
//
// Los módulos del visor usan el alias "@/": se cargan con el SSR de Vite.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createCanvas, GlobalFonts, Path2D } from '@napi-rs/canvas';
import { createServer } from 'vite';
import type * as ShareCardModule from '../src/brand/share-card.ts';
import type * as RouteShareCardModule from '../src/components/route-detail/route-share-card.ts';
import type * as RoutesModule from '../src/data/routes.ts';
import type * as GeographyModule from '../src/data/share-geography.generated.ts';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'dist', 'og');
/** Lo lee worker/link-preview.ts (LINK_PREVIEWS_PATH). */
const INDEX_FILE = 'lineas.json';

const require = createRequire(import.meta.url);
const FONTS = [
  'inter-ui/web/Inter-Regular.woff2',
  'inter-ui/web/Inter-Medium.woff2',
  'inter-ui/web/Inter-MediumItalic.woff2',
  'inter-ui/web/Inter-SemiBold.woff2',
  'inter-ui/web/Inter-Bold.woff2',
  '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2',
  '@fontsource/roboto-condensed/files/roboto-condensed-latin-500-normal.woff2',
  '@fontsource/roboto-condensed/files/roboto-condensed-latin-700-normal.woff2',
];
// Cada archivo con un alias propio: con el alias igual a la familia («Inter»),
// @napi-rs/canvas deja de elegir por peso y usa una sola cara para todo. Así,
// «600 44px Inter» busca la cara por la familia que trae el archivo.
for (const [i, file] of FONTS.entries()) {
  if (!GlobalFonts.registerFromPath(require.resolve(file), `conce-preview-${i}`)) throw new Error(`No se pudo cargar la letra ${file}`);
}
{
  const probe = createCanvas(10, 10).getContext('2d');
  const widths = [400, 500, 600, 700].map((weight) => {
    probe.font = `${weight} 40px Inter`;
    return probe.measureText('Concepción').width;
  });
  if (widths.some((w, i) => i > 0 && w <= widths[i - 1])) throw new Error(`Inter no cambia con el peso: ${widths.join(', ')}`);
}
// share-card.ts dibuja el isotipo y los pictogramas con Path2D, que en Node no existe.
(globalThis as { Path2D?: unknown }).Path2D = Path2D;

const started = Date.now();
const vite = await createServer({
  root: ROOT,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});

try {
  const routes = (await vite.ssrLoadModule('/src/data/routes.ts')) as typeof RoutesModule;
  const { paintLinkPreview, LINK_PREVIEW_SIZE } = (await vite.ssrLoadModule('/src/brand/share-card.ts')) as typeof ShareCardModule;
  const { routeLinkAliases, routeLinkPreview } = (await vite.ssrLoadModule(
    '/src/components/route-detail/route-share-card.ts',
  )) as typeof RouteShareCardModule;
  const { SHARE_GEOGRAPHY } = (await vite.ssrLoadModule('/src/data/share-geography.generated.ts')) as typeof GeographyModule;

  // Las micros llegan con un import dinámico (src/data/routes.ts).
  const deadline = Date.now() + 30_000;
  while (!routes.microRoutesReady) {
    if (Date.now() > deadline) throw new Error('No cargaron los recorridos GTFS');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  mkdirSync(OUT, { recursive: true });
  const now = new Date();
  const lines: Record<string, { title: string; description: string; image: string; alt: string }> = {};
  let bytes = 0;
  for (const route of routes.ROUTES) {
    const preview = routeLinkPreview(route, now);
    if (lines[preview.key]) throw new Error(`Dos recorridos con la clave ${preview.key}`);
    const canvas = createCanvas(LINK_PREVIEW_SIZE.width, LINK_PREVIEW_SIZE.height);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    const layout = paintLinkPreview(ctx, { ...preview.card, geography: SHARE_GEOGRAPHY });
    if (layout.map && !layout.map.geography) console.warn(`${route.code}: el mapa de la vista previa se sale de la geografía`);
    const png = await canvas.encode('png');
    // WhatsApp no muestra imágenes de más de 600 KB (y algunas versiones, de más de 300 KB).
    if (png.length > 300 * 1024) throw new Error(`${route.code}: la vista previa pesa ${Math.round(png.length / 1024)} KB`);
    const file = `linea-${preview.key.toLowerCase()}.png`;
    writeFileSync(join(OUT, file), png);
    bytes += png.length;
    // La versión cambia con la imagen: las redes guardan la imagen de una URL por mucho tiempo.
    const version = createHash('sha256').update(png).digest('hex').slice(0, 10);
    lines[preview.key] = { title: preview.title, description: preview.description, image: `/og/${file}?v=${version}`, alt: preview.alt };
  }
  writeFileSync(join(OUT, INDEX_FILE), JSON.stringify({ size: LINK_PREVIEW_SIZE, aliases: routeLinkAliases(routes.ROUTES), lines }));
  console.log(
    `${Object.keys(lines).length} vistas previas de enlace en dist/og/ (${Math.round(bytes / 1024)} KB, ${((Date.now() - started) / 1000).toFixed(1)} s)`,
  );
} finally {
  await vite.close();
}
