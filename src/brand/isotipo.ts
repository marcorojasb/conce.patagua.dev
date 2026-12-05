// Isotipo del visor (manual: /wiki/sistema-grafico): la «C» de Conce
// dibujada como un recorrido del mapa, un trazo que da tres cuartos de vuelta
// y termina en un paradero (disco con centro, como las paradas del mapa). Se
// construye aquí, en una grilla de 48, para que el header, los íconos de la
// app, los archivos de public/brand y el manual salgan de la misma geometría.

/** Colores de marca. La interfaz usa los tokens de index.css; estos son solo para la marca. */
export const BRAND_COLORS = {
  /** Tinta: el --foreground del tema claro. */
  tinta: '#09090b',
  papel: '#ffffff',
  /** Gris del dominio en el logotipo (zinc 500 en claro, zinc 400 en oscuro). */
  dominio: '#71717a',
  dominioNegativo: '#a1a1aa',
  /** Turquesa Biobío: el paradero del isotipo en la versión a color, sobre tinta. */
  turquesa: '#2dd4bf',
  /** La misma, oscurecida para fondos claros (3,7:1 sobre papel). */
  turquesaPapel: '#0d9488',
} as const;

/** Construcción del isotipo, en unidades de la grilla de 48. */
export const ISOTIPO_GEOMETRY = {
  grid: 48,
  /** Radio del eje del trazo. */
  radius: 14,
  /** Ancho del trazo. */
  stroke: 7,
  /** Abertura de la C, hacia la derecha, en grados. */
  opening: 70,
  /** Paradero: radio del disco y de su centro. El radio del disco es la medida x del resguardo. */
  stopRadius: 6.5,
  stopHole: 2.75,
} as const;

const fmt = (n: number) => String(Math.round(n * 100) / 100);

function polar(r: number, deg: number): [number, number] {
  const c = ISOTIPO_GEOMETRY.grid / 2;
  const a = (deg * Math.PI) / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)];
}

function circle([cx, cy]: [number, number], r: number, clockwise: boolean): string {
  const sweep = clockwise ? 1 : 0;
  return `M${fmt(cx + r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(cx - r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 ${sweep} ${fmt(cx + r)} ${fmt(cy)}Z`;
}

/**
 * El trazo de la C, de la punta de arriba (redonda) al paradero de abajo. Su
 * extremo de abajo termina recto dentro del disco, a W/2 del centro del
 * paradero: así el centro hueco nunca queda tapado por el trazo.
 */
function band(): string {
  const { radius: R, stroke: W, opening } = ISOTIPO_GEOMETRY;
  const ro = R + W / 2;
  const ri = R - W / 2;
  const top = -opening / 2;
  const bottom = opening / 2 + (W / 2 / R) * (180 / Math.PI);
  const [x1, y1] = polar(ro, top);
  const [x2, y2] = polar(ro, bottom);
  const [x3, y3] = polar(ri, bottom);
  const [x4, y4] = polar(ri, top);
  // Antihorario en pantalla (sweep 0) por fuera y de vuelta por dentro.
  return (
    `M${fmt(x1)} ${fmt(y1)}A${fmt(ro)} ${fmt(ro)} 0 1 0 ${fmt(x2)} ${fmt(y2)}L${fmt(x3)} ${fmt(y3)}` +
    `A${fmt(ri)} ${fmt(ri)} 0 1 1 ${fmt(x4)} ${fmt(y4)}A${fmt(W / 2)} ${fmt(W / 2)} 0 0 0 ${fmt(x1)} ${fmt(y1)}Z`
  );
}

export const ISOTIPO_STOP_CENTER = polar(ISOTIPO_GEOMETRY.radius, ISOTIPO_GEOMETRY.opening / 2);

/**
 * Isotipo de una tinta (regla nonzero): trazo y disco en el mismo sentido,
 * centro del paradero al revés, hueco.
 */
export const ISOTIPO_PATH =
  band() + circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopRadius, false) + circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopHole, true);

/** Versión a color: el trazo, el aro del paradero (turquesa) y su centro (del color del trazo). */
export const ISOTIPO_COLOR_PARTS = {
  band: band(),
  ring: circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopRadius, false) + circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopHole, true),
  center: circle(ISOTIPO_STOP_CENTER, ISOTIPO_GEOMETRY.stopHole, false),
};

/** Caja de lo dibujado (sin el resguardo), en la grilla de 48. */
export const ISOTIPO_BOUNDS = (() => {
  const { grid, radius: R, stroke: W, stopRadius } = ISOTIPO_GEOMETRY;
  const c = grid / 2;
  const ro = R + W / 2;
  return { x0: c - ro, y0: c - ro, x1: ISOTIPO_STOP_CENTER[0] + stopRadius, y1: c + ro };
})();
