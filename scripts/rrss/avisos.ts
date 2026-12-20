// Borradores de avisos para redes (X e Instagram) con lo que ve el GPS: los
// desvíos (/api/detours) y los tacos fuera de lo común (/api/anomalies). Para
// cada uno, la pieza con su mapa de calles en publicación (4:5) e historia
// (9:16), en PNG para X y JPEG para Instagram, y sus textos (X, Instagram,
// texto alternativo y, si ya terminó, la respuesta). Nada se publica: deja los
// archivos y una página para revisarlos (indice.html).
//
// La pieza y los textos salen de la fábrica (scripts/rrss/fabrica.ts), la
// misma del simulacro (scripts/rrss/simulacro.ts).
//
// Uso:
//   node --experimental-strip-types scripts/rrss/avisos.ts [--desvios <archivo, URL o «no»>] [--tacos <archivo, URL o «no»>]
//     [--ahora <ISO>] [--salida <carpeta>] [--todos] [--capas]
//
// Sin --desvios ni --tacos lee los del visor en producción; «no» deja fuera
// ese tipo. --ahora dice desde cuándo se cuentan las horas («desde las 08:30»,
// «desde ayer…»); sin él, la hora de la lista de desvíos (generatedAt), la de
// la evaluación de los tacos (at) o la de ahora. Por omisión sale solo lo que
// sigue; --todos suma los desvíos que terminaron (los que muestra el visor,
// hasta una hora después). --capas deja también el fondo y los rótulos del
// mapa base de cada formato, para ver qué rótulos se quitaron.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { errorText, escapeHtml, freeDir, openFactory, reviewPage, ROOT, slug, type Draft } from './fabrica.ts';

const LIVE_DETOURS = 'https://conce.patagua.dev/api/detours';
const LIVE_ANOMALIES = 'https://conce.patagua.dev/api/anomalies';

const { values: args } = parseArgs({
  options: {
    desvios: { type: 'string', default: LIVE_DETOURS },
    tacos: { type: 'string', default: LIVE_ANOMALIES },
    ahora: { type: 'string' },
    salida: { type: 'string', default: join(ROOT, 'rrss-salida') },
    todos: { type: 'boolean', default: false },
    capas: { type: 'boolean', default: false },
  },
});

async function readSource(source: string): Promise<unknown> {
  if (/^https?:\/\//.test(source)) {
    const response = await fetch(source, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`${source}: ${response.status}`);
    return response.json();
  }
  return JSON.parse(readFileSync(resolve(source), 'utf8'));
}

const factory = await openFactory();
try {
  const { routes, ferias, gpsDetours, gpsDetoursFeed, anomalies: anomaliesLib, anomaliesFeed, social } = factory;
  const rawDetours = args.desvios === 'no' ? null : await readSource(args.desvios!);
  const rawAnomalies = args.tacos === 'no' ? null : await readSource(args.tacos!);
  const listedAt = (raw: unknown, key: string) => {
    const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[key] : undefined;
    return typeof value === 'string' ? Date.parse(value) : NaN;
  };
  const now = args.ahora
    ? Date.parse(args.ahora)
    : [listedAt(rawDetours, 'generatedAt'), listedAt(rawAnomalies, 'at')].find(Number.isFinite) ?? Date.now();
  if (!Number.isFinite(now)) throw new Error(`--ahora no es una fecha: ${args.ahora}`);

  const items = rawDetours ? gpsDetoursFeed.parseGpsDetours(rawDetours) : [];
  if (!items) throw new Error('La lista de desvíos no se pudo leer');
  const sections = gpsDetours.resolveGpsDetours(items, routes.ROUTES, now, undefined, ferias).filter((s) => args.todos || s.endedAt == null);
  const anomalies = rawAnomalies ? anomaliesFeed.parseAnomalies(rawAnomalies) : null;
  if (rawAnomalies && !anomalies) throw new Error('Los tacos no se pudieron leer');
  // Una evaluación vieja no dice nada de ahora, como en el visor.
  const tacos = anomaliesLib.resolveAnomalies(anomaliesFeed.currentAnomalies(anomalies, now), routes.ROUTES).tacos;
  console.log(`${items.length} desvíos en la lista, ${sections.length} para avisar; ${tacos.length} tacos.`);

  const outDir = resolve(args.salida!);
  mkdirSync(outDir, { recursive: true });
  const index: Array<{ dir: string; draft: Draft }> = [];
  const failed: string[] = [];
  const used = new Set<string>();
  // Uno que no se puede dibujar se cuenta y la corrida sigue con los demás.
  const write = async (base: string, draft: Draft) => {
    const dir = freeDir(used, base);
    try {
      await factory.writeDraft(dir, draft, args.capas);
    } catch (error) {
      failed.push(`${draft.post.card.title}: ${errorText(error)}`);
      console.error(`${dir}: no se pudo dibujar (${errorText(error)})`);
      return;
    }
    index.push({ dir, draft });
    console.log(`${dir}: ${draft.post.card.title} (${social.xLength(draft.post.x)} caracteres en X)`);
  };
  for (const section of sections) {
    const draft = await factory.detourDraft(section, now);
    await write(join(outDir, `${slug(section.id.split('@')[1] ?? '')}-${slug(draft.post.card.title)}`), draft);
  }
  for (const taco of tacos) {
    const draft = await factory.tacoDraft(taco, now);
    await write(join(outDir, `taco-${slug(draft.post.card.title)}`), draft);
  }

  const cards = index.map(({ dir, draft }) => factory.draftHtml(dir.slice(outDir.length + 1), draft.post)).join('\n');
  const failures = failed.length > 0 ? `<h2>No se pudieron dibujar</h2><ul>${failed.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>\n` : '';
  writeFileSync(
    join(outDir, 'indice.html'),
    reviewPage(
      'Avisos para redes',
      `<h1>Avisos para redes · borradores</h1><p>${index.length} avisos, dichos desde ${escapeHtml(new Date(now).toISOString())}. Nada de esto se publicó.</p>\n${failures}${cards}`,
    ),
  );
  if (failed.length > 0) process.exitCode = 1;
} finally {
  await factory.close();
}
