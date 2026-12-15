// Capa «Ferias libres»: dónde y qué días se ponen las ferias libres de ODEPA
// (src/data/ferias.generated.ts, en un chunk diferido). Las de hoy, con su pin
// y, si se sabe, el tramo de calle que ocupan con el trazo de puestos
// (FERIA_STYLE); las de otros días, un punto gris chico: se ve dónde hay sin
// tapar el mapa. Hoy es el día de Chile: el reloj se mira cada minuto y la
// capa se rehace solo cuando cambia el día. Globo compartido: el nombre,
// cuándo (hoy y su horario, o sus días) y dónde.

import { useEffect, type RefObject } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Feria } from '@/data/ferias.generated';
import { cachedIcon, type MapActions } from '@/components/map/map-markers';
import { bindMapTooltip, hideMapTooltip } from '@/components/map/map-tooltip';
import type { MapTooltipContent } from '@/components/map/tooltip-content';
import { feriaPinHtml } from '@/components/map/pin-html';
import { useClock } from '@/hooks/use-clock';
import { feriasNow, loadFerias } from '@/hooks/use-ferias';
import { useCurrentTheme } from '@/hooks/use-theme';
import { chileDate } from '@/lib/chile-time';
import { feriaDay, feriaDays, feriaHours, feriaName, feriaPlace } from '@/lib/ferias';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { FERIA_COLOR, FERIA_STYLE, MAP_THEME } from '@/lib/map-theme';
import type { Theme } from '@/types/transport';

// Pin de una feria de hoy (pin-html.ts): la leyenda lo importa desde aquí.
export { feriaPinHtml };

/** Punto de una feria de otro día (mapa y leyenda). */
export function feriaOtherDayStyle(theme: Theme): { radius: number; weight: number; color: string; fillColor: string; fillOpacity: number } {
  const { radius, weight } = FERIA_STYLE.otherDay;
  return { radius, weight, color: MAP_THEME[theme].casing, fillColor: MAP_THEME[theme].muted, fillOpacity: 1 };
}

/** Lo que dice el globo de una feria: hoy y su horario, o los días en que se pone. */
export function feriaTooltip(feria: Feria, today: boolean, theme: Theme): MapTooltipContent {
  const hours = feriaHours(feria);
  const when = today ? 'Hoy' : feriaDays(feria);
  return {
    primary: feriaName(feria),
    mark: { kind: 'swatch', color: today ? FERIA_COLOR[theme] : MAP_THEME[theme].muted },
    middle: { text: [when, hours].filter(Boolean).join(' · ') },
    secondary: [feriaPlace(feria), feria.commune].filter(Boolean).join(' · '),
  };
}

/** El punto del pin: el medio de su tramo de calle si lo tiene (el de ODEPA puede quedar a una cuadra), si no el de ODEPA. */
export function feriaPinAt(feria: Pick<Feria, 'lat' | 'lng' | 'path'>): L.LatLngTuple {
  const path = feria.path;
  if (!path || path.length === 0) return [feria.lat, feria.lng];
  // La mitad del largo (getCenter de Leaflet necesita el mapa); en grados, con la longitud achicada: sobra a esta escala.
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], (p[1] - path[i][1]) * Math.cos((p[0] * Math.PI) / 180)));
  let left = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const t = left / lengths[i];
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
    }
    left -= lengths[i];
  }
  return path[path.length - 1];
}

function pinIcon(): L.DivIcon {
  return cachedIcon('feria', () =>
    L.divIcon({ className: 'poi-marker-wrap', html: feriaPinHtml(), iconSize: [22, 22], iconAnchor: [11, 11] }),
  );
}

interface Props {
  enabled: boolean;
  retryKey: number;
  loadStatus: LayerStatusControls;
  actions: RefObject<MapActions>;
}

export function FeriasLayer({ enabled, retryKey, loadStatus, actions }: Props) {
  const map = useMap();
  const theme = useCurrentTheme();
  // El día de Chile: la capa se rehace al cambiar, no cada minuto.
  const day = chileDate(new Date(useClock(60_000, enabled)));

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const group = L.featureGroup();
    const container = map.getContainer();

    const draw = (items: readonly Feria[]) => {
      if (cancelled) return;
      const now = Date.now();
      const today = items.filter((f) => feriaDay(f, now));
      const others = items.filter((f) => !feriaDay(f, now));
      const colors = MAP_THEME[theme];
      const { street } = FERIA_STYLE;
      // De otro día: puntos chicos, abajo de todo lo de hoy.
      for (const feria of others) {
        const dot = L.circleMarker([feria.lat, feria.lng], feriaOtherDayStyle(theme));
        bindMapTooltip(dot, map, () => ({ ...feriaTooltip(feria, false, theme), at: [feria.lat, feria.lng] }));
        group.addLayer(dot);
      }
      // De hoy: el tramo de calle (borde y puestos) y el pin.
      const casings: L.Polyline[] = [];
      for (const feria of today) {
        if (feria.path && feria.path.length > 1) {
          casings.push(L.polyline(feria.path, { color: colors.casing, opacity: 0.9, weight: street.casing, lineCap: 'round', interactive: false }));
          const stalls = L.polyline(feria.path, {
            color: FERIA_COLOR[theme],
            weight: street.weight,
            dashArray: street.dash,
            // Con punta redonda los bloques se juntan y se pierde la fila de puestos.
            lineCap: 'butt',
            lineJoin: 'round',
          });
          bindMapTooltip(stalls, map, () => feriaTooltip(feria, true, theme), { sticky: true });
          group.addLayer(stalls);
        }
        const at = feriaPinAt(feria);
        const pin = L.marker(at, { icon: pinIcon(), keyboard: false, zIndexOffset: 300 });
        bindMapTooltip(pin, map, () => ({ ...feriaTooltip(feria, true, theme), at }));
        pin.on('click', (e: L.LeafletMouseEvent) => {
          const current = actions.current;
          if (!current.pick) return;
          hideMapTooltip(map);
          current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
        });
        group.addLayer(pin);
      }
      // Los bordes bajo los puestos (bringToBack deja la última más abajo).
      for (const casing of casings) group.addLayer(casing);
      group.addTo(map);
      for (const casing of casings) casing.bringToBack();
      // Para las pruebas: en el canvas no se distinguen.
      container.dataset.ferias = String(items.length);
      container.dataset.feriasToday = String(today.length);
      loadStatus.succeed();
    };

    const cached = feriasNow();
    if (cached) {
      draw(cached);
    } else {
      loadStatus.start();
      loadFerias()
        .then(draw)
        .catch((err: unknown) => {
          if (!cancelled) loadStatus.fail(err, 'No se pudieron cargar las ferias');
        });
    }

    return () => {
      cancelled = true;
      delete container.dataset.ferias;
      delete container.dataset.feriasToday;
      group.eachLayer((layer) => {
        layer.off();
      });
      group.remove();
    };
  }, [enabled, map, loadStatus, retryKey, actions, theme, day]);

  return null;
}
