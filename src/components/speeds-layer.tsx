// Capa "Velocidad de las micros": cada tramo entre paraderos pintado según
// cuántos km/h hicieron las micros en la última hora, medido con su GPS por el
// recolector propio (worker/velocidad.ts y src/lib/bus-speeds.ts).
//
// Los trazados (/api/speed-segments, cambian con la red) se bajan una vez por
// visita; las velocidades (/api/speeds) al prender la capa y cada 5 min
// mientras la pestaña está a la vista: el recolector cierra un ciclo cada
// 15 min, así que más seguido solo gasta consultas del Worker.
//
// Cada tramo es una banda ancha debajo de los recorridos, en el canvas
// compartido (L.featureGroup imperativo, como ciclovías): el color asoma a
// los dos lados de la línea y no tapa su color. Los tramos lentos se dibujan
// al final, encima de los rápidos que comparten la calle.

import { useEffect, useSyncExternalStore } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { GTFS_STOPS } from '@/data/gtfs-stops.generated';
import type { LayerStatusControls } from '@/hooks/use-layer-status';
import { useCurrentTheme } from '@/hooks/use-theme';
import { bindMapTooltip } from '@/components/map/map-tooltip';
import {
  decodePolyline,
  parseSpeedSegments,
  parseSpeeds,
  speedDetail,
  speedLevel,
  type BusSpeeds,
  type SpeedSegments,
} from '@/lib/bus-speeds';
import { SPEED_COLOR } from '@/lib/map-theme';

const REFRESH_MS = 5 * 60_000;

/** Ancho de la banda por zoom: los recorridos van encima con un borde de 7 px. */
export function speedBandWeight(zoom: number): number {
  if (zoom >= 14) return 16;
  if (zoom >= 13) return 14;
  return 12;
}

// Lo que muestra la leyenda: cuándo cerró la medición y cuántos tramos trae.
export interface SpeedsSnapshot {
  generatedAt: number | null;
  windowMinutes: number;
  segments: number;
}

let snapshot: SpeedsSnapshot | null = null;
const listeners = new Set<() => void>();

function publish(next: SpeedsSnapshot | null): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function useSpeedsSnapshot(): SpeedsSnapshot | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
  );
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

let segmentsCache: SpeedSegments | null = null;
let segmentsPromise: Promise<SpeedSegments> | null = null;
function loadSegments(): Promise<SpeedSegments> {
  if (segmentsCache) return Promise.resolve(segmentsCache);
  segmentsPromise ??= getJson('/api/speed-segments')
    .then((raw) => {
      const parsed = parseSpeedSegments(raw);
      if (!parsed) throw new Error('respuesta ilegible');
      segmentsCache = parsed;
      return parsed;
    })
    .finally(() => {
      segmentsPromise = null;
    });
  return segmentsPromise;
}

async function loadSpeeds(): Promise<BusSpeeds> {
  const parsed = parseSpeeds(await getJson('/api/speeds'));
  if (!parsed) throw new Error('respuesta ilegible');
  return parsed;
}

let stopNames: Map<string, string> | null = null;
function stopName(sourceId: string): string {
  if (!stopNames) {
    stopNames = new Map();
    for (const stop of GTFS_STOPS) if (stop.sourceId && stop.name) stopNames.set(stop.sourceId, stop.name);
  }
  return stopNames.get(sourceId) ?? `Paradero ${sourceId}`;
}

/** "Paradero A → Paradero B" del tramo "<stop_id>><stop_id>". */
function segmentName(key: string): string {
  const [from, to] = key.split('>');
  return `${stopName(from)} → ${stopName(to)}`;
}

interface Props {
  enabled: boolean;
  retryKey: number;
  loadStatus: LayerStatusControls;
}

export function SpeedsLayer({ enabled, retryKey, loadStatus }: Props) {
  const map = useMap();
  const theme = useCurrentTheme();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | undefined;
    let lastLoad = 0;
    const group = L.featureGroup();
    group.addTo(map);
    const colors = SPEED_COLOR[theme];
    // Un solo tooltip para la capa (miles de tramos): lo que dice cada uno sale de aquí.
    let shown = new Map<L.Layer, { key: string; kmh: number; vehicles: number }>();
    let windowMinutes = 60;
    bindMapTooltip(
      group,
      map,
      (e) => {
        const hit = shown.get((e as L.LeafletMouseEvent & { propagatedFrom?: L.Layer }).propagatedFrom ?? e.sourceTarget);
        return hit
          ? { primary: segmentName(hit.key), secondary: speedDetail(hit.kmh, hit.vehicles, windowMinutes) }
          : { primary: 'Velocidad de las micros' };
      },
      { sticky: true },
    );

    const draw = (segments: SpeedSegments, speeds: BusSpeeds) => {
      group.clearLayers();
      shown = new Map();
      windowMinutes = speeds.windowMinutes;
      const weight = speedBandWeight(map.getZoom());
      // Rápidos primero: el tramo lento queda encima del rápido de la misma calle.
      const ordered = [...speeds.segments].sort(([, a], [, b]) => b[0] - a[0]);
      for (const [key, [kmh, vehicles]] of ordered) {
        const encoded = segments.encoded.get(key);
        const path = encoded ? decodePolyline(encoded) : null;
        if (!path) continue;
        const line = L.polyline(path, {
          color: colors[speedLevel(kmh)],
          weight,
          opacity: 1,
          lineCap: 'butt',
          lineJoin: 'round',
          interactive: true,
        });
        shown.set(line, { key, kmh, vehicles });
        group.addLayer(line);
      }
      group.bringToBack();
      publish({ generatedAt: speeds.generatedAt, windowMinutes: speeds.windowMinutes, segments: shown.size });
    };

    const refresh = async (first: boolean) => {
      lastLoad = Date.now();
      if (first) loadStatus.start();
      try {
        let [segments, speeds] = await Promise.all([loadSegments(), loadSpeeds()]);
        if (speeds.network !== segments.version) {
          // La red cambió desde que se bajaron los trazados: se piden de nuevo.
          segmentsCache = null;
          segments = await loadSegments();
        }
        if (cancelled) return;
        draw(segments, speeds);
        loadStatus.succeed();
      } catch (err) {
        // Una actualización fallida deja la última medición dibujada.
        if (!cancelled && first) loadStatus.fail(err, 'No se pudo cargar velocidades');
      }
    };

    const schedule = () => {
      window.clearTimeout(timer);
      // Una carga que termina con la capa ya apagada no deja otra programada.
      if (cancelled) return;
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') void refresh(false).finally(schedule);
      }, REFRESH_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastLoad < REFRESH_MS) return;
      void refresh(false).finally(schedule);
    };
    const onZoom = () => group.setStyle({ weight: speedBandWeight(map.getZoom()) });

    void refresh(true).finally(schedule);
    document.addEventListener('visibilitychange', onVisibility);
    map.on('zoomend', onZoom);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      map.off('zoomend', onZoom);
      group.off();
      group.clearLayers();
      group.remove();
      publish(null);
    };
  }, [enabled, map, loadStatus, retryKey, theme]);

  return null;
}
