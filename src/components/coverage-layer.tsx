// «Distancia al paradero» como zonas de borde curvo, una por paso de la escala.
//
// La grilla trae ~11.000 celdas (COVERAGE_STEP_DEG). No se pinta un cuadro
// por celda: de ellas se trazan las zonas (src/lib/coverage-bands.ts) una vez
// por visita, por tandas para no dejar la página pegada, y esas zonas se
// dibujan dentro del mapa base vectorial (src/lib/basemap-style.ts), sobre la
// tierra y los parques y bajo el agua, las calles y los rótulos: nítidas a
// cualquier zoom y sin tapar el mapa. Un zoom o un arrastre no cuestan nada
// aquí: los dibuja MapLibre con el resto del fondo.
//
// Sin WebGL2, o con uno dibujado por software, no van dentro del mapa base
// (ver useBasemap): las mismas zonas se pintan una vez en una imagen, en
// proyección Mercator, y Leaflet solo la escala. Va en su propio panel bajo
// los trazados y sin eventos.
//
// El dato se descarga recién la primera vez que se enciende la capa.

import { useEffect, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { FeatureCollection } from 'geojson';
import { useBasemap } from '@/components/map/basemap-layer';
import { useCurrentTheme } from '@/hooks/use-theme';
import { coverageBandSteps, type CoverageBand } from '@/lib/coverage-bands';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { COVERAGE_BINS, COVERAGE_OPACITY, COVERAGE_STEP_DEG, SEVERITY_COLOR, UNDERSERVED_MIN_M } from '@/lib/map-theme';
import type { Theme } from '@/types/transport';
import type { CoverageThreshold } from '@/types/ui-contracts';

/** Cuánto traza de corrido antes de soltar la página. */
const TRACE_SLICE_MS = 10;
const COVERAGE_PANE = 'coveragePane';
// Entre las teselas (200) y los trazados (overlayPane, 400).
const COVERAGE_PANE_Z = '350';
/** Píxeles por celda, a lo ancho, de la imagen de respaldo. */
const IMAGE_PX_PER_CELL = 8;

interface CoverageZones {
  bands: CoverageBand[];
  /** Las mismas zonas como las pide el mapa base: una entidad por paso, con `level`. */
  geojson: FeatureCollection;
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

async function traceZones(): Promise<CoverageZones> {
  const { COVERAGE_CELLS } = await import('@/data/coverage.generated');
  const cuts = COVERAGE_BINS.slice(0, -1).map((bin) => bin.max);
  const steps = coverageBandSteps(COVERAGE_CELLS, COVERAGE_STEP_DEG, cuts);
  let since = performance.now();
  for (;;) {
    const step = steps.next();
    if (step.done) {
      const bands = step.value;
      return {
        bands,
        geojson: {
          type: 'FeatureCollection',
          features: bands.map((band) => ({
            type: 'Feature',
            properties: { level: band.level },
            geometry: { type: 'MultiPolygon', coordinates: band.polygons },
          })),
        },
      };
    }
    if (performance.now() - since > TRACE_SLICE_MS) {
      await breathe();
      since = performance.now();
    }
  }
}

// Las zonas se trazan una vez por visita.
let zonesCache: CoverageZones | null = null;
let zonesPromise: Promise<CoverageZones> | null = null;
function loadZones(): Promise<CoverageZones> {
  zonesPromise ??= traceZones().then(
    (zones) => {
      zonesCache = zones;
      return zones;
    },
    (err: unknown) => {
      zonesPromise = null;
      throw err;
    },
  );
  return zonesPromise;
}

interface CoverageImage {
  url: string;
  bounds: L.LatLngBoundsExpression;
}

const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** Las zonas pintadas en una imagen, donde no entran en el mapa base: opacas, la opacidad va en la capa. */
async function paintZones(bands: readonly CoverageBand[], fromLevel: number, theme: Theme): Promise<CoverageImage> {
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  // La zona del paso 0 es toda la zona medida: su caja es la de todas.
  for (const [outer] of bands[0]?.polygons ?? []) {
    for (const [lng, lat] of outer) {
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }
  }
  const canvas = document.createElement('canvas');
  const scale = IMAGE_PX_PER_CELL / COVERAGE_STEP_DEG;
  const top = mercatorY(north);
  const yScale = (scale * 180) / Math.PI;
  canvas.width = Math.ceil((east - west) * scale);
  canvas.height = Math.ceil((top - mercatorY(south)) * yScale);
  const ctx = canvas.getContext('2d');
  if (!ctx || !(canvas.width > 0)) throw new Error('Sin canvas 2D');
  for (const band of bands) {
    if (band.level < fromLevel) continue;
    ctx.beginPath();
    for (const polygon of band.polygons) {
      for (const ring of polygon) {
        ring.forEach(([lng, lat], i) => {
          const x = (lng - west) * scale;
          const y = (top - mercatorY(lat)) * yScale;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
    }
    ctx.fillStyle = SEVERITY_COLOR[theme][COVERAGE_BINS[band.level].level];
    ctx.fill('evenodd');
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('No se pudo armar la imagen de cobertura');
  return {
    url: URL.createObjectURL(blob),
    bounds: [
      [south, west],
      [north, east],
    ],
  };
}

// Una imagen por umbral y tema, hecha una vez por visita.
const imageCache = new Map<string, Promise<CoverageImage>>();
function zonesImage(bands: readonly CoverageBand[], fromLevel: number, theme: Theme): Promise<CoverageImage> {
  const key = `${fromLevel}:${theme}`;
  let cached = imageCache.get(key);
  if (!cached) {
    cached = paintZones(bands, fromLevel, theme);
    cached.catch(() => imageCache.delete(key));
    imageCache.set(key, cached);
  }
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
  const basemap = useBasemap();
  const [zones, setZones] = useState<CoverageZones | null>(zonesCache);
  // Con «mal servidas», solo los pasos desde su umbral: los mismos que muestra la leyenda.
  const fromLevel = threshold === 'underserved' ? COVERAGE_BINS.findIndex((bin) => bin.min >= UNDERSERVED_MIN_M) : 0;

  useEffect(() => {
    if (!enabled) return undefined;
    if (zones) {
      loadStatus.succeed();
      return undefined;
    }
    let cancelled = false;
    loadStatus.start();
    loadZones().then(
      (loaded) => {
        if (!cancelled) setZones(loaded);
      },
      (err: unknown) => {
        if (!cancelled) loadStatus.fail(err, 'No se pudo cargar cobertura');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, zones, loadStatus, retryKey]);

  // Dentro del mapa base: su estilo lleva las zonas mientras la capa esté
  // encendida. Un solo cambio por vez (nunca quitar y volver a poner): quitar
  // la fuente haría que MapLibre la preparase de nuevo entera.
  useEffect(() => {
    basemap?.setCoverage(enabled && zones ? { zones: zones.geojson, fromLevel } : null);
  }, [basemap, enabled, zones, fromLevel]);
  useEffect(() => {
    if (!basemap) return undefined;
    return () => basemap.setCoverage(null);
  }, [basemap]);

  // Donde no entran en el mapa base: una imagen encima.
  useEffect(() => {
    if (basemap !== null || !enabled || !zones) return undefined;
    let cancelled = false;
    let overlay: L.ImageOverlay | null = null;
    const pane = map.getPane(COVERAGE_PANE) ?? map.createPane(COVERAGE_PANE);
    pane.style.zIndex = COVERAGE_PANE_Z;
    pane.style.pointerEvents = 'none';
    void zonesImage(zones.bands, fromLevel, theme).then(
      (image) => {
        if (cancelled) return;
        overlay = L.imageOverlay(image.url, image.bounds, {
          pane: COVERAGE_PANE,
          opacity: COVERAGE_OPACITY,
          interactive: false,
          className: 'coverage-overlay',
        }).addTo(map);
      },
      (err: unknown) => {
        if (!cancelled) loadStatus.fail(err, 'No se pudo cargar cobertura');
      },
    );
    return () => {
      cancelled = true;
      overlay?.remove();
    };
  }, [basemap, enabled, zones, fromLevel, theme, map, loadStatus]);

  return null;
}
