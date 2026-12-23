// Isotipo del visor (manual: /wiki/sistema-grafico): la «C» de Conce dibujada
// como una línea del plano de la red. Tramos rectos y chaflanes a 45° (como el
// plano esquemático), punta redonda arriba y, abajo, la línea termina en un
// paradero (disco con centro hueco, como las paradas del mapa). Se construye
// aquí, en una grilla de 48, para que la cabecera, los íconos de la app, los
// archivos de public/brand y el manual salgan de la misma geometría.

/** Colores de marca. La interfaz usa los tokens de index.css; estos son solo para la marca y las piezas. */
export const BRAND_COLORS = {
  /** Tinta río: el --foreground del tema claro, un azul casi negro. */
  tinta: '#0b1d2a',
  papel: '#ffffff',
  /** Noche: el --background del tema oscuro. */
  noche: '#0b1620',
  /** Gris pizarra del dominio en el logotipo (sobre papel) y su versión sobre tinta. */
  dominio: '#64748b',
  dominioNegativo: '#94a3b8',
  /** Turquesa Biobío: la línea del isotipo sobre tinta o noche. */
  turquesa: '#2dd4bf',
  /** La misma, oscurecida para fondos claros (3,7:1 sobre papel). */
  turquesaPapel: '#0d9488',
} as const;

/** Construcción del isotipo, en unidades de la grilla de 48. */
export const ISOTIPO_GEOMETRY = {
  grid: 48,
  /** Ancho de la línea. */
  stroke: 7,
  /** Eje vertical de la C (x) y ejes de sus tramos de arriba y de abajo (y). */
  left: 11,
  top: 9.5,
  bottom: 35.5,
  /** Lado del chaflán a 45° en cada esquina, medido en el eje. */
  chamfer: 7,
  /** Donde termina el tramo de arriba (centro de su punta redonda) y el centro del paradero, en x. */
  end: 34,
  /** Paradero: radio del disco y de su centro. El radio del disco es la medida x del resguardo. */
  stopRadius: 6.5,
  stopHole: 2.75,
} as const;

const fmt = (n: number) => String(Math.round(n * 100) / 100);

type Point = [number, number];

function circle([cx, cy]: Point, r: number, clockwise: boolean): string {
  const sweep = clockwise ? 1 : 0;
  return `M${fmt(cx + r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(cx - r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(cx + r)} ${fmt(cy)}Z`;
}

/** Eje de la línea: de la punta de arriba al paradero de abajo, en el sentido del dibujo. */
function axis(): Point[] {
  const { left: x, top, bottom, chamfer: c, end } = ISOTIPO_GEOMETRY;
  return [
    [end, top],
    [x + c, top],
    [x, top + c],
    [x, bottom - c],
    [x + c, bottom],
    [end, bottom],
  ];
}

/** Eje de la línea, para dibujar la construcción en el manual. */
export const ISOTIPO_AXIS: readonly Point[] = axis();

export const ISOTIPO_STOP_CENTER: Point = [ISOTIPO_GEOMETRY.end, ISOTIPO_GEOMETRY.bottom];

const unit = ([ax, ay]: Point, [bx, by]: Point): Point => {
  const l = Math.hypot(bx - ax, by - ay);
  return [(bx - ax) / l, (by - ay) / l];
};

/**
 * Contorno de la línea con su ancho: por fuera, esquinas redondas (radio W/2,
 * como un trazo con `stroke-linejoin: round`); por dentro, en ángulo. La punta
 * de arriba es redonda; la de abajo termina recta dentro del disco, a W/2 del
 * centro del paradero: así el centro hueco nunca queda tapado por la línea.
 */
function band(): string {
  const h = ISOTIPO_GEOMETRY.stroke / 2;
  const pts = axis();
  pts[pts.length - 1] = [ISOTIPO_GEOMETRY.end - h, ISOTIPO_GEOMETRY.bottom];
  const dirs = pts.slice(1).map((p, i) => unit(pts[i], p));
  // Normal hacia afuera de la C: el eje gira siempre hacia el mismo lado, así
  // que la misma normal del sentido del dibujo, (x, y) → (−y, x), es la de afuera.
  const out = dirs.map(([dx, dy]): Point => [-dy, dx]);
  const off = (p: Point, n: Point, s: number): Point => [p[0] + n[0] * h * s, p[1] + n[1] * h * s];
  const outer: string[] = [];
  outer.push(`M${fmt(off(pts[0], out[0], 1)[0])} ${fmt(off(pts[0], out[0], 1)[1])}`);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = off(pts[i], out[i - 1], 1);
    const b = off(pts[i], out[i], 1);
    outer.push(`L${fmt(a[0])} ${fmt(a[1])}A${fmt(h)} ${fmt(h)} 0 0 0 ${fmt(b[0])} ${fmt(b[1])}`);
  }
  const last = pts.length - 1;
  const endOut = off(pts[last], out[last - 1], 1);
  const endIn = off(pts[last], out[last - 1], -1);
  outer.push(`L${fmt(endOut[0])} ${fmt(endOut[1])}L${fmt(endIn[0])} ${fmt(endIn[1])}`);
  // Por dentro, de vuelta: cada esquina es el cruce de los dos tramos corridos W/2 hacia adentro.
  for (let i = last - 1; i >= 1; i--) {
    const [ax, ay] = off(pts[i], out[i - 1], -1);
    const [bx, by] = off(pts[i], out[i], -1);
    const [d1x, d1y] = dirs[i - 1];
    const [d2x, d2y] = dirs[i];
    // a + t·d1 = b + s·d2
    const det = d1x * -d2y - d1y * -d2x;
    const t = ((bx - ax) * -d2y - (by - ay) * -d2x) / det;
    outer.push(`L${fmt(ax + t * d1x)} ${fmt(ay + t * d1y)}`);
  }
  const startIn = off(pts[0], out[0], -1);
  const startOut = off(pts[0], out[0], 1);
  outer.push(`L${fmt(startIn[0])} ${fmt(startIn[1])}A${fmt(h)} ${fmt(h)} 0 0 0 ${fmt(startOut[0])} ${fmt(startOut[1])}Z`);
  return outer.join('');
}

/**
 * Isotipo de una tinta (regla nonzero): la línea y el disco en el mismo
 * sentido, centro del paradero al revés, hueco.
 */
export const ISOTIPO_PATH =
  band() + circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopRadius, false) + circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopHole, true);

/** Versión a color: la línea (turquesa) y el paradero con su centro hueco (del color del texto). */
export const ISOTIPO_COLOR_PARTS = {
  band: band(),
  ring: circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopRadius, false) + circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopHole, true),
};

/** Caja de lo dibujado (sin el resguardo), en la grilla de 48. */
export const ISOTIPO_BOUNDS = (() => {
  const { stroke: W, left, top, stopRadius } = ISOTIPO_GEOMETRY;
  return {
    x0: left - W / 2,
    y0: top - W / 2,
    x1: ISOTIPO_STOP_CENTER[0] + stopRadius,
    y1: ISOTIPO_STOP_CENTER[1] + stopRadius,
  };
})();
