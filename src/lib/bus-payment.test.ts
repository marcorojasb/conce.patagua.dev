import { describe, expect, it } from 'vitest';
import { busPaymentPhase } from './bus-payment';
import { chileDate } from './chile-time';

describe('chileDate', () => {
  it('usa la fecha de Chile y no la del navegador', () => {
    // 02:30 UTC del 1-dic es todavía 30-nov en Chile (CLST, -03).
    expect(chileDate(new Date('2026-12-01T02:30:00Z'))).toBe('2026-11-30');
    expect(chileDate(new Date('2026-12-01T03:30:00Z'))).toBe('2026-12-01');
  });
});

describe('busPaymentPhase', () => {
  it('sigue el cronograma: efectivo, marcha blanca y solo electrónico', () => {
    expect(busPaymentPhase(new Date('2026-11-30T15:00:00Z'))).toBe('cash-only');
    expect(busPaymentPhase(new Date('2026-12-01T15:00:00Z'))).toBe('mixed');
    expect(busPaymentPhase(new Date('2027-02-28T23:00:00Z'))).toBe('mixed');
    expect(busPaymentPhase(new Date('2027-03-01T12:00:00Z'))).toBe('electronic');
  });
});
