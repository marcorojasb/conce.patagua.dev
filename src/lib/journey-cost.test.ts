import { describe, expect, it } from 'vitest';
import { URBAN_FARES } from '@/lib/fares';
import {
  COST_WEIGHTS,
  FARE_SHARES,
  OUTSIDE_WEIGHTS,
  TRANSFER_PENALTIES_MIN,
  VALUE_OF_TIME_CLP_PER_HOUR,
  journeyCost,
  journeyCostParts,
  recommendJourneys,
  type CostParts,
  type CostWeights,
} from '@/lib/journey-cost';
import type { Journey, JourneyLeg } from '@/lib/journeys';
import type { FareAmounts } from '@/lib/trip-fares';
import { tripTimeOf, UNKNOWN_WAIT_MIN, type LegTime } from '@/lib/trip-times';

const parts = (fields: Partial<CostParts>): CostParts => ({
  totalMin: 30,
  slowTotalMin: 36,
  walkMin: 6,
  waitMin: 4,
  rides: 1,
  fare: 580,
  fareUnknown: false,
  ...fields,
});

const minutesOfFare = (pesos: number) => (pesos * 60) / VALUE_OF_TIME_CLP_PER_HOUR;

describe('costo del viaje', () => {
  it('mira cada combinación de los rangos: día normal o lento, afuera, cambio y pasaje', () => {
    expect(COST_WEIGHTS).toHaveLength(2 * OUTSIDE_WEIGHTS.length * TRANSFER_PENALTIES_MIN.length * FARE_SHARES.length);
  });

  it('el pasaje cuenta siempre, desde lo que paga un estudiante hasta el adulto entero', () => {
    const perAdultFare = COST_WEIGHTS.map((weights) => weights.perPeso * URBAN_FARES.adult.amount);
    expect(Math.min(...perAdultFare)).toBeCloseTo(minutesOfFare(URBAN_FARES.student.amount));
    expect(Math.max(...perAdultFare)).toBeCloseTo(minutesOfFare(URBAN_FARES.adult.amount));
  });

  it('caminar y esperar suman encima de lo que ya cuentan en el total; cada cambio, aparte', () => {
    const weights: CostWeights = { slow: false, outside: 1.5, transfer: 10, perPeso: 0 };
    const base = journeyCost(parts({}), weights);
    expect(journeyCost(parts({ walkMin: 16 }), weights) - base).toBeCloseTo(5);
    expect(journeyCost(parts({ waitMin: 14 }), weights) - base).toBeCloseTo(5);
    expect(journeyCost(parts({ rides: 3 }), weights) - base).toBeCloseTo(20);
    expect(journeyCost(parts({}), { ...weights, slow: true }) - base).toBeCloseTo(6);
  });

  it('un pasaje que no está publicado se cuenta como uno urbano adulto', () => {
    const weights: CostWeights = { slow: false, outside: 2, transfer: 5, perPeso: minutesOfFare(1) };
    expect(journeyCost(parts({ fare: 0, fareUnknown: true }), weights)).toBeCloseTo(journeyCost(parts({ fare: URBAN_FARES.adult.amount }), weights));
  });
});

const legTime = (rideMin: number, waitMin: number | null = 2): LegTime => ({
  rideS: rideMin * 60,
  slowS: rideMin * 60,
  waitS: waitMin == null ? null : waitMin * 60,
  headwayS: null,
  source: 'gps',
  schedule: null,
  departure: null,
  quality: 'linea',
  waitOtherBand: false,
});

/** Una opción con esos minutos arriba (y espera) por micro, a pie y con un pasaje por micro. */
function option(key: string, legs: LegTime[], walkMin: number, fares: FareAmounts[]): Journey {
  return {
    key,
    legs: legs.map((time) => ({ time, measured: true })) as unknown as JourneyLeg[],
    transfers: legs.slice(1).map(() => 0),
    walkMeters: walkMin * 75,
    time: tripTimeOf(legs, walkMin),
    estimateMin: 0,
    fare: {
      parts: fares.map((amounts, i) => ({ system: 'urbano', legs: [i], amounts })),
      total: { adult: null, student: null, senior: null },
      known: {
        adult: fares.reduce((sum, f) => sum + (f.adult ?? 0), 0),
        student: fares.reduce((sum, f) => sum + (f.student ?? 0), 0),
        senior: fares.reduce((sum, f) => sum + (f.senior ?? 0), 0),
      },
    },
  } as Journey;
}

const urban: FareAmounts = { adult: 580, student: 190, senior: 290 };

describe('la recomendada (SMAA)', () => {
  it('el costo de una opción armada usa el pasaje de ese pasajero; uno sin publicar, como uno urbano de ese tipo', () => {
    const unknown: FareAmounts = { adult: null, student: null, senior: null };
    const journey = option('a', [legTime(20), legTime(10, null)], 6, [urban, unknown]);
    const adult = journeyCostParts(journey, 'adult')!;
    expect(adult.fare).toBe(580 + URBAN_FARES.adult.amount);
    expect(journeyCostParts(journey, 'student')!.fare).toBe(190 + URBAN_FARES.student.amount);
    // La espera que no se sabe cuenta como en rankMin.
    expect(adult.waitMin).toBeCloseTo(2 + UNKNOWN_WAIT_MIN);
    expect(adult.totalMin).toBe(journey.time!.rankMin);
    expect(adult.rides).toBe(2);
  });

  it('cuenta con cuántas combinaciones de pesos cada opción sería la mejor, y la que más gana es la recomendada', () => {
    // Dos micros 14 min más rápidas que una directa: para un adulto, otro pasaje y otro cambio casi nunca valen eso.
    const fast = option('rapida', [legTime(20, 0), legTime(10, 0)], 0, [urban, urban]);
    const direct = option('directa', [legTime(44, 0)], 0, [urban]);
    const adult = recommendJourneys([fast, direct], 'adult');
    expect(adult.key).toBe('directa');
    expect(adult.share.get('directa')).toBeCloseTo(24 / 36);
    expect(adult.share.get('rapida')).toBeCloseTo(12 / 36);
    // Para un estudiante, el segundo pasaje pesa menos: gana la de dos micros.
    expect(recommendJourneys([fast, direct], 'student').key).toBe('rapida');
  });

  it('sin dos opciones medidas no hay recomendada', () => {
    const one = option('a', [legTime(30)], 4, [urban]);
    expect(recommendJourneys([one], 'adult').key).toBeNull();
    expect(recommendJourneys([one, { ...one, key: 'sin', time: null }], 'adult').key).toBeNull();
  });
});
