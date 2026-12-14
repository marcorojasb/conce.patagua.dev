// El simulacro de los avisos para redes: repite el selector
// (src/lib/social-select.ts) sobre las listas de desvíos de días ya pasados,
// lista por lista, como lo haría el vigía en vivo, y deja los borradores que
// habrían salido cada día, con su pieza y sus textos, la respuesta de cuando
// volvieron a pasar y un resumen (resumen.md, resumen.json e indice.html)
// para revisar cuántos y cuáles antes de nada. Nada se publica.
//
// La entrada es un JSON con la lista de cada ciclo tal como la daría
// /api/detours ({ lists: [{ at, detours }] }, `at` en ISO) y, si se sabe,
// cómo salió cada tramo después ({ after: { <id>: { seen, expected, until,
// byKey } } }: las pasadas de sus líneas por sus paraderos mientras duró y las
// de los otros días a esas horas, en total y, por «<línea>#<sentido>|<paradero>»,
// cada pasada y las esperadas en cada hora). La arma el recolector repitiendo
// su detector sobre una copia de su base: no está en este repo. Un borrador
// se juzga con las líneas y paraderos que tenía al salir, desde que salió; uno
// que no salió, con todas las que tuvo el tramo, desde que empezó. Con menos
// de un cuarto de las pasadas de otros días, las micros dejaron de pasar; con
// menos de tres cuartos, pasaron menos; si no, siguieron pasando (con menos de
// 4 esperadas no hay con qué comparar). Es una vara para revisar el
// simulacro, no una regla del visor.
//
// Uso:
//   node --experimental-strip-types scripts/rrss/simulacro.ts --entrada <archivo> [--salida <carpeta>] [--sin-piezas]
//
// --sin-piezas deja solo el resumen, sin dibujar las piezas.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chileClock, chileDate, formatIsoDate } from '../../src/lib/chile-time.ts';
import type { GpsDetourSection } from '../../src/lib/gps-detours.ts';
import type { SocialLog, SocialPick } from '../../src/lib/social-select.ts';
import { errorText, escapeHtml, freeDir, openFactory, reviewPage, ROOT, slug } from './fabrica.ts';
import type { SocialPost } from '../../src/lib/social-posts.ts';

const { values: args } = parseArgs({
  options: {
    entrada: { type: 'string' },
    salida: { type: 'string', default: join(ROOT, 'rrss-salida', 'simulacro') },
    'sin-piezas': { type: 'boolean', default: false },
  },
});
if (!args.entrada) throw new Error('Falta --entrada <archivo>');

interface After {
  seen: number;
  expected: number | null;
  /** Hasta cuándo se miró (ISO). */
  until?: string;
  /** Por «<línea>#<sentido>|<paradero>»: cada pasada (ms) y las esperadas en cada hora entera ([inicio ms, pasadas]); null sin otros días con que comparar. */
  byKey?: Record<string, { at: number[]; hours: [number, number][] }> | null;
}
interface Input {
  lists: Array<{ at: string; detours: unknown }>;
  after?: Record<string, After>;
}
/** Un tramo como lo da el recolector: sus líneas con su código de servicio y sentido y sus paraderos. */
interface RawSection {
  id: string;
  lines: Array<{ route: string; directionId: number; stops: string[] }>;
}
const input = JSON.parse(readFileSync(resolve(args.entrada), 'utf8')) as Input;
const lists = [...input.lists].sort((a, b) => a.at.localeCompare(b.at));
if (lists.length === 0) throw new Error('La entrada no trae listas');

const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const clock = (ms: number) => {
  const minutes = Math.floor(chileClock(new Date(ms)).minutes);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};
