import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataQualityReport, summarizeIssues } from './data-quality';

describe('data quality report', () => {
  it('summarizes severities', () => {
    expect(
      summarizeIssues([
        { severity: 'error', category: 'routes', title: 'a', detail: 'a' },
        { severity: 'warning', category: 'geometry', title: 'b', detail: 'b' },
        { severity: 'info', category: 'simulation', title: 'c', detail: 'c' },
      ]),
    ).toEqual({ error: 1, warning: 1, info: 1 });
  });

  it('reports current generated data without fatal errors', () => {
    const report = buildDataQualityReport();
    expect(report.routeCount).toBeGreaterThan(100);
    expect(report.stopCount).toBeGreaterThan(1000);
    expect(report.summary.error).toBe(0);
    expect(report.summary.warning).toBeGreaterThan(0);
    expect(report.routeCounts.micro + report.routeCounts.biotren).toBe(report.routeCount);
    expect(report.routeCounts.biotren).toBe(2);
  });

  // Los hallazgos se leen en la herramienta: sin constantes ni rutas del código,
  // tampoco en los que solo salen con datos rotos (por eso se revisa el fuente).
  it('dice sus hallazgos en español llano, sin nombres del código', () => {
    const source = readFileSync(new URL('./data-quality.ts', import.meta.url), 'utf8');
    const literals = [...source.matchAll(/'[^'\n]*'|`[^`]*`/g)].map((m) => m[0].replace(/\$\{[^}]*\}/g, ''));
    const jargon = literals.filter((text) => /\b[A-Z]+_[A-Z_]+\b|src\/|serviceSpans|densificar|usable|referenciado/.test(text));
    expect(jargon).toEqual([]);
  });

  it('escribe los metros con punto de miles, como las demás cifras («8.110 m»)', () => {
    const details = buildDataQualityReport().issues.map((issue) => issue.detail);
    expect(details.filter((detail) => /\d{4,} m\b/.test(detail))).toEqual([]);
  });

  it('dice que el GTFS es un programa a intervalo fijo y coteja la flota real', () => {
    const report = buildDataQualityReport();
    const find = (title: string, routeId?: string) =>
      report.issues.find((i) => i.title === title && (routeId === undefined || i.routeId === routeId));
    expect(find('Programa a intervalo fijo')?.severity).toBe('warning');
    expect(find('Flota implícita sobre la real', 'gtfs-route-949')).toMatchObject({
      severity: 'warning',
      category: 'simulation',
    });
    const operatorLists = report.issues.filter((i) => i.title === 'Itinerario del operador' && i.routeId === 'gtfs-route-949');
    expect(operatorLists.map((i) => i.detail)).toEqual([
      expect.stringMatching(/de lunes a viernes .*\(113 salidas, kupos\.cl, 25 nov 2026\) en vez de las 486 del programa/),
      expect.stringMatching(/el sábado .*\(67 salidas, kupos\.cl, 5 dic 2026\) en vez de las 206 del programa/),
      expect.stringMatching(/el domingo y los festivos .*\(41 salidas, kupos\.cl, 6 dic 2026\) en vez de las 185 del programa/),
    ]);
    expect(find('Flota curada con recorrido inexistente')).toBeUndefined();
    expect(find('Itinerario del operador sin sentido GTFS')).toBeUndefined();
    expect(find('Dos listas del operador para los festivos')).toBeUndefined();

    expect(report.programs.length).toBeGreaterThan(90);
    expect(report.programs.find((row) => row.code === '201')).toEqual({
      routeId: 'gtfs-route-949',
      code: '201',
      headways: { weekday: [4, 4], saturday: null, sunday: [10, 10] },
      // En las ventanas de Transapp, con el programa de la 201 y la 201-AU juntas.
      weekdayTrips: 486,
      weekdayPeak: expect.any(Number),
      fleet: { id: 'santa-juana', buses: 23, groupPeak: 85 },
    });
    expect(report.programs.some((row) => row.code === '201-AU')).toBe(false);
  });
});
