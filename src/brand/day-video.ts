// El cuadro del video de un rato de un día para redes (manual:
// /wiki/sistema-grafico-piezas, «Video de un rato del día»): las micros que
// vio el GPS sobre el mapa base del visor, con el reloj, cuántas había en la
// calle, la curva del rato y una frase. Sale en 1080 × 1920 (historia o reel)
// con la marca arriba y la fuente abajo, dentro de los márgenes seguros de una
// historia (SHARE_FORMATS.historia), con el mismo texto mínimo que las piezas
// (34 px) y sin cortar ningún texto. Abajo, la frase, la curva y la fuente
// dejan libre el lado derecho, donde un reel pone sus botones.
//
// Cada micro va como en el mapa del visor a la ciudad entera: un cuadrado en
// el verde del GPS con borde blanco (vehicleDotStyle de
// src/components/map/map-paint.ts); un círculo del color de la línea sería
// una micro estimada, y aquí todas son del GPS. Detrás, su rastro por la
// calle.
//
// Dónde va cada micro lo dice src/lib/day-tracks.ts y las frases,
// src/lib/day-story.ts; lo dibuja scripts/rrss/video.ts, cuadro por cuadro,
// con @napi-rs/canvas y ffmpeg. Aquí no hay nada de Node.

import type { LatLng } from '../lib/day-tracks.ts';
import { BRAND_COLORS } from './isotipo.ts';
import {
  paintShareFooter,
  paintShareHeader,
  SHARE_BASEMAP_CREDIT,
  SHARE_SANS,
  SHARE_FORMATS,
  SHARE_MAP_COLORS,
  SHARE_MIN_TEXT,
  SHARE_WIDTH,
  shareFooterHeight,
  wrapWhole,
  type SharePlaceKind,
} from './share-card.ts';
import { fitShareMap, type ShareMapView } from './share-map.ts';

export const DAY_VIDEO_WIDTH = SHARE_WIDTH;
export const DAY_VIDEO_HEIGHT = SHARE_FORMATS.historia.height;
const W = DAY_VIDEO_WIDTH;
const H = DAY_VIDEO_HEIGHT;
const PAD = 72;
const SAFE_TOP = SHARE_FORMATS.historia.top;
const SAFE_BOTTOM = H - SHARE_FORMATS.historia.bottom;
/** Lo que se deja libre a la derecha en el panel de abajo: ahí un reel pone sus botones, en px. */
export const DAY_VIDEO_RAIL = 140;
/** Ancho de lo que va en el panel de abajo (frase, curva y fuente). */
const BOTTOM_TEXT_W = W - PAD - DAY_VIDEO_RAIL;
const INK = BRAND_COLORS.tinta;
const MUTED = BRAND_COLORS.dominio;
const PAPER = BRAND_COLORS.papel;
const SANS = SHARE_SANS;

/**
 * Colores del mapa del visor en tema claro (MAP_THEME.light de
 * src/lib/map-theme.ts y la micro con GPS de vehicleDotStyle; lo prueba
 * day-video.test.ts): la micro en el verde del punto en vivo, con borde
 * blanco, sobre la tierra del mapa base.
 */
export const DAY_VIDEO_COLORS = {
  live: '#047857',
  border: '#ffffff',
  land: '#efefef',
  /** La curva que falta (zinc 300). */
  pending: '#d4d4d8',
  /** Lo que ya pasó de la curva, lleno: el verde del GPS muy claro sobre el papel. */
  liveWash: 'rgba(4,120,87,0.12)',
  /** La red de fondo: el verde del GPS muy claro sobre la tierra. */
  network: 'rgba(4,120,87,0.16)',
} as const;
const C = DAY_VIDEO_COLORS;

const TITLE_SIZE = 52;
const BIG_SIZE = 108;
const PHRASE_SIZE = 40;
const PHRASE_LH = 52;
const PHRASE_LINES = 2;
/** Alto de la curva del rato, entre la frase y la fuente. */
const CHART_H = 64;
/**
 * Lado del cuadrado de una micro y grosor de su borde, en px del lienzo, con
 * la ciudad entera a la vista; más cerca crece, como en el mapa del visor,
 * hasta `maxSide`.
 */
