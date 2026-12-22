// Búsqueda de la micro bajo el puntero sin recorrer las miles dibujadas: una
// grilla de celdas de 32 px en coordenadas de capa, rehecha en cada dibujo.
// El canvas de micros no recibe eventos (pointer-events: none); el clic y el
// puntero los resuelve map-interaction.ts preguntando aquí.
//
// Cada micro se guarda con el radio de lo dibujado (vehicle-draw.ts la inserta
// al pintarla). Un clic sobre lo dibujado elige esa micro; fuera de todo, la
// más cercana dentro del radio de toque.

export const HIT_CELL_PX = 32;

// Radio de toque alrededor del centro de la micro, además de lo dibujado: con
// el mouse, casi la gota más grande (Ø28); con el dedo, 40 px de diámetro
// (objetivo táctil mínimo). Lejos, con gotas chicas pegadas a los paraderos de
// su línea, el radio es menor (10 y 16): con 20 px, tocar un paradero o una
// línea en "Toda la red" abría una micro.
export const HIT_RADIUS_MOUSE_PX = 13;
export const HIT_RADIUS_TOUCH_PX = 20;
export const HIT_RADIUS_MINI_MOUSE_PX = 10;
export const HIT_RADIUS_MINI_TOUCH_PX = 16;

/** Radio de toque según lo dibujado: gotas chicas (nivel `mini`) o de su tamaño. */
export function hitRadiusPx(mini: boolean, touch: boolean): number {
  if (mini) return touch ? HIT_RADIUS_MINI_TOUCH_PX : HIT_RADIUS_MINI_MOUSE_PX;
  return touch ? HIT_RADIUS_TOUCH_PX : HIT_RADIUS_MOUSE_PX;
}

interface Entry<T> {
  x: number;
  y: number;
  seq: number;
  item: T;
  radius: number;
}

export class VehicleHitGrid<T> {
  private cells = new Map<number, Array<Entry<T>>>();
  private seq = 0;
  /** El radio más grande dibujado: cuántas celdas vecinas mirar. */
  private maxRadius = 0;

  private readonly cell: number;

  constructor(cell = HIT_CELL_PX) {
    this.cell = cell;
  }

  // Clave numérica de la celda: evita armar strings en cada inserción. Las
  // coordenadas de capa caben holgadas en ±2^20 celdas.
  private key(cx: number, cy: number): number {
    return (cx + 1_048_576) * 2_097_152 + (cy + 1_048_576);
  }

  clear(): void {
    this.cells.clear();
    this.seq = 0;
    this.maxRadius = 0;
  }

  get size(): number {
    let n = 0;
    for (const list of this.cells.values()) n += list.length;
    return n;
  }

  /** Se inserta en orden de dibujo (lo último queda encima), con el radio de lo dibujado. */
  insert(x: number, y: number, item: T, radius = 0): void {
    const k = this.key(Math.floor(x / this.cell), Math.floor(y / this.cell));
    let list = this.cells.get(k);
    if (!list) this.cells.set(k, (list = []));
    list.push({ x, y, seq: this.seq++, item, radius });
    if (radius > this.maxRadius) this.maxRadius = radius;
  }

  /**
   * Lo que hay en (x, y): si cae sobre lo dibujado, lo último dibujado ahí,
   * que es lo que queda encima; si no, lo más cercano dentro de `radius` px
   * (ante un empate, lo último). O null.
   */
  nearest(x: number, y: number, radius: number): T | null {
    const reach = Math.max(radius, this.maxRadius);
    const minX = Math.floor((x - reach) / this.cell);
    const maxX = Math.floor((x + reach) / this.cell);
    const minY = Math.floor((y - reach) / this.cell);
    const maxY = Math.floor((y + reach) / this.cell);
    let top: Entry<T> | null = null;
    let best: Entry<T> | null = null;
    let bestD = Infinity;
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        for (const entry of this.cells.get(this.key(cx, cy)) ?? []) {
          const d = Math.hypot(x - entry.x, y - entry.y);
          if (d <= entry.radius) {
            if (!top || entry.seq > top.seq) top = entry;
          } else if (d <= radius && (d < bestD || (d === bestD && best && entry.seq > best.seq))) {
            bestD = d;
            best = entry;
          }
        }
      }
    }
    return (top ?? best)?.item ?? null;
  }
}
