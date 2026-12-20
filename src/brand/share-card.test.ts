import { beforeAll, describe, expect, it } from 'vitest';
import { MAP_THEME, SEVERITY_COLOR } from '@/lib/map-theme';
import {
  LINK_PREVIEW_HEIGHT,
  LINK_PREVIEW_MARGIN,
  LINK_PREVIEW_SIZE,
  paintLinkPreview,
  paintShareCard,
  SHARE_BASEMAP_CREDIT,
  SHARE_DETOUR_COLORS,
  SHARE_TACO_COLORS,
  SHARE_TAGLINE,
  SHARE_FORMATS,
  SHARE_MIN_TEXT,
  SHARE_WIDTH,
  shareCardAlt,
  shareCardFileName,
  wrapLines,
  wrapPlaces,
  type DetourShareCard,
  type LineShareCard,
  type NoticeShareCard,
  type ShareCard,
  type ShareFormat,
  type ShareGeography,
  type TacoShareCard,
} from './share-card';
import { shareMapProjector, type ShareMapView } from './share-map';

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

/** Un desvío de ejemplo en el centro: dejan Chacabuco, van por O'Higgins y vuelven a Chacabuco. */
const DETOUR: DetourShareCard = {
  kind: 'desvio',
  date: '12 dic 2026',
  lines: [
    { code: '63B', color: '#0f766e' },
    { code: '90J', color: '#b91c1c' },
  ],
  title: 'No pasan por 3 paraderos de Chacabuco',
  when: 'Desde las 07:06',
  body: ['Van por O’Higgins.', 'Dejan el recorrido después de Chacabuco esq. Caupolicán y lo retoman en Chacabuco esq. Tucapel.'],
  drawing: {
    route: [
      [
        [-36.8262, -73.0558],
        [-36.8275, -73.052],
      ],
      [
        [-36.8305, -73.043],
        [-36.8316, -73.0398],
      ],
    ],
    skipped: [
      [
        [-36.8275, -73.052],
        [-36.8305, -73.043],
      ],
    ],
    streets: [
      [
        [-36.8275, -73.052],
        [-36.8258, -73.0474],
        [-36.8288, -73.0425],
        [-36.8305, -73.043],
      ],
    ],
    stops: [
      [-36.8282, -73.0499],
      [-36.829, -73.0475],
      [-36.8298, -73.0452],
    ],
    ends: [
      [-36.8275, -73.052],
      [-36.8305, -73.043],
    ],
  },
  link: 'conce.patagua.dev',
  source: 'GPS de las micros',
};

/** El alto mínimo del mapa de calles en cada formato: antes se quitan frases y filas de insignias. */
const DETOUR_MAP_MIN_H: Record<ShareFormat, number> = { feed: 440, historia: 540 };

