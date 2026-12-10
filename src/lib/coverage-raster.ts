// La capa «Distancia al paradero» como bandas de borde suave en vez de
// cuadros. La grilla trae una distancia por celda (cada ~170 × 130 m, medida
// en su centro): pintar cada celda de un color fijo dibuja un borde recto
// donde el dato no lo tiene. Aquí cada píxel de la imagen toma la distancia
// interpolada entre los cuatro centros de celda que lo rodean (bilineal) y
// recién ahí se pasa a un paso de la escala: los bordes entre pasos y el
// contorno de la zona medida salen curvos, como curvas de nivel, y en el
// centro de cada celda el valor es exactamente el de la grilla (no se
// suaviza ni se promedia el dato).
//
// Las celdas que la grilla no trae (sin calles a 100 m) no se inventan: un
// píxel se pinta solo si al menos la mitad de su peso viene de celdas con
// dato, y su distancia se interpola solo entre esas (una celda lejana al otro
// lado de un hueco no tiñe a la de este lado).
//
// El borde entre dos pasos no cae en un píxel u otro: el píxel que el borde
// cruza se pinta con la mezcla de los dos colores según cuánto le toca a cada
// uno (y con el contorno de la zona medida pasa lo mismo con la
// transparencia). Así, cuando el navegador estira la imagen de cerca, el
// borde se ve como una línea continua y no como una escalera.
//
// La imagen va en proyección Mercator, como el mapa: las columnas son
// parejas en longitud y cada fila tiene la latitud que le toca, así Leaflet
// la estira sin que se corra de las calles.

import type { CoverageCell } from '@/types/transport';

/** Un color en rojo, verde y azul de 0 a 255. */
export type Rgb = readonly [number, number, number];

export interface CoveragePainter {
  width: number;
  height: number;
  /** La imagen: rojo, verde, azul y opacidad por píxel, por filas desde el norte. */
  data: Uint8ClampedArray<ArrayBuffer>;
  south: number;
  north: number;
  west: number;
  east: number;
  /**
   * Pinta las filas desde `from` hasta `to` (sin incluirla). Se llama por
   * tandas y en orden, para no dejar la página pegada mientras se arma la
   * imagen completa.
   */
  paint(from: number, to: number): void;
}

/** y de Mercator (sin escala) de una latitud en grados, y su inversa. */
const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latitudeOf = (y: number) => ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;

/** Una fila de la grilla muestreada en cada columna de píxeles. */
interface GridRow {
  row: number;
  /** Suma de peso × distancia de las celdas con dato. */
  sum: Float32Array;
  /** Suma de los pesos de las celdas con dato (0 a 1). */
  weight: Float32Array;
}

/** Una fila de píxeles: la distancia interpolada y cuánto de su peso viene de celdas con dato. */
interface PixelRow {
  y: number;
  meters: Float32Array;
  known: Float32Array;
}

/**
 * @param cells la grilla, [lat, lng, metros] en los centros de celda.
 * @param step paso de la grilla en grados (igual en latitud y longitud).
 * @param pxPerCell píxeles de imagen por celda a lo ancho.
 * @param cuts los cortes de la escala en metros, de menor a mayor: una distancia d cae en el paso i si d ≤ cuts[i] (el último paso, sobre todos).
 * @param colors el color de cada paso (uno más que cortes).
 * @param fromLevel el primer paso que se pinta (con el umbral «mal servidas», los de más lejos).
 */
