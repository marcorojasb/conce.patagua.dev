import { describe, expect, it } from 'vitest';
import { journeyLabels, recommendationReason, sortJourneys } from '@/lib/journey-order';
import type { Journey, JourneyLeg } from '@/lib/journeys';
import { tripTimeOf, type LegTime } from '@/lib/trip-times';
import type { FareAmounts } from '@/lib/trip-fares';

interface Fake {
  key: string;
  /** Minutos arriba de cada micro; null: sin medición. */
  rides: number[] | null;
  walk: number;
  fare: FareAmounts;
  estimate?: number;
}

const legTime = (minutes: number): LegTime => ({
  rideS: minutes * 60,
  slowS: minutes * 60,
  waitS: 0,
  headwayS: null,
  source: 'gps',
  schedule: null,
  departure: null,
  quality: 'linea',
  waitOtherBand: false,
});

function journey({ key, rides, walk, fare, estimate = 0 }: Fake): Journey {
  const count = rides?.length ?? 1;
  const legs = Array.from({ length: count }, (_, i) => ({ time: legTime(rides?.[i] ?? 10), measured: rides != null })) as unknown as JourneyLeg[];
  return {
    key,
    legs,
    transfers: Array.from({ length: count - 1 }, () => 0),
    walkMeters: walk,
    time: rides ? tripTimeOf(legs.map((leg) => leg.time), 0) : null,
    estimateMin: estimate,
    fare: {
      parts: [{ system: 'urbano', legs: [0], amounts: fare }],
      total: fare,
      known: { adult: fare.adult ?? 0, student: fare.student ?? 0, senior: fare.senior ?? 0 },
    },
  };
}

const urban = (n = 1): FareAmounts => ({ adult: 580 * n, student: 190 * n, senior: 290 * n });

describe('sortJourneys', () => {
  const fast = journey({ key: 'rapida', rides: [20, 10], walk: 600, fare: urban(2) });
  const walky = journey({ key: 'directa', rides: [40], walk: 900, fare: urban() });
  const near = journey({ key: 'cerca', rides: [45], walk: 100, fare: urban() });
  const unmeasured = journey({ key: 'sin', rides: null, walk: 50, fare: { adult: null, student: null, senior: null }, estimate: 20 });
  const all = [walky, unmeasured, near, fast];
  const keys = (list: Journey[]) => list.map((j) => j.key);

  it('recomendada: primero la que sería la mejor con más pesos, después por esa parte; las sin medición al final', () => {
    // La directa gana con 30 de 36 combinaciones: un segundo pasaje y un cambio no valen 10 min salvo para quien los pesa poco.
    expect(keys(sortJourneys(all, 'recomendada', 'adult'))).toEqual(['directa', 'rapida', 'cerca', 'sin']);
  });

  it('recomendada con el pasaje de quien viaja', () => {
    const two = journey({ key: 'dos', rides: [20, 10], walk: 300, fare: urban(2) });
    const one = journey({ key: 'una', rides: [44], walk: 300, fare: urban() });
    expect(keys(sortJourneys([two, one], 'recomendada', 'adult'))).toEqual(['una', 'dos']);
    expect(keys(sortJourneys([two, one], 'recomendada', 'student'))).toEqual(['dos', 'una']);
  });

  it('por tiempo: las medidas primero, la sin medición al final', () => {
    expect(keys(sortJourneys(all, 'tiempo', 'adult'))).toEqual(['rapida', 'directa', 'cerca', 'sin']);
  });

  it('por tiempo, al mismo minuto: primero la de menos micros, aunque camine más', () => {
    const three = journey({ key: 'tres', rides: [10, 10, 10], walk: 300, fare: urban(3) });
    const two = journey({ key: 'dos', rides: [15, 15], walk: 700, fare: urban(2) });
    expect(keys(sortJourneys([three, two], 'tiempo', 'adult'))).toEqual(['dos', 'tres']);
  });

  it('a pie: de la que menos camina a la que más', () => {
    expect(keys(sortJourneys(all, 'a-pie', 'adult'))).toEqual(['sin', 'cerca', 'rapida', 'directa']);
  });

  it('por precio: la más barata primero, a igualdad la que llega antes; sin monto al final', () => {
    expect(keys(sortJourneys(all, 'pasaje', 'adult'))).toEqual(['directa', 'cerca', 'rapida', 'sin']);
  });

  it('por cambios: sin cambios primero, a igualdad la que llega antes', () => {
    expect(keys(sortJourneys(all, 'cambios', 'adult'))).toEqual(['directa', 'cerca', 'sin', 'rapida']);
  });

  it('no cambia la lista que recibe', () => {
    const copy = [...all];
    sortJourneys(all, 'a-pie', 'adult');
    expect(all).toEqual(copy);
  });

  it('el precio es el del pasajero elegido', () => {
    const train = journey({ key: 'tren', rides: [30], walk: 300, fare: { adult: 600, student: 150, senior: 600 } });
    const bus = journey({ key: 'micro', rides: [35], walk: 300, fare: urban() });
    expect(keys(sortJourneys([train, bus], 'pasaje', 'adult'))).toEqual(['micro', 'tren']);
    expect(keys(sortJourneys([train, bus], 'pasaje', 'student'))).toEqual(['tren', 'micro']);
  });
});