describe('pieza de un desvío', () => {
  it.each(['feed', 'historia'] as const)(
    '%s: marca, «Visor ciudadano», la dirección del visor, la fuente con el mapa base, nada bajo 34 px y todo dentro del margen',
    (format) => {
      const { ctx, texts } = fakeCtx();
      const layout = paintShareCard(ctx, DETOUR, format);
      const { height, top, bottom } = SHARE_FORMATS[format];
      const drawn = texts.map((t) => t.text);
      expect(drawn).toContain(SHARE_TAGLINE);
      expect(drawn).toContain('conce.patagua.dev');
      expect(drawn.join(' ')).toContain(`Fuente: GPS de las micros; ${SHARE_BASEMAP_CREDIT}.`);
      for (const t of texts) {
        expect(t.size, t.text).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
        expect(t.y, t.text).toBeGreaterThanOrEqual(top);
        expect(t.y, t.text).toBeLessThanOrEqual(height - bottom);
        expect(t.x, t.text).toBeLessThanOrEqual(SHARE_WIDTH);
      }
      // El mapa: entre los márgenes, sobre la dirección del visor y con su alto mínimo.
      const map = layout.streetMap!;
      expect(map.x).toBe(72);
      expect(map.x + map.w).toBe(SHARE_WIDTH - 72);
      expect(map.h).toBeGreaterThanOrEqual(DETOUR_MAP_MIN_H[format]);
      const link = texts.find((t) => t.text === 'conce.patagua.dev')!;
      expect(map.y + map.h).toBeLessThan(link.y);
      // El título, la hora y el cuerpo van arriba del mapa.
      for (const t of texts.filter((t) => t.size === 64 || t.size === 42 || t.size === 40)) expect(t.y + t.size, t.text).toBeLessThanOrEqual(map.y);
    },
  );

  it('el cuerpo va en frases enteras, nunca con «…»: la que no cabe en sus renglones no va', () => {
    const long = `${'palabra '.repeat(30)}fin.`;
    // Con el título en un renglón, la publicación tiene lugar para una frase de un renglón.
    for (const format of ['feed', 'historia'] as const) {
      const { ctx, texts } = fakeCtx();
      paintShareCard(ctx, { ...DETOUR, title: 'No pasan por Chacabuco', body: ['Van por O’Higgins.', long] }, format);
      const body = texts.filter((t) => t.size === 42).map((t) => t.text);
      expect(body, format).toEqual(['Van por O’Higgins.']);
    }
    // La historia, más alta, lleva dos frases en dos renglones, enteras.
    const sentences = ['Van por O’Higgins.', 'Dejan Chacabuco en Caupolicán y la retoman en Tucapel.'];
    const { ctx, texts } = fakeCtx();
    paintShareCard(ctx, { ...DETOUR, title: 'No pasan por Chacabuco', body: sentences }, 'historia');
    const body = texts.filter((t) => t.size === 42).map((t) => t.text);
    expect(body).toHaveLength(2);
    expect(body.join(' ')).toBe(sentences.join(' '));
  });

  it('el título va siempre entero: si no queda lugar, se quitan las frases y el mapa queda bajo su mínimo', () => {
    const { ctx, texts } = fakeCtx();
    const title = `${'palabra '.repeat(9)}fin`;
    const layout = paintShareCard(ctx, { ...DETOUR, title, body: ['Una frase.', 'Otra frase.'] }, 'feed');
    const lines = texts.filter((t) => t.size === 64).map((t) => t.text);
    expect(lines.join(' ')).toBe(title);
    expect(lines.some((l) => l.endsWith('…'))).toBe(false);
    expect(texts.filter((t) => t.size === 42)).toEqual([]);
    expect(layout.streetMap!.h).toBeLessThan(DETOUR_MAP_MIN_H.feed);
    expect(layout.streetMap!.h).toBeGreaterThan(200);
  });

  it('«Desvío · fecha» va a la derecha de las insignias; en la historia, si no caben todas en una fila, arriba de ellas mientras el mapa no baje de su mínimo', () => {
    const draw = (card: DetourShareCard, format: ShareFormat) => {
      const { ctx, texts } = fakeCtx();
      const layout = paintShareCard(ctx, card, format);
      return { kicker: texts.find((t) => t.text === `Desvío · ${card.date}`)!, badges: texts.filter((t) => t.size === 52), texts, map: layout.streetMap! };
    };
    expect(draw(DETOUR, 'feed').kicker.x).toBe(SHARE_WIDTH - 72);
    expect(draw(DETOUR, 'historia').kicker.x).toBe(SHARE_WIDTH - 72);
    const many = Array.from({ length: 27 }, (_, i) => ({ code: `L${String(i).padStart(2, '0')}`, color: '#6d28d9' }));
    // La publicación: en la misma fila, con las que no caben en «+N» antes de la fecha.
    const feed = draw({ ...DETOUR, lines: many }, 'feed');
    expect(feed.kicker.x).toBe(SHARE_WIDTH - 72);
    expect(new Set(feed.badges.map((t) => t.y)).size).toBe(1);
    const more = feed.badges.find((t) => t.text.startsWith('+'))!;
    expect(feed.badges.length - 1 + Number(more.text.slice(1))).toBe(27);
    // La historia con un título de un renglón: arriba, con dos filas de insignias.
    const short = draw({ ...DETOUR, title: 'No pasan por Chacabuco', lines: many }, 'historia');
    expect(short.kicker.x).toBe(72);
    expect(new Set(short.badges.map((t) => t.y)).size).toBe(2);
    expect(short.map.h).toBeGreaterThanOrEqual(DETOUR_MAP_MIN_H.historia);
    // Con dos renglones de título, dos filas bajarían el mapa: va una, al lado de la fecha, y el título entero.
    const long = draw({ ...DETOUR, lines: many }, 'historia');
    expect(long.kicker.x).toBe(SHARE_WIDTH - 72);
    expect(new Set(long.badges.map((t) => t.y)).size).toBe(1);
    expect(long.texts.filter((t) => t.size === 64).map((t) => t.text).join(' ')).toBe(DETOUR.title);
    expect(long.map.h).toBeGreaterThanOrEqual(DETOUR_MAP_MIN_H.historia);
  });

  it('la cámara encuadra todo el desvío y deja libre la leyenda, que va dentro del mapa', () => {
    for (const format of ['feed', 'historia'] as const) {
      const { ctx } = fakeCtx();
      const map = paintShareCard(ctx, DETOUR, format).streetMap!;
      expect(map.radius).toBe(24);
      const project = shareMapProjector(map.view);
      const sx = map.w / (map.view.width * map.view.pixelRatio);
      const sy = map.h / (map.view.height * map.view.pixelRatio);
      const [legend] = map.covered;
      expect(legend.x).toBeGreaterThanOrEqual(0);
      expect(legend.y + legend.h).toBeLessThanOrEqual(map.h);
      const d = DETOUR.drawing;
      for (const p of [...d.skipped.flat(), ...d.streets.flat(), ...d.stops, ...d.ends]) {
        const [x, y] = project(p);
        const at = [x * sx, y * sy];
        expect(at[0], format).toBeGreaterThan(0);
        expect(at[0], format).toBeLessThan(map.w);
        expect(at[1], format).toBeGreaterThan(0);
        expect(at[1], format).toBeLessThan(map.h);
        // Fuera de la leyenda: arriba de ella o a su lado.
        expect(at[1] < legend.y || at[0] > legend.x + legend.w, format).toBe(true);
      }
    }
  });

  it('con mapa base, el mapa usa su cámara', () => {
    const view: ShareMapView = { center: [-73.048, -36.829], zoom: 15, width: 288, height: 160, pixelRatio: 3.25 };
    const image = {} as CanvasImageSource;
    const { ctx } = fakeCtx();
    const layout = paintShareCard(ctx, { ...DETOUR, basemap: { view, base: image, labels: image } }, 'feed');
    expect(layout.streetMap!.view).toBe(view);
  });

  it('la leyenda nombra solo lo que el mapa dibuja', () => {
    const legend = (card: DetourShareCard) => {
      const { ctx, texts } = fakeCtx();
      paintShareCard(ctx, card, 'feed');
      return texts.map((t) => t.text).filter((t) => ['Recorrido', 'Sin micros', 'Menos micros', 'Por dónde van'].includes(t));
    };
    expect(legend(DETOUR)).toEqual(['Recorrido', 'Sin micros', 'Por dónde van']);
    expect(legend({ ...DETOUR, drawing: { ...DETOUR.drawing, route: [], streets: [] } })).toEqual(['Sin micros']);
    // Si algunas micros siguen pasando, el tramo no es «sin micros».
    expect(legend({ ...DETOUR, partial: true })).toEqual(['Recorrido', 'Menos micros', 'Por dónde van']);
  });

  it('los colores del desvío son los del mapa del visor en tema claro', () => {
    const light = MAP_THEME.light;
    expect(SHARE_DETOUR_COLORS).toEqual({ street: light.stale, skipped: light.muted, casing: light.casing, route: light.sample });
  });

  it('texto alternativo: qué es, las líneas, el título, la hora, las frases, qué dibuja el mapa y la fuente', () => {
    expect(shareCardAlt(DETOUR)).toBe(
      'Desvío que ve el GPS, 12 dic 2026. Líneas 63B y 90J. No pasan por 3 paraderos de Chacabuco. Desde las 07:06. ' +
        'Van por O’Higgins. Dejan el recorrido después de Chacabuco esq. Caupolicán y lo retoman en Chacabuco esq. Tucapel. ' +
        'Mapa de calles con el recorrido de siempre en gris oscuro, el tramo sin micros en gris discontinuo con sus paraderos y por dónde van en ámbar. ' +
        `Fuente: GPS de las micros; ${SHARE_BASEMAP_CREDIT}. conce.patagua.dev, visor ciudadano.`,
    );
    const bare = shareCardAlt({ ...DETOUR, lines: [DETOUR.lines[0]], body: undefined, drawing: { ...DETOUR.drawing, route: [], streets: [] } });
    expect(bare).toContain('Línea 63B.');
    expect(bare).toContain('Mapa de calles con el tramo sin micros en gris discontinuo con sus paraderos.');
    expect(shareCardAlt({ ...DETOUR, partial: true })).toContain('el tramo con menos micros en gris discontinuo con sus paraderos');
  });

  it('nombre de archivo', () => {
    expect(shareCardFileName(DETOUR, 'historia')).toBe('conce-desvio-no-pasan-por-3-paraderos-de-chacabuco-historia.png');
  });
});

