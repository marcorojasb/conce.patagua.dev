// Pieza para compartir de un recorrido (src/brand/share-card.ts) con datos de
// su ficha que no cambian con el día: código y color de la insignia, los
// sentidos, el trazado del primer sentido con sus extremos (rotulados como
// los letreros, no con el nombre del paradero), tarifa adulto, paraderos y
// largo, y la fuente de cada uno. Nada del horario: depende del día y del
// programa del GTFS, y una imagen en redes dura más que eso. La geografía del
// mapa la suma el diálogo, que se carga aparte.

import { SHARE_TAGLINE, type LineShareCard } from '@/brand/share-card';
import { routeTraceSource } from '@/data/bus-feeds';
import { formatKm, routeDirections } from '@/components/route-detail/schedule-data';
import { busPaymentPhase } from '@/lib/bus-payment';
import { routeFare } from '@/lib/fares';
import { routeCodeKey, routeLiveryName, routePillCode, routeShortName } from '@/lib/route-labels';
import { routeOfVariant } from '@/lib/route-code-key';
import { pillRouteColor } from '@/lib/route-colors';
import type { Route } from '@/types/transport';

export const SHARE_SITE = 'conce.patagua.dev';

/** De dónde sale el trazado (y los paraderos) de un recorrido. */
export function traceSource(route: Route): string {
  if (route.type === 'biotren') return 'itinerario de EFE y OpenStreetMap';
  if (route.id.startsWith('gtfs-route-')) {
    return routeTraceSource(route);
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
  if (route.network === 'Interurbano Tomé') return 'tarifa reajustada el 23 feb 2025';
  return 'tarifa urbana del 23 feb 2025';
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
    line: { code: routePillCode(route), color: pillRouteColor(route.color, 'light'), livery: routeLiveryName(route) },
    name: routeShortName(route),
    directions: directions.slice(0, 2).map((d) => ({ code: d.code, headsign: d.destination })),
    path: path.length > 1 ? path : undefined,
    ends: drawn ? [drawn.origin ?? directions[1]?.destination ?? '', drawn.destination] : undefined,
    facts,
    link: `${SHARE_SITE}/?route=${encodeURIComponent(route.code)}`,
    source: `${traceSource(route)}${hasFare ? `; ${fareSource(route)}` : ''}.`,
  };
}

/** Lo que muestra la vista previa del enlace de un recorrido (og:title, og:description, og:image:alt). */
export interface RouteLinkPreview {
  /** routeCodeKey del código: la llave del índice y el nombre de la imagen. */
  key: string;
  card: LineShareCard;
  title: string;
  description: string;
  alt: string;
}

/**
 * Texto de la vista previa del enlace `conce.patagua.dev/?route=…`, con la
 * misma pieza que la imagen del botón «Compartir» (paintLinkPreview la
 * dibuja apaisada). Los sentidos y las cifras van aquí, no en la imagen.
 */
export function routeLinkPreview(route: Route, now: Date): RouteLinkPreview {
  const full = routeShareCard(route, now);
  // La imagen no dibuja las cifras: si hay trazado, cita solo lo que muestra.
  const card = full.path ? { ...full, source: `${traceSource(route)}.` } : full;
  // Como se conoce la línea, con el nombre que lleva pintado: «Línea 22 San Pedro · …» (el Biotrén ya lo dice delante).
  const livery = card.line.livery?.join(' ');
  const title =
    route.type === 'biotren'
      ? `Biotrén ${card.line.code} · ${card.name}`
      : `Línea ${card.line.code}${livery ? ` ${livery}` : ''} · ${card.name}`;
  const sameCode = card.directions.every((d) => d.code === card.line.code);
  const directions = sameCode
    ? card.directions.map((d, i) => `${i === 0 ? 'Hacia' : 'hacia'} ${d.headsign}`).join(' y ')
    : card.directions.map((d) => `${d.code} hacia ${d.headsign}`).join('; ');
  const facts = card.facts.map((f) => `${f.label}: ${f.value}`).join(' · ');
  const description = [directions, facts, `Recorrido y horarios en el ${SHARE_TAGLINE.toLowerCase()} del Gran Concepción`]
    .filter(Boolean)
    .map((part) => `${part}.`)
    .join(' ');
  return {
    key: routeCodeKey(route.code),
    card,
    title,
    description,
    alt: `${title}: su trazado sobre un mapa del Gran Concepción. Imagen de ${SHARE_SITE}, ${SHARE_TAGLINE.toLowerCase()}.`,
  };
}

/**
 * Lo que puede venir en `?route=` y a qué recorrido lleva, como findRoute
 * (src/data/routes.ts): el id, la clave del código («30qe», «201-AU») y la
 * de la variante de cada sentido («30Q»), si no es el código de otro. Llaves
 * con routeCodeKey, salvo los ids, que van tal cual.
 */
export function routeLinkAliases(routes: readonly Route[]): Record<string, string> {
  const aliases: Record<string, string> = {};
  for (const route of routes) aliases[routeCodeKey(route.code)] ??= routeCodeKey(route.code);
  for (const route of routes) {
    aliases[route.id] = routeCodeKey(route.code);
  }
  for (const route of routes) {
    for (const d of route.directions ?? []) {
      const key = d.variant ? routeCodeKey(d.variant) : '';
      if (key && !(key in aliases)) aliases[key] = routeCodeKey(routeOfVariant(routes, key)!.route.code);
    }
  }
  return aliases;
}
