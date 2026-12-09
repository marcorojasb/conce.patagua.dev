// Cómo se ordenan y se rotulan las opciones del planificador: «Llega antes»,
// «Camina menos», «Más barata» y «Sin cambios». Un rótulo va solo si esa
// opción gana de verdad a otra de la lista: 2 min o 150 m (los minutos y los
// metros son estimados), cualquier diferencia de pasaje (es exacto) o un
// cambio. Con todas iguales en algo, rotularlo no dice nada.

import type { FareKind } from '@/lib/fares';
import type { Journey } from '@/lib/journeys';

export type JourneyOrder = 'tiempo' | 'a-pie' | 'pasaje' | 'cambios';

export type JourneyLabel = 'llega-antes' | 'camina-menos' | 'mas-barata' | 'sin-cambios';

export const JOURNEY_LABEL_TEXT: Readonly<Record<JourneyLabel, string>> = {
  'llega-antes': 'Llega antes',
  'camina-menos': 'Camina menos',
  'mas-barata': 'Más barata',
  'sin-cambios': 'Sin cambios',
};

/** Lo que tiene que ganar una opción para llevar el rótulo. */
const LABEL_MIN = 2;
const LABEL_M = 150;
const LABEL_CLP = 10;

/** El pasaje del viaje para ese tipo de pasajero; null si alguno no está publicado. */
export function journeyFare(journey: Journey, kind: FareKind): number | null {
  return journey.fare.total[kind];
}

const changes = (journey: Journey) => journey.legs.length - 1;
/** Minutos para comparar: los medidos (con 15 min por espera sin medir); sin medición, después de todas. */
const minutes = (journey: Journey) => journey.time?.rankMin ?? null;

function compareBy(value: (journey: Journey) => number | null) {
  return (a: Journey, b: Journey) => {
    const [x, y] = [value(a), value(b)];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return x - y;
  };
}

/** A igual minuto, primero la de menos cambios (cada micro de más es otro pasaje y otra espera) y después la que camina menos. */
const byTime = (a: Journey, b: Journey) =>
  compareBy(minutes)(a, b) ||
  (a.time || b.time ? 0 : Math.round(a.estimateMin) - Math.round(b.estimateMin)) ||
  changes(a) - changes(b) ||
  a.walkMeters - b.walkMeters;

/** Las opciones en el orden elegido; a igualdad, la que llega antes. */
export function sortJourneys(journeys: readonly Journey[], order: JourneyOrder, kind: FareKind): Journey[] {
  const sorted = [...journeys];
  switch (order) {
    case 'tiempo':
      return sorted.sort(byTime);
    case 'a-pie':
      return sorted.sort((a, b) => Math.round((a.walkMeters - b.walkMeters) / 10) || byTime(a, b));
    case 'pasaje':
      return sorted.sort((a, b) => compareBy((j) => journeyFare(j, kind))(a, b) || byTime(a, b));
    case 'cambios':
      return sorted.sort((a, b) => changes(a) - changes(b) || byTime(a, b));
  }
}

/**
 * Los rótulos de cada opción (por `Journey.key`). Cada uno va en la mejor en
 * eso y solo si gana por lo suficiente a alguna otra; a igualdad, en la que
 * llega antes.
 */
export function journeyLabels(journeys: readonly Journey[], kind: FareKind): Map<string, JourneyLabel[]> {
  const labels = new Map<string, JourneyLabel[]>();
  if (journeys.length < 2) return labels;
  const put = (journey: Journey, label: JourneyLabel) => labels.set(journey.key, [...(labels.get(journey.key) ?? []), label]);
  const ranked = [...journeys].sort(byTime);
  const best = (value: (journey: Journey) => number | null, margin: number, label: JourneyLabel) => {
    const known = ranked.filter((journey) => value(journey) != null);
    if (known.length < 2) return;
    const values = known.map((journey) => value(journey) as number);
    const min = Math.min(...values);
    if (Math.max(...values) - min < margin) return;
    put(known[values.indexOf(min)], label);
  };
  best(minutes, LABEL_MIN, 'llega-antes');
  best((journey) => journey.walkMeters, LABEL_M, 'camina-menos');
  best((journey) => journeyFare(journey, kind), LABEL_CLP, 'mas-barata');
  if (journeys.some((journey) => changes(journey) > 0)) {
    const direct = ranked.find((journey) => changes(journey) === 0);
    if (direct) put(direct, 'sin-cambios');
  }
  return labels;
}
