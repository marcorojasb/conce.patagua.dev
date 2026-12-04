import { describe, expect, it } from 'vitest';
import {
  BUS_CASH_LAST_DAY,
  BUS_ELECTRONIC_ONLY_FROM,
  BUS_PAYMENT_START,
  busPaymentPhase,
  cashDaysLeft,
  cashPeriodProgress,
} from './bus-payment';
import { chileDate } from './chile-time';

describe('chileDate', () => {
  it('usa la fecha de Chile y no la del navegador', () => {
    // 02:30 UTC del 1-dic es todavía 30-nov en Chile (CLST, -03).
    expect(chileDate(new Date('2026-12-01T02:30:00Z'))).toBe('2026-11-30');
    expect(chileDate(new Date('2026-12-01T03:30:00Z'))).toBe('2026-12-01');
  });
});

describe('busPaymentPhase', () => {
  it('el primer día solo electrónico sigue al último con efectivo', () => {
    const next = new Date(Date.parse(`${BUS_CASH_LAST_DAY}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    expect(BUS_ELECTRONIC_ONLY_FROM).toBe(next);
  });

  it('sigue el cronograma: efectivo, marcha blanca y solo electrónico', () => {
    expect(busPaymentPhase(new Date('2026-11-30T15:00:00Z'))).toBe('cash-only');
    expect(busPaymentPhase(new Date('2026-12-01T15:00:00Z'))).toBe('mixed');
    expect(busPaymentPhase(new Date('2027-02-28T23:00:00Z'))).toBe('mixed');
    expect(busPaymentPhase(new Date('2027-03-01T12:00:00Z'))).toBe('electronic');
  });
});

describe('cashDaysLeft', () => {
  it('avisa solo en las dos últimas semanas con efectivo, en hora de Chile', () => {
    expect(cashDaysLeft(new Date('2026-12-03T15:00:00Z'))).toBeNull();
    expect(cashDaysLeft(new Date('2027-02-14T15:00:00Z'))).toBeNull();
    expect(cashDaysLeft(new Date('2027-02-15T15:00:00Z'))).toBe(14);
    expect(cashDaysLeft(new Date('2027-02-28T15:00:00Z'))).toBe(1);
    // 01:00 UTC del 1-mar es todavía 28-feb en Chile.
    expect(cashDaysLeft(new Date('2027-03-01T01:00:00Z'))).toBe(1);
    expect(cashDaysLeft(new Date('2027-03-01T12:00:00Z'))).toBeNull();
  });
});

describe('cashPeriodProgress', () => {
  it('cuenta los 90 días de la marcha blanca, del 1-dic al 28-feb', () => {
    expect(BUS_PAYMENT_START).toBe('2026-12-01');
    expect(BUS_CASH_LAST_DAY).toBe('2027-02-28');
    expect(cashPeriodProgress(new Date('2026-12-01T15:00:00Z'))).toEqual({ day: 1, totalDays: 90, daysLeft: 90 });
    expect(cashPeriodProgress(new Date('2026-12-04T15:00:00Z'))).toEqual({ day: 4, totalDays: 90, daysLeft: 87 });
    expect(cashPeriodProgress(new Date('2027-02-28T15:00:00Z'))).toEqual({ day: 90, totalDays: 90, daysLeft: 1 });
  });

  it('es null antes y después de la marcha blanca, en hora de Chile', () => {
    expect(cashPeriodProgress(new Date('2026-11-30T15:00:00Z'))).toBeNull();
    // 02:30 UTC del 1-dic es todavía 30-nov en Chile.
    expect(cashPeriodProgress(new Date('2026-12-01T02:30:00Z'))).toBeNull();
    expect(cashPeriodProgress(new Date('2027-03-01T12:00:00Z'))).toBeNull();
    expect(busPaymentPhase(new Date('2027-03-01T12:00:00Z'))).toBe('electronic');
  });

  it('el aviso de los últimos 14 días sale de la misma cuenta', () => {
    for (const iso of ['2026-12-04T15:00:00Z', '2027-02-15T15:00:00Z', '2027-02-28T15:00:00Z']) {
      const progress = cashPeriodProgress(new Date(iso));
      const left = cashDaysLeft(new Date(iso));
      expect(left === null || left === progress?.daysLeft).toBe(true);
    }
  });
});
