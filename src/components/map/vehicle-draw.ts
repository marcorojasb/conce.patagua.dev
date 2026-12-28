// Dibujo de las micros en el canvas propio (vehicle-canvas-layer.ts), con el
// símbolo de vehicle-symbol.ts, el mismo código que usa la leyenda. Las
// funciones de selección (recorte, orden, nivel de detalle, cuáles caben) son
// puras y tienen pruebas; las de dibujo copian sprites para pintar miles de
// micros con pocas llamadas al canvas.

import { paintTrail, trailDotDiameter } from '@/components/map/map-paint';
import {
  accessBadgeOrigin,
  BEARING_STEPS,
  CODE_MIN_DIAMETER,
  electricBadgeOrigin,
  MINI_DIAMETER,
  paintElectricSymbol,
  paintVehicleSymbol,
  PICTOGRAM_MIN_DIAMETER,
  vehicleDiameterForZoom,
  vehicleEdgeColor,
  vehicleRouteColor,
  vehicleSpriteHalf,
  vehicleSymbolRadius,
} from '@/components/map/vehicle-symbol';
import type { VehicleHitGrid } from '@/components/map/vehicle-hit-grid';
import { paintAccessSymbol } from '@/lib/access-symbol';
import { VEHICLE_STYLE, type DirectionId, type MapFocus, type MapVehicle } from '@/types/ui-contracts';
import type { Theme } from '@/types/transport';

/**
 * full: cada micro del tamaño que le toca al zoom (vehicleDiameterForZoom).
 * mini: gotas chicas, solo lejos y con muchas micros, salvo las del recorrido
 * o paradero elegido y las con acceso universal.
 *
 * Con más de FAR_FULL_MAX micros en el mapa, o con `dense` (estimadas de toda
 * la red, ~3.000; también a zoom 13), las gotas del tamaño normal serían una
 * alfombra que tapa líneas y calles.
 */
export type VehicleLod = 'mini' | 'full';

/** Lejos, con hasta tantas micros en el mapa van del tamaño normal; con más, chicas. */
export const FAR_FULL_MAX = 200;

export function lodForZoom(zoom: number, dense = false, vehicles = 0): VehicleLod {
  if (zoom >= 14) return 'full';
  if (dense) return 'mini';
  if (zoom >= 13) return 'full';
  return vehicles > FAR_FULL_MAX ? 'mini' : 'full';
}

export interface LatLngBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** Recorte por lat/lng antes de proyectar: proyectar miles de puntos fuera de pantalla es lo caro. */
export function cullVehicles<T extends { lat: number; lng: number }>(vehicles: readonly T[], box: LatLngBox): T[] {
  const out: T[] = [];
  for (const v of vehicles) {
    if (v.lat >= box.south && v.lat <= box.north && v.lng >= box.west && v.lng <= box.east) out.push(v);
  }
  return out;
}

export type VehicleEmphasis = 'hidden' | 'dimmed' | 'normal' | 'focus';

export interface FocusIndex {
  ids: ReadonlySet<string>;
  /** Solo con un único recorrido en foco. */
  directionId: DirectionId | null;
}

export function focusIndex(focus: MapFocus | null): FocusIndex | null {
  if (!focus || focus.routeIds.length === 0) return null;
  const ids = new Set(focus.routeIds);
  return { ids, directionId: ids.size === 1 ? focus.directionId : null };
}

/**
 * Con foco, lo demás se atenúa; con un sentido elegido, las micros del otro
 * sentido del mismo recorrido no se dibujan (las sin sentido conocido, sí).
 */
export function vehicleEmphasis(
  vehicle: Pick<MapVehicle, 'routeId' | 'directionId'>,
  focus: FocusIndex | null,
): VehicleEmphasis {
  if (!focus) return 'normal';
  if (!focus.ids.has(vehicle.routeId)) return 'dimmed';
  if (focus.directionId != null && vehicle.directionId != null && vehicle.directionId !== focus.directionId) {
    return 'hidden';
  }
  return 'focus';
}

export interface DrawItem {
  vehicle: MapVehicle;
  emphasis: Exclude<VehicleEmphasis, 'hidden'>;
  /** Coordenadas de capa (las del canvas de Leaflet). */
  x: number;
  y: number;
}

function drawRank(item: Pick<DrawItem, 'emphasis'> & { vehicle: Pick<MapVehicle, 'stale'> }): number {
  if (item.emphasis === 'dimmed') return 0;
  if (item.vehicle.stale) return 1;
  return item.emphasis === 'focus' ? 3 : 2;
}

