import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { formatIsoDate } from '@/lib/chile-time';
import { operatorNote, placePair, routeOperatorNote, routeRowText } from '@/lib/route-labels';
import type { Route } from '@/types/transport';

// Hoja de estilo de textos del visor (manual, «Sistema gráfico de la
// interfaz»): cada regla con la función única que la cumple.

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

function routeOf(code: string): Route {
  const match = routes.findRoute(code);
  if (!match) throw new Error(`no existe ${code}`);
  return match.route;
}

/** Archivos .ts y .tsx del visor (sin pruebas ni datos generados). */
function visorFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return visorFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.|generated/.test(name) ? [path] : [];
  });
}

/** El código sin comentarios, con los renglones en su lugar. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, '$1');
}

describe('hoja de estilo de textos', () => {
  it('fechas: una sola forma, «1 dic 2026» o «abr 2025»', () => {
    expect(formatIsoDate('2026-12-01')).toBe('1 dic 2026');
    expect(formatIsoDate('2026-07-15')).toBe('15 jul 2026');
    expect(formatIsoDate('2025-04')).toBe('abr 2025');
  });

  it('fechas: ningún texto del visor escribe «1-12-2026», «01-12-2026» ni «1-dic-2026» (el wiki cita con la suya)', () => {
    const roots = ['components', 'data', 'lib', 'realtime', 'hooks', 'brand'].map((d) => join(process.cwd(), 'src', d));
    const pattern = /\b\d{1,2}-(?:0[1-9]|1[0-2]|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)-20\d{2}\b/;
    const found = roots.flatMap(visorFiles).flatMap((file) =>
      withoutComments(readFileSync(file, 'utf8'))
        .split('\n')
        .flatMap((line, i) => (pattern.test(line) ? [`${file.slice(process.cwd().length + 1)}:${i + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });

  it('dos puntas se unen con «↔»; «–» queda para listas de lugares y rangos de horas', () => {
    expect(placePair('Concepción', 'Santa Juana')).toBe('Concepción ↔ Santa Juana');
    expect(routeRowText(routeOf('201'))).toEqual({ name: 'Concepción ↔ Santa Juana' });
    expect(routeRowText(routeOf('L2'))).toEqual({ name: 'Coronel ↔ Concepción' });
  });

  it('una línea de un solo sentido se escribe «a X» junto a la insignia', () => {
    expect(routeRowText(routeOf('02C'))).toEqual({ destination: 'Mirador del Pacífico' });
  });

  it('la empresa se dice solo si la insignia no la dice', () => {
    // La insignia ya dice «Santa Juana», «Tomé» o «Ruta Las Playas».
    expect(routeOperatorNote(routeOf('201'))).toBeNull();
    expect(routeOperatorNote(routeOf('401'))).toBeNull();
    expect(routeOperatorNote(routeOf('30QE'))).toBeNull();
    // Dice algo más: quién opera el Biotrén, la empresa de la «Tomé – Dichato».
    expect(routeOperatorNote(routeOf('L1'))).toBe('EFE Sur');
    expect(routeOperatorNote(routeOf('411'))).toBe('Transportes Tomé');
    // Si no se sabe quién opera, no se dice nada.
    expect(routeOperatorNote(routeOf('302'))).toBeNull();
    expect(operatorNote('Buses Hualpensan', 'Hualpensan')).toBeNull();
    expect(operatorNote('Empresa de Transportes Vía Láctea', 'Vía Láctea')).toBeNull();
    expect(operatorNote(undefined, 'Vía Láctea')).toBeNull();
  });
});
