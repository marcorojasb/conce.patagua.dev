// Editor de avisos (/wiki/editor-de-avisos): de lo que se llena en el
// formulario a la pieza de aviso de src/brand/share-card.ts. Las líneas salen
// del GTFS con el código y el color de la píldora del visor; un código que el
// GTFS no trae (servicios nuevos de 2026, por ejemplo) va en gris, porque el
// color cambia de recorrido a recorrido dentro de una misma línea y no se
// puede adivinar.

import type { NoticeShareCard } from '@/brand/share-card';
import { BIOTREN_IDENTITY, INTERURBAN_IDENTITY } from '@/data/route-identity';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { pillRouteColor } from '@/lib/route-colors';
import { fold, routeCodeKey, routePillCode, routeShortName } from '@/lib/route-labels';
import type { BusRoute } from '@/types/transport';

/** Una línea para elegir. `color` es el del visor (como RouteBadge); la pieza usa su píldora en claro. */
export interface NoticeLineOption {
  code: string;
  color: string;
  name: string;
  /** Códigos con que se encuentra (routeCodeKey): el del recorrido y los letreros de cada sentido. */
  keys: string[];
  /** Letreros de cada sentido con su destino, para elegir uno solo. */
  directions: Array<{ code: string; destination: string }>;
}

export type NoticeLine = Pick<NoticeLineOption, 'code' | 'color'>;

/** Gris de un código que no está en el GTFS (el mismo de un recorrido sin color en el visor). */
export const UNLISTED_LINE_COLOR = '#71717a';

const BIOTREN_OPTIONS: NoticeLineOption[] = [
  { code: 'L1', color: BIOTREN_IDENTITY.L1, name: 'Biotrén · Hualqui ↔ Mercado Talcahuano', keys: ['L1'], directions: [] },
  { code: 'L2', color: BIOTREN_IDENTITY.L2, name: 'Biotrén · Coronel ↔ Concepción', keys: ['L2'], directions: [] },
];

/** Biotrén y, si ya llegaron, los recorridos del GTFS (interurbanos con su color curado, como en routes.ts). */
export function noticeLineOptions(busRoutes: readonly BusRoute[] = []): NoticeLineOption[] {
  const buses = busRoutes.map((b): NoticeLineOption => {
    const directions = (b.directions ?? []).map((d) => ({ ...d, stops: [] }));
    const route = { code: b.ref, name: b.name, directions };
    return {
      code: routePillCode(route),
      color: INTERURBAN_IDENTITY[b.ref] ?? b.colour ?? UNLISTED_LINE_COLOR,
      name: routeShortName(route),
      keys: [...new Set([b.ref, ...directions.map((d) => d.variant ?? '')].filter(Boolean).map(routeCodeKey))],
      directions: directions.flatMap((d) => (d.variant && d.destination ? [{ code: d.variant, destination: d.destination }] : [])),
    };
  });
  return [...BIOTREN_OPTIONS, ...buses];
}

export interface NoticeLineMatch extends NoticeLine {
  name: string;
  /** No está en el GTFS: va en gris. */
  unlisted?: true;
}

/** Parece un código de servicio: corto y con algún número (02H, 30Z, L3). */
const FREE_CODE = /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9/-]{0,7}$/;

/**
 * Lo que ofrece el buscador para `query`: los recorridos cuyo código o letrero
 * empieza así (o cuyo nombre lo contiene, desde tres letras), primero el que
 * calza entero; si calza el letrero de un sentido, también ese sentido solo; y
 * si ninguno calza entero y parece un código, ese código en gris. Sin los ya elegidos.
 */
