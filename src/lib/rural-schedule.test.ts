import { describe, expect, it } from 'vitest';
import { RURAL_SERVICE_BY_CODE } from '@/data/rural-services';
import { departuresOn, formatClp, formatRuralDays, nextDeparture, weeklyRows } from '@/lib/rural-schedule';

const patagual = RURAL_SERVICE_BY_CODE.get('CTR0402')!.routes[0];
const chome = RURAL_SERVICE_BY_CODE.get('CTR0222')!.routes[0];

describe('rural schedule', () => {
  it('lists the departures of a day', () => {
    expect(departuresOn(patagual.outbound, 'wed')).toEqual(['06:40', '13:00', '17:40']);
    expect(departuresOn(patagual.inbound, 'sun')).toEqual(['15:45']);
    expect(departuresOn(chome.outbound, 'mon')).toEqual([]);
  });

  it('finds the next departure in Chile time, today or on a later day', () => {
    // Lunes 7-12-2026 a las 12:00 en Chile (UTC-3).
    expect(nextDeparture(patagual.outbound, new Date('2026-12-07T15:00:00Z'))).toEqual({ day: 'mon', inDays: 0, time: '13:00' });
    // Lunes a las 18:00: la próxima es el martes temprano.
    expect(nextDeparture(patagual.outbound, new Date('2026-12-07T21:00:00Z'))).toEqual({ day: 'tue', inDays: 1, time: '06:40' });
    // Miércoles: la micro de Chome sale el viernes.
    expect(nextDeparture(chome.outbound, new Date('2026-12-09T15:00:00Z'))).toEqual({ day: 'fri', inDays: 2, time: '08:30' });
  });

  it('runs on a holiday as the weekday it is', () => {
    // Martes 8-12-2026, Inmaculada Concepción: la de Chome corre igual.
    expect(nextDeparture(chome.outbound, new Date('2026-12-08T10:00:00Z'))).toEqual({ day: 'tue', inDays: 0, time: '08:30' });
  });

  it('says days the way people do', () => {
    expect(formatRuralDays(['mon', 'tue', 'wed', 'thu', 'fri'])).toBe('lunes a viernes');
    expect(formatRuralDays(['tue', 'thu'])).toBe('martes y jueves');
    expect(formatRuralDays(['tue', 'fri', 'sat'])).toBe('martes, viernes y sábado');
    expect(formatRuralDays(['sat', 'sun'])).toBe('sábado y domingo');
    expect(formatRuralDays(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])).toBe('todos los días');
  });

  it('groups the days with the same departures', () => {
    expect(weeklyRows(patagual.outbound, patagual.inbound)).toEqual([
      { days: ['mon', 'tue', 'wed', 'thu', 'fri'], outbound: ['06:40', '13:00', '17:40'], inbound: ['08:30', '14:45', '19:30'] },
      { days: ['sat'], outbound: ['06:40', '14:00'], inbound: ['08:30', '15:45'] },
      { days: ['sun'], outbound: ['14:00'], inbound: ['15:45'] },
    ]);
  });

  it('formats pesos', () => {
    expect(formatClp(1000)).toBe('$1.000');
    expect(formatClp(850)).toBe('$850');
  });
});
