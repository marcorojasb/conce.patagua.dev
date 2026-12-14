// La fábrica de piezas para redes que comparten scripts/rrss/avisos.ts (los
// avisos de ahora) y scripts/rrss/simulacro.ts (los de días ya pasados): el
// código del visor cargado con el SSR de Vite (src/lib/social-posts.ts,
// src/brand/share-card.ts, como en scripts/build-link-previews.ts), el mapa
// base de scripts/rrss/basemap.ts (MapLibre en Chromium sin ventana, con las
// teselas de OpenFreeMap) y las letras del visor, sin red.
//
// Cada pieza sale en publicación (4:5) e historia (9:16), en PNG para X y
// JPEG para Instagram, con sus textos (X, Instagram, texto alternativo y, si
// ya terminó, la respuesta) en textos.json.

import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createCanvas, GlobalFonts, loadImage, Path2D, type Image } from '@napi-rs/canvas';
import { createServer } from 'vite';
import type * as ShareCardModule from '../../src/brand/share-card.ts';
import type * as FeriasModule from '../../src/data/ferias.generated.ts';
import type * as RoutesModule from '../../src/data/routes.ts';
import type * as AnomaliesModule from '../../src/lib/anomalies.ts';
import type * as BasemapStyleModule from '../../src/lib/basemap-style.ts';
import type * as GpsDetoursModule from '../../src/lib/gps-detours.ts';
import type * as SocialPostsModule from '../../src/lib/social-posts.ts';
import type * as SocialSelectModule from '../../src/lib/social-select.ts';
import type * as AnomaliesFeedModule from '../../src/realtime/anomalies.ts';
import type * as GpsDetoursFeedModule from '../../src/realtime/gps-detours.ts';
import { drawingObstacles, keepWholeLabels, labelAnchors } from '../../src/brand/share-map.ts';
import { LABEL_OFFSET_EM, LABEL_TEXT_SIZE, openBasemapRenderer } from './basemap.ts';

export const ROOT = join(import.meta.dirname, '..', '..');
/** Lo más cerca del borde del mapa que va el nombre de una calle del aviso, en px de la imagen. */
const LABEL_MARGIN = 16;
/** Ancho medio de una letra de Noto Sans Bold, en em, algo de más: para saber si el nombre cabe. */
const LABEL_EM_PER_CHAR = 0.62;
/** En el mapa, «Avenida» va como en los letreros y los paraderos: «Av. Chacabuco». */
const mapStreetName = (name: string) => name.replace(/^Avenida\s+/, 'Av. ');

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
let fontsReady = false;
/** Las letras del visor en el lienzo de Node, una vez. */
export function registerFonts() {
  if (fontsReady) return;
  // Un alias por archivo, como en build-link-previews.ts: con el alias igual a la familia, el lienzo deja de elegir por peso.
  for (const [i, file] of FONTS.entries()) {
    if (!GlobalFonts.registerFromPath(require.resolve(file), `conce-rrss-${i}`)) throw new Error(`No se pudo cargar la letra ${file}`);
  }
  (globalThis as { Path2D?: unknown }).Path2D = Path2D;
  fontsReady = true;
}

export const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

export const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Los rótulos del mapa base sin los que la pieza cortaría: los que tocan el
 * borde del mapa, sus esquinas o la leyenda (keepWholeLabels).
 */
function wholeLabels(image: Image, map: NonNullable<ShareCardModule.ShareCardLayout['streetMap']>) {
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, image.width, image.height);
  // De px del lienzo de la pieza (desde la esquina del mapa) a px de la imagen.
  const sx = image.width / map.w;
  const sy = image.height / map.h;
  const covered = map.covered.map((r) => ({ x: r.x * sx, y: r.y * sy, w: r.w * sx, h: r.h * sy }));
  const erased = keepWholeLabels(data.data, image.width, image.height, { covered, radius: map.radius * sx });
  ctx.putImageData(data, 0, 0);
  return { canvas, erased };
}

/** Un borrador listo, con lo que se anota junto a sus textos (las calles que contó, para revisar por qué nombra las que nombra). */
export interface Draft {
  post: SocialPostsModule.SocialPost;
  extra: Record<string, unknown>;
}

/** Una carpeta para un borrador que no pisa la de otro de la misma corrida: si el nombre ya salió, suma «-2», «-3»… */
export function freeDir(used: Set<string>, dir: string): string {
  let out = dir;
  for (let n = 2; used.has(out); n++) out = `${dir}-${n}`;
  used.add(out);
  return out;
}

