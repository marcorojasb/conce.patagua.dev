// Cómo se ordenan y se rotulan las opciones del planificador: «Recomendada»,
// «Llega antes», «Camina menos», «Más barata» y «Sin cambios». La recomendada
// es la que sería la mejor con más combinaciones de pesos de los estudios, con
// el pasaje de quien viaja (recommendJourneys de journey-cost.ts), y dice en
// palabras qué gana contra la más rápida. Los otros rótulos van solo si esa
// opción gana de verdad a otra de la lista: 2 min o 150 m (los minutos y los
// metros son estimados), cualquier diferencia de pasaje (es exacto) o un
// cambio. Con todas iguales en algo, rotularlo no dice nada.

import { formatClp, type FareKind } from '@/lib/fares';
import { VALUE_OF_TIME_CLP_PER_HOUR, recommendJourneys } from '@/lib/journey-cost';
import type { Journey } from '@/lib/journeys';

export type JourneyOrder = 'recomendada' | 'tiempo' | 'a-pie' | 'pasaje' | 'cambios';

/** Cómo se ordena la lista al abrir el planificador. */
export const DEFAULT_JOURNEY_ORDER: JourneyOrder = 'recomendada';

/**
 * Cada orden en «Ordenar por», en el orden en que se ofrecen. «Recomendada» no
 * cabe en un quinto del riel de un teléfono chico: el orden dice «Mejor» y la
 * fila, «Recomendada».
 */
export const JOURNEY_ORDER_TEXT: Readonly<Record<JourneyOrder, string>> = {
  recomendada: 'Mejor',
  tiempo: 'Tiempo',
  'a-pie': 'A pie',
  pasaje: 'Precio',
  cambios: 'Cambios',
};

export type JourneyLabel = 'recomendada' | 'llega-antes' | 'camina-menos' | 'mas-barata' | 'sin-cambios';

export const JOURNEY_LABEL_TEXT: Readonly<Record<JourneyLabel, string>> = {
  recomendada: 'Recomendada',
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

/** Metros a pie redondeados a 10 (son por calles o estimados, no de precisión de metro); desde 1 km, «1,4 km». */
export function formatWalkMeters(meters: number): string {
  const rounded = Math.round(meters / 10) * 10;
  return rounded < 1000 ? `${rounded} m` : formatKm(rounded / 1000);
}

/** Kilómetros con coma decimal: «4,3 km». */
export function formatKm(km: number): string {
  return `${km.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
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

/**
 * Las opciones en el orden elegido; a igualdad, la que llega antes. Con
 * «Recomendada», primero la que sería la mejor con más pesos y después las
 * demás por esa parte y por su costo con los pesos de referencia; las sin
 * medición, al final y por tiempo.
 */
export function sortJourneys(journeys: readonly Journey[], order: JourneyOrder, kind: FareKind): Journey[] {
  const sorted = [...journeys];
  switch (order) {
    case 'recomendada': {
      const ranked = sorted.sort(byTime);
      const { share, central } = recommendJourneys(ranked, kind);
      const rank = (journey: Journey) => (central.has(journey.key) ? 0 : 1);
      return ranked.sort(
        (a, b) =>
          rank(a) - rank(b) ||
          (share.get(b.key) ?? 0) - (share.get(a.key) ?? 0) ||
          (central.get(a.key) ?? 0) - (central.get(b.key) ?? 0) ||
          byTime(a, b),
      );
    }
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
 * Los rótulos de cada opción (por `Journey.key`). «Recomendada», primero y con
 * dos opciones medidas o más, en la que sería la mejor con más pesos. Los
 * demás, cada uno en la mejor en eso y solo si gana por lo suficiente a alguna
 * otra; a igualdad, en la que llega antes.
 */
export function journeyLabels(journeys: readonly Journey[], kind: FareKind): Map<string, JourneyLabel[]> {
  const labels = new Map<string, JourneyLabel[]>();
  if (journeys.length < 2) return labels;
  const put = (journey: Journey, label: JourneyLabel) => labels.set(journey.key, [...(labels.get(journey.key) ?? []), label]);
  const ranked = [...journeys].sort(byTime);
  const recommended = recommendJourneys(ranked, kind).key;
  if (recommended) labels.set(recommended, ['recomendada']);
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

/** La espera en minutos, contando como desconocidas las que no se saben (como rankMin). */
const waitMinOf = (journey: Journey) =>
  journey.time ? journey.time.legs.reduce((sum, leg) => sum + (leg.waitS ?? 0) / 60, 0) + (journey.time.rankMin - journey.time.totalMin) : 0;

/** Un ahorro de pasaje se dice si vale lo que 2 min (LABEL_MIN) al valor social del tiempo: unos $104. */
const REASON_CLP = (LABEL_MIN * VALUE_OF_TIME_CLP_PER_HOUR) / 60;
/** La razón dice a lo más esto, de lo que más pesa a lo que menos. */
const REASON_GAINS = 3;

/** Por qué la recomendada, en diferencias con signo contra la más rápida: «+3 min», y lo que gana, «sin cambios», «−$580». */
export interface RecommendationReason {
  /** Lo que tarda de más: «+3 min» o, a los mismos minutos, «mismo tiempo». */
  extra: string;
  /** Lo que gana, de lo que más pesa a lo que menos (a lo más REASON_GAINS). */
  gains: string[];
}

/**
 * Por qué la recomendada, si no es la más rápida: lo que gana contra ella, con
 * los umbrales de los rótulos (el pasaje, desde lo que valen 2 min), de lo que
 * más pesa a lo que menos: cambios, pasaje, caminata, espera y un día lento.
 * Diferencias con signo y no una oración: «+3 min» contra «sin cambios» y
 * «−$580». Null si es la más rápida o no gana en nada que se diga.
 */
export function recommendationReason(journeys: readonly Journey[], kind: FareKind): RecommendationReason | null {
  const ranked = journeys.filter((journey) => journey.time != null).sort(byTime);
  const key = recommendJourneys(ranked, kind).key;
  const fastest = ranked[0];
  const chosen = ranked.find((journey) => journey.key === key);
  if (!fastest?.time || !chosen?.time || chosen === fastest) return null;
  const gains: string[] = [];
  const fewer = changes(fastest) - changes(chosen);
  if (fewer > 0) gains.push(changes(chosen) === 0 ? 'sin cambios' : fewer === 1 ? '−1 cambio' : `−${fewer} cambios`);
  const [fare, chosenFare] = [journeyFare(fastest, kind), journeyFare(chosen, kind)];
  if (fare != null && chosenFare != null && fare - chosenFare >= REASON_CLP) gains.push(`−${formatClp(fare - chosenFare)}`);
  const walk = fastest.walkMeters - chosen.walkMeters;
  if (walk >= LABEL_M) gains.push(`−${formatWalkMeters(walk)} a pie`);
  const wait = Math.round(waitMinOf(fastest) - waitMinOf(chosen));
  if (wait >= LABEL_MIN) gains.push(`−${wait} min de espera`);
  const slow = fastest.time.slowTotalMin - chosen.time.slowTotalMin;
  if (slow >= LABEL_MIN) gains.push(`día lento −${slow} min`);
  if (gains.length === 0) return null;
  const extra = chosen.time.totalMin - fastest.time.totalMin;
  return { extra: extra >= 1 ? `+${extra} min` : 'mismo tiempo', gains: gains.slice(0, REASON_GAINS) };
}