/** Un taco de ejemplo: Paicaví hacia el centro, de Paredes a General Cruz (paraderos reales del visor). */
const PAICAVI_STOPS: Array<readonly [number, number]> = [
  [-36.8090554, -73.0513408],
  [-36.8111519, -73.0499665],
  [-36.8132949, -73.0485877],
  [-36.8155561, -73.0471256],
];
const TACO: TacoShareCard = {
  kind: 'taco',
  date: '12 dic 2026',
  lines: [
    { code: '10A', color: '#1d4ed8' },
    { code: '11E', color: '#b45309' },
    { code: '62H', color: '#be123c' },
  ],
  title: 'Avenida Paicaví, de Paredes a General Cruz',
  kmh: 6.8,
  typicalKmh: 18.6,
  since: 'desde las 07:42',
  body: ['Recorrer sus 815 m toma 7 min en vez de 3.', 'Lo muestran 5 de las 6 micros que pasaron.'],
  drawing: { trecho: PAICAVI_STOPS, stops: PAICAVI_STOPS },
  link: 'conce.patagua.dev',
  source: 'GPS de las micros',
};

/** El del taco pide menos: es un solo trecho y lo cuentan sus cifras. */
const TACO_MAP_MIN_H: Record<ShareFormat, number> = { feed: 400, historia: 480 };

