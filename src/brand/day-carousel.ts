// El carrusel de un rato de un día para redes (manual:
// /wiki/sistema-grafico-piezas, «Carrusel de un rato del día»): cuatro
// láminas de publicación 4:5 (1080 × 1350) que cuentan el rato junto al mismo
// rato de otro día:
//   1. Portada: el título, lo más que hubo en la calle y el mapa a esa hora.
//   2. Mapas: los dos días a la hora en que más se apartan, con el mismo encuadre.
//   3. Calle: las micros en la calle de todo el rato, una línea por día.
//   4. Velocidad: la de cada hora, una barra por día.
// Todas con la marca arriba, la fuente abajo, el mismo texto mínimo que las
// piezas (34 px) y sin cortar ningún texto; el antetítulo, el título y el pie
// quedan en el mismo lugar en las cuatro, así no saltan al pasar de una a otra.
//
// El día de la pieza va en el verde del GPS y el otro en un gris que se
// distingue de ese verde también con daltonismo (DAY_CAROUSEL_COLORS); los
// textos van en tinta, nunca en el color de un día, y cada lámina con dos días
// lleva su leyenda. Las micros, como en el video: puntos con borde blanco
// (paintDayDots de day-video.ts).
//
// Qué dice cada lámina lo arma src/lib/day-compare.ts y lo dibuja
// scripts/rrss/carrusel.ts con @napi-rs/canvas, con el mapa base de cada
// recuadro (paintDayCarouselSlide devuelve dónde van). Aquí no hay nada de Node.

import { DAY_VIDEO_COLORS, DAY_VIDEO_DOT, paintDayDots, paintMapLabels, type DayVideoDot, type DayVideoLabel } from './day-video.ts';
import { BRAND_COLORS } from './isotipo.ts';
import {
  paintShareFooter,
  paintShareHeader,
  SHARE_BASEMAP_CREDIT,
  SHARE_FORMATS,
  SHARE_MAP_COLORS,
  SHARE_MIN_TEXT,
  SHARE_SANS,
  SHARE_SOURCE_LH,
  SHARE_WIDTH,
  shareFooterHeight,
  wrapWhole,
} from './share-card.ts';

export const DAY_CAROUSEL_WIDTH = SHARE_WIDTH;
export const DAY_CAROUSEL_HEIGHT = SHARE_FORMATS.feed.height;
const W = DAY_CAROUSEL_WIDTH;
const H = DAY_CAROUSEL_HEIGHT;
const PAD = 72;
const TEXT_W = W - PAD * 2;
const SAFE_TOP = SHARE_FORMATS.feed.top;
const SAFE_BOTTOM = H - SHARE_FORMATS.feed.bottom;
const INK = BRAND_COLORS.tinta;
const MUTED = BRAND_COLORS.dominio;
const PAPER = BRAND_COLORS.papel;

/**
 * El día de la pieza en el verde del GPS; el otro en un zinc entre el 400 y el
 * 500, que junto a ese verde pasa la revisión de daltonismo (diferencia de 12
 * con protanopía y de 18 con visión normal) y tiene 3:1 sobre el papel. Lo que
 * ya pasó de una curva, lleno con el verde muy claro; la grilla, en el gris de
 * las rayas de las piezas.
 */
export const DAY_CAROUSEL_COLORS = {
  day: DAY_VIDEO_COLORS.live,
  other: '#8e8e96',
  dayWash: 'rgba(4,120,87,0.10)',
  grid: '#e4e4e7',
  /** La red de fondo del mapa del otro día: su gris muy claro, como la del día de la pieza en su verde. */
  otherNetwork: 'rgba(142,142,150,0.2)',
} as const;
const C = DAY_CAROUSEL_COLORS;

/**
 * Diámetro del punto de cada micro, en px: en la portada, el del video con la
 * ciudad entera; en los dos mapas, de la mitad del ancho, más chico (con el
 * de la portada, el centro de un día hábil era una mancha).
 */
export const DAY_CAROUSEL_DOT = { cover: DAY_VIDEO_DOT.side, pair: 7 } as const;

