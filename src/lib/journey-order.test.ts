import { describe, expect, it } from 'vitest';
import { journeyLabels, sortJourneys } from '@/lib/journey-order';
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
    fare: { parts: [], total: fare, known: { adult: 0, student: 0, senior: 0 } },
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
    // Las dos directas cuestan lo mismo: «Más barata» y «Sin cambios» van en la que llega antes.
    expect(labels.get('directa')).toEqual(['mas-barata', 'sin-cambios']);
    expect(labels.get('cerca')).toEqual(['camina-menos']);
  });

  it('sin etiqueta si no gana por lo suficiente', () => {
    const a = journey({ key: 'a', rides: [30], walk: 400, fare: urban() });
    const b = journey({ key: 'b', rides: [31], walk: 480, fare: urban() });
    expect(journeyLabels([a, b], 'adult').size).toBe(0);
  });

  it('una sola opción no lleva etiquetas', () => {
    expect(journeyLabels([journey({ key: 'a', rides: [30], walk: 400, fare: urban() })], 'adult').size).toBe(0);
  });

  it('«Sin cambios» solo si alguna otra tiene cambios', () => {
    const a = journey({ key: 'a', rides: [30], walk: 400, fare: urban() });
    const b = journey({ key: 'b', rides: [40], walk: 400, fare: urban() });
    expect(journeyLabels([a, b], 'adult').get('a')).toEqual(['llega-antes']);
  });

  it('«Llega antes» compara solo las medidas', () => {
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
