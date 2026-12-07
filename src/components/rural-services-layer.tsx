// Capa «Buses rurales subsidiados» (src/data/rural-services.ts): una línea
// delgada y punteada por tramo de camino, en el neutro de lo que no tiene
// recorrido oficial, y un círculo hueco chico por localidad rural que nombran
// las bases. Un camino que comparten varias rutas se dibuja una sola vez (dos
// punteados encima se ven como una línea continua) y su globo las nombra.
// Los pueblos cabecera (Lota, Santa Juana, Concepción…) no llevan círculo: ya
// están en el mapa base y los comparten varios servicios.
//
// El trazado está en su propio chunk y se pide recién con la capa encendida o
// un servicio elegido; el servicio elegido se dibuja aunque la capa esté
// apagada, como el proyecto y el corredor. Va en el canvas con el tooltip
// compartido, debajo de la red real; el clic abre la ficha o, eligiendo un
// punto del planificador, fija ese punto.

import { useEffect, useRef, type RefObject } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  loadRuralGeometry,
  loadedRuralGeometry,
  RURAL_PLACES,
  RURAL_SERVICES,
  type RuralRoute,
  type RuralSegments,
  type RuralService,
} from '@/data/rural-services';
import type { MapActions } from '@/components/map/map-markers';
import { bindMapTooltip, hideMapTooltip } from '@/components/map/map-tooltip';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { useCurrentTheme } from '@/hooks/use-theme';
import { MAP_THEME, RURAL_COLOR, RURAL_LINE } from '@/lib/map-theme';

interface Props {
  enabled: boolean;
  selectedCode: string | null;
  retryKey: number;
  loadStatus: LayerStatusControls;
  actions: RefObject<MapActions>;
}

/** Cabeceras urbanas: sin círculo propio. */
const TOWNS = new Set(['lota', 'coronel', 'santa-juana', 'concepcion', 'florida', 'hualqui', 'hualpen', 'talcahuano']);

const ROUTE_BY_ID = new Map(
  RURAL_SERVICES.flatMap((service) => service.routes.map((route) => [route.id, { route, service }] as const)),
);

/** El globo de un tramo: su ruta, o cuántas lo comparten y de qué servicios. */
function segmentLabel(entries: ReadonlyArray<{ route: RuralRoute; service: RuralService }>) {
  const codes = [...new Set(entries.map((e) => e.service.code))];
  const primary =
    entries.length === 1
      ? entries[0].route.name
      : codes.length === 1
        ? `${entries[0].service.name} · ${entries.length} rutas`
        : `${codes.length} buses rurales por este camino`;
  const approximate = entries.some((e) => e.route.osmRelation == null);
  const secondary = `Bus rural ${codes.join(' y ')} · ${approximate ? 'trazado aproximado' : 'trazado de OSM'} · ver la ficha`;
  return { primary, secondary, codes };
}

/** Localidades rurales ubicadas y los servicios que pasan por cada una. */
function ruralStops(services: readonly RuralService[]): Array<{ id: string; at: L.LatLngTuple; codes: string[] }> {
  const byPlace = new Map<string, { id: string; at: L.LatLngTuple; codes: string[] }>();
  for (const service of services) {
    for (const route of service.routes) {
      for (const id of route.places) {
        const at = RURAL_PLACES[id]?.at;
        if (!at || TOWNS.has(id)) continue;
        const entry = byPlace.get(id) ?? { id, at, codes: [] };
        if (!entry.codes.includes(service.code)) entry.codes.push(service.code);
        byPlace.set(id, entry);
      }
    }
  }
  return [...byPlace.values()];
}

