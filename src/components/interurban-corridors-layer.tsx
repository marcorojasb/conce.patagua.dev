// Capa «Corredores interurbanos» (src/data/interurban-corridors.ts): buses
// privados a Florida y Yumbel, sin GTFS. Cada camino es una línea discontinua
// en el neutro de lo que no tiene recorrido oficial (trazado aproximado por los
// caminos de OSM, interurban-corridors.generated.ts), con un círculo hueco
// donde se toma en Concepción y un pin con el nombre del pueblo en la llegada.
// Un tramo que comparten dos caminos se dibuja una vez y su globo los nombra.
//
// El trazado está en su propio chunk y se pide con la capa encendida o un
// corredor elegido; el elegido se dibuja aunque la capa esté apagada, como el
// bus rural y el proyecto. Las líneas van en el canvas con el tooltip
// compartido, debajo de la red real; el clic abre la ficha o, eligiendo un
// punto del planificador, fija ese punto. El pin es DOM (PointMarker).

import { memo, useEffect, useMemo, useRef, type RefObject } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  CORRIDOR_BY_VARIANT,
  INTERURBAN_CORRIDORS,
  loadCorridorGeometry,
  loadedCorridorGeometry,
  type CorridorGeometry,
  type CorridorVariant,
  type InterurbanCorridor,
} from '@/data/interurban-corridors';
import { PointMarker, cachedIcon, type MapActions } from '@/components/map/map-markers';
import { bindMapTooltip, hideMapTooltip } from '@/components/map/map-tooltip';
import { corridorPinHtml, corridorPinWidth } from '@/components/map/pin-html';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { useCurrentTheme } from '@/hooks/use-theme';
import { CORRIDOR_COLOR, CORRIDOR_LINE, MAP_THEME } from '@/lib/map-theme';

interface Props {
  enabled: boolean;
  selectedId: string | null;
  retryKey: number;
  loadStatus: LayerStatusControls;
  actions: RefObject<MapActions>;
}

type Entry = { corridor: InterurbanCorridor; variant: CorridorVariant };

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** El globo de un tramo: su camino, los dos caminos del corredor o los corredores que lo comparten. */
function segmentLabel(entries: readonly Entry[]) {
  const corridors = [...new Set(entries.map((e) => e.corridor))];
  const primary =
    corridors.length > 1
      ? `Buses a ${corridors.map((c) => c.destination).join(' y a ')}`
      : entries.length > 1
        ? `${corridors[0].title} · ${entries.length} caminos`
        : `${corridors[0].title} · ${lowerFirst(entries[0].variant.name)}`;
  return { primary, secondary: 'Buses privados · trazado aproximado · ver el corredor', ids: corridors.map((c) => c.id) };
}

function corridorIcon(corridor: InterurbanCorridor, active: boolean): L.DivIcon {
  const width = corridorPinWidth(corridor.destination);
  return cachedIcon(`corridor|${corridor.id}|${active}`, () =>
    L.divIcon({
      className: 'interurban-pin-wrap',
      html: corridorPinHtml(corridor.destination, active),
      iconSize: [width, 26],
      iconAnchor: [width / 2, 34],
    }),
  );
}

export const InterurbanCorridorsLayer = memo(function InterurbanCorridorsLayer({
  enabled,
  selectedId,
  retryKey,
  loadStatus,
  actions,
}: Props) {
  const map = useMap();
  const theme = useCurrentTheme();
  const active = enabled || selectedId != null;
  const corridors = useMemo(
    () => (enabled ? INTERURBAN_CORRIDORS : INTERURBAN_CORRIDORS.filter((c) => c.id === selectedId)),
    [enabled, selectedId],
  );
  // Lo que mostraba el globo cuando la capa se rehízo (elegir un corredor la
  // rehace con el elegido encima), para volver a mostrarlo en la capa nueva.
  const carried = useRef<{ key: string; latlng: L.LatLng } | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const group = L.featureGroup();
    // Como en los rurales: si el puntero estaba encima cuando la capa sale, el
    // mouseout llega a una capa sin listeners y el globo quedaría pegado.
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

    const open = (id: string) => (e: L.LeafletMouseEvent) => {
      const current = actions.current;
      if (current.pick) current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
      else current.onSelect({ kind: 'corridor', id });
    };

    const draw = (geometry: CorridorGeometry) => {
      if (cancelled) return;
      const color = CORRIDOR_COLOR[theme];
      const shown = new Set(corridors.map((c) => c.id));
      const lines: L.Path[] = [];
      // Los del elegido van al final (encima de los otros).
      const chosen: L.Path[] = [];
      for (const [i, segment] of geometry.segments.entries()) {
        const entries = segment.variants
          .map((id) => CORRIDOR_BY_VARIANT.get(id))
          .filter((e): e is Entry => e != null && shown.has(e.corridor.id));
        if (entries.length === 0) continue;
        const label = segmentLabel(entries);
        const selected = selectedId != null && label.ids.includes(selectedId);
        const line = L.polyline(segment.line, {
          color,
          weight: selected ? CORRIDOR_LINE.selectedWeight : CORRIDOR_LINE.weight,
          opacity: 1,
          dashArray: CORRIDOR_LINE.dash,
          lineCap: 'butt',
          lineJoin: 'round',
        });
        line.on('click', open(selected ? selectedId : label.ids[0]));
        bindMapTooltip(line, map, () => ({ primary: label.primary, secondary: label.secondary }), { sticky: true });
        keys.set(line, `segment:${i}`);
        (selected ? chosen : lines).push(line);
      }
      const starts: L.Path[] = [];
      for (const corridor of corridors) {
        const selected = corridor.id === selectedId;
        const marker = L.circleMarker(corridor.from.at, {
          radius: selected ? 5 : 4,
          color,
          weight: 2,
          fillColor: MAP_THEME[theme].land,
          fillOpacity: 1,
        });
        marker.on('click', open(corridor.id));
        bindMapTooltip(marker, map, () => ({
          primary: corridor.from.name,
          secondary: `Se toma el bus a ${corridor.destination} · ver el corredor`,
          at: corridor.from.at,
        }));
        keys.set(marker, `from:${corridor.id}`);
        starts.push(marker);
      }
      const ordered = [...lines, ...chosen, ...starts];
      for (const layer of ordered) group.addLayer(layer);
      group.addTo(map);
      // Debajo de la red real: en Concepción el trazado pasa por calles con
      // recorridos y no debe quitarles el clic.
      for (let i = ordered.length - 1; i >= 0; i--) ordered[i].bringToBack();
      for (const [layer, key] of keys) byKey.set(key, layer);
      const kept = carried.current;
      carried.current = null;
      const again = kept && byKey.get(kept.key);
      if (kept && again) again.fire('mouseover', { latlng: kept.latlng });
      loadStatus.succeed();
    };

    const loaded = loadedCorridorGeometry();
    if (loaded) {
      draw(loaded);
    } else {
      loadStatus.start();
      loadCorridorGeometry()
        .then(draw)
        .catch((err: unknown) => {
          if (!cancelled) loadStatus.fail(err, 'No se pudieron cargar los trazados de los corredores');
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
  }, [active, corridors, selectedId, theme, map, loadStatus, retryKey, actions]);

  return (
    <>
      {corridors.map((c) => (
        <PointMarker
          key={c.id}
          lat={c.to.at[0]}
          lng={c.to.at[1]}
          icon={corridorIcon(c, c.id === selectedId)}
          title={c.title}
          subtitle={`${c.subtitle} · ver el corredor`}
          kind="corridor"
          id={c.id}
          actions={actions}
          zIndexOffset={300}
        />
      ))}
    </>
  );
});