export const DAY_VIDEO_DOT = { side: 9, maxSide: 14, border: 1.5 } as const;
/** Lo que se desvanece cada panel hacia el mapa, en px. */
const PANEL_FADE = 60;

type Ctx = CanvasRenderingContext2D;

function setFont(ctx: Ctx, size: number, weight: number): void {
  ctx.font = `${weight} ${size}px ${SANS}`;
}

/** Dónde va cada cosa del cuadro, en px del lienzo. */
export interface DayVideoLayout {
  /** Fin del panel de arriba (marca, título, reloj y cuenta). */
  topPanel: number;
  title: { y: number };
  big: { y: number; captionY: number };
  /** Comienzo del panel de abajo (frase, curva y fuente). */
  bottomPanel: number;
  phrase: { y: number; width: number };
  chart: { x: number; y: number; w: number; h: number };
  /** Lo que queda libre para el mapa entre los dos paneles (sin lo que se desvanece). */
  stage: { top: number; bottom: number };
}

/** Dónde va cada cosa; con `link`, el pie lleva el enlace sobre la fuente. */
export function dayVideoLayout(link = true): DayVideoLayout {
  const titleY = SAFE_TOP + 64 + 30;
  const bigY = titleY + TITLE_SIZE + 24;
  const captionY = bigY + BIG_SIZE + 6;
  const topPanel = captionY + SHARE_MIN_TEXT + 22;
  // Abajo, desde el pie hacia arriba: la curva y la frase.
  const footerTop = SAFE_BOTTOM - shareFooterHeight(link);
  const chartY = footerTop - 24 - CHART_H;
  const phraseY = chartY - 22 - PHRASE_LINES * PHRASE_LH;
  const bottomPanel = phraseY - 26;
  return {
    topPanel,
    title: { y: titleY },
    big: { y: bigY, captionY },
    bottomPanel,
    phrase: { y: phraseY, width: BOTTOM_TEXT_W },
    chart: { x: PAD, y: chartY, w: BOTTOM_TEXT_W, h: CHART_H },
    stage: { top: topPanel + PANEL_FADE, bottom: bottomPanel - PANEL_FADE },
  };
}

/** Una micro en el cuadro: dónde va y su rastro por la calle (en px). */
export interface DayVideoDot {
  x: number;
  y: number;
  trail?: ReadonlyArray<readonly [number, number]>;
}

export interface DayVideoLabel {
  text: string;
  /** Centro del nombre, en px del lienzo. */
  x: number;
  y: number;
  size: number;
  spot: MapLabelSpot;
  /** El punto del lugar, cuando el nombre va a su lado. */
  mark?: readonly [number, number];
  /** La raya del punto al nombre, cuando el nombre quedó lejos. */
  leader?: readonly [readonly [number, number], readonly [number, number]];
  /** Una bahía: en cursiva y en el color de los nombres del agua. */
  water?: true;
}

export interface DayVideoFrame {
  title: string;
  /** El día, «Sábado 12 dic 2026». */
  day: string;
  /** La hora, «07:15». */
  clock: string;
  micros: number;
  phrase: string;
  /** La curva del rato y hasta dónde va. */
  series: ReadonlyArray<{ t: number; micros: number }>;
  now: number;
  dots: ReadonlyArray<DayVideoDot>;
  /** Lado del cuadrado de cada micro, en px (DAY_VIDEO_DOT, según qué tan cerca está la cámara). */
  dotSide?: number;
  /** Los nombres de los lugares, encima de las micros (placeDayVideoLabels). */
  labels?: ReadonlyArray<DayVideoLabel>;
  /** De dónde salen las micros; el del mapa base lo suma el cuadro cuando lo lleva. */
  source: string;
  link?: string;
}

/** El fondo de un cuadro: el mapa base con la red, con la cámara de ese cuadro. */
export interface DayVideoBackdrop {
  base: CanvasImageSource;
}

