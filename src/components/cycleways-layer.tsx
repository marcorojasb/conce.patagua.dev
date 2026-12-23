// Ciclovías del visor (OSM): segregadas, ciclobandas en la calzada y rutas
// compartidas.
//
// Leaflet a mano (L.featureGroup + L.polyline en el canvas por defecto del
// mapa) y no react-leaflet: los 460 trazados, cada uno con su borde, no pagan
// la reconciliación de cada render. El dato se descarga la primera vez que se
// enciende la capa. El globo es el compartido del mapa.

import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Cycleway, CyclewayKind } from '@/data/cycleways.generated';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { bindMapTooltip } from '@/components/map/map-tooltip';
import { useCurrentTheme } from '@/hooks/use-theme';
import { MAP_THEME } from '@/lib/map-theme';

// Un solo color por tema (gris piedra, MAP_THEME.cycleway), fuera de las
// familias de los recorridos y de los tonos de "en vivo" y "dato viejo": antes
// azul, cian e índigo se confundían con el Biotrén y las líneas. El tipo lo
// dice la forma: segregada gruesa, ciclobanda delgada, compartida punteada.
// `color` es el de tema claro; la capa y la leyenda usan el del tema actual.
export const CYCLEWAY_KIND_STYLE: Record<CyclewayKind, { color: string; weight: number; dash?: string; label: string }> = {
  segregated: { color: MAP_THEME.light.cycleway, weight: 3.5, label: 'Ciclovía segregada' },
  lane: { color: MAP_THEME.light.cycleway, weight: 1.75, label: 'Ciclobanda en calzada' },
  shared: { color: MAP_THEME.light.cycleway, weight: 2.5, dash: '5 5', label: 'Ruta compartida' },
};

/**
 * Ancho de una ciclovía por zoom; el de CYCLEWAY_KIND_STYLE es el de zoom 14.
 * Con la ciudad entera a la vista va fina: ahí se lee la red, y a su ancho
 * entero cada trazo tapaba la calle por donde va y las del lado.
 */
export function cyclewayWeight(kind: CyclewayKind, zoom: number): number {
  const scale = zoom >= 15 ? 1.25 : zoom >= 14 ? 1 : zoom >= 13 ? 0.8 : zoom >= 12 ? 0.65 : 0.5;
  return Math.round(CYCLEWAY_KIND_STYLE[kind].weight * scale * 4) / 4;
}

/** El borde del color del mapa que despega el trazo de la calle: cuánto asoma por lado. */
const CASING_PX = 1;
const CASING_OPACITY = 0.9;

/** Guion y hueco de la ruta compartida, del largo de dos anchos: se lee punteada a cualquier zoom. */
function sharedDash(weight: number): string {
  return `${weight * 2} ${weight * 2}`;
}

let dataCache: readonly Cycleway[] | null = null;
let dataPromise: Promise<readonly Cycleway[]> | null = null;
function loadCycleways(): Promise<readonly Cycleway[]> {
  if (dataCache) return Promise.resolve(dataCache);
  dataPromise ??= import('@/data/cycleways.generated').then((mod) => {
    dataCache = mod.CYCLEWAYS;
    return dataCache;
  });
  return dataPromise;
}

interface Props {
  enabled: boolean;
  retryKey: number;
  loadStatus: LayerStatusControls;
}

export function CyclewaysLayer({
  enabled,
  retryKey,
  loadStatus,
}: Props) {
  const map = useMap();
  // Cambiar el tema rehace la capa: pasa pocas veces y son ~460 trazados en el canvas.
  const colors = MAP_THEME[useCurrentTheme()];
  const color = colors.cycleway;
  const casingColor = colors.casing;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const group = L.featureGroup();

    const lines: Array<{ kind: CyclewayKind; casing: L.Polyline; line: L.Polyline }> = [];
    const styleOf = (kind: CyclewayKind) => {
      const weight = cyclewayWeight(kind, map.getZoom());
      return { weight, dashArray: CYCLEWAY_KIND_STYLE[kind].dash ? sharedDash(weight) : undefined };
    };
    let styledZoom = map.getZoom();
    const restyle = () => {
      styledZoom = map.getZoom();
      for (const { kind, casing, line } of lines) {
        const { weight, dashArray } = styleOf(kind);
        casing.setStyle({ weight: weight + CASING_PX * 2 });
        line.setStyle({ weight, dashArray });
      }
    };

    // También en medio de un pellizco, al pasar de un nivel a otro.
    const onZoomFrame = () => {
      if (Math.floor(map.getZoom()) !== Math.floor(styledZoom)) restyle();
    };

    const draw = (items: readonly Cycleway[]) => {
      if (cancelled) return;
      for (const c of items) {
        const style = CYCLEWAY_KIND_STYLE[c.kind];
        const detail = `${style.label}${c.surface ? ` · ${c.surface}` : ''}`;
        const primary = c.name ?? style.label;
        const secondary = c.name ? detail : c.surface ?? undefined;
        const { weight, dashArray } = styleOf(c.kind);
        const casing = L.polyline(c.path, {
          color: casingColor,
          weight: weight + CASING_PX * 2,
          opacity: CASING_OPACITY,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        });
        const line = L.polyline(c.path, {
          color,
          weight,
          opacity: 1,
          dashArray,
          // Con punta redonda cada guion se alarga medio ancho por lado y los huecos se cierran.
          lineCap: style.dash ? 'butt' : 'round',
          lineJoin: 'round',
          interactive: true,
        });
        bindMapTooltip(line, map, () => ({ primary, secondary }), { sticky: true });
        lines.push({ kind: c.kind, casing, line });
      }
      // Todos los bordes bajo todos los trazos: así ninguno tapa un trazo.
      // bringToBack manda al fondo de a una capa, en el orden del grupo, y la
      // última queda más abajo: por eso los bordes van al final.
      for (const { line } of lines) group.addLayer(line);
      for (const { casing } of lines) group.addLayer(casing);
      group.addTo(map);
      group.bringToBack();
      map.on('zoom', onZoomFrame);
      map.on('zoomend', restyle);
      loadStatus.succeed();
    };

    if (dataCache) {
      draw(dataCache);
    } else {
      loadStatus.start();
      void loadCycleways()
        .then(draw)
        .catch((err) => {
          dataPromise = null;
          if (!cancelled) {
            loadStatus.fail(err, 'No se pudo cargar ciclovías');
          }
        });
    }

    return () => {
      cancelled = true;
      map.off('zoom', onZoomFrame);
      map.off('zoomend', restyle);
      group.eachLayer((layer) => {
        layer.off();
      });
      group.remove();
    };
  }, [enabled, map, loadStatus, retryKey, color, casingColor]);

  return null;
}
