// Capa "Velocidad de las micros": cada tramo entre paraderos pintado según
// cuántos km/h hicieron las micros en la última hora, medido con su GPS por el
// recolector propio (worker/velocidad.ts y src/lib/bus-speeds.ts).
//
// Los trazados (/api/speed-segments, cambian con la red) se bajan una vez por
// visita; las velocidades (/api/speeds) al prender la capa y cada 5 min
// mientras la pestaña está a la vista: el recolector rehace la foto cada
// 5 min, así que más seguido solo gasta consultas del Worker.
//
// Cada tramo es una línea delgada debajo de los recorridos, en el canvas
// compartido (L.featureGroup imperativo, como ciclovías), corrida a la
// derecha de su sentido de avance (src/lib/path-offset.ts): los dos sentidos
// de una calle quedan lado a lado, como pistas, en vez de taparse, y asoman a
// los costados de un recorrido dibujado encima. El corrimiento es en píxeles,
// así que se recalcula al cambiar el zoom. Los tramos lentos se dibujan al
// final, encima de los rápidos que comparten la calle. Un tramo que midió una
// sola micro en la última hora va con línea cortada y debajo de los demás: su
// velocidad puede ser una micro esperando en un paradero.

import { useEffect, useSyncExternalStore } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { useCurrentTheme } from '@/hooks/use-theme';
import { isAnimatingZoom, ZOOM_ARRIVE_EVENT, type ZoomArriveEvent } from '@/components/map/live-zoom';
import { bindMapTooltip } from '@/components/map/map-tooltip';
import {
  decodePolyline,
  parseSpeedSegments,
  speedSample,
  speedLevel,
  type BusSpeeds,
  type SpeedSegments,
} from '@/lib/bus-speeds';
import { SPEED_COLOR } from '@/lib/map-theme';
import { offsetPath } from '@/lib/path-offset';
import { loadBusSpeeds, SPEEDS_REFRESH_MS as REFRESH_MS } from '@/realtime/segment-speeds';

/**
 * Ancho de la línea de cada sentido por zoom. Con la ciudad entera a la vista
 * va fina: ahí se lee la mancha de calles lentas, no cada tramo, y una línea
 * gruesa tapa el mapa y se monta sobre la de la calle del lado.
 */
export function speedLineWeight(zoom: number): number {
  if (zoom >= 16) return 6;
  if (zoom >= 15) return 5;
  if (zoom >= 14) return 4;
  if (zoom >= 13) return 3;
  if (zoom >= 12) return 2;
  return 1.5;
}

/**
 * Cuánto se corre cada sentido desde el eje de la calle: medio ancho más un
 * respiro, para que los dos sentidos no se toquen. Un recorrido dibujado
 * encima (borde de 7 px) tapa solo el borde interior de cada uno.
 */
export function speedLineOffset(zoom: number): number {
  return speedLineWeight(zoom) / 2 + (zoom >= 14 ? 1.5 : 1);
}

/**
 * Raya de un tramo que midió una sola micro: con la punta redonda cada trazo
 * se ve de dos anchos y cada hueco de uno y medio, a cualquier zoom.
 */
export function speedLineDash(zoom: number): [number, number] {
  const weight = speedLineWeight(zoom);
  return [weight, weight * 2.5];
}

/** Menos de estas micros en la ventana: el tramo va con línea cortada. */
export const SPEED_CONFIDENT_VEHICLES = 2;

/**
 * Orden de dibujo: primero los tramos de una sola micro (quedan debajo),
 * después los demás de más rápido a más lento (el lento queda encima del
 * rápido de la misma calle).
 */
export function speedDrawOrder(
  segments: Iterable<readonly [string, readonly [number, number]]>,
): Array<{ key: string; kmh: number; vehicles: number; lone: boolean }> {
  return [...segments]
    .map(([key, [kmh, vehicles]]) => ({ key, kmh, vehicles, lone: vehicles < SPEED_CONFIDENT_VEHICLES }))
    .sort((a, b) => Number(b.lone) - Number(a.lone) || b.kmh - a.kmh);
}

/**
 * Trazado de un tramo listo para correrlo a cualquier zoom sin volver a
 * proyectar: por vértice [lat, lng, dLat, dLng], donde (dLat, dLng) es cuánto
 * se mueve al correrlo 1 px del zoom 0 a la derecha (la bisectriz de
 * offsetPath). A un zoom z se corre `offset / 2^z` de eso: un par de píxeles en
 * pantalla, así que la aproximación lineal de Mercator no se nota.
 */
type ShiftablePath = Float64Array;

const DEG_PER_PX0 = 360 / 256;

export function toShiftablePath(path: ReadonlyArray<L.LatLngTuple>): ShiftablePath {
  // Píxeles del zoom 0 de Mercator esférico (los de Leaflet), sin pasar por el mapa.
  const points = path.map(([lat, lng]) => {
    const sin = Math.sin((lat * Math.PI) / 180);
    return { x: (lng + 180) / DEG_PER_PX0, y: 128 - (256 / (4 * Math.PI)) * Math.log((1 + sin) / (1 - sin)) };
  });
  const shifted = offsetPath(points, 1);
  const out = new Float64Array(path.length * 4);
  path.forEach(([lat, lng], i) => {
    out[i * 4] = lat;
    out[i * 4 + 1] = lng;
    out[i * 4 + 2] = -(shifted[i].y - points[i].y) * DEG_PER_PX0 * Math.cos((lat * Math.PI) / 180);
    out[i * 4 + 3] = (shifted[i].x - points[i].x) * DEG_PER_PX0;
  });
  return out;
}

