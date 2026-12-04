import { describe, expect, it } from 'vitest';
import { BUS_CASH_LAST_DAY, BUS_ELECTRONIC_ONLY_FROM, busPaymentPhase, cashDaysLeft } from './bus-payment';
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