const KICKER_SIZE = 36;
const TITLE_SIZE = 64;
const TITLE_LH = 74;
const TITLE_LINES = 2;
const BIG_SIZE = 112;
const CAPTION_SIZE = 40;
const PHRASE_SIZE = 42;
const PHRASE_LH = 54;
const PHRASE_LINES = 2;
const LEGEND_SIZE = 36;
const MAP_RADIUS = 24;
const MAP_GAP = 24;
const MAP_NUMBER_SIZE = 76;
/** Lo que va bajo cada mapa de la lámina de los mapas: el día y cuántas micros. */
const MAP_FOOT = 20 + KICKER_SIZE + 12 + MAP_NUMBER_SIZE;
/** Las marcas de las gráficas, en px del lienzo (en un teléfono se ve a un tercio): línea, punto final con su anillo, grilla y barras. */
const LINE_W = 6;
const END_DOT_R = 12;
const RING_W = 6;
const GRID_W = 2;
const BAR_W = 40;
const BAR_GAP = 6;
const BAR_RADIUS = 12;

type Ctx = CanvasRenderingContext2D;
type Rect = { x: number; y: number; w: number; h: number };

function setFont(ctx: Ctx, size: number, weight: number): void {
  ctx.font = `${weight} ${size}px ${SHARE_SANS}`;
}

/** Una cifra como se escriben en Chile: «1.042». */
const count = (n: number) => Math.round(n).toLocaleString('es-CL');

/** Un mapa de una lámina: las micros y los nombres en px de su recuadro y, si va, el mapa base de ese tamaño con la red. */
export interface DayCarouselMap {
  base?: CanvasImageSource | null;
  dots: ReadonlyArray<DayVideoDot>;
  /** Diámetro del punto de cada micro, en px (DAY_CAROUSEL_DOT si no se dice). */
  dotSide?: number;
  labels?: ReadonlyArray<DayVideoLabel>;
}

interface SlideText {
  /** El renglón sobre el título, en gris: el día y las horas, o qué se mide. */
  kicker: string;
  title: string;
  /** De dónde salen las micros; el del mapa base lo suma la lámina cuando lo lleva. */
  source: string;
  link?: string;
}

export interface DayCarouselCover extends SlideText {
  kind: 'portada';
  /** Lo más que hubo en la calle y lo que dice esa cifra («micros en la calle a las 12:55»). */
  micros: number;
  caption: string;
  map?: DayCarouselMap;
}

export interface DayCarouselMapDay {
  label: string;
  micros: number;
  map?: DayCarouselMap;
}

export interface DayCarouselMaps extends SlideText {
  kind: 'mapas';
  /** El día de la pieza y el otro, a la misma hora y con el mismo encuadre. */
  days: readonly [DayCarouselMapDay, DayCarouselMapDay];
}

export interface DayCarouselStreet extends SlideText {
  kind: 'calle';
  legend: readonly [string, string];
  series: ReadonlyArray<{ t: number; a: number; b: number }>;
  /** Las horas que se rotulan bajo la gráfica. */
  ticks: ReadonlyArray<{ t: number; label: string }>;
  phrase: string;
}

export interface DayCarouselSpeed extends SlideText {
  kind: 'velocidad';
  legend: readonly [string, string];
  hours: ReadonlyArray<{ label: string; a: number | null; b: number | null }>;
  /** La hora que dice la frase: sus dos barras llevan su cifra. */
  marked?: number;
  phrase: string;
}

export type DayCarouselSlide = DayCarouselCover | DayCarouselMaps | DayCarouselStreet | DayCarouselSpeed;

export interface DayCarouselLayout {
  /** Dónde quedaron los mapas, en px del lienzo: uno en la portada, dos en la de los mapas, ninguno en las gráficas. */
  maps: Rect[];
}

/** Hasta dónde llegan las gráficas: lo que queda sobre el pie con su enlace (el mismo en las cuatro láminas). */
const contentBottom = (link: boolean) => SAFE_BOTTOM - shareFooterHeight(link) - 36;

function roundRect(ctx: Ctx, r: Rect, radius: number): void {
  ctx.beginPath();
  ctx.moveTo(r.x + radius, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, radius);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, radius);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, radius);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, radius);
  ctx.closePath();
}