/**
 * La red de fondo: los trazados de los servicios del rato, en el verde de las
 * micros muy claro, sobre el mapa base. Va en el fondo del video, así antes
 * de que salgan las micros ya se ve por dónde andan.
 */
export function paintDayVideoNetwork(ctx: Ctx, paths: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, color: string = C.network): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (const path of paths) path.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.restore();
}

// ── La cámara ──────────────────────────────────────────────────────────────

/**
 * Cuánto se acerca la cámara en cada parte del rato (0, la red entera; 1, el
 * centro), por fracción del rato: empieza con la red entera, cuando salen
 * las primeras micros; se acerca al centro mientras se llena; y vuelve a
 * alejarse al final, para ver la red con lo más que hubo. Cada paso, con
 * entrada y salida suaves.
 */
export const DAY_VIDEO_CAMERA = { in: [0.22, 0.4], out: [0.78, 0.94] } as const;

const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

export function dayVideoCloseness(k: number): number {
  const [a, b] = DAY_VIDEO_CAMERA.in;
  const [c, d] = DAY_VIDEO_CAMERA.out;
  if (k <= c) return smooth((k - a) / (b - a));
  return 1 - smooth((k - c) / (d - c));
}

const worldX = (lng: number) => (lng + 180) / 360;
const worldY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const lngOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/**
 * La cámara entre la de lejos (`t` 0) y la de cerca (`t` 1), con el mismo
 * tamaño: el zoom avanza parejo y el centro se mueve como si se acercara a
 * un punto fijo de la pantalla (el que queda igual en las dos), así nada
 * resbala de lado mientras se acerca.
 */
export function blendViews(far: ShareMapView, near: ShareMapView, t: number): ShareMapView {
  const zoom = far.zoom + (near.zoom - far.zoom) * t;
  const c0 = [worldX(far.center[0]), worldY(far.center[1])];
  const c1 = [worldX(near.center[0]), worldY(near.center[1])];
  const s1 = 2 ** (near.zoom - far.zoom);
  let x: number;
  let y: number;
  if (Math.abs(s1 - 1) < 1e-6) {
    x = c0[0] + (c1[0] - c0[0]) * t;
    y = c0[1] + (c1[1] - c0[1]) * t;
  } else {
    const s = 2 ** (zoom - far.zoom);
    const px = (c1[0] * s1 - c0[0]) / (s1 - 1);
    const py = (c1[1] * s1 - c0[1]) / (s1 - 1);
    x = px + (c0[0] - px) / s;
    y = py + (c0[1] - py) / s;
  }
  return { ...far, center: [lngOf(x), latOf(y)], zoom };
}

/** Lo que se deja fuera del encuadre de lejos por cada lado: las puntas de las líneas que salen del Gran Concepción. */
const FAR_TRIM = 0.05;
/** El tamaño del encuadre de cerca: lo que cubren las posiciones sin la quinta parte más lejana por cada lado. */
const NEAR_TRIM = 0.2;
/** Lado de las celdas con que se busca dónde se juntan más micros, en grados (unos 500 m). */
const DENSE_CELL_DEG = 0.005;
/** Hasta dónde de esa celda se promedian las posiciones para el centro de cerca, en metros. */
const DENSE_RADIUS_M = 1500;
/** Px del mapa base por px CSS: 1080 × 1920 justos (324 × 576 px CSS) y los rótulos más chicos del mapa base en 35 px. */
export const DAY_VIDEO_MAP_PIXEL_RATIO = 10 / 3;

/**
 * Lo que cubren las posiciones sin la fracción `trim` más lejana por cada
 * lado, en latitud y en longitud: [[sur, oeste], [norte, este]].
 */
