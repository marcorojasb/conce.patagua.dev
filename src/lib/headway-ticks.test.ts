import { describe, expect, it } from 'vitest';
import { headwayTicks } from '@/lib/headway-ticks';

describe('headwayTicks', () => {
  it('una raya por micro en la hora, separadas lo que se separan las micros', () => {
    expect(headwayTicks(20)).toEqual([10, 30, 50]);
    expect(headwayTicks(5)).toHaveLength(12);
    expect(headwayTicks(23)).toEqual([11.5, 34.5, 57.5]);
    expect(headwayTicks(60)).toEqual([30]);
  });

  it('las muy seguidas no se tocan y las de más de dos horas dejan una', () => {
    expect(headwayTicks(1)).toHaveLength(20);
    expect(headwayTicks(150)).toEqual([59]);
    expect(headwayTicks(0)).toEqual([]);
    expect(headwayTicks(NaN)).toEqual([]);
  });
});
