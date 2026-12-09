import { describe, expect, it } from 'vitest';
import { URBAN_FARES } from '@/lib/fares';
import {
  COST_WEIGHTS,
  FARE_SHARES,
  OUTSIDE_WEIGHTS,
  TRANSFER_PENALTIES_MIN,
  VALUE_OF_TIME_CLP_PER_HOUR,
  journeyCost,
  type CostParts,
  type CostWeights,
} from '@/lib/journey-cost';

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
