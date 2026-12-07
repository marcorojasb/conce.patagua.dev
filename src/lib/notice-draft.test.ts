import { beforeAll, describe, expect, it } from 'vitest';
import { paintShareCard } from '@/brand/share-card';
import { pillRouteColor } from '@/lib/route-colors';
import type { BusRoute } from '@/types/transport';
import {
  cleanNoticeLink,
  formatNoticeDate,
  NOTICE_PLACEHOLDERS,
  noticeCutWarnings,
  noticeDraftCard,
  noticeDraftProblems,
  noticeLineOptions,
  noticeWhen,
  searchNoticeLines,
  UNLISTED_LINE_COLOR,
  type NoticeDraft,
} from './notice-draft';

beforeAll(() => {
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
});

function bus(ref: string, colour: string, directions: Array<[string, string]>): BusRoute {
  return {
    id: `gtfs-route-${ref}`,
    ref,
    name: ref,
    colour,
    path: [],
    stopIds: [],
    directions: directions.map(([variant, destination], i) => ({
      directionId: i as 0 | 1,
      headsign: `${variant} - ${destination}`,
      variant,
      destination,
      path: [],
      stopIds: [],
    })),
  };
}

const OPTIONS = noticeLineOptions([
  bus('10AN', '#b10086', [
    ['10A', 'Centinela'],
    ['10N', 'Los Bloques'],
  ]),
  bus('02C-Y', '#a72051', [['02C', 'Mirador del Pacífico']]),
  bus('201', '#123456', [
    ['201', 'Santa Juana'],
    ['201', 'Concepción'],
  ]),
]);

describe('noticeLineOptions', () => {
  it('Biotrén primero; el código y el nombre como en la píldora del visor; interurbanos con su color curado', () => {
    expect(OPTIONS.map((o) => o.code)).toEqual(['L1', 'L2', '10A/N', '02C-Y', '201']);
    expect(OPTIONS[2].name).toBe('Centinela ↔ Los Bloques');
    expect(OPTIONS[4].color).toBe('#0f766e');
  });
});

describe('searchNoticeLines', () => {
  it('el código que calza entero va primero, y también se puede elegir un solo sentido', () => {
    const found = searchNoticeLines(OPTIONS, '10a', []);
    expect(found.map((m) => m.code)).toEqual(['10A/N', '10A']);
    expect(found[1].name).toBe('Solo el sentido hacia Centinela');
  });

  it('busca por destino desde tres letras y sin tildes', () => {
    expect(searchNoticeLines(OPTIONS, 'pacifico', []).map((m) => m.code)).toEqual(['02C-Y']);
    expect(searchNoticeLines(OPTIONS, 'pa', [])).toEqual([]);
  });

  it('un código que no está en el GTFS se ofrece en gris; uno que no parece código, no', () => {
    expect(searchNoticeLines(OPTIONS, '30z', [])).toEqual([
      { code: '30Z', color: UNLISTED_LINE_COLOR, name: 'No está en el GTFS: va en gris', unlisted: true },
    ]);
    expect(searchNoticeLines(OPTIONS, 'calle larga', [])).toEqual([]);
  });

  it('no repite las ya elegidas', () => {
    expect(searchNoticeLines(OPTIONS, '10A', [{ code: '10A/N', color: '#b10086' }]).map((m) => m.code)).toEqual(['10A']);
  });
});

describe('fechas', () => {
  it('la fecha del aviso como en la pieza', () => {
    expect(formatNoticeDate('2026-12-07')).toBe('7 dic 2026');
    expect(formatNoticeDate('2026-02-30')).toBe('');
  });

  it.each([
    ['2026-12-07', '2026-12-11', '', 'Desde el lunes 7 hasta el viernes 11 de diciembre'],
    ['2026-11-30', '2026-12-04', '', 'Desde el lunes 30 de noviembre hasta el viernes 4 de diciembre'],
    ['2026-12-28', '2027-01-04', '', 'Desde el lunes 28 de diciembre de 2026 hasta el lunes 4 de enero de 2027'],
    ['2026-12-13', '2026-12-13', 'de 8:00 a 14:00', 'El domingo 13 de diciembre, de 8:00 a 14:00'],
    ['2026-12-07', '', '', 'Desde el lunes 7 de diciembre'],
    ['', '2027-01-08', '', 'Hasta el viernes 8 de enero de 2027'],
    ['', '', 'de noche', 'De noche'],
    ['', '', '', ''],
  ])('%s a %s %s', (from, to, hours, text) => {
    expect(noticeWhen(from, to, hours, 2026)).toBe(text);
  });
});

