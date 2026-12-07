// Capa "Tramos futuros": proyectos con respaldo oficial que todavía no existen
// (src/data/future-projects.ts). Todos con el mismo trazo discontinuo, que es
// lo que dice "no existe"; el color, sobrio y propio de la capa, dice el modo.
// Las estaciones con ubicación respaldada van como círculos huecos chicos.
//
// La geometría está en su propio chunk y se pide recién con la capa encendida
// o un proyecto elegido: apagada y sin proyecto, la capa no descarga ni dibuja
// nada. El proyecto elegido se dibuja aunque la capa esté apagada, como el
// corredor. Va en el canvas del mapa con el tooltip compartido; el clic abre
// la ficha o, eligiendo un punto del planificador, fija ese punto.

import { useEffect, useRef, type RefObject } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  FUTURE_PROJECTS,
  loadFutureProjectGeometry,
  loadedFutureProjectGeometry,
  type FutureProjectGeometryById,
} from '@/data/future-projects';
import type { MapActions } from '@/components/map/map-markers';
import { bindMapTooltip, hideMapTooltip } from '@/components/map/map-tooltip';
import type { LayerStatusControls } from '@/hooks/use-layer-status';
import { useCurrentTheme } from '@/hooks/use-theme';
import { FUTURE_LINE, futureLineColor, MAP_THEME } from '@/lib/map-theme';

interface Props {
  enabled: boolean;
  selectedId: string | null;
  retryKey: number;
  loadStatus: LayerStatusControls;
  actions: RefObject<MapActions>;
}

export function FutureProjectsLayer({ enabled, selectedId, retryKey, loadStatus, actions }: Props) {
  const map = useMap();
  const theme = useCurrentTheme();
  const active = enabled || selectedId != null;
  // Lo que mostraba el globo cuando la capa se rehízo (elegir un proyecto la
  // rehace con el elegido encima), para volver a mostrarlo en la capa nueva.
  const carried = useRef<{ key: string; latlng: L.LatLng } | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const group = L.featureGroup();
    // El tooltip es compartido: si el puntero estaba sobre el trazado cuando
    // la capa sale (cerrar la ficha con Escape o Atrás), el mouseout llega a
    // una capa ya sin listeners y el tooltip quedaría pegado. Si la capa solo
    // se rehace (el proyecto tocado pasa a elegido), el globo se queda: con el
    // dedo se veía un instante y se iba.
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

    const draw = (geometry: FutureProjectGeometryById) => {
      if (cancelled) return;
      const lines: L.Path[] = [];
      const stations: L.Path[] = [];
      // El elegido al final de las líneas (encima de los otros proyectos) y las
      // estaciones sobre todas las líneas.
      const projects = FUTURE_PROJECTS.filter((p) => p.id !== selectedId).concat(
        FUTURE_PROJECTS.filter((p) => p.id === selectedId),
      );
      for (const project of projects) {
        const shape = geometry[project.id];
        if (!shape || (!enabled && project.id !== selectedId)) continue;
        const selected = project.id === selectedId;
        const color = futureLineColor(project.mode, theme);
        const secondary = `Proyecto · ${project.statusLabel} · ver la ficha`;
        const open = (e: L.LeafletMouseEvent) => {
          const current = actions.current;
          if (current.pick) current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
          else current.onSelect({ kind: 'project', id: project.id });
        };
        for (const [i, path] of shape.lines.entries()) {
          const line = L.polyline(path, {
            color,
            weight: selected ? FUTURE_LINE.selectedWeight : FUTURE_LINE.weight,
            opacity: 1,
            dashArray: FUTURE_LINE.dash,
            lineCap: 'butt',
            lineJoin: 'round',
          });
          line.on('click', open);
          bindMapTooltip(line, map, () => ({ primary: project.title, secondary }), { sticky: true });
          keys.set(line, `${project.id}:line:${i}`);
          lines.push(line);
        }
        for (const [i, station] of shape.stations.entries()) {
          const marker = L.circleMarker(station.at, {
            radius: selected ? 5 : 4,
            color,
            weight: 2,
            fillColor: MAP_THEME[theme].land,
            fillOpacity: 1,
          });
          marker.on('click', open);
          bindMapTooltip(marker, map, () => ({
            primary: station.name,
            secondary: `Proyecto · ${project.title} · ver la ficha`,
            at: station.at,
          }));
          keys.set(marker, `${project.id}:station:${i}`);
          stations.push(marker);
        }
      }
      const ordered = [...lines, ...stations];
      for (const layer of ordered) group.addLayer(layer);
      group.addTo(map);
      // Debajo de la red real (el trazado parte en la estación Coronel y no
      // debe quitarle el clic ni el tooltip, llegue antes o después el GTFS).
      // group.bringToBack() invertiría el orden interno: se manda cada capa
      // al fondo de la última a la primera.
      for (let i = ordered.length - 1; i >= 0; i--) ordered[i].bringToBack();
      for (const [layer, key] of keys) byKey.set(key, layer);
      const kept = carried.current;
      carried.current = null;
      const again = kept && byKey.get(kept.key);
      if (kept && again) again.fire('mouseover', { latlng: kept.latlng });
      loadStatus.succeed();
    };

    const loaded = loadedFutureProjectGeometry();
    if (loaded) {
      draw(loaded);
    } else {
      loadStatus.start();
      loadFutureProjectGeometry()
        .then(draw)
        .catch((err: unknown) => {
          if (!cancelled) loadStatus.fail(err, 'No se pudieron cargar los tramos futuros');
        });
    }

    return () => {
      cancelled = true;
      if (hovering) {
        // Si la capa nueva no lo vuelve a mostrar en este mismo cambio, se cierra.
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
  }, [active, enabled, selectedId, theme, map, loadStatus, retryKey, actions]);

  return null;
}
