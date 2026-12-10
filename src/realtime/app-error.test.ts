import { describe, expect, it } from 'vitest';
import { APP_ERROR_MIN_ANNOUNCEMENTS, appErrorLineKey, measuredAppError, parseAppError } from '@/realtime/app-error';
import { appErrorFixture, emptyAppError } from '@/realtime/app-error.fixtures';

// Miércoles 9-12-2026, 08:30 de Chile: día hábil, bloque de las 6.
const NOW = Date.parse('2026-12-09T11:30:00Z');

describe('error de los minutos de la app', () => {
  it('lee la medición como la deja el Worker', () => {
    const table = parseAppError(appErrorFixture(NOW))!;
    expect(table.at).toBe(NOW - 5 * 3_600_000);
    expect(table.days).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']);
    expect(table.bands).toEqual([2, 5, 10, 20]);
    expect(table.cells.map((type) => type.length)).toEqual([7, 7, 7]);
    expect(table.cells[0][1][1]).toEqual({ biasMin: -0.1, typicalMin: 1.1, p90Min: 2.9, n: 6401 });
    // La 201 y sus buses con acceso universal, cada uno con lo suyo.
    expect(table.lines.get(appErrorLineKey('201', 0, false))).toEqual([-0.2, -0.5, -1.3, -4.5, -6.5]);
    expect(table.lines.get(appErrorLineKey('201', 0, true))).toEqual([-0.2, -0.6, -0.3, -4.3, -5.9]);
    expect(table.stops.get('49311')).toEqual([1.7, 4.2, 5.3, 3.6, 1.5]);
  });

  it('sin medición reciente o con otra forma no corrige nada', () => {
    const fixture = appErrorFixture(NOW);
    const query = { at: NOW, announcedMin: 4, line: '30QE#0', stop: '49311' };
    expect(parseAppError(emptyAppError())).toMatchObject({ at: 0, cells: [] });
    expect(parseAppError({ ...fixture, bias: fixture.bias.slice(1) })).toMatchObject({ at: 0, cells: [] });
    expect(parseAppError({ ...fixture, bands: [2, 5, 10] })).toMatchObject({ at: 0, cells: [] });
    expect(parseAppError({ ...fixture, lines: null })).toBeNull();
    expect(parseAppError('x')).toBeNull();
    expect(measuredAppError(parseAppError(emptyAppError()), query)).toBeNull();
    expect(measuredAppError(null, query)).toBeNull();
    // Una celda con una cifra rara queda sin dato; un desvío raro, fuera.
    const odd = parseAppError({ ...fixture, typical: fixture.typical.map((t, i) => (i === 0 ? t.map((r) => r.map(() => -1)) : t)), stops: { '49311': [1, 2] } })!;
    expect(odd.cells[0][1][1].n).toBe(0);
    expect(odd.stops.size).toBe(0);
  });

  it('corrige con lo de su tipo de día, hora y plazo, más lo de su línea y su paradero', () => {
    const table = parseAppError(appErrorFixture(NOW))!;
    // A 4 min: -0,1 de la hora, +0,6 del 30Q y +4,2 de Arturo Prat esq. Hipermercado Líder.
    const estimate = measuredAppError(table, { at: NOW, announcedMin: 4, line: '30QE#0', stop: '49311' })!;
    expect(estimate.biasMin).toBeCloseTo(4.7, 9);
    expect(estimate).toMatchObject({ typicalMin: 1.1, p90Min: 2.9 });
    // Sin desvío de su línea ni de su paradero, solo lo de la hora.
    expect(measuredAppError(table, { at: NOW, announcedMin: 4, line: '10AN#0', stop: '1' })!.biasMin).toBeCloseTo(-0.1, 9);
    // Sábado 12-12-2026 a las 18:00, a 25 min: el sábado, sin días propios, lleva lo de todos.
    const saturday = Date.parse('2026-12-12T21:00:00Z');
    expect(measuredAppError(table, { at: saturday, announcedMin: 25, line: 'x', stop: 'y' })).toEqual({ biasMin: 1.4, typicalMin: 3.6, p90Min: 10.1 });
    // Viernes 25-12-2026 (Navidad) a las 10:00, a 12 min: como domingo.
    const christmas = Date.parse('2026-12-25T13:00:00Z');
    expect(measuredAppError(table, { at: christmas, announcedMin: 12, line: 'x', stop: 'y' })).toEqual({ biasMin: -0.2, typicalMin: 2.3, p90Min: 6.1 });
  });

  it('con pocos anuncios medidos en esa celda, vuelve al error fijo por plazo', () => {
    const table = parseAppError(appErrorFixture(NOW))!;
    // Domingo 13-12-2026 a las 2 de la madrugada, a 1 min: 3 anuncios.
    expect(table.cells[2][0][0].n).toBeLessThan(APP_ERROR_MIN_ANNOUNCEMENTS);
    expect(measuredAppError(table, { at: Date.parse('2026-12-13T05:00:00Z'), announcedMin: 1, line: 'x', stop: 'y' })).toBeNull();
  });
});
