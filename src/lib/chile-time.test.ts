import { describe, expect, it } from 'vitest';
import { chileClock, CHILE_HOLIDAYS, formatIsoDate, holidayWeekdaysAround, isChileHoliday, VISOR_DATE_IN_TEXT } from '@/lib/chile-time';

describe('chileClock', () => {
  it('reads Chile wall time when the UTC instant is already the next day (CLST, -03)', () => {
    expect(chileClock(new Date('2026-11-24T02:30:00Z'))).toEqual({ day: 0, minutes: 23 * 60 + 30 });
  });

  it('reads Chile wall time in winter (CLT, -04)', () => {
    expect(chileClock(new Date('2026-05-18T12:30:00Z'))).toEqual({ day: 0, minutes: 8 * 60 + 30 });
  });

  it('keeps seconds as a fraction of a minute', () => {
    expect(chileClock(new Date('2026-05-18T08:07:30-04:00')).minutes).toBe(8 * 60 + 7.5);
  });

  it('normalizes weekdays to Monday-first indexes', () => {
    expect(chileClock(new Date('2026-05-24T00:00:00-04:00'))).toEqual({ day: 6, minutes: 0 });
    expect(chileClock(new Date('2026-05-23T23:59:00-04:00')).day).toBe(5);
  });
});

describe('formatIsoDate', () => {
  it('escribe «1 dic 2026»: día sin cero adelante, mes abreviado sin punto', () => {
    expect(formatIsoDate('2026-12-01')).toBe('1 dic 2026');
    expect(formatIsoDate('2025-12-31')).toBe('31 dic 2025');
  });

  it('sin día, solo mes y año', () => {
    expect(formatIsoDate('2025-04')).toBe('abr 2025');
  });

  it('VISOR_DATE_IN_TEXT encuentra la fecha dentro de un texto', () => {
    expect('kupos.cl (domingo 6 dic 2026, igual el festivo 8 dic 2026)'.match(VISOR_DATE_IN_TEXT)?.[0]).toBe('6 dic 2026');
    expect('vigente desde el 23 feb 2025: adulto'.split(VISOR_DATE_IN_TEXT)).toEqual(['vigente desde el ', '23 feb 2025', ': adulto']);
    expect('L 1-12-2026'.match(VISOR_DATE_IN_TEXT)).toBeNull();
  });
});

describe('isChileHoliday', () => {
  it('usa la fecha de Chile y acepta días de diferencia', () => {
    // 21:30 del 7-12 en Chile ya es 8-12 en UTC: no es festivo todavía.
    expect(isChileHoliday(new Date('2026-12-07T21:30:00-03:00'))).toBe(false);
    expect(isChileHoliday(new Date('2026-12-07T21:30:00-03:00'), 1)).toBe(true);
    expect(isChileHoliday(new Date('2026-12-09T02:00:00-03:00'), -1)).toBe(true);
    expect(isChileHoliday(new Date('2026-12-31T12:00:00-03:00'), 1)).toBe(true);
  });

  it('la lista trae fechas reales, en orden y sin repetir', () => {
    for (const iso of CHILE_HOLIDAYS) {
      expect(new Date(`${iso}T12:00:00Z`).toISOString().slice(0, 10), iso).toBe(iso);
    }
    expect([...CHILE_HOLIDAYS].sort()).toEqual(CHILE_HOLIDAYS);
    expect(new Set(CHILE_HOLIDAYS).size).toBe(CHILE_HOLIDAYS.length);
    // La 201 va por la lista del operador todos los días: un festivo en sábado también cuenta.
    expect(isChileHoliday(new Date('2027-03-27T12:00:00-03:00'))).toBe(true);
    expect(isChileHoliday(new Date('2027-05-01T12:00:00-04:00'))).toBe(true);
  });
});

describe('holidayWeekdaysAround', () => {
  it('nombra el día de la semana de cada festivo entre ayer y dentro de cinco días, en Chile', () => {
    // Martes 8-12-2026 (1 = martes).
    expect(holidayWeekdaysAround(new Date('2026-12-08T12:00:00-03:00'))).toEqual([1]);
    // El miércoles 9 todavía mira el martes, por los viajes de anoche.
    expect(holidayWeekdaysAround(new Date('2026-12-09T00:30:00-03:00'))).toEqual([1]);
    expect(holidayWeekdaysAround(new Date('2026-12-10T12:00:00-03:00'))).toEqual([]);
    // El jueves 3 alcanza al martes 8; el miércoles 2, no.
    expect(holidayWeekdaysAround(new Date('2026-12-03T12:00:00-03:00'))).toEqual([1]);
    expect(holidayWeekdaysAround(new Date('2026-12-02T12:00:00-03:00'))).toEqual([]);
    // 21:30 del lunes 7 en Chile ya es martes 8 en UTC: cuenta la fecha de Chile.
    expect(holidayWeekdaysAround(new Date('2026-12-07T21:30:00-03:00'))).toEqual([1]);
    // Navidad y Año Nuevo, dos viernes en la misma ventana.
    expect(holidayWeekdaysAround(new Date('2026-12-31T12:00:00-03:00'))).toEqual([4]);
    expect(holidayWeekdaysAround(new Date('2026-12-26T12:00:00-03:00'))).toEqual([4]);
    // Viernes y Sábado Santo.
    expect(holidayWeekdaysAround(new Date('2027-03-25T12:00:00-03:00'))).toEqual([4, 5]);
  });
});
