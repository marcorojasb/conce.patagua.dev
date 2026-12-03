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
import { bindMapTooltip, hideMapTooltip, showMapTooltip } from '@/components/map/map-tooltip';
import type { LayerStatusControls } from '@/hooks/use-layer-status';
import { RECHARGE_COLOR } from '@/lib/map-theme';
import { loadRechargeData, rechargeDataNow, shortHours, tidyAddress, type RechargeData } from '@/lib/recharge-points';

const CARD_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>';

/** Pin de un centro de atención (lo usan el mapa y la leyenda). */
export function rechargeCenterPinHtml(): string {
  return `<div class="poi-marker" data-recharge-center style="--poi-bg:${RECHARGE_COLOR};--poi-fg:#fff;border-radius:6px">${CARD_SVG}</div>`;
}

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
        const text = () => ({
          primary: 'Recarga BusApp',
          secondary: `${tidyAddress(p.address)}${p.sellsCard ? ' · también vende la tarjeta' : ''}`,
          at: [p.lat, p.lng] as L.LatLngTuple,
        });
        bindMapTooltip(marker, map, text);
        // En el teléfono no hay "pasar por encima": el toque muestra lo mismo.
        marker.on('click', () => {
          const { primary, secondary, at } = text();
          showMapTooltip(map, at, primary, secondary);
        });
        group.addLayer(marker);
      }
      for (const c of centers) {
        const marker = L.marker([c.lat, c.lng], { icon: centerIcon(), keyboard: false, zIndexOffset: 400 });
        const secondary = [tidyAddress(c.address), c.comuna, shortHours(c.hours)].filter(Boolean).join(' · ');
        bindMapTooltip(marker, map, () => ({ primary: `${c.name} · BusApp`, secondary, at: [c.lat, c.lng] }));
        marker.on('click', (e: L.LeafletMouseEvent) => {
          const current = actions.current;
          if (current.pick) {
            hideMapTooltip(map);
            current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
            return;
          }
          showMapTooltip(map, [c.lat, c.lng], `${c.name} · BusApp`, secondary);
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
