import { beforeAll, describe, expect, it } from 'vitest';
import {
  LINK_PREVIEW_HEIGHT,
  LINK_PREVIEW_MARGIN,
  LINK_PREVIEW_SIZE,
  paintLinkPreview,
  paintShareCard,
  SHARE_TAGLINE,
  SHARE_FORMATS,
  SHARE_MIN_TEXT,
  SHARE_WIDTH,
  shareCardAlt,
  shareCardFileName,
  wrapLines,
  wrapPlaces,
  type LineShareCard,
  type NoticeShareCard,
  type ShareCard,
  type ShareFormat,
  type ShareGeography,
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

/** La misma línea con el nombre que lleva pintado (routeLiveryName), al lado del código. */
const NAMED_LINE: LineShareCard = { ...LINE, line: { ...LINE.line, livery: ['Expresos', 'Chiguayante'] } };

const CASES: Array<[string, ShareCard, ShareFormat]> = [
  ['línea, publicación', LINE, 'feed'],
  ['línea, historia', LINE, 'historia'],
  ['línea con nombre, publicación', NAMED_LINE, 'feed'],
  ['línea con nombre, historia', NAMED_LINE, 'historia'],
  ['aviso, publicación', NOTICE, 'feed'],
  ['aviso, historia', NOTICE, 'historia'],
];

describe('paintShareCard', () => {
  it.each(CASES)('%s: marca, «Visor ciudadano», fuente, nada bajo 34 px y todo dentro del margen seguro', (_name, card, format) => {
    const { ctx, texts } = fakeCtx();
    paintShareCard(ctx, card, format);
    const { height, top, bottom } = SHARE_FORMATS[format];
    expect(texts.map((t) => t.text)).toContain(SHARE_TAGLINE);
    expect(texts.some((t) => t.text === `Fuente: ${card.source}.`)).toBe(true);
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

/** Un poco de geografía inventada alrededor del trazado de LINE. */
const GEO: ShareGeography = {
  bbox: [-37, -73.3, -36.6, -72.8],
  sea: [[[-36.6, -73.3], [-36.6, -73.1], [-37, -73.1], [-37, -73.3]]],
  islands: [],
  water: [[[[-36.83, -73.03], [-36.83, -73.02], [-36.84, -73.02], [-36.84, -73.03]]]],
  rivers: [{ name: 'Río de ejemplo', line: [[-36.9, -73.0], [-36.8, -73.0], [-36.7, -72.95]] }],
  borders: [[[-36.9, -73.06], [-36.7, -73.06]]],
  places: [
    { name: 'Costanera', kind: 'town', at: [-36.8, -73.02] },
    { name: 'Villa de ejemplo', kind: 'town', at: [-36.8, -73.045] },
    { name: 'Barrio de ejemplo', kind: 'neighbourhood', at: [-36.825, -73.025] },
    { name: 'Bahía de ejemplo', kind: 'bay', at: [-36.81, -73.2] },
  ],
};

describe('mapa de la pieza de una línea', () => {
  it.each(['feed', 'historia'] as const)('%s: con geografía, nombres de lugares dentro del recuadro y «mapa © OpenStreetMap»', (format) => {
    const { ctx, texts } = fakeCtx();
    const layout = paintShareCard(ctx, { ...LINE, geography: GEO }, format);
    expect(layout.map?.geography).toBe(true);
    expect(texts.some((t) => t.text === 'Fuente: datos de ejemplo; mapa © OpenStreetMap.')).toBe(true);
    const names = texts.map((t) => t.text);
    expect(names).toContain('Villa de ejemplo');
    // Un lugar que ya nombra un extremo no se repite: «Costanera» va en el
    // renglón del sentido («a Costanera») y en el extremo del trazado, nada más.
    expect(names.filter((n) => n === 'Costanera')).toHaveLength(2);
    for (const t of texts) expect(t.size, t.text).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
  });

  it('sin geografía, el trazado va solo y la fuente no nombra el mapa', () => {
    const { ctx, texts } = fakeCtx();
    const layout = paintShareCard(ctx, LINE);
    expect(layout.map?.geography).toBe(false);
    expect(texts.some((t) => t.text.includes('OpenStreetMap'))).toBe(false);
  });

  it('si la geografía no cubre el recuadro, no se dibuja a medias', () => {
    const { ctx } = fakeCtx();
    const layout = paintShareCard(ctx, { ...LINE, geography: { ...GEO, bbox: [-36.81, -73.04, -36.79, -73.01] } });
    expect(layout.map?.geography).toBe(false);
  });

  it('el recuadro cubre todo el trazado', () => {
    const { ctx } = fakeCtx();
    const [south, west, north, east] = paintShareCard(ctx, LINE).map?.bounds ?? [0, 0, 0, 0];
    for (const [lat, lng] of LINE.path ?? []) {
      expect(lat).toBeGreaterThan(south);
      expect(lat).toBeLessThan(north);
      expect(lng).toBeGreaterThan(west);
      expect(lng).toBeLessThan(east);
    }
  });
});

describe('vista previa del enlace', () => {
  it('1,91:1 a 1200 × 630, dibujada en el lienzo de 1080', () => {
    expect(LINK_PREVIEW_SIZE).toEqual({ width: 1200, height: 630 });
    expect(LINK_PREVIEW_HEIGHT).toBe(567);
  });

  it('marca, «Visor ciudadano», código, nombre, mapa y fuente; sin enlace, nada bajo 34 px y todo dentro del margen', () => {
    const { ctx, texts } = fakeCtx();
    const layout = paintLinkPreview(ctx, { ...LINE, geography: GEO });
    const drawn = texts.map((t) => t.text);
    expect(drawn).toContain(SHARE_TAGLINE);
    expect(drawn).toContain('EJ');
    expect(drawn).toContain('Recorrido de ejemplo');
    expect(drawn.join(' ')).toContain('Fuente: datos de ejemplo; mapa © OpenStreetMap.');
    expect(drawn.some((t) => t.includes('conce.patagua.dev/'))).toBe(false);
    expect(layout.map?.geography).toBe(true);
    const m = LINK_PREVIEW_MARGIN;
    for (const t of texts) {
      expect(t.size, t.text).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
      expect(t.y, t.text).toBeGreaterThanOrEqual(m);
      expect(t.y + t.size, t.text).toBeLessThanOrEqual(LINK_PREVIEW_HEIGHT - m);
      expect(t.x, t.text).toBeLessThanOrEqual(SHARE_WIDTH - m);
    }
  });

  it('un nombre largo va en los renglones que caben bajo el código, cortado con «…»', () => {
    for (const source of ['corta', 'una fuente larga '.repeat(6)]) {
      const { ctx, texts } = fakeCtx();
      paintLinkPreview(ctx, { ...LINE, name: 'Nombre muy largo '.repeat(10), source });
      const code = texts.find((t) => t.text === 'EJ');
      const name = texts.filter((t) => t.size === 40);
      expect(name.length, source).toBeGreaterThanOrEqual(2);
      expect(name.at(-1)?.text.endsWith('…')).toBe(true);
      // El código se dibuja sobre su línea de base: el nombre empieza debajo.
      expect(name[0].y).toBeGreaterThan(code?.y ?? 0);
      const sourceTop = texts.find((t) => t.text.startsWith('Fuente: '))?.y ?? 0;
      expect((name.at(-1)?.y ?? 0) + 40).toBeLessThan(sourceTop - 24);
    }
  });

  it('con el nombre de la línea: va al lado del código, en sus renglones, y el del recorrido sigue cabiendo en dos', () => {
    // Fuente en dos renglones: el bloque de la línea queda en su alto más bajo.
    const { ctx, texts } = fakeCtx();
    paintLinkPreview(ctx, { ...NAMED_LINE, name: 'Los Fresnos ↔ Candelaria de ejemplo', source: 'una fuente larga '.repeat(6) });
    const code = texts.find((t) => t.text === 'EJ');
    const livery = ['Expresos', 'Chiguayante'].map((l) => texts.find((t) => t.text === l));
    const name = texts.filter((t) => t.size === 40 && !livery.includes(t));
    for (const l of livery) {
      expect(l?.size).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
      expect(l?.x).toBeGreaterThan(code?.x ?? 0);
    }
    // Los dos renglones, uno bajo el otro, a la altura del código (líneas de base).
    expect(livery[1]?.y).toBeGreaterThan(livery[0]?.y ?? 0);
    expect(livery[0]?.y).toBeLessThan(code?.y ?? 0);
    expect(livery[1]?.y).toBeGreaterThanOrEqual((code?.y ?? 0) - 1);
    expect(name.map((t) => t.text)).toEqual(['Los Fresnos ↔', 'Candelaria de ejemplo']);
    expect(name[0].y).toBeGreaterThan(code?.y ?? 0);
  });

  it('sin fuente no dibuja', () => {
    const { ctx } = fakeCtx();
    expect(() => paintLinkPreview(ctx, { ...LINE, source: ' ' })).toThrow(/fuente/);
  });

  it('si el trazado al centro dejaría el recuadro fuera de la geografía, corre el encuadre hacia adentro', () => {
    // Trazado alto y angosto pegado al borde este de la geografía: centrado, el recuadro casi cuadrado se saldría.
    const path = [
      [-36.75, -72.83],
      [-36.95, -72.84],
    ] as const;
    const { ctx } = fakeCtx();
    const layout = paintLinkPreview(ctx, { ...LINE, path, geography: GEO });
    expect(layout.map?.geography).toBe(true);
    const [south, west, north, east] = layout.map?.bounds ?? [0, 0, 0, 0];
    for (const [lat, lng] of path) {
      expect(lat).toBeGreaterThan(south);
      expect(lat).toBeLessThan(north);
      expect(lng).toBeGreaterThan(west);
      expect(lng).toBeLessThan(east);
    }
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

describe('wrapPlaces', () => {
  const measure = (s: string) => s.length;

  it('no parte un lugar: la flecha cierra el renglón y el otro lugar va entero', () => {
    expect(wrapPlaces(measure, 'Concepción ↔ Santa Juana', 20, 3)).toEqual(['Concepción ↔', 'Santa Juana']);
    expect(wrapPlaces(measure, 'Prat con Freire ↔ 4 Esquinas', 22, 3)).toEqual(['Prat con Freire ↔', '4 Esquinas']);
    // wrapLines lo partía: «Concepción ↔ Santa / Juana».
    expect(wrapLines(measure, 'Concepción ↔ Santa Juana', 20, 3)).toEqual(['Concepción ↔ Santa', 'Juana']);
  });

  it('«Hacia X» tampoco parte el lugar', () => {
    expect(wrapPlaces(measure, 'Hacia Mirador del Pacífico', 22, 3)).toEqual(['Hacia', 'Mirador del Pacífico']);
  });

  it('si cabe en un renglón, igual que antes', () => {
    expect(wrapPlaces(measure, 'Lota ↔ Coronel', 20, 2)).toEqual(['Lota ↔ Coronel']);
  });

  it('un lugar más largo que el renglón se corta por palabras', () => {
    expect(wrapPlaces(measure, 'Lota ↔ Universidad de Concepción', 14, 4)).toEqual(['Lota ↔', 'Universidad de', 'Concepción']);
  });

  it('si así no cabe en los renglones, corta como wrapLines', () => {
    expect(wrapPlaces(measure, 'A ↔ B C D E', 5, 1)).toEqual(wrapLines(measure, 'A ↔ B C D E', 5, 1));
  });
});

describe('shareCardAlt y nombre de archivo', () => {
  it('el texto alternativo dice qué es, la fuente y de quién es', () => {
    const alt = shareCardAlt(NOTICE);
    expect(alt).toContain('Aviso del 5 dic 2026 para las líneas EJ1, EJ2');
    expect(alt).toContain('Fuente: datos de ejemplo.');
    expect(alt).toContain('conce.patagua.dev, visor ciudadano.');
    expect(alt).not.toContain('no oficial');
    expect(shareCardAlt(LINE)).toContain('Línea EJ, Recorrido de ejemplo. EJ1 a Plaza; EJ2 a Costanera.');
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
