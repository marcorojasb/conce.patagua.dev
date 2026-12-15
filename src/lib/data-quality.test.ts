import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataQualityReport, groupIssues, MISSING_SCHEDULE_TITLE, summarizeIssues } from './data-quality';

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

  it('cuenta los hallazgos en piezas, no en oraciones: la consola las junta con «·»', () => {
    const report = buildDataQualityReport();
    // Lo que muestra la casilla «Con horario» no se repite como hallazgo.
    expect(report.issues.some((i) => i.title === 'Recorridos con horario')).toBe(false);
    const program = report.issues.find((i) => i.title === 'Programa a intervalo fijo');
    expect(program?.figures?.map((f) => f.label)).toEqual(['sentidos de día hábil', 'de los viajes']);
    expect(program?.detail).toMatch(/^\d+ de \d+ sentidos de día hábil · \d+,\d % de los viajes · /);
    const missing = report.issues.filter((i) => i.title === MISSING_SCHEDULE_TITLE);
    expect(missing.length).toBeGreaterThan(1);
    expect(missing[0].detail).toMatch(/^\S+ sentido [01]$/);
    // Ningún hallazgo con los datos de hoy queda como oración: todos traen piezas.
    expect(report.issues.filter((i) => !i.subject && !i.facts && !i.figures && !i.bars).map((i) => i.title)).toEqual([]);
  });

  it('junta en una fila los del mismo título que solo nombran su recorrido', () => {
    const report = buildDataQualityReport();
    const entries = groupIssues(report.issues);
    const missing = entries.filter((e) => e.title === MISSING_SCHEDULE_TITLE);
    expect(missing).toHaveLength(1);
    expect(missing[0].issues).toHaveLength(report.issues.filter((i) => i.title === MISSING_SCHEDULE_TITLE).length);
    // Los que traen cifras o barras siguen en su fila: cada flota es una.
    const fleets = report.issues.filter((i) => i.title.startsWith('Flota implícita') && i.routeId);
    expect(entries.filter((e) => e.title.startsWith('Flota implícita') && e.issues[0].routeId)).toHaveLength(fleets.length);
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
    // La lista del operador contra el programa, en barras, con el día y de dónde se leyó.
    const operatorLists = report.issues.filter((i) => i.title === 'Itinerario del operador' && i.routeId === 'gtfs-route-949');
    expect(
      operatorLists.map((i) => [i.facts, i.bars?.map((bar) => [bar.label, bar.value]), i.source?.label]),
    ).toEqual([
      [['lunes a viernes'], [['lista del operador', 113], ['programa', 486]], 'kupos.cl · 25 nov 2026'],
      [['sábado'], [['lista del operador', 67], ['programa', 206]], 'kupos.cl · 5 dic 2026'],
      [['domingo y festivos'], [['lista del operador', 41], ['programa', 185]], 'kupos.cl · 6 dic 2026'],
    ]);
    // La flota: el programa contra la real, la que avisa en su tono, y qué hace el mapa.
    expect(find('Flota implícita sobre la real', 'gtfs-route-949')).toMatchObject({
      subject: { routes: [{ id: 'gtfs-route-949', code: '201' }] },
      bars: [
        { label: 'programa', value: 85, over: true },
        { label: 'flota real', value: 23, reference: true },
      ],
      handled: 'el mapa ralea sus salidas',
    });
    expect(find('Flota implícita sobre la real', 'gtfs-route-817')?.facts).toEqual(['día hábil', 'flota mínima', 'comparte con la 80BV']);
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