const dayOf = (ms: number) => chileDate(new Date(ms));
const dayLabel = (day: string) => `${WEEKDAYS[chileClock(new Date(`${day}T12:00:00-03:00`)).day]} ${formatIsoDate(day)}`;
type Outcome = 'dejaron de pasar' | 'pasaron menos' | 'siguieron pasando' | 'sin con qué comparar';
const outcomeOf = (a: After | undefined): Outcome | null => {
  if (!a) return null;
  if (a.expected == null || a.expected < 4) return 'sin con qué comparar';
  if (a.seen < a.expected / 4) return 'dejaron de pasar';
  return a.seen < (a.expected * 3) / 4 ? 'pasaron menos' : 'siguieron pasando';
};
const afterLabel = (a: After | undefined) => {
  const outcome = outcomeOf(a);
  if (!a || !outcome) return 'sin dato';
  return `${outcome} (${a.seen} ${a.seen === 1 ? 'pasada' : 'pasadas'}; otros días, ${a.expected == null ? '?' : Math.round(a.expected)})`;
};
const HOUR_MS = 3_600_000;
/** Solo esas líneas en esos paraderos («<línea>#<sentido>|<paradero>») y desde `from` (ms), si el recolector las trae una por una. */
const afterOnly = (a: After | undefined, keys: readonly string[] | null, from: number): After | undefined => {
  if (!a || !keys) return a;
  if (!a.byKey || !a.until) return { seen: a.seen, expected: null };
  const until = Date.parse(a.until);
  let seen = 0;
  let expected = 0;
  for (const key of keys) {
    const passes = a.byKey[key];
    if (!passes) continue;
    // Solo en las horas que tienen con qué comparar, como lo cuenta el recolector.
    const compared = new Set(passes.hours.map(([start]) => start));
    seen += passes.at.filter((at) => at >= from && at <= until && compared.has(at - (at % HOUR_MS))).length;
    for (const [start, full] of passes.hours) expected += (Math.max(0, Math.min(until, start + HOUR_MS) - Math.max(from, start)) / HOUR_MS) * full;
  }
  return { seen, expected };
};

/** Lo que pasó con cada tramo de las listas. */
interface Tracked {
  /** Como venía en la última lista que lo trajo. */
  section: GpsDetourSection;
  /** Si a alguna hora fue por una feria libre de ese día, lo de siempre o se repetía. */
  routine: 'feria' | 'habitual' | 'repite' | null;
  /** Lo más que la lista lo trajo sin faltar mientras esperaba (ms), y cuándo lo trajo por última vez. */
  longestListed: number;
  lastListedAt: number;
  /** Como salió: la respuesta del fin nombra el mismo lugar que el aviso. */
  posted: GpsDetourSection | null;
  postedAt: number | null;
  /** Sus textos y pieza, como salieron. */
  post: SocialPost | null;
  /** Sus líneas y paraderos al salir, como los cuenta el recolector, para juzgarlo después. */
  postedKeys: string[] | null;
  dir: string | null;
  title: string;
  finAt: number | null;
  fin: string | null;
  /** Si la lista lo dejó de traer sin fin: cuándo quedó para revisar. */
  lostAt: number | null;
  /** Si no se pudo dibujar, por qué. */
  error: string | null;
}

