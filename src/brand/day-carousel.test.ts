import { beforeAll, describe, expect, it } from 'vitest';
import { minStepDistance } from '@/lib/color-vision';
import {
  DAY_CAROUSEL_COLORS,
  DAY_CAROUSEL_DOT,
  DAY_CAROUSEL_HEIGHT,
  DAY_CAROUSEL_WIDTH,
  niceTicks,
  paintDayCarouselSlide,
  type DayCarouselCover,
  type DayCarouselMaps,
  type DayCarouselSlide,
  type DayCarouselSpeed,
  type DayCarouselStreet,
} from './day-carousel';
import { BRAND_COLORS } from './isotipo';
import { SHARE_FORMATS, SHARE_MIN_TEXT, SHARE_TAGLINE } from './share-card';

beforeAll(() => {
  // El lienzo de verdad no existe en node: Path2D solo tiene que poder crearse.
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
});

interface DrawnText {
  text: string;
  size: number;
  x: number;
  y: number;
  color: unknown;
  align: unknown;
}

/** Contexto 2D de mentira: anota cada texto con su cuerpo, su color y su alineación, y mide a 0,55 em por letra. */
function fakeCtx(): { ctx: CanvasRenderingContext2D; texts: DrawnText[] } {
  const texts: DrawnText[] = [];
  const state: Record<string, unknown> = { font: '10px sans-serif', textAlign: 'left' };
  const size = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 0);
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'fillText') return (text: string, x: number, y: number) => texts.push({ text, size: size(), x, y, color: state.fillStyle, align: state.textAlign });
      if (prop === 'measureText') return (text: string) => ({ width: text.length * size() * 0.55 });
      if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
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

const C = DAY_CAROUSEL_COLORS;
const COMMON = { source: 'GPS de las micros', link: 'conce.patagua.dev' };
const BASE = {} as CanvasImageSource;
const LEGEND = ['Sábado 12 dic', 'Jueves 10 dic'] as const;

const COVER: DayCarouselCover = {
  kind: 'portada',
  ...COMMON,
  kicker: 'Sábado 12 dic 2026 · de 05:30 a 13:00',
  title: 'Un sábado por la mañana',
  micros: 678,
  caption: 'micros en la calle a las 12:55',
  map: { base: BASE, dots: [{ x: 100, y: 100 }], labels: [{ text: 'Penco', x: 300, y: 120, size: 36, spot: { side: 'center', gap: 0 } }] },
};
const MAPS: DayCarouselMaps = {
  kind: 'mapas',
  ...COMMON,
  kicker: 'Micros en la calle',
  title: 'A las 07:55',
  days: [
    { label: LEGEND[0], micros: 409, map: { base: BASE, dots: [{ x: 50, y: 50 }] } },
    { label: LEGEND[1], micros: 940, map: { base: BASE, dots: [{ x: 60, y: 60 }] } },
  ],
};
// Cada 5 minutos de 05:30 a 13:00: el sábado sube de a poco y el jueves llega a mil antes de las 09:00.
const SERIES = Array.from({ length: 91 }, (_, i) => ({ t: i * 300, a: Math.round(677 * Math.min(1, i / 90)), b: Math.round(995 * Math.min(1, i / 36)) }));
const HOUR_TICKS = Array.from({ length: 8 }, (_, i) => ({ t: 1800 + i * 3600, label: `${String(6 + i).padStart(2, '0')}:00` }));
const STREET: DayCarouselStreet = {
  kind: 'calle',
  ...COMMON,
  kicker: 'De 05:30 a 13:00, cada 5 minutos',
  title: 'Micros en la calle',
  legend: LEGEND,
  series: SERIES,
  ticks: HOUR_TICKS,
  phrase: 'En todo el rato anduvieron 919 micros distintas; el jueves 10 dic, 1.490.',
};
const SPEED: DayCarouselSpeed = {
  kind: 'velocidad',
  ...COMMON,
  kicker: 'Por su recorrido, con sus paradas',
  title: 'Velocidad de las micros',
  legend: LEGEND,
  hours: [
    { label: '06:00', a: 27.0, b: 26.4 },
    { label: '07:00', a: 26.4, b: 22.9 },
    { label: '08:00', a: 26.2, b: 23.3 },
    { label: '09:00', a: null, b: 23.7 },
  ],
  marked: 1,
  phrase: 'De 07:00 a 08:00 anduvieron a 26 km/h; el jueves 10 dic, a 23 km/h.',
};
const SLIDES: DayCarouselSlide[] = [COVER, MAPS, STREET, SPEED];