export function positionsBox(positions: ReadonlyArray<LatLng>, trim: number): Array<[number, number]> {
  if (positions.length === 0) throw new Error('Sin posiciones no hay encuadre.');
  const lats = positions.map((p) => p[0]).sort((a, b) => a - b);
  const lngs = positions.map((p) => p[1]).sort((a, b) => a - b);
  const pick = (list: number[], q: number) => list[Math.min(list.length - 1, Math.max(0, Math.round(q * (list.length - 1))))];
  return [
    [pick(lats, trim), pick(lngs, trim)],
    [pick(lats, 1 - trim), pick(lngs, 1 - trim)],
  ];
}

export interface DayVideoCameras {
  far: ShareMapView;
  near: ShareMapView;
  /** Donde más se juntan las micros: el centro de la cámara de cerca, [lat, lng]. */
  focus: [number, number];
}

/**
 * Las dos cámaras del video, de las posiciones de las micros en el rato,
 * entre el panel de arriba y el de abajo: de lejos, lo que cubren sin el 5 %
 * más lejano por cada lado; de cerca, del tamaño de lo que cubren sin la
 * quinta parte más lejana por lado, centrada donde más se juntan (la celda
 * de unos 500 m con más posiciones y el promedio de las que caen a 1,5 km de
 * ella).
 */
export function dayVideoCameras(positions: ReadonlyArray<LatLng>, layout = dayVideoLayout()): DayVideoCameras {
  if (positions.length === 0) throw new Error('Sin posiciones no hay encuadre.');
  const box = (trim: number) => positionsBox(positions, trim);
  const fit = (corners: Array<[number, number]>): ShareMapView =>
    fitShareMap(corners, W, H, {
      pixelRatio: DAY_VIDEO_MAP_PIXEL_RATIO,
      padding: { top: layout.topPanel, bottom: H - layout.bottomPanel, left: 24, right: 24 },
      minZoom: 8,
      maxZoom: 14,
    });
  const far = fit(box(FAR_TRIM));
  const cells = new Map<string, number>();
  const cellOf = ([lat, lng]: LatLng) => `${Math.round(lat / DENSE_CELL_DEG)}|${Math.round(lng / DENSE_CELL_DEG)}`;
  for (const p of positions) cells.set(cellOf(p), (cells.get(cellOf(p)) ?? 0) + 1);
  const [denseLat, denseLng] = [...cells]
    .sort((a, b) => b[1] - a[1])[0][0]
    .split('|')
    .map((n) => Number(n) * DENSE_CELL_DEG);
  const kx = 111_320 * Math.cos((denseLat * Math.PI) / 180);
  const around = positions.filter(([lat, lng]) => Math.hypot((lat - denseLat) * 111_320, (lng - denseLng) * kx) <= DENSE_RADIUS_M);
  const focus: [number, number] = [around.reduce((a, p) => a + p[0], 0) / around.length, around.reduce((a, p) => a + p[1], 0) / around.length];
  const [[s0, w0], [n0, e0]] = box(NEAR_TRIM);
  const near = fit([
    [focus[0] - (n0 - s0) / 2, focus[1] - (e0 - w0) / 2],
    [focus[0] + (n0 - s0) / 2, focus[1] + (e0 - w0) / 2],
  ]);
  return { far, near, focus };
}

// ── Los nombres de los lugares ─────────────────────────────────────────────

/** Los lugares que llevan nombre y su cuerpo, en px: ciudades, localidades y, en el agua, las bahías. */
const LABEL_SIZE: Partial<Record<SharePlaceKind, number>> = { city: 40, town: 36, bay: SHARE_MIN_TEXT };

/** La letra de un nombre: las bahías en cursiva, como en las piezas con mapa. */
function setLabelFont(ctx: Ctx, size: number, water: boolean): void {
  ctx.font = `${water ? 'italic 500' : '600'} ${size}px ${SANS}`;
}

/**
 * Lo más que puede tapar el nombre de un lugar, en partes de las micros que
 * se le dan para esquivar: 1 de cada 200. Centrado en su plaza, el de
 * Concepción tapaba 191 de las 678 micros de la portada del sábado 12 dic.
 */
