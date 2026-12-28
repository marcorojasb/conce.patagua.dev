import { describe, expect, it } from 'vitest';
import { RURAL_SERVICE_BY_CODE } from '@/data/rural-services';
import { departuresOn, formatClp, formatRuralDays, nextDeparture, ruralStateChips, ruralTimeline, weeklyRows } from '@/lib/rural-schedule';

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

  it('tells the story of a contract in order, with what is still missing at the end', () => {
    const now = new Date('2026-12-15T15:00:00Z');
    const events = ruralTimeline(RURAL_SERVICE_BY_CODE.get('CTR0402')!, now);
    expect(events.map((e) => [e.when, e.title, e.state])).toEqual([
      ['19 oct 2023', 'Primer contrato', 'done'],
      ['22 ene 2024', 'Parte el primer contrato', 'done'],
      ['20 ago 2025', 'Bases', 'done'],
      ['30 oct 2025', 'Adjudicado', 'done'],
      ['sin fecha', 'Inicio', 'next'],
    ]);
    // De una persona natural no va el nombre, solo que lo es.
    expect(events[3].chips).toEqual(['persona natural']);
    // Una relicitación que sigue en evaluación: lo que falta va punteado y al final.
    const huerta = ruralTimeline(RURAL_SERVICE_BY_CODE.get('CTR0237')!, now);
    expect(huerta.at(-1)).toMatchObject({ when: 'sin fecha', title: 'Adjudicación', state: 'next' });
    expect(huerta.map((e) => e.when)).toContain('dic 2023');
    // Años sueltos, meses y días se ordenan juntos.
    const chome = ruralTimeline(RURAL_SERVICE_BY_CODE.get('CTR0222')!, now);
    expect(chome.map((e) => e.when)).toEqual(['2017', '2019', '6 sep 2021', '2024', '2 jun 2025', '19 ago 2025', 'sin fecha']);
  });

  it('says the state of today in chips', () => {
    const now = new Date('2026-12-15T15:00:00Z');
    expect(ruralStateChips(RURAL_SERVICE_BY_CODE.get('CTR0402')!, now)).toEqual([
      { text: 'Adjudicado · 30 oct 2025', tone: 'ok' },
      { text: 'inicio sin fecha', tone: 'pending' },
    ]);
    expect(ruralStateChips(RURAL_SERVICE_BY_CODE.get('CTR0237')!, now)).toEqual([
      { text: 'En servicio · desde dic 2023', tone: 'ok' },
      { text: 'relicitación en evaluación', tone: 'info' },
    ]);
    expect(ruralStateChips(RURAL_SERVICE_BY_CODE.get('CTR0238')!, now)).toEqual([
      { text: 'Contrato terminado · 30 abr 2026', tone: 'warn' },
      { text: 'operador de hoy sin acto publicado', tone: 'warn' },
      { text: 'tercer llamado: ofertas hasta el 20 ene 2027', tone: 'warn' },
    ]);
  });
});