export function shiftedLatLngs(path: ShiftablePath, zoom: number, offset: number): L.LatLng[] {
  const factor = offset / 2 ** zoom;
  const out: L.LatLng[] = [];
  for (let i = 0; i < path.length; i += 4) {
    out.push(L.latLng(path[i] + path[i + 2] * factor, path[i + 1] + path[i + 3] * factor));
  }
  return out;
}

/** Polyline._setLatLngs de Leaflet 1.x: cambia el trazado sin proyectarlo ni pedir un cuadro. */
type QuietPolyline = L.Polyline & { _setLatLngs(latlngs: L.LatLng[]): void };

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

// Las mismas con que avanzan las micros con GPS: si las pidió hace menos de un minuto, no se piden de nuevo.
const loadSpeeds = (): Promise<BusSpeeds> => loadBusSpeeds(60_000);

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
    let shown = new Map<L.Layer, { key: string; kmh: number; vehicles: number; lone: boolean }>();
    let placed: Array<[L.Polyline, ShiftablePath]> = [];
    let placedZoom = Number.NaN;
    let windowMinutes = 60;
    // Una sola raya para todos los tramos cortados: Leaflet guarda el mismo
    // arreglo (options._dashArray), así que cambiarlo aquí al hacer zoom basta.
    const dash: number[] = speedLineDash(map.getZoom());
    bindMapTooltip(
      group,
      map,
      (e) => {
        const hit = shown.get((e as L.LeafletMouseEvent & { propagatedFrom?: L.Layer }).propagatedFrom ?? e.sourceTarget);
        // Como el globo de una micro: primero lo medido (los km/h con la muestra
        // del color y la raya del tramo, y cuántas micros lo midieron) y
        // después dónde.
        return hit
          ? {
              mark: { kind: 'swatch', color: colors[speedLevel(hit.kmh)], dashed: hit.lone },
              primary: `${Math.round(hit.kmh)} km/h`,
              aside: speedSample(hit.vehicles, windowMinutes),
              middle: { text: segmentName(hit.key) },
            }
          : { primary: 'Velocidad de las micros' };
      },
      { sticky: true },
    );

    const draw = (segments: SpeedSegments, speeds: BusSpeeds) => {
      group.clearLayers();
      shown = new Map();
      placed = [];
      windowMinutes = speeds.windowMinutes;
      const zoom = map.getZoom();
      placedZoom = zoom;
      const weight = speedLineWeight(zoom);
      const offset = speedLineOffset(zoom);
      dash.splice(0, dash.length, ...speedLineDash(zoom));
      for (const { key, kmh, vehicles, lone: isLone } of speedDrawOrder(speeds.segments)) {
        const encoded = segments.encoded.get(key);
        const path = encoded ? decodePolyline(encoded) : null;
        if (!path) continue;
        const base = toShiftablePath(path);
        const line = L.polyline(shiftedLatLngs(base, zoom, offset), {
          color: colors[speedLevel(kmh)],
          weight,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: true,
          ...(isLone ? { dashArray: dash } : {}),
        });
        shown.set(line, { key, kmh, vehicles, lone: isLone });
        placed.push([line, base]);
        group.addLayer(line);
      }
      // Al fondo del canvas compartido, bajo los recorridos. bringToBack lleva
      // cada tramo al fondo uno por uno (group.bringToBack los dejaría al
      // revés): se recorren del último al primero para que entre ellos quede
      // el orden de speedDrawOrder.
      for (let i = placed.length - 1; i >= 0; i--) placed[i][0].bringToBack();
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
    // El corrimiento y el ancho dependen del zoom. Con zoom animado se dejan
    // listos al llegar (ZOOM_ARRIVE_EVENT, sin dibujar): el canvas proyecta y
    // redibuja todo enseguida, y así cada tramo se proyecta una sola vez. Un
    // zoom sin animación, o uno que terminó en otro nivel, se corrige en zoomend.
    const placeAt = (zoom: number, quiet: boolean) => {
      if (zoom === placedZoom) return;
      placedZoom = zoom;
      const weight = speedLineWeight(zoom);
      const offset = speedLineOffset(zoom);
      dash.splice(0, dash.length, ...speedLineDash(zoom));
      for (const [line, base] of placed) {
        line.options.weight = weight;
        const latlngs = shiftedLatLngs(base, zoom, offset);
        if (quiet) (line as QuietPolyline)._setLatLngs(latlngs);
        else line.setLatLngs(latlngs);
      }
    };
    const onArrive = (e: L.LeafletEvent) => placeAt((e as ZoomArriveEvent).zoom, true);
    const onZoom = () => placeAt(map.getZoom(), false);
    // En medio de un pellizco, al pasar de un nivel a otro: si no, el ancho y la
    // separación de los sentidos eran los del nivel de antes hasta soltar. Un
    // zoom animado dura un instante y se ajusta al llegar.
    const onZoomFrame = () => {
      const zoom = map.getZoom();
      if (placed.length === 0 || isAnimatingZoom(map) || Math.floor(zoom) === Math.floor(placedZoom)) return;
      placeAt(zoom, true);
      // Avisa al canvas que lo proyectado cambió: en el próximo cuadro proyecta todo una vez.
      placed[0][0].redraw();
    };

    void refresh(true).finally(schedule);
    document.addEventListener('visibilitychange', onVisibility);
    map.on(ZOOM_ARRIVE_EVENT, onArrive);
    map.on('zoom', onZoomFrame);
    map.on('zoomend', onZoom);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      map.off(ZOOM_ARRIVE_EVENT, onArrive);
      map.off('zoom', onZoomFrame);
      map.off('zoomend', onZoom);
      group.off();
      placed = [];
      group.clearLayers();
      group.remove();
      publish(null);
    };
  }, [enabled, map, loadStatus, retryKey, theme]);

  return null;
}