/** Un mapa en su recuadro: el mapa base (o la tierra lisa), las micros en `color` (de diámetro `side`, si el mapa no dice otro) y los nombres encima, con esquinas redondas. */
function paintMap(ctx: Ctx, rect: Rect, map: DayCarouselMap | undefined, color: string, side: number): void {
  ctx.save();
  roundRect(ctx, rect, MAP_RADIUS);
  ctx.clip();
  if (map?.base) ctx.drawImage(map.base, rect.x, rect.y, rect.w, rect.h);
  else {
    ctx.fillStyle = SHARE_MAP_COLORS.land;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  if (map) {
    ctx.translate(rect.x, rect.y);
    paintDayDots(ctx, map.dots, map.dotSide ?? side, color);
    paintMapLabels(ctx, map.labels ?? []);
  }
  ctx.restore();
}

/**
 * Las marcas de la escala, desde 0 hasta la primera que llega a `max`: de a
 * 1, 2, 2,5 o 5 por potencia de 10, enteras (micros y km/h se leen enteros)
 * y con 5 tramos a lo más.
 */
export function niceTicks(max: number): number[] {
  const top = Math.max(max, 1);
  const power = 10 ** Math.max(0, Math.floor(Math.log10(top)) - 1);
  // Con 25 × power siempre alcanza: top es menor que 100 × power.
  const step = [1, 2, 2.5, 5, 10, 20, 25].map((k) => k * power).find((s) => Number.isInteger(s) && Math.ceil(top / s) <= 5)!;
  const ticks: number[] = [];
  for (let v = 0; v < top + step; v += step) ticks.push(v);
  return ticks;
}

/** La leyenda de los dos días en un renglón: una marca de su color (raya o cuadrado) y el nombre en tinta. Devuelve dónde termina. */
function paintLegend(ctx: Ctx, legend: readonly [string, string], y: number, mark: 'line' | 'square'): number {
  setFont(ctx, LEGEND_SIZE, 500);
  let x = PAD;
  legend.forEach((label, i) => {
    ctx.fillStyle = i === 0 ? C.day : C.other;
    if (mark === 'line') ctx.fillRect(x, y + LEGEND_SIZE / 2 - LINE_W / 2, 40, LINE_W);
    else ctx.fillRect(x + 4, y + LEGEND_SIZE / 2 - 14, 28, 28);
    x += 40 + 14;
    ctx.fillStyle = INK;
    ctx.fillText(label, x, y);
    x += ctx.measureText(label).width + 40;
  });
  if (x - 40 > W - PAD) throw new Error(`La leyenda no cabe en un renglón: «${legend.join('», «')}».`);
  return y + LEGEND_SIZE;
}

/** La escala a la izquierda: cada marca con su raya de grilla a todo el ancho de la gráfica. */
function paintGrid(ctx: Ctx, ticks: number[], plot: Rect, y: (v: number) => number, labelRight: number): void {
  setFont(ctx, SHARE_MIN_TEXT, 400);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const v of ticks) {
    ctx.fillStyle = C.grid;
    ctx.fillRect(plot.x, y(v) - GRID_W / 2, plot.w, GRID_W);
    ctx.fillStyle = MUTED;
    ctx.fillText(count(v), labelRight, y(v));
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}

/** Un punto final con su anillo de papel. */
function endDot(ctx: Ctx, x: number, y: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, END_DOT_R + RING_W, 0, Math.PI * 2);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, END_DOT_R, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * Las micros en la calle de los dos días: el otro en su gris, debajo; el de
 * la pieza encima, con lo de debajo lleno en su verde muy claro; cada línea
 * termina en un punto con su última cifra, salvo que las dos cifras se toquen
 * (entonces las dice la leyenda y el texto alternativo).
 */
function paintStreetChart(ctx: Ctx, slide: DayCarouselStreet, box: Rect): void {
  const { series } = slide;
  if (series.length < 2) throw new Error('La gráfica de la calle necesita al menos dos momentos.');
  const ticks = niceTicks(Math.max(...series.map((p) => Math.max(p.a, p.b))));
  setFont(ctx, SHARE_MIN_TEXT, 400);
  const labelW = Math.max(...ticks.map((v) => ctx.measureText(count(v)).width));
  const last = series[series.length - 1];
  setFont(ctx, SHARE_MIN_TEXT, 600);
  const endW = Math.max(ctx.measureText(count(last.a)).width, ctx.measureText(count(last.b)).width) + END_DOT_R + RING_W + 14;
  const plot = { x: box.x + labelW + 18, y: box.y + SHARE_MIN_TEXT / 2, w: 0, h: 0 };
  plot.w = box.x + box.w - endW - plot.x;
  plot.h = box.y + box.h - (SHARE_MIN_TEXT + 16) - plot.y;
  const t0 = series[0].t;
  const t1 = last.t;
  const top = ticks[ticks.length - 1];
  const x = (t: number) => plot.x + ((t - t0) / (t1 - t0)) * plot.w;
  const y = (v: number) => plot.y + plot.h - (v / top) * plot.h;
  paintGrid(ctx, ticks, plot, y, box.x + labelW);
  // Las horas, bajo la gráfica, sin salirse ni tocarse.
  setFont(ctx, SHARE_MIN_TEXT, 400);
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'center';
  let lastRight = -Infinity;
  for (const tick of slide.ticks) {
    const cx = x(tick.t);
    const w = ctx.measureText(tick.label).width;
    if (cx - w / 2 < box.x || cx + w / 2 > box.x + box.w || cx - w / 2 < lastRight + 24) continue;
    ctx.fillText(tick.label, cx, plot.y + plot.h + 16);
    lastRight = cx + w / 2;
  }
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const line = (key: 'a' | 'b') => {
    ctx.beginPath();
    series.forEach((p, i) => (i === 0 ? ctx.moveTo(x(p.t), y(p[key])) : ctx.lineTo(x(p.t), y(p[key]))));
  };
  line('b');
  ctx.strokeStyle = C.other;
  ctx.lineWidth = LINE_W;
  ctx.stroke();
  line('a');
  ctx.lineTo(x(t1), y(0));
  ctx.lineTo(x(t0), y(0));
  ctx.closePath();
  ctx.fillStyle = C.dayWash;
  ctx.fill();
  line('a');
  ctx.strokeStyle = C.day;
  ctx.lineWidth = LINE_W;
  ctx.stroke();
  const ends = [
    { v: last.a, color: C.day },
    { v: last.b, color: C.other },
  ];
  for (const end of ends) endDot(ctx, x(t1), y(end.v), end.color);
  if (Math.abs(y(last.a) - y(last.b)) >= SHARE_MIN_TEXT + 8) {
    setFont(ctx, SHARE_MIN_TEXT, 600);
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    for (const end of ends) ctx.fillText(count(end.v), x(t1) + END_DOT_R + RING_W + 10, y(end.v));
    ctx.textBaseline = 'top';
  }
}

/** Una barra que crece desde la base, con la punta redonda. */
function bar(ctx: Ctx, x: number, base: number, top: number, color: string): void {
  const r = Math.min(BAR_RADIUS, (base - top) / 2, BAR_W / 2);
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.lineTo(x, top + r);
  ctx.arcTo(x, top, x + r, top, r);
  ctx.lineTo(x + BAR_W - r, top);
  ctx.arcTo(x + BAR_W, top, x + BAR_W, top + r, r);
  ctx.lineTo(x + BAR_W, base);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * La velocidad de cada hora: dos barras por hora desde 0 km/h (la del día de
 * la pieza primero), la unidad sobre la escala y la cifra solo en las dos
 * barras de la hora que dice la frase.
 */
function paintSpeedChart(ctx: Ctx, slide: DayCarouselSpeed, box: Rect): void {
  const { hours } = slide;
  if (hours.length === 0) throw new Error('La gráfica de la velocidad necesita al menos una hora.');
  const values = hours.flatMap((h) => [h.a, h.b]).filter((v): v is number => v != null);
  const ticks = niceTicks(Math.max(...values, 1));
  setFont(ctx, SHARE_MIN_TEXT, 400);
  const labelW = Math.max(...ticks.map((v) => ctx.measureText(count(v)).width), ctx.measureText('km/h').width);
  ctx.fillStyle = MUTED;
  ctx.fillText('km/h', box.x, box.y);
  const plotTop = box.y + SHARE_MIN_TEXT + 16 + SHARE_MIN_TEXT / 2;
  const plot = { x: box.x + labelW + 18, y: plotTop, w: 0, h: 0 };
  plot.w = box.x + box.w - plot.x;
  plot.h = box.y + box.h - (SHARE_MIN_TEXT + 16) - plotTop;
  const top = ticks[ticks.length - 1];
  const y = (v: number) => plot.y + plot.h - (v / top) * plot.h;
  paintGrid(ctx, ticks, plot, y, box.x + labelW);
  const group = plot.w / hours.length;
  const pair = BAR_W * 2 + BAR_GAP;
  setFont(ctx, SHARE_MIN_TEXT, 400);
  const every = hours.some((h) => ctx.measureText(h.label).width > group - 12) ? 2 : 1;
  hours.forEach((h, i) => {
    const cx = plot.x + group * (i + 0.5);
    const left = cx - pair / 2;
    if (h.a != null) bar(ctx, left, y(0), y(h.a), C.day);
    if (h.b != null) bar(ctx, left + BAR_W + BAR_GAP, y(0), y(h.b), C.other);
    setFont(ctx, SHARE_MIN_TEXT, 400);
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'center';
    if (i % every === 0) ctx.fillText(h.label, cx, plot.y + plot.h + 16);
    if (i === slide.marked) {
      setFont(ctx, SHARE_MIN_TEXT, 600);
      ctx.fillStyle = INK;
      ctx.textBaseline = 'bottom';
      if (h.a != null) ctx.fillText(count(h.a), left + BAR_W / 2, y(h.a) - 8);
      if (h.b != null) ctx.fillText(count(h.b), left + BAR_W * 1.5 + BAR_GAP, y(h.b) - 8);
      ctx.textBaseline = 'top';
    }
    ctx.textAlign = 'left';
  });
}

/** La frase de una gráfica, al pie de lo que queda sobre el pie. Devuelve dónde empieza. */
function paintPhrase(ctx: Ctx, lines: string[], bottom: number): number {
  setFont(ctx, PHRASE_SIZE, 600);
  ctx.fillStyle = INK;
  const top = bottom - lines.length * PHRASE_LH;
  lines.forEach((line, i) => ctx.fillText(line, PAD, top + i * PHRASE_LH));
  return top;
}

/**
 * Dibuja una lámina del carrusel en un lienzo de DAY_CAROUSEL_WIDTH ×
 * DAY_CAROUSEL_HEIGHT y devuelve dónde quedaron sus mapas (para pedir el mapa
 * base de ese tamaño y volver a dibujarla con él). Sin fuente no hay lámina;
 * el antetítulo va en un renglón, el título en dos a lo más, la frase en dos
 * y la fuente en dos, todos enteros.
 */
export function paintDayCarouselSlide(ctx: Ctx, slide: DayCarouselSlide): DayCarouselLayout {
  const measure = (s: string) => ctx.measureText(s).width;
  if (!slide.source.trim()) throw new Error('Una lámina para compartir siempre lleva su fuente.');
  const withBase = slide.kind === 'portada' ? !!slide.map?.base : slide.kind === 'mapas' ? slide.days.some((d) => !!d.map?.base) : false;
  const plain = slide.source.trim().replace(/\.$/, '');
  const source = withBase ? `${plain}; ${SHARE_BASEMAP_CREDIT}` : plain;
  setFont(ctx, SHARE_MIN_TEXT, 400);
  const sourceLines = wrapWhole(measure, `Fuente: ${source}.`, TEXT_W, 2);
  if (!sourceLines) throw new Error(`La fuente no cabe entera en el pie: «${source}».`);
  setFont(ctx, KICKER_SIZE, 600);
  if (measure(slide.kicker) > TEXT_W) throw new Error(`El antetítulo no cabe en un renglón: «${slide.kicker}».`);
  setFont(ctx, TITLE_SIZE, 700);
  const title = wrapWhole(measure, slide.title, TEXT_W, TITLE_LINES);
  if (!title) throw new Error(`El título no cabe entero en ${TITLE_LINES} renglones: «${slide.title}».`);
  let phrase: string[] | null = null;
  if (slide.kind === 'calle' || slide.kind === 'velocidad') {
    setFont(ctx, PHRASE_SIZE, 600);
    phrase = wrapWhole(measure, slide.phrase, TEXT_W, PHRASE_LINES);
    if (!phrase) throw new Error(`La frase no cabe entera en ${PHRASE_LINES} renglones: «${slide.phrase}».`);
  }

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  let y = paintShareHeader(ctx, SAFE_TOP) + 40;
  setFont(ctx, KICKER_SIZE, 600);
  ctx.fillStyle = MUTED;
  ctx.fillText(slide.kicker, PAD, y);
  y += KICKER_SIZE + 20;
  setFont(ctx, TITLE_SIZE, 700);
  ctx.fillStyle = INK;
  title.forEach((line, i) => ctx.fillText(line, PAD, y + i * TITLE_LH));
  y += title.length * TITLE_LH + 28;
  const bottom = contentBottom(slide.link != null);
  const layout: DayCarouselLayout = { maps: [] };

  if (slide.kind === 'portada') {
    // La cifra grande en el verde del GPS, como en el video, y lo que dice al lado (o debajo, si no cabe).
    setFont(ctx, BIG_SIZE, 700);
    const number = count(slide.micros);
    const numberW = measure(number);
    setFont(ctx, CAPTION_SIZE, 600);
    const captionW = measure(slide.caption);
    if (captionW > TEXT_W) throw new Error(`Lo que dice la cifra no cabe en un renglón: «${slide.caption}».`);
    const inline = numberW + 24 + captionW <= TEXT_W;
    const baseline = y + Math.round(BIG_SIZE * 0.74);
    ctx.textBaseline = 'alphabetic';
    setFont(ctx, BIG_SIZE, 700);
    ctx.fillStyle = C.day;
    ctx.fillText(number, PAD, baseline);
    setFont(ctx, CAPTION_SIZE, 600);
    ctx.fillStyle = INK;
    const captionBaseline = inline ? baseline : baseline + CAPTION_SIZE + 24;
    ctx.fillText(slide.caption, inline ? PAD + numberW + 24 : PAD, captionBaseline);
    ctx.textBaseline = 'top';
    const mapTop = captionBaseline + 40;
    const rect = { x: PAD, y: mapTop, w: TEXT_W, h: bottom - mapTop };
    paintMap(ctx, rect, slide.map, C.day, DAY_CAROUSEL_DOT.cover);
    layout.maps.push(rect);
  } else if (slide.kind === 'mapas') {
    const w = (TEXT_W - MAP_GAP) / 2;
    const h = bottom - MAP_FOOT - y;
    slide.days.forEach((day, i) => {
      const rect = { x: PAD + i * (w + MAP_GAP), y, w, h };
      const color = i === 0 ? C.day : C.other;
      paintMap(ctx, rect, day.map, color, DAY_CAROUSEL_DOT.pair);
      layout.maps.push(rect);
      // Bajo el mapa: la marca de su color con el día y, debajo, cuántas micros.
      const foot = rect.y + rect.h + 20;
      ctx.fillStyle = color;
      ctx.fillRect(rect.x + 4, foot + KICKER_SIZE / 2 - 14, 28, 28);
      setFont(ctx, KICKER_SIZE, 600);
      ctx.fillStyle = MUTED;
      if (measure(day.label) > w - 46) throw new Error(`El día no cabe bajo su mapa: «${day.label}».`);
      ctx.fillText(day.label, rect.x + 46, foot);
      const baseline = foot + KICKER_SIZE + 12 + Math.round(MAP_NUMBER_SIZE * 0.74);
      ctx.textBaseline = 'alphabetic';
      setFont(ctx, MAP_NUMBER_SIZE, 700);
      ctx.fillStyle = INK;
      const number = count(day.micros);
      ctx.fillText(number, rect.x, baseline);
      const numberW = measure(number);
      setFont(ctx, KICKER_SIZE, 500);
      ctx.fillStyle = MUTED;
      if (numberW + 14 + measure('micros') > w) throw new Error(`La cifra no cabe bajo su mapa: «${number} micros».`);
      ctx.fillText('micros', rect.x + numberW + 14, baseline);
      ctx.textBaseline = 'top';
    });
  } else {
    const legendEnd = paintLegend(ctx, slide.legend, y, slide.kind === 'calle' ? 'line' : 'square') + 32;
    const phraseTop = paintPhrase(ctx, phrase!, bottom);
    const box = { x: PAD, y: legendEnd, w: TEXT_W, h: phraseTop - 40 - legendEnd };
    if (slide.kind === 'calle') paintStreetChart(ctx, slide, box);
    else paintSpeedChart(ctx, slide, box);
  }

  // El pie en el mismo lugar en las cuatro: con la fuente en un renglón, queda libre el de abajo.
  paintShareFooter(ctx, SAFE_BOTTOM - (2 - sourceLines.length) * SHARE_SOURCE_LH, slide.link, source);
  ctx.restore();
  return layout;
}