export function coveragePainter(
  cells: readonly CoverageCell[],
  step: number,
  pxPerCell: number,
  cuts: readonly number[],
  colors: readonly Rgb[],
  fromLevel = 0,
): CoveragePainter {
  if (cells.length === 0) {
    return { width: 0, height: 0, data: new Uint8ClampedArray(0), south: 0, north: 0, west: 0, east: 0, paint: () => {} };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of cells) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const cols = Math.round((maxLng - minLng) / step) + 1;
  const rows = Math.round((maxLat - minLat) / step) + 1;
  // La grilla en una matriz: la distancia y si la celda trae dato.
  const meters = new Float32Array(cols * rows);
  const has = new Uint8Array(cols * rows);
  for (const [lat, lng, dist] of cells) {
    const i = Math.round((lat - minLat) / step) * cols + Math.round((lng - minLng) / step);
    meters[i] = dist;
    has[i] = 1;
  }

  const half = step / 2;
  const south = minLat - half;
  const north = maxLat + half;
  const west = minLng - half;
  const east = maxLng + half;
  // Una sola escala para x e y: píxeles por radián de longitud.
  const scale = pxPerCell / ((step * Math.PI) / 180);
  const yNorth = mercatorY(north);
  const width = cols * pxPerCell;
  const height = Math.round((yNorth - mercatorY(south)) * scale);
  const data = new Uint8ClampedArray(width * height * 4);

  // Por columna de píxeles: la celda a su izquierda y cuánto avanza hacia la de la derecha.
  const col0 = new Int32Array(width);
  const colT = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / pxPerCell - 0.5;
    col0[x] = Math.floor(u);
    colT[x] = u - Math.floor(u);
  }

  // Las dos filas de la grilla que rodean a la fila de píxeles en curso, ya
  // muestreadas a lo ancho: una fila de celdas sirve a varias de píxeles.
  const gridRows: GridRow[] = [0, 1, 2].map(() => ({ row: Number.NaN, sum: new Float32Array(width), weight: new Float32Array(width) }));
  function gridRow(row: number, keep: number): GridRow {
    let free = gridRows[0];
    for (const cached of gridRows) {
      if (cached.row === row) return cached;
      if (cached.row !== keep) free = cached;
    }
    free.row = row;
    const { sum, weight } = free;
    if (row < 0 || row >= rows) {
      sum.fill(0);
      weight.fill(0);
      return free;
    }
    const base = row * cols;
    for (let x = 0; x < width; x++) {
      const c = col0[x];
      const t = colT[x];
      let s = 0;
      let w = 0;
      if (c >= 0 && c < cols && has[base + c]) {
        w += 1 - t;
        s += (1 - t) * meters[base + c];
      }
      if (c + 1 >= 0 && c + 1 < cols && has[base + c + 1]) {
        w += t;
        s += t * meters[base + c + 1];
      }
      sum[x] = s;
      weight[x] = w;
    }
    return free;
  }

  // Tres filas de píxeles a mano (la de arriba, la que se pinta y la de abajo): el borde se afina con sus vecinas.
  const pixelRows: PixelRow[] = [0, 1, 2, 3].map(() => ({ y: Number.NaN, meters: new Float32Array(width), known: new Float32Array(width) }));
  function pixelRow(y: number): PixelRow {
    let far = pixelRows[0];
    for (const cached of pixelRows) {
      if (cached.y === y) return cached;
      if (Number.isNaN(cached.y) || (!Number.isNaN(far.y) && Math.abs(cached.y - y) > Math.abs(far.y - y))) far = cached;
    }
    far.y = y;
    const v = (latitudeOf(yNorth - (y + 0.5) / scale) - minLat) / step;
    const r0 = Math.floor(v);
    const t = v - r0;
    const lower = gridRow(r0, r0 + 1);
    const upper = gridRow(r0 + 1, r0);
    const out = far.meters;
    const known = far.known;
    for (let x = 0; x < width; x++) {
      const w = (1 - t) * lower.weight[x] + t * upper.weight[x];
      known[x] = w;
      out[x] = w > 0 ? ((1 - t) * lower.sum[x] + t * upper.sum[x]) / w : 0;
    }
    return far;
  }

  const steps = cuts.length;
  const red = colors.map((color) => color[0]);
  const green = colors.map((color) => color[1]);
  const blue = colors.map((color) => color[2]);
  // Bajo este corte no se pinta (umbral «mal servidas»); sin umbral, nada queda fuera.
  const floor = fromLevel > 0 ? cuts[fromLevel - 1] : -Infinity;
  // El peso de las celdas con dato cambia a lo más esto por píxel: lejos del borde no hace falta medirlo.
  const edge = 0.75 / pxPerCell;

  function paint(from: number, to: number): void {
    for (let y = Math.max(0, from); y < Math.min(height, to); y++) {
      const row = pixelRow(y);
      const above = y > 0 ? pixelRow(y - 1) : row;
      const below = y < height - 1 ? pixelRow(y + 1) : row;
      const spanY = (y > 0 ? 1 : 0) + (y < height - 1 ? 1 : 0) || 1;
      const { meters: dist, known } = row;
      let i = y * width * 4;
      for (let x = 0; x < width; x++, i += 4) {
        const k = known[x];
        if (k < 0.5 - edge) continue;
        const left = x > 0 ? x - 1 : x;
        const right = x < width - 1 ? x + 1 : x;
        const spanX = right - left || 1;
        // Cuánto del píxel queda dentro de la zona medida.
        let alpha = 1;
        if (k < 0.5 + edge) {
          const kx = (known[right] - known[left]) / spanX;
          const ky = (below.known[x] - above.known[x]) / spanY;
          const slope = Math.sqrt(kx * kx + ky * ky);
          alpha = slope > 1e-6 ? 0.5 + (k - 0.5) / slope : k >= 0.5 ? 1 : 0;
          if (alpha <= 0) continue;
          if (alpha > 1) alpha = 1;
        }
        const d = dist[x];
        // Cuántos metros cambia la distancia de un píxel al siguiente: con eso, a qué fracción de píxel pasa cada corte.
        const dx = (dist[right] - dist[left]) / spanX;
        const dy = (below.meters[x] - above.meters[x]) / spanY;
        const slope = Math.sqrt(dx * dx + dy * dy);
        let level = 0;
        while (level < steps && d > cuts[level]) level++;
        if (level < fromLevel) {
          // Bajo el umbral: solo la parte del píxel que lo pasa, con el color del primer paso pintado.
          const over = slope > 1e-6 ? 0.5 - (floor - d) / slope : 0;
          if (over <= 0) continue;
          alpha *= over;
          level = fromLevel;
          data[i] = red[level];
          data[i + 1] = green[level];
          data[i + 2] = blue[level];
          data[i + 3] = alpha * 255;
          continue;
        }
        let r = red[level];
        let g = green[level];
        let b = blue[level];
        if (slope > 1e-6) {
          // La parte del píxel que ya pasó al paso siguiente, o que sigue en el anterior.
          const next = level < steps ? 0.5 - (cuts[level] - d) / slope : 0;
          const prev = level > 0 ? 0.5 - (d - cuts[level - 1]) / slope : 0;
          if (next > 0) {
            const m = next > 1 ? 1 : next;
            r += (red[level + 1] - r) * m;
            g += (green[level + 1] - g) * m;
            b += (blue[level + 1] - b) * m;
          } else if (prev > 0) {
            const m = prev > 1 ? 1 : prev;
            if (level === fromLevel) {
              // El paso anterior no se pinta: esa parte del píxel queda transparente.
              alpha *= 1 - m;
            } else {
              r += (red[level - 1] - r) * m;
              g += (green[level - 1] - g) * m;
              b += (blue[level - 1] - b) * m;
            }
          }
        }
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = alpha * 255;
      }
    }
  }

  return { width, height, data, south, north, west, east, paint };
}
