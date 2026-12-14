// El mapa base del visor (src/lib/basemap-style.ts: teselas de OpenFreeMap con
// el estilo propio en tema claro) dibujado por MapLibre en un Chromium sin
// ventana, para el fondo de las piezas con mapa. Sale en dos imágenes con la
// misma cámara: el fondo (tierra, agua, parques, edificios, calles) y los
// rótulos sobre transparente. La pieza pone lo suyo entre las dos: el desvío
// encima de las calles y los nombres de las calles encima del desvío, como en
// el visor.
//
// La cámara se pasa entera (centro, zoom, tamaño y densidad de píxeles) y se
// proyecta con mercatorProjector: así lo que dibuja la pieza cae justo sobre
// las calles de la imagen. El zoom es el de MapLibre (teselas de 512 px).
//
// Las letras de los rótulos son las del mapa base (Noto Sans de OpenFreeMap),
// a la densidad que se pida: con 3,2 los rótulos de 10,5 px quedan en 34 px,
// el texto más chico que admite una pieza (SHARE_MIN_TEXT).
//
// Las calles que nombra el aviso pueden ir con su nombre donde pasa el
// desvío (BasemapLabel): un rótulo por calle, en el punto y con el giro que se
// pide (share-map.ts, labelAnchor), al lado de la línea, en negrita y antes
// que los demás; esas calles no llevan el rótulo de siempre.
//
// Lo que dibuja la pieza encima del fondo va como cuadrados invisibles
// (share-map.ts, drawingObstacles) que se ubican antes que los rótulos del
// mapa base: ninguno queda encima del desvío o del taco, con su halo blanco
// cortando la línea o tapando un paradero; MapLibre los corre a otro lugar de
// su calle o no los pone.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { StyleSpecification } from 'maplibre-gl';
import { chromium, type Browser, type Page } from 'playwright';
import type { ShareMapObstacle } from '../../src/brand/share-map.ts';

const require = createRequire(import.meta.url);
const MAPLIBRE_DIR = dirname(require.resolve('maplibre-gl/dist/maplibre-gl.css'));
/** Origen propio de la página: sirve MapLibre desde node_modules; las teselas van a OpenFreeMap. */
const ORIGIN = 'http://mapa-base.rrss';
/** Lo más que se espera a que MapLibre termine de dibujar (teselas y letras por la red). */
const IDLE_TIMEOUT_MS = 60_000;

/** La cámara del mapa: centro [lng, lat], zoom de MapLibre, tamaño en px CSS y px de la imagen por px CSS. */
export interface BasemapView {
  center: readonly [number, number];
  zoom: number;
  width: number;
  height: number;
  pixelRatio: number;
}

/** El nombre de una calle del aviso: el punto de su línea bajo el centro del nombre, [lat, lng], y el giro del texto en grados. */
export interface BasemapLabel {
  /** El nombre como va en el mapa base; se muestra `text` si va otro («Av. Chacabuco»). */
  name: string;
  text?: string;
  at: readonly [number, number];
  angle: number;
  /** De qué lado de la línea: 1 arriba del texto, -1 abajo. */
  side: 1 | -1;
}

/** Cuerpo de los nombres de las calles del aviso, en px CSS: con la densidad de la pieza (3,25), unos 37 px. */
export const LABEL_TEXT_SIZE = 11.5;
/** Cuánto se separa el nombre de una calle del aviso de la línea que la dibuja, en em: queda al lado, no encima. */
export const LABEL_OFFSET_EM = 1.25;

/** PNG del fondo y de los rótulos (transparente), de width × pixelRatio por height × pixelRatio. */
export interface BasemapImages {
  base: Buffer;
  labels: Buffer;
}

/**
 * Las clases de transportation_name por donde anda una micro: sin senderos,
 * ciclovías, huellas ni vías del tren, que van al lado de una avenida con su
 * propio nombre («Ciclovía Avenida Andalién») y le quitarían el paradero.
 */
const STREET_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'busway'];

/** Una calle con nombre del mapa base (capa transportation_name de OpenMapTiles), en trozos [lat, lng]. */
export interface BasemapStreet {
  name: string;
  lines: Array<Array<[number, number]>>;
  /** Solo pistas exclusivas para buses («Corredor de Transporte Público Avenida Paicaví»): no es el nombre que se dice. */
  busway?: boolean;
}

export interface BasemapRenderer {
  /**
   * Con `labels`, el nombre de esas calles va sobre su trozo (y no en otro
   * lado); con `obstacles`, ningún rótulo pisa esos cuadrados.
   */
  render(view: BasemapView, labels?: readonly BasemapLabel[], obstacles?: readonly ShareMapObstacle[]): Promise<BasemapImages>;
  /**
   * Las calles con nombre de [sur, oeste, norte, este] por donde anda una
   * micro (STREET_CLASSES), de las teselas de zoom 14 (las únicas con todas
   * las calles; más lejos quedan solo las grandes).
   */
  streets(bbox: readonly [number, number, number, number]): Promise<BasemapStreet[]>;
  close(): Promise<void>;
}