export function searchNoticeLines(
  options: readonly NoticeLineOption[],
  query: string,
  chosen: readonly NoticeLine[],
  limit = 8,
): NoticeLineMatch[] {
  const q = query.trim();
  if (!q) return [];
  const key = routeCodeKey(q);
  const byName = q.length >= 3 ? fold(q) : null;
  const rank = (o: NoticeLineOption) =>
    o.keys.includes(key) ? 0 : o.keys.some((k) => k.startsWith(key)) ? 1 : byName && fold(o.name).includes(byName) ? 2 : 3;
  const found = options
    .map((o, i) => ({ o, i, r: rank(o) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || a.i - b.i);
  const out: NoticeLineMatch[] = [];
  for (const { o } of found) {
    out.push({ code: o.code, color: o.color, name: o.name });
    const direction = o.code.includes('/') ? o.directions.find((d) => routeCodeKey(d.code) === key) : undefined;
    if (direction) out.push({ code: direction.code, color: o.color, name: `Solo el sentido hacia ${direction.destination}` });
  }
  const exact = found.some((x) => x.r === 0);
  if (!exact && FREE_CODE.test(q)) {
    out.push({ code: q.toUpperCase(), color: UNLISTED_LINE_COLOR, name: 'No está en el GTFS: va en gris', unlisted: true });
  }
  const taken = new Set(chosen.map((l) => routeCodeKey(l.code)));
  return out.filter((m) => !taken.has(routeCodeKey(m.code))).slice(0, limit);
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function dateParts(iso: string): { y: number; m: number; d: number; weekday: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [y, m, d] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return { y, m, d, weekday: WEEKDAYS[date.getUTCDay()] };
}

/** "2026-12-07" → "7 dic 2026", como lleva la pieza la fecha del aviso. */
export function formatNoticeDate(iso: string): string {
  const p = dateParts(iso);
  return p ? `${p.d} ${MONTH_ABBREVIATIONS[p.m - 1]} ${p.y}` : '';
}

/**
 * La vigencia en palabras, como en el ejemplo del manual: «Desde el lunes 7
 * hasta el viernes 11 de diciembre». El año va solo si no es el del aviso.
 * El horario, si hay, va al final: «El domingo 13 de diciembre, de 8:00 a 14:00».
 */
export function noticeWhen(from: string, to: string, hours: string, noticeYear: number): string {
  const a = dateParts(from);
  const b = dateParts(to);
  const day = (p: NonNullable<typeof a>) => `${p.weekday} ${p.d}`;
  const month = (p: NonNullable<typeof a>, year = p.y !== noticeYear) => `de ${MONTHS[p.m - 1]}${year ? ` de ${p.y}` : ''}`;
  let text = '';
  if (a && b && from === to) text = `El ${day(a)} ${month(a)}`;
  else if (a && b && a.y === b.y && a.m === b.m) text = `Desde el ${day(a)} hasta el ${day(b)} ${month(b)}`;
  else if (a && b && a.y === b.y) text = `Desde el ${day(a)} ${month(a, false)} hasta el ${day(b)} ${month(b)}`;
  else if (a && b) text = `Desde el ${day(a)} ${month(a, true)} hasta el ${day(b)} ${month(b, true)}`;
  else if (a) text = `Desde el ${day(a)} ${month(a)}`;
  else if (b) text = `Hasta el ${day(b)} ${month(b)}`;
  const h = hours.trim();
  if (!h) return text;
  return text ? `${text}, ${h}` : `${h[0].toUpperCase()}${h.slice(1)}`;
}

export interface NoticeDraft {
  /** Fecha del aviso, "YYYY-MM-DD". */
  date: string;
  lines: NoticeLine[];
  title: string;
  body: string;
  from: string;
  to: string;
  hours: string;
  link: string;
  source: string;
}

/** Lo que muestra la vista previa en lugar de un campo obligatorio vacío. */
export const NOTICE_PLACEHOLDERS = { title: 'Título del aviso', source: 'quién lo anunció y cuándo' } as const;

/** Lo que falta o no cuadra para descargar; vacío si la pieza está lista. */
export function noticeDraftProblems(draft: NoticeDraft): string[] {
  const problems: string[] = [];
  if (!dateParts(draft.date)) problems.push('Falta la fecha del aviso.');
  if (!draft.title.trim()) problems.push('Falta el título.');
  if (!draft.source.trim()) problems.push('Falta la fuente: quién lo anunció y cuándo.');
  if (dateParts(draft.from) && dateParts(draft.to) && draft.to < draft.from) {
    problems.push('La vigencia termina antes de empezar.');
  }
  return problems;
}

/** Sin «https://» ni la barra final: la pieza muestra el enlace, no se toca. */
export function cleanNoticeLink(link: string): string {
  return link.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

/**
 * La pieza que arma el borrador. Un campo obligatorio vacío va con su
 * marcador (NOTICE_PLACEHOLDERS), para ver dónde cae; la descarga espera a
 * noticeDraftProblems.
 */
export function noticeDraftCard(draft: NoticeDraft, today: string): NoticeShareCard {
  const date = dateParts(draft.date) ? draft.date : today;
  const link = cleanNoticeLink(draft.link);
  const when = noticeWhen(draft.from, draft.to, draft.hours, dateParts(date)?.y ?? 0);
  return {
    kind: 'aviso',
    date: formatNoticeDate(date),
    lines: draft.lines.map((l) => ({ code: l.code, color: pillRouteColor(l.color, 'light') })),
    title: draft.title.trim() || NOTICE_PLACEHOLDERS.title,
    body: draft.body,
    when: when || undefined,
    link: link || undefined,
    source: draft.source.trim() || NOTICE_PLACEHOLDERS.source,
  };
}

/**
 * Qué no cupo en la pieza, a partir de los textos que dibujó: las líneas que
 * fueron a «+N» y los campos que terminaron cortados con «…» (la pieza corta,
 * nunca achica la letra). No impide descargar.
 */
export function noticeCutWarnings(card: NoticeShareCard, drawn: readonly string[]): string[] {
  const warnings: string[] = [];
  const codes = new Set(card.lines.map((l) => l.code));
  const more = drawn.find((t) => /^\+\d+$/.test(t) && !codes.has(t));
  if (more) {
    warnings.push(`${more.slice(1)} de las ${card.lines.length} líneas no caben en dos filas y van como «${more}».`);
  }
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
  const cut = drawn.filter((t) => t.endsWith('…')).map((t) => [t, t.slice(0, -1).trimEnd()] as const);
  const fields: Array<[string, string | undefined]> = [
    ['El título no cabe entero', card.title],
    ['El cuerpo no cabe entero', card.body],
    ['La vigencia no cabe entera', card.when],
    ['El enlace no cabe entero', card.link],
    ['La fuente no cabe entera', `Fuente: ${card.source.trim().replace(/\.$/, '')}.`],
  ];
  for (const [warning, text] of fields) {
    const full = flat(text ?? '');
    if (full && cut.some(([t, stem]) => stem && full.includes(stem) && !full.includes(t))) {
      warnings.push(`${warning} y se corta con «…».`);
    }
  }
  return warnings;
}
