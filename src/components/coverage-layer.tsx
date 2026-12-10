// «Distancia al paradero» como un mapa de bandas translúcidas.
//
// Son ~11.000 celdas de una grilla regular (COVERAGE_STEP_DEG): antes cada una era un
// L.rectangle en el canvas compartido del mapa, y cada zoom o cambio de línea
// volvía a proyectarlas y pintarlas todas (~30 MB de heap y más de 1 s de zoom
// con la CPU frenada). Ahora se pintan una sola vez en una imagen, en
// proyección Mercator (las filas tienen la altura que tienen en el mapa, así
// que calzan exacto), y Leaflet solo la escala: un zoom no cuesta nada.
//
// La imagen no pinta cada celda como un cuadro: interpola la distancia entre
// los centros de celda y recién ahí la pasa a un paso de la escala
// (src/lib/coverage-raster.ts), así los bordes entre pasos y el contorno de
// la zona medida salen suaves, como curvas de nivel.
//
// Va en su propio panel debajo de los trazados, sin eventos
// (pointer-events: none): no recibe clics, así que no tapa líneas ni
// paraderos. El dataset se descarga recién la primera vez que se enciende.

import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { CoverageCell, Theme } from '@/types/transport';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { useCurrentTheme } from '@/hooks/use-theme';
import type { CoverageThreshold } from '@/types/ui-contracts';
import { coveragePainter, type Rgb } from '@/lib/coverage-raster';
import { COVERAGE_BINS, COVERAGE_OPACITY, COVERAGE_STEP_DEG, SEVERITY_COLOR, UNDERSERVED_MIN_M } from '@/lib/map-theme';
import { parseColor } from '@/lib/utils';

/**
 * Píxeles de imagen por celda a lo ancho. Con 8, a zoom 13 la imagen va casi
 * a su tamaño (una celda mide ~11 px en pantalla) y de más cerca el navegador
 * la estira suavizando: el borde de una banda se ve blando, no en escalones.
 */
const PX_PER_CELL = 8;
/** Cuánto pinta de corrido antes de soltar la página: la imagen tiene casi 5 millones de píxeles. */
const PAINT_SLICE_MS = 10;
const COVERAGE_PANE = 'coveragePane';
// Entre las teselas (200) y los trazados (overlayPane, 400).
const COVERAGE_PANE_Z = '350';

let cellsCache: readonly CoverageCell[] | null = null;
let cellsPromise: Promise<readonly CoverageCell[]> | null = null;
function loadCells(): Promise<readonly CoverageCell[]> {
  if (cellsCache) return Promise.resolve(cellsCache);
  cellsPromise ??= import('@/data/coverage.generated').then((mod) => {
    cellsCache = mod.COVERAGE_CELLS;
    return cellsCache;
  });
  return cellsPromise;
}

interface CoverageImage {
  url: string;
  bounds: L.LatLngBoundsExpression;
}

/** Suelta la página un momento (una tarea nueva, sin esperar al reloj: en una pestaña de fondo los temporizadores van a 1 s). */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

// Una imagen por umbral y tema, hecha una vez por visita.
const imageCache = new Map<string, Promise<CoverageImage>>();

async function paintCoverage(cells: readonly CoverageCell[], threshold: CoverageThreshold, theme: Theme): Promise<CoverageImage> {
  // Con «mal servidas», solo los pasos desde su umbral: los mismos que muestra la leyenda.
  const fromLevel = threshold === 'underserved' ? COVERAGE_BINS.findIndex((bin) => bin.min >= UNDERSERVED_MIN_M) : 0;
  const cuts = COVERAGE_BINS.slice(0, -1).map((bin) => bin.max);
  // Pasos de la escala de severidad (map-theme.ts), opacos: la opacidad va en la capa.
  const colors = COVERAGE_BINS.map((bin): Rgb => {
    const [r, g, b] = parseColor(SEVERITY_COLOR[theme][bin.level]) ?? [0, 0, 0];
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  });
  const painter = coveragePainter(cells, COVERAGE_STEP_DEG, PX_PER_CELL, cuts, colors, fromLevel);
  const canvas = document.createElement('canvas');
  canvas.width = painter.width;
  canvas.height = painter.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || painter.width === 0) throw new Error('Sin canvas 2D');
  // Por tandas de filas: entre una y otra la página atiende toques y dibuja.
  const ROWS = 32;
  let since = performance.now();
  for (let y = 0; y < painter.height; y += ROWS) {
    painter.paint(y, y + ROWS);
    if (performance.now() - since > PAINT_SLICE_MS) {
      await breathe();
      since = performance.now();
    }
  }
  ctx.putImageData(new ImageData(painter.data, painter.width, painter.height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('No se pudo armar la imagen de cobertura');
  return {
    url: URL.createObjectURL(blob),
    bounds: [
      [painter.south, painter.west],
      [painter.north, painter.east],
    ],
  };
}

function coverageImage(cells: readonly CoverageCell[], threshold: CoverageThreshold, theme: Theme): Promise<CoverageImage> {
  const key = `${threshold}:${theme}`;
  let cached = imageCache.get(key);
  if (cached) return cached;
  cached = paintCoverage(cells, threshold, theme);
  cached.catch(() => imageCache.delete(key));
  imageCache.set(key, cached);
  return cached;
}

interface Props {
  enabled: boolean;
  threshold: CoverageThreshold;
  retryKey: number;
  loadStatus: LayerStatusControls;
}

export function CoverageLayer({ enabled, threshold, retryKey, loadStatus }: Props) {
  const map = useMap();
  const theme = useCurrentTheme();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let overlay: L.ImageOverlay | null = null;
    const pane = map.getPane(COVERAGE_PANE) ?? map.createPane(COVERAGE_PANE);
    pane.style.zIndex = COVERAGE_PANE_Z;
    pane.style.pointerEvents = 'none';

    if (!cellsCache) loadStatus.start();
    void loadCells()
      .then((cells) => coverageImage(cells, threshold, theme))
      .then((image) => {
        if (cancelled) return;
        overlay = L.imageOverlay(image.url, image.bounds, {
          pane: COVERAGE_PANE,
          opacity: COVERAGE_OPACITY,
          interactive: false,
          className: 'coverage-overlay',
        }).addTo(map);
        loadStatus.succeed();
      })
      .catch((err) => {
        cellsPromise = null;
        if (!cancelled) loadStatus.fail(err, 'No se pudo cargar cobertura');
      });

    return () => {
      cancelled = true;
      overlay?.remove();
    };
  }, [enabled, threshold, theme, map, loadStatus, retryKey]);

  return null;
}
