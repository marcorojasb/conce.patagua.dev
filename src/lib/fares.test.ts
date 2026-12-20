import { describe, expect, it } from 'vitest';
import { formatClp, routeFare, URBAN_FARES } from './fares';

describe('routeFare', () => {
  it('urbana: $580 adulto y el medio de pago según la fase de BusApp', () => {
    const urban = { type: 'micro', network: 'Urbano' } as const;
    expect(routeFare(urban, 'cash-only')).toMatchObject({ value: '$580', payment: 'Efectivo', busapp: true });
    expect(routeFare(urban, 'mixed').payment).toBe('Efectivo o BusApp');
    expect(routeFare(urban, 'electronic').payment).toBe('Solo pago electrónico');
    expect(routeFare(urban, 'mixed').others).toEqual([
      { label: 'Persona mayor', amount: '$290' },
      { label: 'Estudiante (TNE)', amount: '$190' },
    ]);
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

  it('Tomé: validar al subir y al bajar, en dos pasos y solo con pago electrónico', () => {
    const tome = { type: 'micro', network: 'Interurbano Tomé' } as const;
    expect(routeFare(tome, 'mixed').steps).toMatchObject({ lead: 'valida', steps: ['al subir', 'al bajar'], aside: 'cualquier validador' });
    expect(routeFare(tome, 'electronic').steps?.sentence).toMatch(/valida al subir y otra vez al bajar/);
    expect(routeFare(tome, 'cash-only').steps).toBeNull();
    expect(routeFare({ type: 'micro', network: 'Urbano' }, 'mixed').steps).toBeNull();
  });

  it('Biotrén: cobra de la zona de subida a la de bajada, en dos pasos', () => {
    expect(routeFare({ type: 'biotren', network: 'Biotrén' }, 'mixed').steps).toMatchObject({ lead: 'cobra', steps: ['zona de subida', 'zona de bajada'] });
  });

  it('las fechas de las notas y los chips van como en todo el visor, «23 feb 2025», con espacios comunes (se buscan y se copian tal cual)', () => {
    // fare-card las envuelve en un span sin cortes de línea: no hacen falta espacios ni guiones especiales.
    const networks = [
      { type: 'micro', network: 'Urbano' },
      { type: 'biotren', network: 'Biotrén' },
      { type: 'micro', network: 'Interurbano Santa Juana' },
      { type: 'micro', network: 'Interurbano Tomé' },
      { type: 'micro', network: 'Interurbano Lota' },
    ] as const;
    for (const route of networks) {
      const fare = routeFare(route, 'mixed');
      for (const text of fare.facts) expect(text).not.toMatch(/[\u2011\u00a0]|\d-\d{2}-\d{4}/);
    }
    expect(routeFare(networks[0], 'mixed').facts).toContain('desde 23 feb 2025');
    expect(routeFare(networks[1], 'mixed').facts).toContain('desde 2 ene 2026');
    expect(routeFare(networks[3], 'mixed').facts).toContain('reajuste del 23 feb 2025');
  });

  it('lo que pagan otros pasajeros va en cifras, no en la nota', () => {
    expect(routeFare({ type: 'micro', network: 'Interurbano Santa Juana' }, 'mixed').others.map((o) => `${o.label} ${o.amount}`)).toEqual([
      'Estudiante $330',
      'Persona mayor gratis',
      'Con discapacidad gratis',
    ]);
    expect(routeFare({ type: 'micro', network: 'Interurbano Tomé' }, 'mixed').others.map((o) => o.amount)).toEqual(['$780', '$830']);
  });

  it('formatea pesos chilenos', () => {
    expect(formatClp(URBAN_FARES.adult.amount)).toBe('$580');
    expect(formatClp(25_000)).toBe('$25.000');
  });
});