export const MAP_LABEL_MAX_HIDDEN = 1 / 200;
/** Radio del punto que marca el lugar cuando su nombre va al lado, en px. */
const LABEL_MARK_R = 6;
/**
 * Lo que separa el nombre del punto de su lugar cuando va al lado, en px:
 * pegado y, si así tapa micros, más lejos, con una raya hasta el punto.
 */
const LABEL_GAPS = [10, 48, 96, 160] as const;

/** Dónde va el nombre respecto de su lugar: encima o a un lado (`gap` px del punto, que se marca). */
export type MapLabelSide = 'center' | 'right' | 'left' | 'above' | 'below';
export interface MapLabelSpot {
  side: MapLabelSide;
  gap: number;
}
const LABEL_SPOTS: readonly MapLabelSpot[] = [
  { side: 'center', gap: 0 },
  ...LABEL_GAPS.flatMap((gap) => (['right', 'left', 'above', 'below'] as const).map((side) => ({ side, gap }))),
];
const SIDE_DIRECTION: Record<MapLabelSide, readonly [number, number]> = { center: [0, 0], right: [1, 0], left: [-1, 0], above: [0, -1], below: [0, 1] };

export interface MapLabelOptions {
  /**
   * Las micros que los nombres no deben tapar, en px de quien proyecta: cada
   * nombre va en el primero de sus lugares (centrado, y después a la
   * derecha, a la izquierda, arriba o abajo, cada vez más lejos) donde tape a
   * lo más MAP_LABEL_MAX_HIDDEN de ellas, y si en ninguno, no va.
   */
  avoid?: ReadonlyArray<readonly [number, number]>;
  /** Dónde va cada nombre, ya elegido (un video lo elige una vez para todos sus cuadros); los que no están, no van. */
  spots?: ReadonlyMap<string, MapLabelSpot>;
}

/**
 * Los nombres de las ciudades, las localidades y las bahías que caen entre
 * los dos paneles, en ese orden; el que tocaría a uno ya puesto o se saldría
 * del lienzo no va. Una bahía va solo centrada en su punto, en el agua.
 */
export function placeDayVideoLabels(
  ctx: Ctx,
  places: ReadonlyArray<{ name: string; kind: SharePlaceKind; at: LatLng }>,
  project: (p: LatLng) => readonly [number, number],
  layout: DayVideoLayout,
  options: MapLabelOptions = {},
): DayVideoLabel[] {
  return placeMapLabels(ctx, places, project, { left: 24, top: layout.stage.top, right: W - 24, bottom: layout.stage.bottom }, options);
}

type Box = { x0: number; x1: number; y0: number; y1: number };