/** El mensaje de un error, para decir qué borrador no se pudo dibujar sin cortar la corrida. */
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function openFactory() {
  registerFonts();
  const vite = await createServer({
    root: ROOT,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  let renderer: Awaited<ReturnType<typeof openBasemapRenderer>> | null = null;
  try {
    const routes = (await vite.ssrLoadModule('/src/data/routes.ts')) as typeof RoutesModule;
    const share = (await vite.ssrLoadModule('/src/brand/share-card.ts')) as typeof ShareCardModule;
    const { basemapStyle } = (await vite.ssrLoadModule('/src/lib/basemap-style.ts')) as typeof BasemapStyleModule;
    const gpsDetours = (await vite.ssrLoadModule('/src/lib/gps-detours.ts')) as typeof GpsDetoursModule;
    const gpsDetoursFeed = (await vite.ssrLoadModule('/src/realtime/gps-detours.ts')) as typeof GpsDetoursFeedModule;
    const anomalies = (await vite.ssrLoadModule('/src/lib/anomalies.ts')) as typeof AnomaliesModule;
    const anomaliesFeed = (await vite.ssrLoadModule('/src/realtime/anomalies.ts')) as typeof AnomaliesFeedModule;
    const social = (await vite.ssrLoadModule('/src/lib/social-posts.ts')) as typeof SocialPostsModule;
    const select = (await vite.ssrLoadModule('/src/lib/social-select.ts')) as typeof SocialSelectModule;
    // Las ferias libres de hoy: un desvío junto a una no es nuevo, como en el visor.
    const { FERIAS: ferias } = (await vite.ssrLoadModule('/src/data/ferias.generated.ts')) as typeof FeriasModule;

    // Las micros llegan con un import dinámico (src/data/routes.ts).
    const deadline = Date.now() + 30_000;
    while (!routes.microRoutesReady) {
      if (Date.now() > deadline) throw new Error('No cargaron los recorridos GTFS');
      await new Promise((r) => setTimeout(r, 50));
    }
    renderer = await openBasemapRenderer(basemapStyle('light'));
    const basemap = renderer;

    /** Las calles con nombre del mapa base alrededor de lo que se dibuja. */
    const streetsAround = async (points: ReadonlyArray<readonly [number, number]>) => {
      if (points.length === 0) return [];
      const lats = points.map((p) => p[0]);
      const lngs = points.map((p) => p[1]);
      return basemap.streets([Math.min(...lats) - 0.003, Math.min(...lngs) - 0.003, Math.max(...lats) + 0.003, Math.max(...lngs) + 0.003]);
    };

    /** El borrador de un desvío, con las calles del mapa base: la de cada paradero y por dónde van. */
    const detourDraft = async (section: GpsDetoursModule.GpsDetourSection, now: number): Promise<Draft> => {
      const d = social.detourShareDrawing(section, routes.ROUTES);
      const streets = await streetsAround([...d.skipped.flat(), ...d.streets.flat(), ...d.stops, ...d.ends]);
      const calles = social.detourStreets(section, routes.ROUTES, streets);
      const post = social.detourPost(section, routes.ROUTES, now, calles);
      const round = (list: typeof calles.used) => list.map((s) => ({ name: s.name, meters: Math.round(s.meters) }));
      return {
        post,
        extra: {
          id: section.id,
          calles: { paraderos: section.stopIds.map((id, i) => `${gpsDetours.stopName(id)}: ${calles.stops[i] ?? '?'}`), porDondeVan: round(calles.used) },
        },
      };
    };

    /** El borrador de un taco, con las calles del mapa base: la de cada paradero y las que lo cruzan en sus puntas. */
    const tacoDraft = async (taco: AnomaliesModule.Taco, now: number): Promise<Draft> => {
      const d = social.tacoShareDrawing(taco, routes.ROUTES);
      const streets = await streetsAround([...d.trecho, ...d.stops]);
      const calles = social.tacoStreets(taco, routes.ROUTES, streets);
      const post = social.tacoPost(taco, routes.ROUTES, now, calles);
      return {
        post,
        extra: {
          id: taco.id,
          calles: {
            paraderos: taco.stopIds.map((id, i) => `${gpsDetours.stopName(id)}: ${calles.stops[i] ?? '?'}`),
            cruzaAlComienzo: calles.from?.name ?? null,
            cruzaAlFinal: calles.to?.name ?? null,
          },
        },
      };
    };

    /** La pieza en sus dos formatos, con el mapa base y los nombres de las calles que dice el aviso, y sus textos. */
    const writeDraft = async (dir: string, { post, extra }: Draft, capas = false) => {
      mkdirSync(dir, { recursive: true });
      for (const format of ['feed', 'historia'] as const) {
        const { width, height } = share.shareCardSize(format);
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
        // Primero sin mapa base, para saber con qué cámara pedirlo; después con él.
        const layout = share.paintShareCard(ctx, post.card, format);
        const map = layout.streetMap;
        if (!map) throw new Error(`${dir}: la pieza no trae mapa`);
        // Los nombres de las calles del aviso, cada uno en el trozo más largo de su calle que queda a la vista.
        const scale = (map.view.width * map.view.pixelRatio) / map.w;
        const covered = map.covered.map((r) => ({ x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale }));
        const size = LABEL_TEXT_SIZE * map.view.pixelRatio;
        // Sin tapar los puntos que dibuja la pieza ni montarse entre ellos, y cruzando las menos líneas que se pueda (con sus bordes blancos).
        const card = post.card;
        const drawn =
          card.kind === 'taco'
            ? { lines: [card.drawing.trecho], lineWidth: 34 * scale, dots: card.drawing.stops, dotRadius: 20 * scale }
            : {
                lines: [...card.drawing.route, ...card.drawing.skipped, ...card.drawing.streets],
                lineWidth: 30 * scale,
                dots: [...card.drawing.stops, ...card.drawing.ends],
                dotRadius: 19 * scale,
              };
        const texts = post.labels.map((l) => mapStreetName(l.name));
        const anchors = labelAnchors(
          post.labels.map((l, i) => ({ path: l.path, textLength: texts[i].length * LABEL_EM_PER_CHAR * size })),
          map.view,
          { textHeight: size * 1.1, offset: LABEL_OFFSET_EM * size, margin: LABEL_MARGIN, covered, drawn },
        );
        const streetLabels = post.labels.flatMap((l, i) => {
          const anchor = anchors[i];
          return anchor ? [{ name: l.name, text: texts[i], at: anchor.at, angle: anchor.angle, side: anchor.side }] : [];
        });
        // Ningún otro rótulo encima de lo que dibuja la pieza ni debajo de la leyenda.
        const images = await basemap.render(map.view, streetLabels, drawingObstacles(map.view, drawn, covered));
        const [base, rawLabels] = await Promise.all([loadImage(images.base), loadImage(images.labels)]);
        const labels = wholeLabels(rawLabels, map);
        if (capas) {
          writeFileSync(join(dir, `${format}-fondo.png`), images.base);
          writeFileSync(join(dir, `${format}-rotulos.png`), images.labels);
          writeFileSync(join(dir, `${format}-rotulos-enteros.png`), await labels.canvas.encode('png'));
          writeFileSync(join(dir, `${format}-camara.json`), `${JSON.stringify(map.view)}\n`);
          writeFileSync(join(dir, `${format}-nombres.json`), `${JSON.stringify({ candidatos: post.labels, puestos: streetLabels })}\n`);
        }
        const withBasemap = { view: map.view, base: base as unknown as CanvasImageSource, labels: labels.canvas as unknown as CanvasImageSource };
        share.paintShareCard(ctx, { ...post.card, basemap: withBasemap }, format);
        writeFileSync(join(dir, `${format}.png`), await canvas.encode('png'));
        writeFileSync(join(dir, `${format}.jpg`), await canvas.encode('jpeg', 92));
      }
      const texts = { ...extra, x: post.x, xLength: social.xLength(post.x), instagram: post.instagram, alt: post.alt, ended: post.ended };
      writeFileSync(join(dir, 'textos.json'), `${JSON.stringify(texts, null, 2)}\n`);
    };

    /** Un borrador en la página de revisión: sus dos formatos y sus textos. */
    const draftHtml = (relDir: string, post: SocialPostsModule.SocialPost, heading = post.card.title) => `<section>
  <h2>${escapeHtml(heading)}</h2>
  <div class="pieces"><img src="${escapeHtml(join(relDir, 'feed.png'))}" alt=""><img src="${escapeHtml(join(relDir, 'historia.png'))}" alt=""></div>
  <h3>X (${social.xLength(post.x)} de ${social.X_MAX})</h3><pre>${escapeHtml(post.x)}</pre>
  <h3>Instagram</h3><pre>${escapeHtml(post.instagram)}</pre>
  <h3>Texto alternativo</h3><pre>${escapeHtml(post.alt)}</pre>
  ${post.ended ? `<h3>Cuando termina (respuesta en X)</h3><pre>${escapeHtml(post.ended)}</pre>` : ''}
</section>`;

    return {
      routes,
      share,
      ferias,
      gpsDetours,
      gpsDetoursFeed,
      anomalies,
      anomaliesFeed,
      social,
      select,
      detourDraft,
      tacoDraft,
      writeDraft,
      draftHtml,
      async close() {
        await renderer?.close();
        await vite.close();
      },
    };
  } catch (error) {
    await renderer?.close();
    await vite.close();
    throw error;
  }
}

/** La página de revisión, con el estilo de siempre. */
export const reviewPage = (title: string, body: string) => `<!doctype html><html lang="es"><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{font:16px/1.5 Inter,system-ui,sans-serif;margin:2rem;max-width:1200px;color:#18181b}section{border-top:1px solid #e4e4e7;padding:1.5rem 0}
.pieces{display:flex;gap:1rem;align-items:flex-start}.pieces img{width:360px;border:1px solid #e4e4e7}pre{white-space:pre-wrap;background:#f4f4f5;padding:.75rem;border-radius:8px}
table{border-collapse:collapse}td,th{border-bottom:1px solid #e4e4e7;padding:.35rem .6rem;text-align:left;vertical-align:top}</style>
${body}
</html>\n`;
