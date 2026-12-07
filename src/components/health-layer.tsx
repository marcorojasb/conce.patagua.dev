// Capa «Salud»: hospitales y clínicas, urgencias de atención primaria (SAPU y
// SAR) y atención primaria (CESFAM, CECOSF y postas rurales) del listado
// oficial del Minsal (scripts/fetch-health.ts). Puntos en el único canvas del
// mapa con el globo compartido, como Educación; el dato baja al prenderla. Un
// toque abre la ficha de lugar (paraderos y recorridos cerca).

import { useEffect, type RefObject } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { HealthKind, HealthPlace } from '@/data/health.generated';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { bindMapTooltip } from '@/components/map/map-tooltip';
import { HEALTH_COLOR } from '@/lib/map-theme';
import { loadHealthPlaces } from '@/lib/places';
import type { MapActions } from '@/components/map/map-markers';

export const HEALTH_KIND_LABEL: Record<HealthKind, string> = {
  hospital: 'Hospital o clínica',
  urgency: 'Urgencia (SAPU o SAR)',
  primary: 'CESFAM, CECOSF o posta',
};

export const HEALTH_KINDS: readonly HealthKind[] = ['hospital', 'urgency', 'primary'];

let dataCache: readonly HealthPlace[] | null = null;

/** Punto de un establecimiento (mapa y leyenda): un solo color, el tamaño dice el grupo. */
export function healthMarkerStyle(kind: HealthKind): {
  radius: number;
  color: string;
  weight: number;
  fillColor: string;
  fillOpacity: number;
} {
  return {
    radius: kind === 'hospital' ? 7 : kind === 'urgency' ? 5.5 : 4,
    color: '#ffffff',
    weight: kind === 'hospital' ? 2 : 1.2,
    fillColor: HEALTH_COLOR,
    fillOpacity: 0.92,
  };
}

/** Segunda línea del globo: tipo, si atiende urgencias y público o privado; la dirección va en la ficha, que abre el toque. */
export function healthTooltipDetail(place: HealthPlace): string {
  const type = place.emergency ? `${place.type} con urgencia` : place.type;
  return `${type} · ${place.public ? 'público' : 'privado'} · ver paraderos cerca`;
}

interface Props {
  enabled: boolean;
  retryKey: number;
  loadStatus: LayerStatusControls;
  actions: RefObject<MapActions>;
}

export function HealthLayer({ enabled, retryKey, loadStatus, actions }: Props) {
  const map = useMap();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const group = L.featureGroup();

    const draw = (items: readonly HealthPlace[]) => {
      if (cancelled) return;
      // Los hospitales al final: quedan encima de los CESFAM vecinos.
      const ordered = [...items].sort((a, b) => HEALTH_KINDS.indexOf(b.kind) - HEALTH_KINDS.indexOf(a.kind));
      for (const place of ordered) {
        const marker = L.circleMarker([place.lat, place.lng], healthMarkerStyle(place.kind));
        marker.on('click', () => actions.current.onSelect({ kind: 'poi', id: place.id }));
        bindMapTooltip(marker, map, () => ({
          primary: place.name,
          secondary: healthTooltipDetail(place),
          at: [place.lat, place.lng],
        }));
        group.addLayer(marker);
      }
      group.addTo(map);
      loadStatus.succeed();
    };

    if (dataCache) {
      draw(dataCache);
    } else {
      loadStatus.start();
      void loadHealthPlaces()
        .then((items) => {
          dataCache = items;
          draw(items);
        })
        .catch((err) => {
          if (!cancelled) loadStatus.fail(err, 'No se pudo cargar salud');
        });
    }

    return () => {
      cancelled = true;
      group.eachLayer((layer) => {
        layer.off();
      });
      group.remove();
    };
  }, [enabled, map, loadStatus, retryKey, actions]);

  return null;
}