/**
 * Orden de pintado: atenuadas abajo, después las con dato viejo, las normales
 * y arriba las del foco. Dentro de cada grupo, por color y por orden de llegada.
 */
export function sortForDraw<T extends Pick<DrawItem, 'emphasis'> & { vehicle: Pick<MapVehicle, 'stale' | 'color'> }>(
  items: readonly T[],
): T[] {
  return items
    .map((item, index) => ({ item, index, rank: drawRank(item) }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.item.vehicle.color !== b.item.vehicle.color) return a.item.vehicle.color < b.item.vehicle.color ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

// ── Cuáles caben ────────────────────────────────────────────────────────────

/** Cuánto pueden montarse dos gotas antes de que una se achique (en diámetros, de centro a centro). */
const ROOM = 0.9;

/**
 * Las micros que se dibujan de su tamaño: las que caben sin montarse sobre
 * otra. En una fila de micros (O'Higgins a media tarde) una tapaba el código de
 * la otra y no se leía ninguna; así las que no caben quedan chicas, en su
 * lugar, y vuelven a crecer al acercarse. Tienen prioridad las de encima
 * (`items` viene en el orden de pintado) y, entre ellas, las que ya estaban de
 * su tamaño en el cuadro anterior (`kept`): sin eso, dos micros vecinas se
 * turnarían en cada actualización.
 */
export function fitsWhole<T extends Pick<DrawItem, 'x' | 'y' | 'emphasis'> & { vehicle: Pick<MapVehicle, 'id' | 'stale'> }>(
  items: readonly T[],
  diameter: number,
  kept: ReadonlySet<string>,
): Set<T> {
  const room = diameter * ROOM;
  const cells = new Map<number, T[]>();
  const key = (cx: number, cy: number) => (cx + 1_048_576) * 2_097_152 + (cy + 1_048_576);
  const whole = new Set<T>();
  const place = (item: T) => {
    const cx = Math.floor(item.x / room);
    const cy = Math.floor(item.y / room);
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (const other of cells.get(key(x, y)) ?? []) {
          if (Math.hypot(other.x - item.x, other.y - item.y) < room) return;
        }
      }
    }
    const k = key(cx, cy);
    const cell = cells.get(k);
    if (cell) cell.push(item);
    else cells.set(k, [item]);
    whole.add(item);
  };
  // De encima hacia abajo; en cada grupo del orden de pintado, primero las de antes.
  for (let end = items.length; end > 0; ) {
    const rank = drawRank(items[end - 1]);
    let start = end;
    while (start > 0 && drawRank(items[start - 1]) === rank) start -= 1;
    for (let i = end - 1; i >= start; i--) if (kept.has(items[i].vehicle.id)) place(items[i]);
    for (let i = end - 1; i >= start; i--) if (!kept.has(items[i].vehicle.id)) place(items[i]);
    end = start;
  }
  return whole;
}

// ── Dibujo ──────────────────────────────────────────────────────────────────
//
// Cada gota se pinta una vez en un sprite (canvas chico en caché) y después
// solo se copia con drawImage: en un navegador sin GPU, rasterizar 2.000 aros
// costaba ~30 ms por dibujo; copiar sprites, ~5 ms. El código va en la clave
// solo cuando se escribe (de cerca, donde hay pocas a la vista); lejos bastan
// ~26 colores, 17 rumbos y 3 tamaños. Los símbolos de acceso universal y de
// eléctrica van en sprites aparte para no multiplicarlos.

export const MAX_SPRITES = 4000;
/** Lejos y con muchas, las del foco y las con acceso universal van del tamaño de zoom 13. */
const FAR_FOCUS_DIAMETER = vehicleDiameterForZoom(13);

/** Rumbo en grados → una de 16 direcciones; null sin rumbo. */
export function bearingBucket(bearing: number | null): number | null {
  if (bearing == null || !Number.isFinite(bearing)) return null;
  const deg = ((bearing % 360) + 360) % 360;
  return Math.round(deg / (360 / BEARING_STEPS)) % BEARING_STEPS;
}

/** Qué lleva adentro una gota de ese diámetro: el código, el medio o nada. */
function markOf(vehicle: Pick<MapVehicle, 'code' | 'mode'>, diameter: number): string {
  if (diameter >= CODE_MIN_DIAMETER) return vehicle.code;
  return diameter >= PICTOGRAM_MIN_DIAMETER ? (vehicle.mode ?? 'micro') : '';
}