function paint(slide: DayCarouselSlide) {
  const { ctx, texts } = fakeCtx();
  const layout = paintDayCarouselSlide(ctx, slide);
  return { texts, layout, all: texts.map((t) => t.text).join(' ') };
}

describe('paintDayCarouselSlide', () => {
  it.each(SLIDES.map((s) => [s.kind, s] as const))('la de %s lleva la marca, el antetítulo, el título, el enlace y la fuente, sin texto bajo 34 px', (_, slide) => {
    const { texts, all } = paint(slide);
    expect(texts.every((t) => t.size >= SHARE_MIN_TEXT)).toBe(true);
    for (const text of [SHARE_TAGLINE, slide.kicker, slide.title, COMMON.link, `Fuente: ${COMMON.source}`]) expect(all).toContain(text);
    // Nada fuera de los márgenes seguros de la publicación.
    for (const t of texts) {
      expect(t.y).toBeGreaterThanOrEqual(SHARE_FORMATS.feed.top - 1);
      expect(t.y).toBeLessThanOrEqual(DAY_CAROUSEL_HEIGHT - SHARE_FORMATS.feed.bottom);
    }
  });

  it('cita el mapa base solo en las láminas que lo llevan', () => {
    expect(paint(COVER).all).toContain('OpenFreeMap');
    expect(paint(MAPS).all).toContain('OpenStreetMap.');
    expect(paint({ ...COVER, map: undefined }).all).not.toContain('OpenFreeMap');
    expect(paint(STREET).all).not.toContain('OpenFreeMap');
  });

  it('deja el pie en el mismo lugar en las cuatro, lleve la fuente uno o dos renglones', () => {
    const linkY = SLIDES.map((slide) => paint(slide).texts.find((t) => t.text === COMMON.link)!.y);
    expect(new Set(linkY).size).toBe(1);
  });

  it('dice dónde van los mapas: uno en la portada, dos del mismo tamaño lado a lado y ninguno en las gráficas', () => {
    const [cover] = paint(COVER).layout.maps;
    expect(cover.x).toBeGreaterThan(0);
    expect(cover.x + cover.w).toBeLessThan(DAY_CAROUSEL_WIDTH);
    expect(cover.h).toBeGreaterThan(cover.w / 2);
    const [left, right] = paint(MAPS).layout.maps;
    expect(left.w).toBe(right.w);
    expect(left.h).toBe(right.h);
    expect(right.x).toBeGreaterThan(left.x + left.w);
    expect(left.y).toBe(right.y);
    expect(paint(STREET).layout.maps).toEqual([]);
    expect(paint(SPEED).layout.maps).toEqual([]);
    expect(DAY_CAROUSEL_DOT.pair).toBeLessThan(DAY_CAROUSEL_DOT.cover);
  });

  it('pinta los textos en tinta, nunca en el color de un día, salvo la cifra grande de la portada', () => {
    const dayColors: string[] = [C.day, C.other];
    for (const slide of SLIDES) {
      const colored = paint(slide).texts.filter((t) => dayColors.includes(t.color as string));
      expect(colored.map((t) => t.text)).toEqual(slide.kind === 'portada' ? ['678'] : []);
    }
  });

  it('en la velocidad pone la cifra solo en las barras de la hora que dice la frase', () => {
    const { texts } = paint(SPEED);
    const values = texts.filter((t) => /^\d+$/.test(t.text) && t.align === 'center').map((t) => t.text);
    expect(values).toEqual(['26', '23']);
    // La escala, desde 0, con la unidad.
    const scale = texts.filter((t) => t.align === 'right' && t.text !== SHARE_TAGLINE).map((t) => t.text);
    expect(scale).toEqual(['0', '10', '20', '30']);
    expect(texts.some((t) => t.text === 'km/h')).toBe(true);
  });

  it('en la calle termina cada línea con su cifra si no se tocan, y las horas no se pisan', () => {
    const { texts } = paint(STREET);
    expect(texts.some((t) => t.text === '677')).toBe(true);
    expect(texts.some((t) => t.text === '995')).toBe(true);
    const close = paint({ ...STREET, series: SERIES.map((p) => ({ ...p, a: p.b - 5 })) }).texts;
    expect(close.some((t) => t.text === '990' || t.text === '995')).toBe(false);
    // Las horas cada media hora: van las que caben, sin tocarse.
    const halfHours = Array.from({ length: 16 }, (_, i) => ({ t: 1800 + i * 1800, label: `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}` }));
    const drawn = paint({ ...STREET, ticks: halfHours }).texts.filter((t) => /^\d\d:\d\d$/.test(t.text) && t.align === 'center');
    expect(drawn.length).toBeGreaterThan(3);
    for (let i = 1; i < drawn.length; i++) {
      const w = (t: DrawnText) => t.text.length * t.size * 0.55;
      expect(drawn[i].x - w(drawn[i]) / 2 - (drawn[i - 1].x + w(drawn[i - 1]) / 2)).toBeGreaterThanOrEqual(24);
    }
  });

  it('no dibuja sin fuente ni con un texto que no cabe entero', () => {
    const { ctx } = fakeCtx();
    expect(() => paintDayCarouselSlide(ctx, { ...COVER, source: ' ' })).toThrow(/fuente/);
    expect(() => paintDayCarouselSlide(ctx, { ...COVER, title: 'Un sábado por la mañana '.repeat(4) })).toThrow(/título/);
    expect(() => paintDayCarouselSlide(ctx, { ...COVER, kicker: COVER.kicker.repeat(2) })).toThrow(/antetítulo/);
    expect(() => paintDayCarouselSlide(ctx, { ...COVER, caption: COVER.caption.repeat(2) })).toThrow(/cifra/);
    expect(() => paintDayCarouselSlide(ctx, { ...STREET, phrase: STREET.phrase.repeat(2) })).toThrow(/frase/);
    expect(() => paintDayCarouselSlide(ctx, { ...SPEED, legend: [LEGEND[0].repeat(3), LEGEND[1].repeat(3)] })).toThrow(/leyenda/);
    expect(() => paintDayCarouselSlide(ctx, { ...MAPS, days: [{ label: LEGEND[0].repeat(2), micros: 1 }, MAPS.days[1]] })).toThrow(/bajo su mapa/);
  });
});