describe('pieza de un taco', () => {
  it.each(['feed', 'historia'] as const)(
    '%s: marca, «Visor ciudadano», la dirección del visor, la fuente con el mapa base, nada bajo 34 px y todo dentro del margen',
    (format) => {
      const { ctx, texts } = fakeCtx();
      const layout = paintShareCard(ctx, TACO, format);
      const { height, top, bottom } = SHARE_FORMATS[format];
      const drawn = texts.map((t) => t.text);
      expect(drawn).toContain(SHARE_TAGLINE);
      expect(drawn).toContain('Taco · 12 dic 2026');
      expect(drawn).toContain('conce.patagua.dev');
      expect(drawn.join(' ')).toContain(`Fuente: GPS de las micros; ${SHARE_BASEMAP_CREDIT}.`);
      for (const t of texts) {
        expect(t.size, t.text).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
        expect(t.y, t.text).toBeGreaterThanOrEqual(top);
        expect(t.y, t.text).toBeLessThanOrEqual(height - bottom);
        expect(t.x, t.text).toBeLessThanOrEqual(SHARE_WIDTH);
      }
      const map = layout.streetMap!;
      expect(map.x).toBe(72);
      expect(map.x + map.w).toBe(SHARE_WIDTH - 72);
      expect(map.h).toBeGreaterThanOrEqual(TACO_MAP_MIN_H[format]);
      const link = texts.find((t) => t.text === 'conce.patagua.dev')!;
      expect(map.y + map.h).toBeLessThan(link.y);
      // El título entero, las cifras y sus rótulos van arriba del mapa.
      expect(texts.filter((t) => t.size === 64).map((t) => t.text).join(' ')).toBe(TACO.title);
      for (const t of texts.filter((t) => [64, 112, 44, 42].includes(t.size) || ['desde las 07:42', 'lo común a esta hora'].includes(t.text))) {
        expect(t.y + Math.min(t.size, 42), t.text).toBeLessThanOrEqual(map.y);
      }
    },
  );

  it('la velocidad de ahora y la común a esta hora, en km/h enteros, cada una con su rótulo', () => {
    const { ctx, texts } = fakeCtx();
    paintShareCard(ctx, TACO, 'feed');
    const numbers = texts.filter((t) => t.size === 112);
    expect(numbers.map((t) => t.text)).toEqual(['7', '19']);
    expect(texts.filter((t) => t.size === 44).map((t) => t.text)).toEqual(['km/h', 'km/h']);
    // Ahora a la izquierda, con desde cuándo debajo; lo común a la derecha.
    expect(numbers[0].x).toBe(72);
    expect(numbers[1].x).toBeGreaterThan(SHARE_WIDTH / 2);
    const since = texts.find((t) => t.text === 'desde las 07:42')!;
    const usual = texts.find((t) => t.text === 'lo común a esta hora')!;
    expect(since.x).toBe(numbers[0].x);
    expect(usual.x).toBe(numbers[1].x);
    expect(since.y).toBeGreaterThan(numbers[0].y);
    // Menos de un km/h se dice 1, como en el visor.
    const slow = fakeCtx();
    paintShareCard(slow.ctx, { ...TACO, kmh: 0.3 }, 'feed');
    expect(slow.texts.find((t) => t.size === 112)!.text).toBe('1');
  });

  it('las frases van enteras o no van, y el título nunca se corta', () => {
    for (const format of ['feed', 'historia'] as const) {
      const { ctx, texts } = fakeCtx();
      paintShareCard(ctx, { ...TACO, title: 'Avenida Paicaví' }, format);
      const body = texts.filter((t) => t.size === 42).map((t) => t.text).join(' ');
      expect([...TACO.body!.keys()].some((k) => body === TACO.body!.slice(0, k + 1).join(' ')) || body === '', format).toBe(true);
      expect(texts.some((t) => t.text.endsWith('…')), format).toBe(false);
    }
    // Con un título de un renglón, la historia lleva la primera frase si es corta, y no la que no cabe.
    const { ctx, texts } = fakeCtx();
    paintShareCard(ctx, { ...TACO, title: 'Avenida Paicaví', body: ['De Paredes a Gral. Cruz.', `${'palabra '.repeat(40)}fin.`] }, 'historia');
    expect(texts.filter((t) => t.size === 42).map((t) => t.text)).toEqual(['De Paredes a Gral. Cruz.']);
  });

  it('la cámara encuadra el trecho y sus paraderos fuera de la leyenda', () => {
    for (const format of ['feed', 'historia'] as const) {
      const { ctx } = fakeCtx();
      const map = paintShareCard(ctx, TACO, format).streetMap!;
      const project = shareMapProjector(map.view);
      const sx = map.w / (map.view.width * map.view.pixelRatio);
      const sy = map.h / (map.view.height * map.view.pixelRatio);
      const [legend] = map.covered;
      for (const p of [...TACO.drawing.trecho, ...TACO.drawing.stops]) {
        const [x, y] = project(p);
        expect(x * sx, format).toBeGreaterThan(0);
        expect(x * sx, format).toBeLessThan(map.w);
        expect(y * sy, format).toBeGreaterThan(0);
        expect(y * sy, format).toBeLessThan(map.h);
        expect(y * sy < legend.y || x * sx > legend.x + legend.w, format).toBe(true);
      }
    }
  });

  it('la leyenda: el taco y, si se dibujan, sus paraderos', () => {
    const legend = (card: TacoShareCard) => {
      const { ctx, texts } = fakeCtx();
      paintShareCard(ctx, card, 'feed');
      return texts.map((t) => t.text).filter((t) => ['Taco fuera de lo común', 'Paraderos'].includes(t));
    };
    expect(legend(TACO)).toEqual(['Taco fuera de lo común', 'Paraderos']);
    expect(legend({ ...TACO, drawing: { ...TACO.drawing, stops: [] } })).toEqual(['Taco fuera de lo común']);
  });

  it('el color del taco es el del mapa del visor en tema claro: el paso más oscuro de la escala de severidad', () => {
    expect(SHARE_TACO_COLORS).toEqual({ taco: SEVERITY_COLOR.light[4], casing: MAP_THEME.light.casing });
  });

  it('texto alternativo: qué es, las líneas, dónde, las cifras, las frases, qué dibuja el mapa y la fuente', () => {
    expect(shareCardAlt(TACO)).toBe(
      'Taco fuera de lo común, 12 dic 2026. Líneas 10A, 11E y 62H. Avenida Paicaví, de Paredes a General Cruz. ' +
        'Las micros van a 7 km/h desde las 07:42; lo común a esta hora, 19 km/h. ' +
        'Recorrer sus 815 m toma 7 min en vez de 3. Lo muestran 5 de las 6 micros que pasaron. ' +
        'Mapa de calles con el trecho en rojo oscuro, con flechas en el sentido en que van, y sus paraderos. ' +
        `Fuente: GPS de las micros; ${SHARE_BASEMAP_CREDIT}. conce.patagua.dev, visor ciudadano.`,
    );
  });

  it('nombre de archivo', () => {
    expect(shareCardFileName(TACO, 'feed')).toBe('conce-taco-avenida-paicavi-de-paredes-a-general-cruz-feed.png');
  });
});
