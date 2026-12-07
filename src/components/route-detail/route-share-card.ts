// Pieza para compartir de un recorrido (src/brand/share-card.ts) con datos de
// su ficha que no cambian con el día: código y color de la insignia, los
// sentidos, el trazado del primer sentido con sus extremos (rotulados como
// los letreros, no con el nombre del paradero), tarifa adulto, paraderos y
// largo, y la fuente de cada uno. Nada del horario: depende del día y del
// programa del GTFS, y una imagen en redes dura más que eso. La geografía del
// mapa la suma el diálogo, que se carga aparte.

import type { LineShareCard } from '@/brand/share-card';
import { FEED_PROGRAM_DATE } from '@/components/route-detail/data-notes';
import { formatKm, routeDirections } from '@/components/route-detail/schedule-data';
import { busPaymentPhase } from '@/lib/bus-payment';
import { routeFare } from '@/lib/fares';
import { routePillCode, routeShortName } from '@/lib/route-labels';
import { pillRouteColor } from '@/lib/route-colors';
import type { Route } from '@/types/transport';

export const SHARE_SITE = 'conce.patagua.dev';

/** De dónde sale el trazado (y los paraderos) de un recorrido. */
export function traceSource(route: Route): string {
  if (route.type === 'biotren') return 'itinerario de EFE y OpenStreetMap';
  if (route.id.startsWith('gtfs-route-')) {
    return FEED_PROGRAM_DATE ? `GTFS de la DTPR del ${FEED_PROGRAM_DATE}` : 'GTFS de la DTPR';
  }
  return 'OpenStreetMap y descripción oficial del servicio';
}

/**
 * De dónde sale la tarifa de routeFare, red por red (las mismas notas de
 * fares.ts). Cortas: con el mapa, la fuente entera tiene que caber en dos
 * renglones del pie (lo prueba route-share-card.test.ts).
 */
function fareSource(route: Route): string {
  if (route.type === 'biotren') return 'tarifa de EFE por zona';
  if (route.network === 'Interurbano Santa Juana') return 'tarifa licitada (DTPR ELC0007)';
  if (route.network === 'Interurbano Tomé') return 'tarifa del reajuste del 23-02-2025';
  return 'tarifa urbana del 23-02-2025';
}

export function routeShareCard(route: Route, now: Date): LineShareCard {
  const directions = routeDirections(route);
  const drawn = directions[0];
  const path = route.directions?.find((d) => d.directionId === drawn?.directionId)?.path ?? route.path;
  const stops = drawn?.stops ?? route.stops;
  const fare = routeFare(route, busPaymentPhase(now));
  const hasFare = fare.value.startsWith('$');
  const facts: LineShareCard['facts'] = [];
  if (hasFare) facts.push({ label: 'Tarifa adulto', value: fare.value });
  if (stops.length > 0) facts.push({ label: route.type === 'biotren' ? 'Estaciones' : 'Paraderos', value: String(stops.length) });
  if (drawn && drawn.km > 0) facts.push({ label: 'Largo', value: formatKm(drawn.km) });
  return {
    kind: 'linea',
    line: { code: routePillCode(route), color: pillRouteColor(route.color, 'light') },
    name: routeShortName(route),
    directions: directions.slice(0, 2).map((d) => ({ code: d.code, headsign: d.destination })),
    path: path.length > 1 ? path : undefined,
    ends: drawn ? [drawn.origin ?? directions[1]?.destination ?? '', drawn.destination] : undefined,
    facts,
    link: `${SHARE_SITE}/?route=${encodeURIComponent(route.code)}`,
    source: `${traceSource(route)}${hasFare ? `; ${fareSource(route)}` : ''}.`,
  };
}