describe('niceTicks', () => {
  it('marca de 0 a la primera que llega a lo más alto, enteras y con 5 tramos a lo más', () => {
    expect(niceTicks(1006)).toEqual([0, 250, 500, 750, 1000, 1250]);
    expect(niceTicks(1000)).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(niceTicks(27)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(3)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(0)).toEqual([0, 1]);
    for (const max of [1, 7, 9, 13, 99, 101, 487, 2600, 12_000]) {
      const ticks = niceTicks(max);
      expect(ticks.length - 1).toBeLessThanOrEqual(5);
      expect(ticks.every(Number.isInteger)).toBe(true);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      expect(ticks[ticks.length - 2]).toBeLessThan(max);
    }
  });
});

describe('colores', () => {
  /** Contraste WCAG entre dos `#rrggbb`. */
  const contrast = (a: string, b: string) => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  it('los dos días se distinguen con visión normal y con daltonismo, y se ven sobre el papel', () => {
    expect(minStepDistance([C.day, C.other], 'normal')).toBeGreaterThanOrEqual(0.15);
    for (const vision of ['protan', 'deutan', 'tritan'] as const) expect(minStepDistance([C.day, C.other], vision), vision).toBeGreaterThanOrEqual(0.08);
    expect(contrast(C.day, BRAND_COLORS.papel)).toBeGreaterThanOrEqual(3);
    expect(contrast(C.other, BRAND_COLORS.papel)).toBeGreaterThanOrEqual(3);
  });
});
