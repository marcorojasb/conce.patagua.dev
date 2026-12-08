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

  it('Biotrén: por tramo y con Conecta, nunca BusApp', () => {
    expect(routeFare({ type: 'biotren', network: 'Biotrén' }, 'electronic')).toMatchObject({
      value: '$420 – $970',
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

  it('Tomé: validar al subir y al bajar, a la vista solo con pago electrónico', () => {
    const tome = { type: 'micro', network: 'Interurbano Tomé' } as const;
    expect(routeFare(tome, 'mixed').validation).toMatch(/valida al subir y otra vez al bajar/);
    expect(routeFare(tome, 'electronic').validation).toMatch(/valida al subir y otra vez al bajar/);
    expect(routeFare(tome, 'cash-only').validation).toBeNull();
    expect(routeFare(tome, 'mixed').note).not.toMatch(/valida/);
    expect(routeFare({ type: 'micro', network: 'Urbano' }, 'mixed').validation).toBeNull();
  });

  it('las fechas de las notas van como en todo el visor, «23 feb 2025», con espacios comunes (se buscan y se copian tal cual)', () => {
    // fare-card las envuelve en un span sin cortes de línea: no hacen falta espacios ni guiones especiales.
    const networks = [
      { type: 'micro', network: 'Urbano' },
      { type: 'biotren', network: 'Biotrén' },
      { type: 'micro', network: 'Interurbano Santa Juana' },
      { type: 'micro', network: 'Interurbano Tomé' },
      { type: 'micro', network: 'Interurbano Lota' },
    ] as const;
    for (const route of networks) expect(routeFare(route, 'mixed').note).not.toMatch(/[\u2011\u00a0]|\d-\d{2}-\d{4}/);
    expect(routeFare(networks[0], 'mixed').note).toContain('vigente desde el 23 feb 2025');
    expect(routeFare(networks[1], 'mixed').note).toContain('desde el 2 ene 2026');
    expect(routeFare(networks[3], 'mixed').note).toContain('reajuste del 23 feb 2025');
  });

  it('formatea pesos chilenos', () => {
    expect(formatClp(URBAN_FARES.adult.amount)).toBe('$580');
    expect(formatClp(25_000)).toBe('$25.000');
  });
});