/** Zoom de las teselas con todas las calles con nombre. */
const STREETS_ZOOM = 14;
/** Lo más grande del mapa con que se piden las calles, en px CSS: a zoom 14, unos 7,6 km. */
const STREETS_MAX_PX = 2000;

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="/maplibre-gl.css">
<style>html,body{margin:0;background:transparent}#map{position:absolute;left:0;top:0}</style></head>
<body><div id="map"></div>
<script type="module">
import * as maplibregl from '/maplibre-gl.mjs';
maplibregl.setWorkerUrl('${ORIGIN}/maplibre-gl-worker.mjs');
window.maplibregl = maplibregl;
window.mapReady = true;
</script></body></html>`;

const FILES: Record<string, { file: string; type: string }> = {
  '/maplibre-gl.mjs': { file: 'maplibre-gl.mjs', type: 'text/javascript' },
  '/maplibre-gl-worker.mjs': { file: 'maplibre-gl-worker.mjs', type: 'text/javascript' },
  '/maplibre-gl.css': { file: 'maplibre-gl.css', type: 'text/css' },
};

/**
 * Cada cuántos px CSS se intenta poner el nombre de una calle. El mapa de una
 * pieza mide unos 290 px CSS de ancho: con el espaciado del visor (300 a 400)
 * cada calle tendría un solo intento, que el borde corta a menudo, y los
 * rótulos cortados no van (keepWholeLabels). Con más intentos, más calles
 * quedan con su nombre entero; los choques los sigue evitando MapLibre.
 */
const PIECE_SYMBOL_SPACING = 120;

/** Las capas del estilo con los nombres de las calles (src/lib/basemap-style.ts). */
const ROAD_NAME_LAYERS = ['road-name-minor', 'road-name-major'];
/** Tinta de los nombres de las calles del aviso (zinc 800): más oscura que la de las demás. */
const LABEL_INK = '#27272a';
/** La imagen de los cuadrados que esquivan los rótulos: un píxel transparente, del lado que pide cada uno (icon-size). */
const OBSTACLE_IMAGE = 'piece-obstacle';

/**
 * El estilo con solo el fondo (sin rótulos) o solo los rótulos (sin fondo ni
 * rellenos, con más intentos por calle). Con `labels`, los rótulos suman el
 * nombre de cada una de esas calles donde se pide, arriba de todo (MapLibre
 * ubica primero las capas de más arriba), y sacan esos nombres de las capas
 * de calles. Con `obstacles`, debajo de esos nombres y encima de los demás
 * rótulos, un símbolo invisible por cuadrado que los demás no pueden pisar.
 */
export function basemapPart(
  style: StyleSpecification,
  part: 'base' | 'labels',
  labels: readonly BasemapLabel[] = [],
  obstacles: readonly ShareMapObstacle[] = [],
): StyleSpecification {
  if (part === 'base') return { ...style, layers: style.layers.filter((layer) => layer.type !== 'symbol') };
  const names = labels.map((l) => l.name);
  const layers = style.layers.flatMap((layer): StyleSpecification['layers'] => {
    if (layer.type !== 'symbol') return [];
    let out = layer;
    if (names.length > 0 && ROAD_NAME_LAYERS.includes(layer.id)) {
      out = { ...out, filter: ['all', out.filter ?? true, ['!', ['in', ['get', 'name'], ['literal', names]]]] as never };
    }
    const layout = out.layout ?? {};
    if (layout['symbol-placement'] !== 'line') return [out];
    const spacing = typeof layout['symbol-spacing'] === 'number' ? layout['symbol-spacing'] : 250;
    return [{ ...out, layout: { ...layout, 'symbol-spacing': Math.min(spacing, PIECE_SYMBOL_SPACING) } }];
  });
  const sources: StyleSpecification['sources'] = { ...style.sources };
  if (obstacles.length > 0) {
    sources['piece-obstacles'] = {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: obstacles.map((o) => ({
          type: 'Feature',
          properties: { size: o.size },
          geometry: { type: 'Point', coordinates: [o.at[1], o.at[0]] },
        })),
      },
    };
    layers.push({
      id: 'piece-drawing',
      type: 'symbol',
      source: 'piece-obstacles',
      layout: {
        'icon-image': OBSTACLE_IMAGE,
        'icon-size': ['get', 'size'],
        // Van todos, aunque se toquen entre ellos; los rótulos que vienen después no los pueden pisar.
        'icon-allow-overlap': true,
      },
      paint: { 'icon-opacity': 0 },
    });
  }
  if (labels.length === 0) return { ...style, sources, layers };
  const major = style.layers.find((layer) => layer.id === 'road-name-major');
  const majorPaint = major?.type === 'symbol' ? (major.paint ?? {}) : {};
  return {
    ...style,
    sources: {
      ...sources,
      'piece-labels': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: labels.map((l) => ({
            type: 'Feature',
            properties: { name: l.text ?? l.name, angle: l.angle, offset: [0, -LABEL_OFFSET_EM * l.side] },
            geometry: { type: 'Point', coordinates: [l.at[1], l.at[0]] },
          })),
        },
      },
    },
    layers: [
      ...layers,
      {
        id: 'piece-street-names',
        type: 'symbol',
        source: 'piece-labels',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': LABEL_TEXT_SIZE,
          'text-rotate': ['get', 'angle'],
          'text-offset': ['array', 'number', 2, ['get', 'offset']],
          'text-anchor': 'center',
          // En un renglón, sea del largo que sea.
          'text-max-width': 100,
          // Va siempre (el lugar ya se eligió libre: share-map.ts, labelAnchor); los demás rótulos lo esquivan.
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': LABEL_INK,
          'text-halo-color': majorPaint['text-halo-color'] ?? '#ffffff',
          'text-halo-width': 1.6,
          'text-halo-blur': 0.4,
        },
      },
    ],
  };
}

/** Una página con MapLibre servido desde node_modules, en un Chromium sin ventana (propio, si no se pasa uno). */
async function openMapPage(browser?: Browser): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  const own = !browser;
  const b =
    browser ??
    (await chromium.launch({
      // WebGL por software donde no hay tarjeta (el contenedor, GitHub Actions): MapLibre lo necesita.
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
  const context = await b.newContext({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1 });
  const page: Page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html', body: PAGE });
    const served = FILES[pathname];
    if (!served) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: served.type, body: readFileSync(join(MAPLIBRE_DIR, served.file)) });
  });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => (window as unknown as { mapReady?: boolean }).mapReady === true);
  return {
    page,
    errors,
    async close() {
      await context.close();
      if (own) await b.close();
    },
  };
}

export async function openBasemapRenderer(style: StyleSpecification, browser?: Browser): Promise<BasemapRenderer> {
  const { page, errors, close } = await openMapPage(browser);

  return {
    async render(view, labels = [], obstacles = []) {
      // Solo cuentan los errores de esta pieza: uno de antes no echa a perder las siguientes.
      errors.length = 0;
      const images: Partial<Record<'base' | 'labels', Buffer>> = {};
      for (const part of ['base', 'labels'] as const) {
        const dataUrl = await page.evaluate(
          // El estilo va como texto: con el objeto, los tipos de page.evaluate no terminan de resolverse (TS2589).
          async ({ styleText, view: v, timeout, obstacleImage }) => {
            type Lib = typeof import('maplibre-gl');
            const lib = (window as unknown as { maplibregl: Lib }).maplibregl;
            const container = document.getElementById('map')!;
            container.style.width = `${v.width}px`;
            container.style.height = `${v.height}px`;
            const map = new lib.Map({
              container,
              style: JSON.parse(styleText),
              center: [v.center[0], v.center[1]],
              zoom: v.zoom,
              pixelRatio: v.pixelRatio,
              interactive: false,
              attributionControl: false,
              fadeDuration: 0,
              canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
            });
            // El píxel transparente de los cuadrados que esquivan los rótulos (basemapPart).
            map.setMissingStyleImageResolver((id) => {
              if (id === obstacleImage && !map.hasImage(id)) map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
            });
            try {
              await new Promise<void>((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('MapLibre no terminó de dibujar')), timeout);
                map.once('idle', () => {
                  clearTimeout(timer);
                  resolve();
                });
                map.on('error', (event) => console.error(String(event.error?.message ?? event.error)));
              });
              return map.getCanvas().toDataURL('image/png');
            } finally {
              map.remove();
            }
          },
          { styleText: JSON.stringify(basemapPart(style, part, labels, obstacles)), view, timeout: IDLE_TIMEOUT_MS, obstacleImage: OBSTACLE_IMAGE },
        );
        images[part] = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
      }
      if (errors.length > 0) throw new Error(`MapLibre: ${errors.join('; ')}`);
      return { base: images.base!, labels: images.labels! };
    },
    async streets(bbox) {
      const [south, west, north, east] = bbox;
      // El tamaño del mapa que cubre el recuadro a zoom 14 (teselas de 512 px), con un poco de margen.
      const worldX = (lng: number) => (lng + 180) / 360;
      const worldY = (lat: number) => {
        const s = Math.sin((lat * Math.PI) / 180);
        return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
      };
      const scale = 512 * 2 ** STREETS_ZOOM;
      const width = Math.min(STREETS_MAX_PX, Math.ceil((worldX(east) - worldX(west)) * scale) + 200);
      const height = Math.min(STREETS_MAX_PX, Math.ceil((worldY(south) - worldY(north)) * scale) + 200);
      const found = await page.evaluate(
        async ({ styleText, center, zoom, width: w, height: h, timeout, roads }) => {
          type Lib = typeof import('maplibre-gl');
          const lib = (window as unknown as { maplibregl: Lib }).maplibregl;
          const container = document.getElementById('map')!;
          container.style.width = `${w}px`;
          container.style.height = `${h}px`;
          const map = new lib.Map({ container, style: JSON.parse(styleText), center, zoom, pixelRatio: 1, interactive: false, attributionControl: false, fadeDuration: 0 });
          try {
            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('MapLibre no cargó las calles')), timeout);
              map.once('idle', () => {
                clearTimeout(timer);
                resolve();
              });
            });
            const out: Array<{ name: string; lines: Array<Array<[number, number]>>; busway: boolean }> = [];
            for (const feature of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation_name' })) {
              const name = feature.properties?.name;
              const kind = String(feature.properties?.class);
              if (typeof name !== 'string' || !name.trim() || !roads.includes(kind)) continue;
              const g = feature.geometry;
              const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
              out.push({ name: name.trim(), lines: parts.map((line) => line.map(([lng, lat]) => [lat, lng] as [number, number])), busway: kind === 'busway' });
            }
            return out;
          } finally {
            map.remove();
          }
        },
        {
          styleText: JSON.stringify(basemapPart(style, 'base')),
          center: [(west + east) / 2, (south + north) / 2] as [number, number],
          zoom: STREETS_ZOOM,
          width,
          height,
          timeout: IDLE_TIMEOUT_MS,
          roads: STREET_CLASSES,
        },
      );
      // Una calle por nombre, con todos sus trozos; es de buses si todos lo son.
      const byName = new Map<string, BasemapStreet>();
      for (const street of found) {
        const known = byName.get(street.name);
        if (known) {
          known.lines.push(...street.lines);
          known.busway &&= street.busway;
        } else byName.set(street.name, { ...street });
      }
      return [...byName.values()].map(({ busway, ...street }) => (busway ? { ...street, busway } : street));
    },
    close,
  };
}

/** El fondo del mapa base para muchos cuadros con cámaras distintas (un video), en JPEG. */
export interface BasemapCamera {
  render(center: readonly [number, number], zoom: number): Promise<Buffer>;
  close(): Promise<void>;
}

/**
 * Un solo mapa abierto, solo con el fondo (sin rótulos: los del video los
 * pone el video, para que no salten de un cuadro a otro), del tamaño en px
 * CSS y la densidad que se pidan: cada cuadro mueve la cámara y espera a que
 * termine de dibujar. Las teselas ya bajadas quedan en el navegador, así que
 * acercarse o alejarse de a poco no las vuelve a pedir.
 */
export async function openBasemapCamera(style: StyleSpecification, size: { width: number; height: number; pixelRatio: number }, browser?: Browser): Promise<BasemapCamera> {
  const { page, errors, close } = await openMapPage(browser);
  await page.evaluate(
    ({ styleText, size: v }) => {
      type Lib = typeof import('maplibre-gl');
      const lib = (window as unknown as { maplibregl: Lib }).maplibregl;
      const container = document.getElementById('map')!;
      container.style.width = `${v.width}px`;
      container.style.height = `${v.height}px`;
      const map = new lib.Map({
        container,
        style: JSON.parse(styleText),
        center: [0, 0],
        zoom: 1,
        pixelRatio: v.pixelRatio,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      });
      map.on('error', (event) => console.error(String(event.error?.message ?? event.error)));
      (window as unknown as { videoMap: unknown }).videoMap = map;
    },
    { styleText: JSON.stringify(basemapPart(style, 'base')), size },
  );
  return {
    async render(center, zoom) {
      errors.length = 0;
      const dataUrl = await page.evaluate(
        async ({ center: c, zoom: z, timeout }) => {
          const map = (window as unknown as { videoMap: import('maplibre-gl').Map }).videoMap;
          map.jumpTo({ center: [c[0], c[1]], zoom: z });
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('MapLibre no terminó de dibujar')), timeout);
            map.once('idle', () => {
              clearTimeout(timer);
              resolve();
            });
            map.triggerRepaint();
          });
          return map.getCanvas().toDataURL('image/jpeg', 0.95);
        },
        { center: [center[0], center[1]] as [number, number], zoom, timeout: IDLE_TIMEOUT_MS },
      );
      if (errors.length > 0) throw new Error(`MapLibre: ${errors.join('; ')}`);
      return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    },
    close,
  };
}