/** Lo mismo que placeDayVideoLabels, dentro de un recuadro cualquiera (en px de quien proyecta). */
export function placeMapLabels(
  ctx: Ctx,
  places: ReadonlyArray<{ name: string; kind: SharePlaceKind; at: LatLng }>,
  project: (p: LatLng) => readonly [number, number],
  bounds: { left: number; top: number; right: number; bottom: number },
  options: MapLabelOptions = {},
): DayVideoLabel[] {
  const { avoid, spots } = options;
  const maxHidden = avoid ? Math.floor(avoid.length * MAP_LABEL_MAX_HIDDEN) : Infinity;
  const taken: Box[] = [];
  const placed: DayVideoLabel[] = [];
  const inside = (b: Box) => b.x0 >= bounds.left && b.x1 <= bounds.right && b.y0 >= bounds.top && b.y1 <= bounds.bottom;
  const overlaps = (b: Box) => taken.some((t) => b.x0 < t.x1 && b.x1 > t.x0 && b.y0 < t.y1 && b.y1 > t.y0);
  const hidden = (b: Box) => {
    let n = 0;
    for (const [x, y] of avoid ?? []) if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) n++;
    return n;
  };
  const ranked = places
    .filter((p) => LABEL_SIZE[p.kind] != null && (!spots || spots.has(p.name)))
    .sort((a, b) => LABEL_SIZE[b.kind]! - LABEL_SIZE[a.kind]!);
  // Los puntos de las ciudades y localidades: un nombre no queda más cerca del punto de otra que del suyo.
  const towns = places.filter((p) => p.kind === 'city' || p.kind === 'town').map((p) => ({ name: p.name, at: project(p.at) }));
  const distance = ([x, y]: readonly [number, number], b: Box) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
  for (const place of ranked) {
    const size = LABEL_SIZE[place.kind]!;
    const water = place.kind === 'bay';
    const [px, py] = project(place.at);
    setLabelFont(ctx, size, water);
    const w = ctx.measureText(place.name).width;
    const candidates = spots ? [spots.get(place.name)!] : avoid && !water ? LABEL_SPOTS : LABEL_SPOTS.slice(0, 1);
    for (const spot of candidates) {
      const [dx, dy] = SIDE_DIRECTION[spot.side];
      const away = LABEL_MARK_R + spot.gap;
      const x = px + dx * (w / 2 + away);
      const y = py + dy * (size / 2 + away);
      // Con margen, para que dos nombres no se toquen; lo que tapa es el texto con su halo.
      const box = { x0: x - w / 2 - 12, x1: x + w / 2 + 12, y0: y - size / 2 - 8, y1: y + size / 2 + 8 };
      const marked = spot.side !== 'center';
      const mark = { x0: px - LABEL_MARK_R - 4, x1: px + LABEL_MARK_R + 4, y0: py - LABEL_MARK_R - 4, y1: py + LABEL_MARK_R + 4 };
      // La raya, del punto al borde del nombre, si quedó lejos.
      const leader: [readonly [number, number], readonly [number, number]] | null =
        marked && spot.gap > LABEL_GAPS[0]
          ? [
              [px + dx * (LABEL_MARK_R + 3), py + dy * (LABEL_MARK_R + 3)],
              [x - dx * (w / 2 + 4), y - dy * (size / 2 + 2)],
            ]
          : null;
      const leaderBox = leader && {
        x0: Math.min(leader[0][0], leader[1][0]) - 4,
        x1: Math.max(leader[0][0], leader[1][0]) + 4,
        y0: Math.min(leader[0][1], leader[1][1]) - 4,
        y1: Math.max(leader[0][1], leader[1][1]) + 4,
      };
      if (!inside(box) || overlaps(box) || (marked && (!inside(mark) || overlaps(mark))) || (leaderBox && overlaps(leaderBox))) continue;
      const text = { x0: x - w / 2 - 5, x1: x + w / 2 + 5, y0: y - size / 2 - 4, y1: y + size / 2 + 4 };
      // Ya elegido (los cuadros de un video), va donde se eligió: así no salta de un cuadro a otro.
      if (!spots && marked && towns.some((t) => t.name !== place.name && distance(t.at, text) < distance([px, py], text))) continue;
      if (!spots && avoid && hidden(text) > maxHidden) continue;
      taken.push(box);
      if (marked) taken.push(mark);
      if (leaderBox) taken.push(leaderBox);
      const label: DayVideoLabel = { text: place.name, x, y, size, spot };
      if (marked) label.mark = [px, py];
      if (leader) label.leader = leader;
      if (water) label.water = true;
      placed.push(label);
      break;
    }
  }
  return placed;
}

