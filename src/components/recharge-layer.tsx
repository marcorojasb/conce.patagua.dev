// Capa "Recarga BusApp": dónde comprar y cargar la tarjeta del pago
// electrónico de las micros (marcha blanca desde el 1-dic-2026). Los ~470
// comercios van como puntos en el único canvas del mapa (como Educación); los
// centros de atención, que también venden la tarjeta de adulto mayor y
// atienden reclamos, son pocos y van como pines DOM. Datos de la API pública
// de mibusapp.cl (src/data/busapp-points.generated.ts), en un chunk diferido.

import { useEffect, type RefObject } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { cachedIcon, type MapActions } from '@/components/map/map-markers';
import { bindMapTooltip, hideMapTooltip } from '@/components/map/map-tooltip';
import type { LayerStatusControls } from '@/hooks/use-layer-status';
import { rechargeCenterPinHtml } from '@/components/map/pin-html';
import { RECHARGE_COLOR } from '@/lib/map-theme';
import { loadRechargeData, rechargeDataNow, shortHours, tidyAddress, type RechargeData } from '@/lib/recharge-points';

// Pin de un centro de atención (pin-html.ts): la leyenda lo importa desde aquí.
export { rechargeCenterPinHtml };

/** Punto de un comercio: algo más grande si también vende la tarjeta. */
export function rechargePointStyle(sellsCard: boolean): {
  radius: number;
  color: string;
  weight: number;
  fillColor: string;
  fillOpacity: number;
} {
  return { radius: sellsCard ? 5 : 3.5, color: '#ffffff', weight: 1.2, fillColor: RECHARGE_COLOR, fillOpacity: 0.92 };
}

function centerIcon(): L.DivIcon {
  return cachedIcon('recharge-center', () =>
    L.divIcon({ className: 'poi-marker-wrap', html: rechargeCenterPinHtml(), iconSize: [22, 22], iconAnchor: [11, 11] }),
  );
}

interface Props {
  enabled: boolean;
  retryKey: number;
  loadStatus: LayerStatusControls;
  actions: RefObject<MapActions>;
}

export function RechargeLayer({ enabled, retryKey, loadStatus, actions }: Props) {
  const map = useMap();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const group = L.featureGroup();

    const draw = ({ centers, points }: RechargeData) => {
      if (cancelled) return;
      for (const p of points) {
        const marker = L.circleMarker([p.lat, p.lng], rechargePointStyle(p.sellsCard));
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
  }, [enabled, map, loadStatus, retryKey, actions]);

  return null;
}
