// Desplazar una línea hacia su derecha, en píxeles de pantalla (y hacia abajo).
// La capa de velocidad lo usa para separar los dos sentidos de una calle: un
// tramo va de un paradero al siguiente, así que su orden es el de avance y su
// derecha es la pista por la que va la micro (en Chile se maneja por la
// derecha).

export interface XY {
  x: number;
  y: number;
}

/**
 * Copia de `points` corrida `distance` px a la derecha del sentido de avance.
 * En cada vértice se usa la bisectriz de los dos tramos que llegan, alargada
 * para mantener la distancia en la curva hasta `miterLimit` veces (un giro
 * cerrado no se dispara). Los puntos repetidos toman la dirección del vecino.
 */
export function offsetPath(points: readonly XY[], distance: number, miterLimit = 2): XY[] {
  const n = points.length;
  if (n < 2 || distance === 0) return points.map((p) => ({ x: p.x, y: p.y }));

  // Normal derecha de cada tramo (null si sus dos puntos son el mismo).
  const normals: Array<XY | null> = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const length = Math.hypot(dx, dy);
    normals.push(length > 1e-9 ? { x: -dy / length, y: dx / length } : null);
  }
  for (let i = 1; i < normals.length; i++) normals[i] ??= normals[i - 1];
  for (let i = normals.length - 2; i >= 0; i--) normals[i] ??= normals[i + 1];
  if (!normals[0]) return points.map((p) => ({ x: p.x, y: p.y }));

  const out: XY[] = [];
  for (let i = 0; i < n; i++) {
    const before = normals[Math.max(0, i - 1)]!;
    const after = normals[Math.min(normals.length - 1, i)]!;
    let mx = before.x + after.x;
    let my = before.y + after.y;
    const length = Math.hypot(mx, my);
    if (length < 1e-9) {
      // Media vuelta: se usa la normal del tramo que sigue.
      mx = after.x;
      my = after.y;
    } else {
      mx /= length;
      my /= length;
    }
    const cosHalf = mx * after.x + my * after.y;
    const scale = Math.min(1 / Math.max(cosHalf, 1e-6), miterLimit);
    out.push({ x: points[i].x + mx * distance * scale, y: points[i].y + my * distance * scale });
  }
  return out;
}