/** Clave del sprite de una micro: todo lo que cambia su dibujo. */
export function vehicleSpriteKey(
  vehicle: Pick<MapVehicle, 'kind' | 'stale' | 'code' | 'mode'>,
  ink: string,
  bucket: number | null,
  diameter: number,
  theme: Theme,
): string {
  const state = vehicle.kind === 'estimate' ? 'e' : vehicle.stale ? 'v' : 'g';
  return `${state}|${theme}|${ink}|${bucket}|${diameter}|${markOf(vehicle, diameter)}`;
}

interface Sprite {
  image: HTMLCanvasElement;
  /** Tamaño en px CSS y punto de anclaje (el centro de la micro). */
  w: number;
  h: number;
  ax: number;
  ay: number;
}

const sprites = new Map<string, Sprite>();
let spriteScale = 1;

/** Píxeles de dispositivo por px CSS del canvas de micros. */
export function setSpriteScale(scale: number): void {
  if (scale === spriteScale) return;
  spriteScale = scale;
  sprites.clear();
}

/** Borra los sprites (al cargar Roboto Condensed, para rehacer los códigos con ella). */
export function clearSprites(): void {
  sprites.clear();
}

function sprite(key: string, w: number, h: number, ax: number, ay: number, paint: (ctx: CanvasRenderingContext2D) => void): Sprite {
  let cached = sprites.get(key);
  if (cached) return cached;
  if (sprites.size >= MAX_SPRITES) sprites.clear();
  const image = document.createElement('canvas');
  image.width = Math.ceil(w * spriteScale);
  image.height = Math.ceil(h * spriteScale);
  const ctx = image.getContext('2d')!;
  ctx.scale(spriteScale, spriteScale);
  paint(ctx);
  cached = { image, w, h, ax, ay };
  sprites.set(key, cached);
  return cached;
}

// Color de cada línea por tema, con y sin código adentro: el mapa de
// route-colors arma una clave por llamada; aquí se pregunta miles de veces por
// dibujo.
const inks: Record<Theme, [Map<string, string>, Map<string, string>]> = { light: [new Map(), new Map()], dark: [new Map(), new Map()] };

function inkOf(color: string, theme: Theme, diameter: number): string {
  const byColor = inks[theme][diameter >= CODE_MIN_DIAMETER ? 1 : 0];
  let ink = byColor.get(color);
  if (ink === undefined) byColor.set(color, (ink = vehicleRouteColor(color, theme, diameter)));
  return ink;
}

function vehicleSprite(vehicle: MapVehicle, bucket: number | null, diameter: number, theme: Theme): Sprite {
  const { kind, stale, code, mode } = vehicle;
  const ink = inkOf(vehicle.color, theme, diameter);
  const half = vehicleSpriteHalf(diameter);
  return sprite(vehicleSpriteKey(vehicle, ink, bucket, diameter, theme), 2 * half, 2 * half, half, half, (ctx) =>
    paintVehicleSymbol(ctx, half, half, { kind, stale, ink, diameter, bucket, theme, code, mode }),
  );
}

/** Símbolo de accesibilidad: un sprite por diámetro y lado, que se copia sobre la esquina de la gota. */
function accessSprite(diameter: number, bucket: number | null): Sprite {
  const { x, y, size } = accessBadgeOrigin(0, 0, diameter, bucket);
  const pad = 1;
  return sprite(`x|${diameter}|${x < 0 ? 'i' : 'd'}`, size + 2 * pad, size + 2 * pad, pad - x, pad - y, (ctx) =>
    paintAccessSymbol(ctx, pad, pad, size),
  );
}

/** Rayo de micro eléctrica: como el de accesibilidad, y según si va sobre él. */
function electricSprite(diameter: number, theme: Theme, withAccess: boolean, bucket: number | null): Sprite {
  const { x, y, size } = electricBadgeOrigin(0, 0, diameter, withAccess, bucket);
  const pad = 1;
  return sprite(`r|${diameter}|${theme}|${withAccess ? 'a' : ''}|${x < 0 ? 'i' : 'd'}`, size + 2 * pad, size + 2 * pad, pad - x, pad - y, (ctx) =>
    paintElectricSymbol(ctx, pad, pad, size, theme),
  );
}

function vehicleAlpha(item: Pick<DrawItem, 'emphasis'>): number {
  return item.emphasis === 'dimmed' ? VEHICLE_STYLE.dimmedAlpha : 1;
}

type Project = (lat: number, lng: number) => { x: number; y: number };

/**
 * Estela de una micro con GPS que avanzó desde su último reporte (posición
 * estimada, src/realtime/gps-ahead.ts): guiones por el trazado, del último GPS
 * a donde se dibuja la micro.
 */
