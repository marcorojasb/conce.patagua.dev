// Grilla de cobertura de paraderos como mapa de calor translúcido.
//
// Son ~11.000 celdas de una grilla regular (COVERAGE_STEP_DEG): antes cada una era un
// L.rectangle en el canvas compartido del mapa, y cada zoom o cambio de línea
// volvía a proyectarlas y pintarlas todas (~30 MB de heap y más de 1 s de zoom
// con la CPU frenada). Ahora se pintan una sola vez en una imagen, en
// proyección Mercator (las filas tienen la altura que tienen en el mapa, así
// que calzan exacto), y Leaflet solo la escala: un zoom no cuesta nada.
//
// La imagen va en su propio panel debajo de los trazados, sin eventos
// (pointer-events: none): no recibe clics, así que no tapa líneas ni
// paraderos. El dataset se descarga recién la primera vez que se enciende.

import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { CoverageCell, Theme } from '@/types/transport';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { useCurrentTheme } from '@/hooks/use-theme';
import type { CoverageThreshold } from '@/types/ui-contracts';
import { COVERAGE_OPACITY, COVERAGE_STEP_DEG, coverageBin, SEVERITY_COLOR, UNDERSERVED_MIN_M } from '@/lib/map-theme';

const STEP = COVERAGE_STEP_DEG;
const HALF = STEP / 2;
/** Píxeles de imagen por celda a lo ancho: el borde de una celda queda a menos de ~25 m de su lugar. */
const PX_PER_CELL = 4;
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

/** y de Mercator (sin escala) de una latitud en grados. */
function mercatorY(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + phi / 2));
}

// Una imagen por umbral y tema, hecha una vez por visita.
const imageCache = new Map<string, Promise<CoverageImage>>();

function coverageImage(cells: readonly CoverageCell[], threshold: CoverageThreshold, theme: Theme): Promise<CoverageImage> {
  const key = `${threshold}:${theme}`;
  let cached = imageCache.get(key);
  if (cached) return cached;
  cached = new Promise<CoverageImage>((resolve, reject) => {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const [lat, lng] of cells) {
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
    }
    const south = minLat - HALF;
    const north = maxLat + HALF;
    const west = minLng - HALF;
    const east = maxLng + HALF;
    // Escala única para x e y: píxeles por radián de longitud.
    const scale = PX_PER_CELL / ((STEP * Math.PI) / 180);
    const yNorth = mercatorY(north);
    const width = Math.round(((east - west) * Math.PI * scale) / 180);
    const height = Math.round((yNorth - mercatorY(south)) * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Sin canvas 2D'));
      return;
    }
    const minDist = threshold === 'underserved' ? UNDERSERVED_MIN_M : 0;
    // Pasos de la escala de severidad (map-theme.ts), opacos: la opacidad va en la capa.
    const colors = SEVERITY_COLOR[theme];
    // Bordes enteros: celdas vecinas comparten borde sin franjas mezcladas.
    const px = (lng: number) => Math.round(((lng - west) * Math.PI * scale) / 180);
    const py = (lat: number) => Math.round((yNorth - mercatorY(lat)) * scale);
    for (const [lat, lng, dist] of cells) {
      if (dist < minDist) continue;
      const x0 = px(lng - HALF);
      const y0 = py(lat + HALF);
      ctx.fillStyle = colors[coverageBin(dist).level];
      ctx.fillRect(x0, y0, px(lng + HALF) - x0, py(lat - HALF) - y0);
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo armar la imagen de cobertura'));
        return;
      }
      resolve({
        url: URL.createObjectURL(blob),
        bounds: [
          [south, west],
          [north, east],
        ],
      });
    }, 'image/png');
  });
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
