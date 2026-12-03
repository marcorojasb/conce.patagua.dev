import { describe, expect, it } from 'vitest';
import { formatClp, routeFare, URBAN_FARES } from './fares';

describe('routeFare', () => {
  it('urbana: $580 adulto y el medio de pago según la fase de BusApp', () => {
    const urban = { type: 'micro', network: 'Urbano' } as const;
    expect(routeFare(urban, 'cash-only')).toMatchObject({ value: '$580', payment: 'Efectivo', busapp: true });
    expect(routeFare(urban, 'mixed').payment).toBe('Efectivo o BusApp');
    expect(routeFare(urban, 'electronic').payment).toBe('Solo pago electrónico');
    expect(routeFare(urban, 'mixed').note).toContain('$290');
    expect(routeFare(urban, 'mixed').note).toContain('$190');
  });

  it('Biotrén: por zona y con Conecta, nunca BusApp', () => {
    expect(routeFare({ type: 'biotren', network: 'Biotrén' }, 'electronic')).toMatchObject({
      value: '$420 – $850',
      payment: 'Tarjeta Conecta',
      busapp: false,
    });
  });

  it('interurbanos con tarifa propia', () => {
    expect(routeFare({ type: 'micro', network: 'Interurbano Santa Juana' }, 'mixed').value).toBe('$1.000');
    expect(routeFare({ type: 'micro', network: 'Interurbano Tomé' }, 'mixed').value).toBe('$780 – $830');
    expect(routeFare({ type: 'micro', network: 'Interurbano Lota' }, 'mixed')).toMatchObject({
      payment: null,
      busapp: false,
    });
  });

  it('formatea pesos chilenos', () => {
    expect(formatClp(URBAN_FARES.adult.amount)).toBe('$580');
    expect(formatClp(25_000)).toBe('$25.000');
  });
});