const factory = await openFactory();
try {
  const { routes, ferias, gpsDetours, gpsDetoursFeed, social, select } = factory;
  const outDir = resolve(args.salida!);
  mkdirSync(outDir, { recursive: true });
  const tracked = new Map<string, Tracked>();
  const usedDirs = new Set<string>();
  let log: SocialLog = select.emptySocialLog();
  const afterOf = (t: Tracked) => afterOnly(input.after?.[t.section.id], t.postedKeys, t.postedAt ?? 0);
  /** Lo que hacían sus últimas micros al salir (recent del recolector): cuántas de cada 10 se desviaban. */
  const shareLabel = (s: GpsDetourSection) => {
    const passing = gpsDetours.gpsPassingTenths(s.recent);
    if (passing == null) return 'sin dato';
    return passing === 0 ? 'no pasaba ninguna' : `se desviaban ${10 - passing} de cada 10`;
  };

  for (const list of lists) {
    const now = Date.parse(list.at);
    const items = gpsDetoursFeed.parseGpsDetours(list.detours);
    if (!items) throw new Error(`${list.at}: la lista no se pudo leer`);
    const generatedAt = (list.detours as { generatedAt?: unknown }).generatedAt;
    const sections = gpsDetours.resolveGpsDetours(items, routes.ROUTES, now, undefined, ferias);
    for (const section of sections) {
      let t = tracked.get(section.id);
      if (!t) {
        const title = social.detourPost(section, routes.ROUTES, now).card.title;
        tracked.set(
          section.id,
          (t = { section, routine: null, longestListed: 0, lastListedAt: now, posted: null, postedAt: null, post: null, postedKeys: null, dir: null, title, finAt: null, fin: null, lostAt: null, error: null }),
        );
      }
      t.section = section;
      t.lastListedAt = now;
      if (section.endedAt == null) t.routine ??= gpsDetours.gpsDetourRoutine(section);
    }
    const raw = ((list.detours as { sections?: RawSection[] }).sections ?? []) as RawSection[];
    const step = { now, sections, detoursAt: typeof generatedAt === 'string' ? Date.parse(generatedAt) : null, tacos: [], tacosAt: null, outage: false };
    const picks: SocialPick[] = select.pickSocialPosts(step, log);
    for (const pick of picks) {
      if (pick.kind === 'desvio') {
        const t = tracked.get(pick.section.id)!;
        const draft = await factory.detourDraft(pick.section, now);
        t.posted = pick.section;
        t.postedAt = now;
        t.post = draft.post;
        t.title = draft.post.card.title;
        const rawLines = raw.find((r) => r.id === pick.section.id)?.lines ?? [];
        t.postedKeys = rawLines.flatMap((l) => l.stops.map((stop) => `${l.route}#${l.directionId}|${stop}`));
        // Dos del mismo título en el mismo ciclo (los dos sentidos de una calle) no se pisan.
        t.dir = freeDir(usedDirs, join(dayOf(now), `${clock(now).replace(':', '')}-${slug(draft.post.card.title)}`));
        // Uno que no se puede dibujar se cuenta y el simulacro sigue.
        try {
          if (!args['sin-piezas']) await factory.writeDraft(join(outDir, t.dir), draft);
          else {
            mkdirSync(join(outDir, t.dir), { recursive: true });
            writeFileSync(join(outDir, t.dir, 'textos.json'), `${JSON.stringify({ ...draft.extra, x: draft.post.x, instagram: draft.post.instagram, alt: draft.post.alt }, null, 2)}\n`);
          }
        } catch (error) {
          t.error = errorText(error);
          console.error(`${clock(now)} ${dayOf(now)} no se pudo dibujar ${draft.post.card.title}: ${t.error}`);
        }
        console.log(`${clock(now)} ${dayOf(now)} borrador: ${draft.post.card.title}`);
      } else if (pick.kind === 'desvio-fin') {
        const t = tracked.get(pick.section.id)!;
        // El mismo lugar que el aviso, con desde cuándo volvieron a pasar.
        const draft = await factory.detourDraft({ ...(t.posted ?? pick.section), endedAt: pick.endedAt, backAt: pick.section.backAt }, now);
        t.finAt = now;
        t.fin = draft.post.ended;
        if (t.dir) {
          mkdirSync(join(outDir, t.dir), { recursive: true });
          writeFileSync(join(outDir, t.dir, 'fin.json'), `${JSON.stringify({ at: new Date(now).toISOString(), x: draft.post.ended }, null, 2)}\n`);
        }
        console.log(`${clock(now)} ${dayOf(now)} fin: ${draft.post.ended}`);
      } else if (pick.kind === 'desvio-fuera') {
        const t = tracked.get(pick.id);
        if (t) t.lostAt = now;
        console.log(`${clock(now)} ${dayOf(now)} para revisar: ${t?.title ?? pick.id} salió de la lista sin fin`);
      }
    }
    log = select.recordSocialPicks(log, picks, step);
    for (const [id, since] of Object.entries(log.listed)) {
      const t = tracked.get(id);
      if (t) t.longestListed = Math.max(t.longestListed, now - since);
    }
  }

  // ── El resumen ──────────────────────────────────────────────────────────
  const all = [...tracked.values()].sort((a, b) => a.section.detectedAt - b.section.detectedAt);
  // Los que no salieron, con el título que habrían tenido: con las calles del mapa base.
  for (const t of all) if (t.postedAt == null) t.title = (await factory.detourDraft(t.section, t.lastListedAt)).post.card.title;
  const why = (t: Tracked) => {
    if (t.routine === 'feria') return `es por la feria libre de ese día${t.section.feria ? ` (${t.section.feria.name})` : ''}`;
    if (t.routine === 'habitual') return 'a esa hora es lo de siempre';
    if (t.routine === 'repite') return 'se repite de días anteriores a la misma hora';
    if (t.section.kind !== 'calle') return 'es de una sola línea';
    const minutes = Math.round(t.longestListed / 60_000);
    return minutes === 0 ? 'estuvo en una sola lista' : `estuvo ${minutes} min seguidos en la lista`;
  };
  const firstDetour = lists.find((l) => ((l.detours as { sections?: unknown[] }).sections?.length ?? 0) > 0);
  // Cada día con algo: un aviso del recolector, un borrador o una respuesta (uno de la noche puede salir al otro día).
  const days = [
    ...new Set(all.flatMap((t) => [t.section.detectedAt, t.postedAt, t.finAt, t.lostAt].filter((ms): ms is number => ms != null).map(dayOf))),
  ].sort();
  const first = Date.parse(lists[0].at);
  const last = Date.parse(lists[lists.length - 1].at);
  const md: string[] = [];
  md.push('# Simulacro de avisos de desvío para redes', '');
  md.push(
    `Las listas de desvíos del GPS desde el ${dayLabel(dayOf(first))} a las ${clock(first)} hasta el ${dayLabel(dayOf(last))} a las ${clock(last)} ` +
      `(${lists.length} listas, una cada 15 min), repetidas con el selector de redes: sale un desvío si es novedad (no es lo de siempre ni se repite de otros días), ` +
      `de calle (varias líneas) y la lista lo trae sin faltar ${select.DETOUR_CONFIRM_MS / 60_000} min; cuando vuelven a pasar, sale la respuesta. Nada de esto se publicó.`,
    '',
  );
  if (firstDetour) {
    const at = Date.parse(firstDetour.at);
    md.push(`El primer desvío llega en la lista del ${dayLabel(dayOf(at))} a las ${clock(at)}.`, '');
  }
  md.push(
    'Cada columna cuenta por su hora: los desvíos y los que quedaron fuera, por la del aviso del recolector; los borradores y las respuestas, por la suya.',
    '',
    '| Día | Desvíos que vio el GPS | Borradores | Respuestas de fin | Para revisar | Quedaron fuera |',
    '|---|---|---|---|---|---|',
  );
  for (const day of days) {
    const seenThatDay = all.filter((t) => dayOf(t.section.detectedAt) === day);
    const postedThatDay = all.filter((t) => t.postedAt != null && dayOf(t.postedAt) === day).length;
    const fins = all.filter((t) => t.finAt != null && dayOf(t.finAt) === day).length;
    const lost = all.filter((t) => t.lostAt != null && dayOf(t.lostAt) === day).length;
    const left = seenThatDay.filter((t) => t.postedAt == null).length;
    md.push(`| ${dayLabel(day)} | ${seenThatDay.length} | ${postedThatDay} | ${fins} | ${lost} | ${left} |`);
  }
  const posted = all.filter((t) => t.postedAt != null);
  const tally = (list: Tracked[], outcome: Outcome) => list.filter((t) => outcomeOf(afterOf(t)) === outcome).length;
  md.push('');
  md.push(
    `Después, en los paraderos de los ${posted.length} borradores, las pasadas de las líneas que tenían al salir, desde que salieron hasta que volvieron a pasar, contra las de otros días a esas horas: ` +
      `en ${tally(posted, 'dejaron de pasar')} las micros dejaron de pasar (menos de un cuarto), en ${tally(posted, 'pasaron menos')} pasaron menos (menos de tres cuartos), ` +
      `en ${tally(posted, 'siguieron pasando')} siguieron pasando y en ${tally(posted, 'sin con qué comparar')} pasan tan pocas que no hay con qué comparar.`,
    '',
  );
  md.push(
    '## Borradores',
    '',
    'Al salir: de las últimas micros de sus líneas en esos paraderos, cuántas se desviaban (lo que dice el aviso).',
    '',
    '| Salió | Aviso | Tipo | Líneas | Al salir | Después | Respuesta |',
    '|---|---|---|---|---|---|---|',
  );
  const at = (ms: number, from: number) => `${dayOf(ms) === dayOf(from) ? '' : `${formatIsoDate(dayOf(ms))} `}${clock(ms)}`;
  for (const t of posted) {
    const fin =
      t.finAt != null
        ? at(t.finAt, t.postedAt!)
        : t.lostAt != null
          ? `ninguna: salió de la lista sin fin, para revisar desde las ${at(t.lostAt, t.postedAt!)}`
          : 'ninguna: seguía al terminar las listas';
    const piece = t.error ? `${t.title} (no se pudo dibujar: ${t.error})` : `[${t.title}](${t.dir}/feed.png)`;
    md.push(
      `| ${formatIsoDate(dayOf(t.postedAt!))} ${clock(t.postedAt!)} | ${piece} | ${t.posted!.kind} | ${t.posted!.lines.map((l) => l.code).join(' ')} | ${shareLabel(t.posted!)} | ${afterLabel(afterOf(t))} | ${fin} |`,
    );
  }
  md.push('', '## Quedaron fuera', '', 'Después: con todas las líneas que tuvo el tramo, desde que empezó.', '', '| Aviso del recolector | Desvío | Tipo | Por qué | Después |', '|---|---|---|---|---|');
  for (const t of all.filter((x) => x.postedAt == null)) {
    md.push(`| ${formatIsoDate(dayOf(t.section.detectedAt))} ${clock(t.section.detectedAt)} | ${t.title} | ${t.section.kind} | ${why(t)} | ${afterLabel(afterOf(t))} |`);
  }
  writeFileSync(join(outDir, 'resumen.md'), `${md.join('\n')}\n`);
  // Lo mismo para revisar con otras herramientas: cada desvío, si salió, cuándo y cómo salió después.
  const rows = all.map((t) => ({
    id: t.section.id,
    kind: (t.posted ?? t.section).kind,
    lines: (t.posted ?? t.section).lines.map((l) => l.code),
    title: t.title,
    detectedAt: new Date(t.section.detectedAt).toISOString(),
    postedAt: t.postedAt == null ? null : new Date(t.postedAt).toISOString(),
    passingTenths: t.posted ? gpsDetours.gpsPassingTenths(t.posted.recent) : null,
    dir: t.dir,
    why: t.postedAt == null ? why(t) : null,
    after: afterOf(t) ? { seen: afterOf(t)!.seen, expected: afterOf(t)!.expected, outcome: outcomeOf(afterOf(t)) } : null,
    finAt: t.finAt == null ? null : new Date(t.finAt).toISOString(),
    fin: t.fin,
    lostAt: t.lostAt == null ? null : new Date(t.lostAt).toISOString(),
    error: t.error,
  }));
  writeFileSync(join(outDir, 'resumen.json'), `${JSON.stringify(rows, null, 2)}\n`);

  const sections = days
    .map((day) => {
      const ofDay = posted.filter((t) => dayOf(t.postedAt!) === day);
      if (ofDay.length === 0) return '';
      const cards = ofDay
        .map((t) => {
          // Los textos y la pieza como salieron.
          const card = args['sin-piezas'] || t.error ? `<h2>${escapeHtml(`${clock(t.postedAt!)} · ${t.title}`)}</h2>` : factory.draftHtml(t.dir!, t.post!, `${clock(t.postedAt!)} · ${t.title}`);
          const reply = t.fin
            ? ` <b>Respuesta (${clock(t.finAt!)}):</b> ${escapeHtml(t.fin)}`
            : t.lostAt != null
              ? ` <b>Para revisar (${clock(t.lostAt)}):</b> salió de la lista sin fin.`
              : '';
          const error = t.error ? ` <b>No se pudo dibujar:</b> ${escapeHtml(t.error)}.` : '';
          return `${card}<p><b>Al salir:</b> ${escapeHtml(shareLabel(t.posted!))}. <b>Después:</b> ${escapeHtml(afterLabel(afterOf(t)))}.${reply}${error}</p>`;
        })
        .join('\n');
      return `<h2>${escapeHtml(dayLabel(day))}: ${ofDay.length} ${ofDay.length === 1 ? 'borrador' : 'borradores'}</h2>\n${cards}`;
    })
    .join('\n');
  writeFileSync(
    join(outDir, 'indice.html'),
    reviewPage('Simulacro de avisos', `<h1>Simulacro de avisos de desvío</h1><p>${escapeHtml(md[2])}</p>\n${sections}`),
  );
  console.log(`${posted.length} borradores de ${all.length} desvíos; resumen en ${join(outDir, 'resumen.md')}`);
} finally {
  await factory.close();
}