/** Los nombres de los lugares, con un halo para leerse sobre las micros (del color del agua en las bahías), y el punto del lugar cuando el nombre va al lado, con su raya si quedó lejos. */
export function paintMapLabels(ctx: Ctx, labels: ReadonlyArray<DayVideoLabel>): void {
  ctx.save();
  // La raya, delgada y sin halo: pasa sobre las micros sin taparlas.
  ctx.lineCap = 'round';
  ctx.strokeStyle = SHARE_MAP_COLORS.place;
  ctx.lineWidth = 2;
  for (const label of labels) {
    if (!label.leader) continue;
    const [[x0, y0], [x1, y1]] = label.leader;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  for (const label of labels) {
    if (!label.mark) continue;
    ctx.beginPath();
    ctx.arc(label.mark[0], label.mark[1], LABEL_MARK_R, 0, Math.PI * 2);
    ctx.fillStyle = SHARE_MAP_COLORS.place;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const label of labels) {
    setLabelFont(ctx, label.size, !!label.water);
    ctx.strokeStyle = label.water ? SHARE_MAP_COLORS.water : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 9;
    ctx.strokeText(label.text, label.x, label.y);
    ctx.fillStyle = label.water ? SHARE_MAP_COLORS.waterLabel : SHARE_MAP_COLORS.place;
    ctx.fillText(label.text, label.x, label.y);
  }
  ctx.restore();
}

// ── El cuadro ──────────────────────────────────────────────────────────────

/** Las cifras en celdas del mismo ancho: así no bailan cuando cambian. */
function fillTabular(ctx: Ctx, text: string, x: number, y: number, align: 'left' | 'right'): number {
  const cell = Math.max(...'0123456789'.split('').map((d) => ctx.measureText(d).width));
  const widths = [...text].map((c) => (/\d/.test(c) ? cell : ctx.measureText(c).width));
  const total = widths.reduce((a, b) => a + b, 0);
  let cx = align === 'left' ? x : x - total;
  ctx.textAlign = 'center';
  [...text].forEach((c, i) => {
    ctx.fillText(c, cx + widths[i] / 2, y);
    cx += widths[i];
  });
  ctx.textAlign = 'left';
  return total;
}

/** Un panel de papel que se desvanece hacia el mapa por el borde `fade`. */
function paintPanel(ctx: Ctx, y0: number, y1: number, fade: 'down' | 'up'): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, y0, W, y1 - y0);
  const g = fade === 'down' ? ctx.createLinearGradient(0, y1, 0, y1 + PANEL_FADE) : ctx.createLinearGradient(0, y0, 0, y0 - PANEL_FADE);
  g.addColorStop(0, PAPER);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  if (fade === 'down') ctx.fillRect(0, y1, W, PANEL_FADE);
  else ctx.fillRect(0, y0 - PANEL_FADE, W, PANEL_FADE);
}

/**
 * La curva del rato: lo que ya pasó lleno en el verde de las micros, muy
 * claro, con su borde, y lo que falta solo en su borde gris; la hora de
 * ahora, con un punto.
 */
function paintChart(ctx: Ctx, frame: DayVideoFrame, box: DayVideoLayout['chart']): void {
  const { series } = frame;
  if (series.length < 2) return;
  const t0 = series[0].t;
  const t1 = series[series.length - 1].t;
  const max = Math.max(...series.map((p) => p.micros), 1);
  const x = (t: number) => box.x + ((t - t0) / (t1 - t0)) * box.w;
  const y = (n: number) => box.y + box.h - (n / max) * box.h;
  const now = Math.max(t0, Math.min(t1, frame.now));
  const base = box.y + box.h;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  series.forEach((p, i) => (i === 0 ? ctx.moveTo(x(p.t), y(p.micros)) : ctx.lineTo(x(p.t), y(p.micros))));
  ctx.strokeStyle = C.pending;
  ctx.lineWidth = 3;
  ctx.stroke();
  const past = series.filter((p) => p.t < now);
  ctx.beginPath();
  ctx.moveTo(x(t0), base);
  for (const p of past) ctx.lineTo(x(p.t), y(p.micros));
  ctx.lineTo(x(now), y(frame.micros));
  ctx.lineTo(x(now), base);
  ctx.closePath();
  ctx.fillStyle = C.liveWash;
  ctx.fill();
  ctx.beginPath();
  past.forEach((p, i) => (i === 0 ? ctx.moveTo(x(p.t), y(p.micros)) : ctx.lineTo(x(p.t), y(p.micros))));
  ctx.lineTo(x(now), y(frame.micros));
  ctx.strokeStyle = C.live;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x(now), y(frame.micros), 9, 0, Math.PI * 2);
  ctx.fillStyle = C.live;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = PAPER;
  ctx.stroke();
}

/**
 * Las micros: primero sus rastros, a medio tono, y encima cada una como un
 * cuadrado de lado `side` con su borde blanco, en `color` (el verde del GPS,
 * si no se dice).
 */
