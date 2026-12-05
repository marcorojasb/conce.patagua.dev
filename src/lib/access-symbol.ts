// Símbolo Internacional de Accesibilidad (ISO 7001): silla de ruedas blanca
// sobre un cuadrado azul, como lo pide el Manual de Normas Gráficas del DTPM
// (2024, capítulo Buses) para los adhesivos de acceso en silla de ruedas. Lo
// dibujan igual el mapa (canvas, con Path2D) y la interfaz (SVG,
// access-symbol.tsx), con la misma geometría. No copia archivos del manual:
// los trazos son propios y siguen las proporciones del pictograma.
//
// Trazos en una caja de 24 × 24: cabeza, tronco con asiento, pierna y pie,
// brazo y la rueda abierta arriba a la derecha.

/** «Azul adhesivos» del manual (Pantone 294C, como sale en el kit gráfico): el blanco encima llega a 12:1. */
export const ACCESS_BLUE = '#203864';

export const ACCESS_SYMBOL_VIEWBOX = 24;

/** Dónde va la figura dentro del cuadrado: escala y desplazamiento, en unidades de la caja (centrada, ~86 % de alto). */
export const ACCESS_GLYPH = { scale: 0.9, tx: 0.82, ty: 1.1 } as const;

/** Cabeza: centro y radio. */
export const ACCESS_HEAD = { cx: 9.3, cy: 3.6, r: 2.1 } as const;

/** Trazos blancos (ancho en unidades de la caja). */
export const ACCESS_STROKES: ReadonlyArray<{ d: string; width: number }> = [
  // Tronco algo inclinado, asiento, pierna y pie.
  { d: 'M8.9 6.4L9.6 13.8H15.8L17.8 19H20.2', width: 2.6 },
  // Brazo.
  { d: 'M9.2 9.9H15.2', width: 2.3 },
  // Rueda: arco de 5,5 de radio con centro en (10, 16.1), abierto arriba a la derecha.
  { d: wheelPath(10, 16.1, 5.5, 12, 242), width: 2.3 },
];

/** Arco de `from` a `to` grados (0 = derecha, sentido horario), como trazo SVG. */
function wheelPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const point = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  };
  const large = to - from > 180 ? 1 : 0;
  return `M${point(from)}A${r} ${r} 0 ${large} 1 ${point(to)}`;
}

let strokePaths: Path2D[] | null = null;

/**
 * Pinta el símbolo en un cuadrado de lado `size` con esquina superior
 * izquierda en (x, y): fondo azul con un filo blanco que lo despega de lo que
 * tenga debajo, y la figura blanca. Sin Path2D (pruebas en Node) pinta solo
 * el cuadrado.
 */
export function paintAccessSymbol(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const corner = size * 0.18;
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, size, size, corner);
  else ctx.rect(x, y, size, size);
  ctx.fillStyle = ACCESS_BLUE;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  if (typeof Path2D !== 'undefined') {
    strokePaths ??= ACCESS_STROKES.map((s) => new Path2D(s.d));
    const unit = size / ACCESS_SYMBOL_VIEWBOX;
    ctx.translate(x + ACCESS_GLYPH.tx * unit, y + ACCESS_GLYPH.ty * unit);
    ctx.scale(ACCESS_GLYPH.scale * unit, ACCESS_GLYPH.scale * unit);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(ACCESS_HEAD.cx, ACCESS_HEAD.cy, ACCESS_HEAD.r, 0, Math.PI * 2);
    ctx.fill();
    ACCESS_STROKES.forEach((s, i) => {
      ctx.lineWidth = s.width;
      ctx.stroke(strokePaths![i]);
    });
  }
  ctx.restore();
}