function drawTrail(ctx: CanvasRenderingContext2D, item: DrawItem, project: Project, diameter: number, theme: Theme): boolean {
  const trail = item.vehicle.trail;
  if (!trail || trail.length < 2) return false;
  ctx.globalAlpha = vehicleAlpha(item);
  paintTrail(
    ctx,
    () => {
      ctx.beginPath();
      for (let i = 0; i < trail.length - 1; i++) {
        const p = project(trail[i][0], trail[i][1]);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      // Termina donde se dibuja la micro (también a mitad de una interpolación).
      ctx.lineTo(item.x, item.y);
    },
    trailDotDiameter(diameter),
    { dash: vehicleEdgeColor(theme), ring: inkOf(item.vehicle.color, theme, diameter) },
  );
  return true;
}

export interface VehicleDrawOptions {
  lod: VehicleLod;
  /** Diámetro de las gotas a este zoom (vehicleDiameterForZoom). */
  diameter: number;
  theme: Theme;
  /** Micros de su tamaño en el cuadro anterior (fitsWhole). */
  kept?: ReadonlySet<string>;
  /** De lat/lng a coordenadas de capa, para las estelas; sin él no se dibujan. */
  project?: Project;
}

export interface VehiclesDrawn {
  /** Ids de las que van de su tamaño, para el cuadro siguiente. */
  whole: Set<string>;
  /** Cuántas llevan estela. */
  trails: number;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Pinta los ítems ya recortados, proyectados y ordenados con sortForDraw: las
 * atenuadas abajo y, en cada mitad, las chicas antes que las de su tamaño, que
 * así nunca quedan con el código tapado. Las estelas van debajo de todas, desde
 * zoom 14 y solo en las de su tamaño: de lejos eran cortas y se leían como
 * paraderos. Cada micro queda en `hits` (vaciada antes por quien llama) en el
 * orden en que se pinta: el toque sigue al dibujo.
 */
export function drawVehicleItems(
  ctx: CanvasRenderingContext2D,
  items: readonly DrawItem[],
  o: VehicleDrawOptions,
  hits: VehicleHitGrid<MapVehicle> | null,
): VehiclesDrawn {
  const far = o.lod === 'mini';
  const diameter = far ? FAR_FOCUS_DIAMETER : o.diameter;
  // Lejos y con muchas, solo compiten por el lugar las que importan ahí.
  const candidates = far ? items.filter((item) => item.emphasis === 'focus' || item.vehicle.universalAccess) : items;
  const whole = fitsWhole(candidates, diameter, o.kept ?? NONE);
  ctx.save();
  let trails = 0;
  if (o.project && diameter >= PICTOGRAM_MIN_DIAMETER) {
    for (const item of items) if (whole.has(item) && drawTrail(ctx, item, o.project, diameter, o.theme)) trails += 1;
  }
  for (const dimmed of [true, false]) {
    for (const big of [false, true]) {
      for (const item of items) {
        if ((item.emphasis === 'dimmed') !== dimmed || whole.has(item) !== big) continue;
        drawVehicle(ctx, item, big ? diameter : MINI_DIAMETER, o.theme, hits);
      }
    }
  }
  ctx.restore();
  const ids = new Set<string>();
  for (const item of whole) ids.add(item.vehicle.id);
  return { whole: ids, trails };
}

function drawVehicle(
  ctx: CanvasRenderingContext2D,
  item: DrawItem,
  diameter: number,
  theme: Theme,
  hits: VehicleHitGrid<MapVehicle> | null,
): void {
  const { vehicle } = item;
  const bucket = bearingBucket(vehicle.bearing);
  const x = Math.round(item.x);
  const y = Math.round(item.y);
  ctx.globalAlpha = vehicleAlpha(item);
  const s = vehicleSprite(vehicle, bucket, diameter, theme);
  ctx.drawImage(s.image, x - s.ax, y - s.ay, s.w, s.h);
  if (diameter > MINI_DIAMETER) {
    if (vehicle.universalAccess) {
      const a = accessSprite(diameter, bucket);
      ctx.drawImage(a.image, x - a.ax, y - a.ay, a.w, a.h);
    }
    if (vehicle.electric) {
      const e = electricSprite(diameter, theme, vehicle.universalAccess === true, bucket);
      ctx.drawImage(e.image, x - e.ax, y - e.ay, e.w, e.h);
    }
  }
  hits?.insert(item.x, item.y, vehicle, vehicleSymbolRadius(diameter));
}
