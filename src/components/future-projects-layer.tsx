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

import { useEffect, type RefObject } from 'react';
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

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const group = L.featureGroup();
    // El tooltip es compartido: si el puntero estaba sobre el trazado cuando
    // la capa sale (cerrar la ficha con Escape o Atrás), el mouseout llega a
    // una capa ya sin listeners y el tooltip quedaría pegado.
    let hovering = false;
    group.on('mouseover', () => {
      hovering = true;
    });
    group.on('mouseout', () => {
      hovering = false;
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
        const secondary = `Proyecto · ${project.statusLabel} · toca para ver`;
        const open = (e: L.LeafletMouseEvent) => {
          const current = actions.current;
          hideMapTooltip(map);
          if (current.pick) current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
          else current.onSelect({ kind: 'project', id: project.id });
        };
        for (const path of shape.lines) {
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
          lines.push(line);
        }
        for (const station of shape.stations) {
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
            secondary: `Proyecto · ${project.title} · toca para ver`,
            at: station.at,
          }));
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
      if (hovering) hideMapTooltip(map, 'feature');
      group.eachLayer((layer) => {
        layer.off();
      });
      group.off();
      group.remove();
    };
  }, [active, enabled, selectedId, theme, map, loadStatus, retryKey, actions]);

  return null;
}