export function RuralServicesLayer({ enabled, selectedCode, retryKey, loadStatus, actions }: Props) {
  const map = useMap();
  const theme = useCurrentTheme();
  const active = enabled || selectedCode != null;
  // Lo que mostraba el globo cuando la capa se rehízo (elegir un servicio la
  // rehace con el elegido encima), para volver a mostrarlo en la capa nueva.
  const carried = useRef<{ key: string; latlng: L.LatLng } | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const group = L.featureGroup();
    // Igual que en Tramos futuros: si el puntero estaba encima cuando la capa
    // sale, el mouseout llega a una capa sin listeners y el globo quedaría pegado.
    const keys = new Map<L.Layer, string>();
    const byKey = new Map<string, L.Layer>();
    let hovering: { key: string; latlng: L.LatLng } | null = null;
    group.on('mouseover', (e: L.LeafletMouseEvent) => {
      const key = keys.get(e.propagatedFrom as L.Layer);
      hovering = key ? { key, latlng: e.latlng } : null;
    });
    group.on('mouseout', () => {
      hovering = null;
    });

    const open = (code: string) => (e: L.LeafletMouseEvent) => {
      const current = actions.current;
      if (current.pick) current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
      else current.onSelect({ kind: 'rural', id: code });
    };

    const draw = (segments: RuralSegments) => {
      if (cancelled) return;
      const color = RURAL_COLOR[theme];
      const services = enabled ? RURAL_SERVICES : RURAL_SERVICES.filter((s) => s.code === selectedCode);
      const shown = new Set(services.map((s) => s.code));
      const lines: L.Path[] = [];
      // Los del elegido van al final (encima de los otros).
      const chosen: L.Path[] = [];
      for (const [i, segment] of segments.entries()) {
        const entries = segment.routes
          .map((id) => ROUTE_BY_ID.get(id))
          .filter((e): e is { route: RuralRoute; service: RuralService } => e != null && shown.has(e.service.code));
        if (entries.length === 0) continue;
        const label = segmentLabel(entries);
        const selected = selectedCode != null && label.codes.includes(selectedCode);
        const line = L.polyline(segment.line, {
          color,
          weight: selected ? RURAL_LINE.selectedWeight : RURAL_LINE.weight,
          opacity: 1,
          dashArray: RURAL_LINE.dash,
          lineCap: 'round',
          lineJoin: 'round',
        });
        line.on('click', open(selected ? selectedCode : label.codes[0]));
        bindMapTooltip(line, map, () => ({ primary: label.primary, secondary: label.secondary }), { sticky: true });
        keys.set(line, `segment:${i}`);
        (selected ? chosen : lines).push(line);
      }
      const stops: L.Path[] = [];
      for (const stop of ruralStops(services)) {
        const selected = selectedCode != null && stop.codes.includes(selectedCode);
        const marker = L.circleMarker(stop.at, {
          radius: selected ? 4.5 : 3.5,
          color,
          weight: 1.5,
          fillColor: MAP_THEME[theme].land,
          fillOpacity: 1,
        });
        const code = selected ? selectedCode : stop.codes[0];
        marker.on('click', open(code));
        bindMapTooltip(marker, map, () => ({
          primary: RURAL_PLACES[stop.id].name,
          secondary: `Bus rural ${stop.codes.join(' y ')} · localidad de paso · ver la ficha`,
          at: stop.at,
        }));
        keys.set(marker, `place:${stop.id}`);
        stops.push(marker);
      }
      const ordered = [...lines, ...chosen, ...stops];
      for (const layer of ordered) group.addLayer(layer);
      group.addTo(map);
      // Debajo de la red real: en Coronel, Lota, Hualpén y Concepción el
      // trazado pasa por calles con recorridos y no debe quitarles el clic.
      for (let i = ordered.length - 1; i >= 0; i--) ordered[i].bringToBack();
      for (const [layer, key] of keys) byKey.set(key, layer);
      const kept = carried.current;
      carried.current = null;
      const again = kept && byKey.get(kept.key);
      if (kept && again) again.fire('mouseover', { latlng: kept.latlng });
      loadStatus.succeed();
    };

    const loaded = loadedRuralGeometry();
    if (loaded) {
      draw(loaded);
    } else {
      loadStatus.start();
      loadRuralGeometry()
        .then(draw)
        .catch((err: unknown) => {
          if (!cancelled) loadStatus.fail(err, 'No se pudieron cargar los trazados rurales');
        });
    }

    return () => {
      cancelled = true;
      if (hovering) {
        const kept = hovering;
        carried.current = kept;
        setTimeout(() => {
          if (carried.current !== kept) return;
          carried.current = null;
          hideMapTooltip(map, 'feature');
        }, 0);
      }
      group.eachLayer((layer) => {
        layer.off();
      });
      group.off();
      group.remove();
    };
  }, [active, enabled, selectedCode, theme, map, loadStatus, retryKey, actions]);

  return null;
}
