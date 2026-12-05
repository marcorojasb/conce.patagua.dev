import { beforeAll, describe, expect, it } from 'vitest';
import {
  paintShareCard,
  SHARE_TAGLINE,
  SHARE_FORMATS,
  SHARE_MIN_TEXT,
  SHARE_WIDTH,
  shareCardAlt,
  shareCardFileName,
  wrapLines,
  type LineShareCard,
  type NoticeShareCard,
  type ShareCard,
  type ShareFormat,
} from './share-card';

beforeAll(() => {
  // El lienzo de verdad no existe en node: Path2D solo tiene que poder crearse.
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
});

interface DrawnText {
  text: string;
  size: number;
  x: number;
  y: number;
}

/** Contexto 2D de mentira: anota cada texto con su cuerpo y mide a 0,55 em por letra. */
function fakeCtx(): { ctx: CanvasRenderingContext2D; texts: DrawnText[] } {
  const texts: DrawnText[] = [];
  const state: Record<string, unknown> = { font: '10px sans-serif' };
  const size = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 0);
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'fillText') return (text: string, x: number, y: number) => texts.push({ text, size: size(), x, y });
      if (prop === 'measureText') return (text: string) => ({ width: text.length * size() * 0.55 });
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

const LINE: LineShareCard = {
  kind: 'linea',
  line: { code: 'EJ', color: '#6d28d9' },
  name: 'Recorrido de ejemplo',
  directions: [
    { code: 'EJ1', headsign: 'Plaza' },
    { code: 'EJ2', headsign: 'Costanera' },
  ],
  path: [
    [-36.82, -73.05],
    [-36.81, -73.04],
    [-36.8, -73.02],
  ],
  ends: ['Plaza', 'Costanera'],
  facts: [
    { label: 'Frecuencia', value: 'cada 8 min' },
    { label: 'Horario', value: '06:00 a 23:00' },
    { label: 'Tarifa', value: '$580' },
  ],
  link: 'conce.patagua.dev/?ruta=EJ',
  source: 'datos de ejemplo',
};

const NOTICE: NoticeShareCard = {
  kind: 'aviso',
  date: '5 dic 2026',
  lines: [
    { code: 'EJ1', color: '#6d28d9' },
    { code: 'EJ2', color: '#b45309' },
  ],
  title: 'Desvío de ejemplo por obras en el centro',
  body: 'Primer párrafo del aviso.\nSegundo párrafo, con lo que cambia para quien viaja.',
  when: 'Desde el lunes 7 hasta el viernes 11 de diciembre',
  source: 'datos de ejemplo',
};

const CASES: Array<[string, ShareCard, ShareFormat]> = [
  ['línea, publicación', LINE, 'feed'],
  ['línea, historia', LINE, 'historia'],
  ['aviso, publicación', NOTICE, 'feed'],
  ['aviso, historia', NOTICE, 'historia'],
];

describe('paintShareCard', () => {
  it.each(CASES)('%s: marca, «Visor ciudadano», fuente, nada bajo 34 px y todo dentro del margen seguro', (_name, card, format) => {
    const { ctx, texts } = fakeCtx();
    paintShareCard(ctx, card, format);
    const { height, top, bottom } = SHARE_FORMATS[format];
    expect(texts.map((t) => t.text)).toContain(SHARE_TAGLINE);
    expect(texts.some((t) => t.text === `Fuente: ${card.source}`)).toBe(true);
    for (const t of texts) {
      expect(t.size, t.text).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
      expect(t.y, t.text).toBeGreaterThanOrEqual(top);
      expect(t.y, t.text).toBeLessThanOrEqual(height - bottom);
      expect(t.x, t.text).toBeLessThanOrEqual(SHARE_WIDTH);
    }
  });

  it('sin fuente no dibuja', () => {
    const { ctx } = fakeCtx();
    expect(() => paintShareCard(ctx, { ...NOTICE, source: '  ' })).toThrow(/fuente/);
  });

  it('un título largo se corta con «…» en cuatro renglones y no se achica', () => {
    const { ctx, texts } = fakeCtx();
    paintShareCard(ctx, { ...NOTICE, title: 'palabra '.repeat(80) });
    const title = texts.filter((t) => t.size === 76);
    expect(title).toHaveLength(4);
    expect(title[3].text.endsWith('…')).toBe(true);
  });
});

describe('aviso con muchas líneas', () => {
  it('dos filas de insignias como mucho, «+N» con las que faltan y el título lejos del pie', () => {
    const { ctx, texts } = fakeCtx();
    const lines = Array.from({ length: 40 }, (_, i) => ({ code: `L${String(i).padStart(2, '0')}`, color: '#6d28d9' }));
    paintShareCard(ctx, { ...NOTICE, lines, title: 'palabra '.repeat(80) });
    const badges = texts.filter((t) => t.size === 52);
    const more = badges.find((t) => t.text.startsWith('+'));
    expect(more).toBeDefined();
    expect(badges.length - 1 + Number(more?.text.slice(1))).toBe(40);
    const rows = new Set(badges.map((t) => t.y));
    expect(rows.size).toBeLessThanOrEqual(2);
    const titleBottom = Math.max(...texts.filter((t) => t.size === 76).map((t) => t.y)) + 88;
    const footerTop = Math.min(...texts.filter((t) => t.text.startsWith('Fuente: ')).map((t) => t.y)) - 32;
    expect(titleBottom).toBeLessThan(footerTop);
  });
});

describe('wrapLines', () => {
  const measure = (s: string) => s.length;

  it('corta por palabras y respeta los párrafos', () => {
    expect(wrapLines(measure, 'uno dos tres\ncuatro', 7, 5)).toEqual(['uno dos', 'tres', 'cuatro']);
  });

  it('si sobra texto, el último renglón termina en «…» y no pasa del ancho', () => {
    const lines = wrapLines(measure, 'uno dos tres cuatro cinco', 7, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(7);
  });

  it('una palabra más larga que el renglón se corta', () => {
    expect(wrapLines(measure, 'Hualpencillo', 6, 1)).toEqual(['Hualp…']);
  });
});

describe('shareCardAlt y nombre de archivo', () => {
  it('el texto alternativo dice qué es, la fuente y de quién es', () => {
    const alt = shareCardAlt(NOTICE);
    expect(alt).toContain('Aviso del 5 dic 2026 para las líneas EJ1, EJ2');
    expect(alt).toContain('Fuente: datos de ejemplo.');
    expect(alt).toContain('conce.patagua.dev, visor ciudadano.');
    expect(alt).not.toContain('no oficial');
    expect(shareCardAlt(LINE)).toContain('Línea EJ, Recorrido de ejemplo. EJ1 hacia Plaza; EJ2 hacia Costanera.');
  });

  it('nombre de archivo sin tildes ni espacios', () => {
    expect(shareCardFileName(NOTICE, 'historia')).toBe('conce-aviso-desvio-de-ejemplo-por-obras-en-el-centro-historia.png');
    expect(shareCardFileName(LINE, 'feed')).toBe('conce-linea-ej-feed.png');
  });
});

describe('cuerpo del aviso', () => {
  it('si un párrafo no cabe, el anterior termina en «…»', () => {
    const { ctx, texts } = fakeCtx();
    const long = 'palabra '.repeat(60);
    paintShareCard(ctx, { ...NOTICE, body: `${long}\n${long}\n${long}\nÚltimo párrafo que no cabe.` });
    const body = texts.filter((t) => t.size === 42);
    expect(body.some((t) => t.text.includes('Último'))).toBe(false);
    expect(body[body.length - 1].text.endsWith('…')).toBe(true);
  });
});