describe('journeyLabels', () => {
  it('cada etiqueta en la mejor en eso', () => {
    const fast = journey({ key: 'rapida', rides: [20, 10], walk: 600, fare: urban(2) });
    const direct = journey({ key: 'directa', rides: [40], walk: 900, fare: urban() });
    const near = journey({ key: 'cerca', rides: [45], walk: 100, fare: urban() });
    const labels = journeyLabels([direct, near, fast], 'adult');
    expect(labels.get('rapida')).toEqual(['llega-antes']);
    // Las dos directas cuestan lo mismo: «Más barata» y «Sin cambios» van en la que llega antes, que es la recomendada.
    expect(labels.get('directa')).toEqual(['recomendada', 'mas-barata', 'sin-cambios']);
    expect(labels.get('cerca')).toEqual(['camina-menos']);
  });

  it('sin las otras etiquetas si no gana por lo suficiente; la recomendada va igual', () => {
    const a = journey({ key: 'a', rides: [30], walk: 400, fare: urban() });
    const b = journey({ key: 'b', rides: [31], walk: 480, fare: urban() });
    const labels = journeyLabels([a, b], 'adult');
    expect([...labels]).toEqual([['a', ['recomendada']]]);
  });

  it('una sola opción no lleva etiquetas', () => {
    expect(journeyLabels([journey({ key: 'a', rides: [30], walk: 400, fare: urban() })], 'adult').size).toBe(0);
  });

  it('«Sin cambios» solo si alguna otra tiene cambios', () => {
    const a = journey({ key: 'a', rides: [30], walk: 400, fare: urban() });
    const b = journey({ key: 'b', rides: [40], walk: 400, fare: urban() });
    expect(journeyLabels([a, b], 'adult').get('a')).toEqual(['recomendada', 'llega-antes']);
  });

  it('«Llega antes» y la recomendada comparan solo las medidas', () => {
    const measured = journey({ key: 'medida', rides: [50], walk: 400, fare: urban() });
    const unmeasured = journey({ key: 'sin', rides: null, walk: 400, fare: urban(), estimate: 10 });
    expect(journeyLabels([measured, unmeasured], 'adult').get('medida')).toBeUndefined();
  });

  it('«Más barata» según el pasajero elegido', () => {
    const train = journey({ key: 'tren', rides: [30], walk: 300, fare: { adult: 600, student: 150, senior: 600 } });
    const bus = journey({ key: 'micro', rides: [35], walk: 300, fare: urban() });
    expect(journeyLabels([train, bus], 'student').get('tren')).toContain('mas-barata');
    expect(journeyLabels([train, bus], 'adult').get('micro')).toEqual(['mas-barata']);
  });
});

describe('recommendationReason', () => {
  it('dice qué gana la recomendada contra la más rápida', () => {
    const fast = journey({ key: 'rapida', rides: [20, 10], walk: 600, fare: urban(2) });
    const direct = journey({ key: 'directa', rides: [40], walk: 900, fare: urban() });
    expect(recommendationReason([direct, fast], 'adult')).toBe('10 min más que la más rápida, pero sin cambios y $580 menos');
  });

  it('nada si la recomendada es la más rápida', () => {
    const a = journey({ key: 'a', rides: [30], walk: 400, fare: urban() });
    const b = journey({ key: 'b', rides: [40], walk: 400, fare: urban() });
    expect(recommendationReason([a, b], 'adult')).toBeNull();
  });

  it('a los mismos minutos, lo dice; un ahorro de pasaje, desde lo que valen 2 min', () => {
    const train = journey({ key: 'tren', rides: [30], walk: 100, fare: { adult: 700, student: 150, senior: 700 } });
    const bus = journey({ key: 'micro', rides: [30], walk: 400, fare: urban() });
    expect(recommendationReason([train, bus], 'adult')).toBe('Llega a la par de la más rápida, pero $120 menos');
    const close = journey({ key: 'tren', rides: [30], walk: 100, fare: { adult: 600, student: 150, senior: 600 } });
    expect(recommendationReason([close, bus], 'adult')).toBeNull();
  });

  it('a lo más tres razones, de lo que más pesa a lo que menos', () => {
    const fast = journey({ key: 'rapida', rides: [10, 10, 10], walk: 900, fare: urban(3) });
    const direct = journey({ key: 'directa', rides: [36], walk: 300, fare: urban() });
    expect(recommendationReason([fast, direct], 'adult')).toBe('6 min más que la más rápida, pero sin cambios, $1.160 menos y 600 m menos a pie');
  });
});