export function paintDayDots(ctx: Ctx, dots: ReadonlyArray<DayVideoDot>, side: number, color: string = C.live): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = side * 0.45;
  ctx.beginPath();
  for (const dot of dots) {
    if (!dot.trail || dot.trail.length < 2) continue;
    dot.trail.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  const half = side / 2;
  ctx.beginPath();
  for (const dot of dots) ctx.rect(dot.x - half, dot.y - half, side, side);
  ctx.lineWidth = DAY_VIDEO_DOT.border * 2;
  ctx.strokeStyle = C.border;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/**
 * Dibuja un cuadro del video en un lienzo de DAY_VIDEO_WIDTH × DAY_VIDEO_HEIGHT.
 * Sin fuente no hay video; la frase y la fuente tienen que caber enteras.
 */
export function paintDayVideoFrame(ctx: Ctx, frame: DayVideoFrame, backdrop: DayVideoBackdrop | null, layout = dayVideoLayout(frame.link != null)): void {
  if (!frame.source.trim()) throw new Error('Un video para compartir siempre lleva su fuente.');
  const source = backdrop ? `${frame.source.trim().replace(/\.$/, '')}; ${SHARE_BASEMAP_CREDIT}` : frame.source.trim().replace(/\.$/, '');
  setFont(ctx, SHARE_MIN_TEXT, 400);
  if (!wrapWhole((s) => ctx.measureText(s).width, `Fuente: ${source}.`, BOTTOM_TEXT_W, 2)) throw new Error(`La fuente no cabe entera en el pie: «${source}».`);
  setFont(ctx, PHRASE_SIZE, 600);
  const phrase = wrapWhole((s) => ctx.measureText(s).width, frame.phrase, layout.phrase.width, PHRASE_LINES);
  if (!phrase) throw new Error(`La frase no cabe entera en ${PHRASE_LINES} renglones: «${frame.phrase}».`);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  if (backdrop) ctx.drawImage(backdrop.base, 0, 0, W, H);
  else {
    ctx.fillStyle = C.land;
    ctx.fillRect(0, 0, W, H);
  }
  paintDayDots(ctx, frame.dots, frame.dotSide ?? DAY_VIDEO_DOT.side);
  paintMapLabels(ctx, frame.labels ?? []);

  // Arriba: marca, título, reloj y cuenta.
  paintPanel(ctx, 0, layout.topPanel, 'down');
  paintShareHeader(ctx, SAFE_TOP);
  setFont(ctx, TITLE_SIZE, 700);
  ctx.fillStyle = INK;
  ctx.fillText(frame.title, PAD, layout.title.y);
  setFont(ctx, BIG_SIZE, 700);
  fillTabular(ctx, frame.clock, PAD, layout.big.y, 'left');
  ctx.fillStyle = C.live;
  fillTabular(ctx, Math.round(frame.micros).toLocaleString('es-CL'), W - PAD, layout.big.y, 'right');
  setFont(ctx, SHARE_MIN_TEXT, 500);
  ctx.fillStyle = MUTED;
  ctx.fillText(frame.day, PAD, layout.big.captionY);
  ctx.textAlign = 'right';
  ctx.fillText('micros en la calle', W - PAD, layout.big.captionY);
  ctx.textAlign = 'left';

  // Abajo: la frase, la curva y la fuente, sin el lado de los botones de un reel.
  paintPanel(ctx, layout.bottomPanel, H, 'up');
  setFont(ctx, PHRASE_SIZE, 600);
  ctx.fillStyle = INK;
  const phraseTop = layout.phrase.y + (PHRASE_LINES - phrase.length) * PHRASE_LH;
  phrase.forEach((line, i) => ctx.fillText(line, PAD, phraseTop + i * PHRASE_LH));
  paintChart(ctx, frame, layout.chart);
  paintShareFooter(ctx, SAFE_BOTTOM, frame.link, source, BOTTOM_TEXT_W);
  ctx.restore();
}