const DRAFT: NoticeDraft = {
  date: '2026-12-07',
  lines: [{ code: '10A/N', color: '#b10086' }],
  title: 'Desvío por obras en Barros Arana',
  body: 'La 10A/N no pasa por Barros Arana.',
  from: '2026-12-07',
  to: '2026-12-11',
  hours: '',
  link: 'https://conce.patagua.dev/wiki/',
  source: 'DTPR, 6 dic 2026.',
};

describe('noticeDraftCard', () => {
  it('arma la pieza con la píldora en claro, la vigencia en palabras y el enlace sin https', () => {
    expect(noticeDraftCard(DRAFT, '2026-12-07')).toEqual({
      kind: 'aviso',
      date: '7 dic 2026',
      lines: [{ code: '10A/N', color: pillRouteColor('#b10086', 'light') }],
      title: DRAFT.title,
      body: DRAFT.body,
      when: 'Desde el lunes 7 hasta el viernes 11 de diciembre',
      link: 'conce.patagua.dev/wiki',
      source: 'DTPR, 6 dic 2026.',
    });
    expect(cleanNoticeLink(' http://x.cl/a/ ')).toBe('x.cl/a');
  });

  it('sin título ni fuente: marcadores en la vista previa y la descarga espera', () => {
    const empty = { ...DRAFT, title: ' ', source: '', date: '' };
    const card = noticeDraftCard(empty, '2026-12-07');
    expect(card.title).toBe(NOTICE_PLACEHOLDERS.title);
    expect(card.source).toBe(NOTICE_PLACEHOLDERS.source);
    expect(card.date).toBe('7 dic 2026');
    expect(noticeDraftProblems(empty)).toEqual([
      'Falta la fecha del aviso.',
      'Falta el título.',
      'Falta la fuente: quién lo anunció y cuándo.',
    ]);
    expect(noticeDraftProblems(DRAFT)).toEqual([]);
    expect(noticeDraftProblems({ ...DRAFT, to: '2026-12-01' })).toEqual(['La vigencia termina antes de empezar.']);
  });
});

/** Contexto 2D de mentira (como share-card.test.ts): anota los textos y mide a 0,55 em por letra. */
function drawnTexts(card: ReturnType<typeof noticeDraftCard>): string[] {
  const texts: string[] = [];
  const state: Record<string, unknown> = { font: '10px sans-serif' };
  const size = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 0);
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'fillText') return (text: string) => texts.push(text);
      if (prop === 'measureText') return (text: string) => ({ width: text.length * size() * 0.55 });
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
  paintShareCard(ctx as unknown as CanvasRenderingContext2D, card);
  return texts;
}

describe('noticeCutWarnings', () => {
  it('un aviso que cabe no avisa nada', () => {
    const card = noticeDraftCard(DRAFT, '2026-12-07');
    expect(noticeCutWarnings(card, drawnTexts(card))).toEqual([]);
  });

  it('dice qué campo se cortó y cuántas líneas fueron a «+N»', () => {
    const lines = Array.from({ length: 30 }, (_, i) => ({ code: `L${String(i).padStart(2, '0')}`, color: '#6d28d9' }));
    const card = noticeDraftCard({ ...DRAFT, lines, title: 'palabra '.repeat(40), source: 'fuente '.repeat(40) }, '2026-12-07');
    const warnings = noticeCutWarnings(card, drawnTexts(card));
    expect(warnings[0]).toMatch(/^\d+ de las 30 líneas no caben en dos filas y van como «\+\d+»\.$/);
    expect(warnings).toContain('El título no cabe entero y se corta con «…».');
    expect(warnings).toContain('La fuente no cabe entera y se corta con «…».');
    expect(warnings).not.toContain('El cuerpo no cabe entero y se corta con «…».');
  });
});
