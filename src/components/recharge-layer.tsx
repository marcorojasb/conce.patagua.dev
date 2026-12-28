// Capa "Recarga BusApp": dónde comprar y cargar la tarjeta del pago
// electrónico de las micros (marcha blanca desde el 1-dic-2026). Los ~470
// comercios van en el único canvas del mapa (como Educación), cada uno un
// cuadrado que crece con el zoom (map-paint.ts: verde lleno si vende la
// tarjeta, verde claro si solo la recarga); los centros de atención, que también venden la
// tarjeta de adulto mayor y atienden reclamos, son pocos y van como pines DOM.
// Datos de la API pública de mibusapp.cl (src/data/busapp-points.generated.ts),
// en un chunk diferido.

import { useEffect, type RefObject } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { cachedIcon, type MapActions } from '@/components/map/map-markers';
import { rechargePointHalf, rechargePointStyle, traceRechargeSquare } from '@/components/map/map-paint';
import { bindMapTooltip, hideMapTooltip } from '@/components/map/map-tooltip';
import type { LayerStatusControls } from '@/lib/layer-load-status';
import { rechargeCenterPinHtml } from '@/components/map/pin-html';
import { loadRechargeData, rechargeDataNow, shortHours, tidyAddress, type RechargeData } from '@/lib/recharge-points';
import type { Theme } from '@/types/transport';

// Pin de un centro de atención (pin-html.ts): la leyenda lo importa desde aquí.
export { rechargeCenterPinHtml };

// Lo que usa de Leaflet un CircleMarker al proyectarse (sin tipos públicos).
interface SquareInternals {
  _map: L.Map;
  _radius: number;
}

const circleProject = (L.CircleMarker.prototype as unknown as { _project(this: SquareInternals): void })._project;

/**
 * Un CircleMarker que se dibuja como el cuadrado de un comercio: el medio lado
 * sigue el zoom (se fija al proyectar, antes de medir lo que ocupa, también en
 * cada cuadro de un pellizco) y el canvas del mapa lo traza con su forma
 * (`_traceShape` de live-zoom.ts), así el toque y el globo funcionan como en
 * cualquier punto.
 */
const RechargeSquare = L.CircleMarker.extend({
  _project(this: SquareInternals) {
    this._radius = rechargePointHalf(this._map.getZoom());
    circleProject.call(this);
  },
  _traceShape(ctx: CanvasRenderingContext2D, point: L.Point, half: number) {
    traceRechargeSquare(ctx, point.x, point.y, half);
  },
}) as unknown as new (latlng: L.LatLngExpression, options: L.CircleMarkerOptions) => L.CircleMarker;

function centerIcon(): L.DivIcon {
  return cachedIcon('recharge-center', () =>
    L.divIcon({ className: 'poi-marker-wrap', html: rechargeCenterPinHtml(), iconSize: [22, 22], iconAnchor: [11, 11] }),
  );
}

interface Props {
  enabled: boolean;
  theme: Theme;
  retryKey: number;
  loadStatus: LayerStatusControls;
  actions: RefObject<MapActions>;
}

export function RechargeLayer({ enabled, theme, retryKey, loadStatus, actions }: Props) {
  const map = useMap();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const group = L.featureGroup();

    const draw = ({ centers, points }: RechargeData) => {
      if (cancelled) return;
      const zoom = map.getZoom();
      for (const p of points) {
        const marker = new RechargeSquare([p.lat, p.lng], rechargePointStyle(p.sellsCard, theme, zoom));
        bindMapTooltip(marker, map, () => ({
          primary: 'Recarga BusApp',
          secondary: `${tidyAddress(p.address)}${p.sellsCard ? ' · también vende la tarjeta' : ''}`,
          at: [p.lat, p.lng],
        }));
        group.addLayer(marker);
      }
      for (const c of centers) {
        const marker = L.marker([c.lat, c.lng], { icon: centerIcon(), keyboard: false, zIndexOffset: 400 });
        const secondary = [tidyAddress(c.address), c.comuna, shortHours(c.hours)].filter(Boolean).join(' · ');
        bindMapTooltip(marker, map, () => ({ primary: `${c.name} · BusApp`, secondary, at: [c.lat, c.lng] }));
        marker.on('click', (e: L.LeafletMouseEvent) => {
          const current = actions.current;
          if (!current.pick) return;
          hideMapTooltip(map);
          current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
        });
        group.addLayer(marker);
      }
      group.addTo(map);
      loadStatus.succeed();
    };

    const cached = rechargeDataNow();
    if (cached) {
      draw(cached);
    } else {
      loadStatus.start();
      loadRechargeData()
        .then(draw)
        .catch((err: unknown) => {
          if (!cancelled) loadStatus.fail(err, 'No se pudieron cargar los puntos de recarga');
        });
    }

    return () => {
      cancelled = true;
      group.eachLayer((layer) => {
        layer.off();
      });
      group.remove();
    };
  }, [enabled, theme, map, loadStatus, retryKey, actions]);

  return null;
}
