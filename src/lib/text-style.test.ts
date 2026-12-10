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

/**
 * «La interfaz nombra, no explica» (AGENTS.md, «Estilo visual»): las formas
 * en que antes se escribieron las explicaciones de la interfaz, para que no
 * vuelvan. No lee la intención de un texto: atrapa esas fórmulas. Los `title`,
 * los `aria-label` y los textos `sr-only` no cuentan, ni el wiki ni el manual.
 */
const EXPLAINING: { name: string; pattern: RegExp }[] = [
  {
    name: 'instrucción de uso',
    pattern:
      /(?<![\p{L}])(?:Toca|Pulsa|Presiona|Haz clic|Marca (?:la|el)|Escribe (?:el|la|un|una|tu|otra)|Elige (?:el|la|un|una|tu)|Selecciona|Arrastra|Desliza|Busca por|Pégalo|Ingresa)(?![\p{L}])/u,
  },
  { name: 'pregunta o consejo', pattern: /¿(?:Por qué|Prefieres|Sabías)|(?<![\p{L}])(?:Ojo|Nota|Tip|Consejo|Truco):|(?<![\p{L}])(?:Recuerda|Ten en cuenta)(?![\p{L}])/u },
  { name: 'ruta de la API o comando', pattern: /\s\/api\/[a-z-]+|npm run / },
  { name: 'palabra de quien programa', pattern: /(?:el|un|su|del|al) (?:tooltip|feed|endpoint|chunk)(?![\p{L}])|la fuente en vivo|la intermediaria/u },
  { name: 'emoji', pattern: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u },
];

/** Lo que sí puede decirlo, con su razón. */
const EXPLAINING_ALLOWED: { file: string; text: string }[] = [
  // El cartel mientras se elige A o B en el mapa: dice en qué modo está el mapa, no cómo se usa el panel.
  { file: 'src/components/map-hints.tsx', text: 'Toca el mapa para elegir' },
  // El globo (title) del botón de ubicación cuando falló.
  { file: 'src/components/map/my-location-layer.tsx', text: 'Toca para reintentar' },
];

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

  it('la interfaz nombra, no explica: sin instrucciones de uso, consejos, rutas de la API, jerga ni emojis en los textos', () => {
    const roots = ['components', 'data', 'lib', 'realtime', 'hooks'].map((d) => join(process.cwd(), 'src', d));
    const found = roots
      .flatMap(visorFiles)
      .filter((file) => !/fixtures/.test(file))
      .flatMap((file) => {
        const name = file.slice(process.cwd().length + 1);
        return withoutComments(readFileSync(file, 'utf8'))
          .split('\n')
          .flatMap((line, i) => {
            // Lo que solo oye un lector de pantalla o sale al dejar el puntero encima no es texto de la pantalla.
            if (/\btitle=|aria-label|sr-only/.test(line)) return [];
            if (EXPLAINING_ALLOWED.some((ok) => ok.file === name && line.includes(ok.text))) return [];
            return EXPLAINING.filter(({ pattern }) => pattern.test(line)).map((rule) => `${name}:${i + 1} (${rule.name}): ${line.trim()}`);
          });
      });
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
