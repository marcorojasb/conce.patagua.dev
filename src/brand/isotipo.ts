// Isotipo del visor (manual: /wiki/sistema-grafico): la placa de la marca, un
// cuadrado de esquinas redondeadas con la «C» de Conce, como la insignia de
// una línea reducida a su inicial. Va solo donde la insignia entera no cabe
// (favicon, ícono de la app). Se construye aquí, en una grilla de 48, para que
// los íconos, los archivos de public/brand y el manual salgan de la misma
// geometría.

/** Colores de marca. La interfaz usa los tokens de index.css; estos son solo para la marca y las piezas. */
export const BRAND_COLORS = {
  /** Tinta: el --foreground del tema claro y el fondo de la cabecera. */
  tinta: '#09090b',
  papel: '#ffffff',
  /** Gris de la dirección junto a la insignia (zinc 500 sobre papel, zinc 400 sobre tinta). */
  dominio: '#71717a',
  dominioNegativo: '#a1a1aa',
  /** Turquesa Biobío: la insignia y la placa sobre tinta, con letras en tinta. */
  turquesa: '#2dd4bf',
  /** La misma, más oscura, sobre fondos claros, con letras en papel. */
  turquesaPapel: '#0d9488',
} as const;

/** Construcción del isotipo, en unidades de la grilla de 48. */
export const ISOTIPO_GEOMETRY = {
  grid: 48,
  /** Lado de la placa y radio de sus esquinas; el margen hasta la grilla es el resguardo. */
  plate: 38,
  plateRadius: 7,
  /** Centro y radio del eje de la «C», corrido a la derecha para que se vea centrada (la abertura pesa menos). */
  cx: 24.75,
  cy: 24,
  radius: 9.6,
  /** Ancho del trazo de la «C», con puntas redondas. */
  stroke: 5.6,
  /** Abertura de la «C», hacia la derecha, en grados. */
  opening: 90,
} as const;

const fmt = (n: number) => String(Math.round(n * 100) / 100);

type Point = [number, number];

const polar = (r: number, deg: number): Point => {
  const { cx, cy } = ISOTIPO_GEOMETRY;
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const pt = ([x, y]: Point) => `${fmt(x)} ${fmt(y)}`;

/** Placa: cuadrado con esquinas redondeadas, en el sentido de las agujas del reloj. */
function plate(): string {
  const { grid, plate: s, plateRadius: r } = ISOTIPO_GEOMETRY;
  const x = (grid - s) / 2;
  const y = x;
  return (
    `M${fmt(x + r)} ${fmt(y)}H${fmt(x + s - r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + s)} ${fmt(y + r)}` +
    `V${fmt(y + s - r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + s - r)} ${fmt(y + s)}` +
    `H${fmt(x + r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x)} ${fmt(y + s - r)}` +
    `V${fmt(y + r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + r)} ${fmt(y)}Z`
  );
}

/**
 * Contorno de la «C» con su ancho: tres cuartos de vuelta por la izquierda,
 * de la punta de arriba a la de abajo, con puntas redondas. Va en contra de las
 * agujas del reloj: sobre la placa (regla nonzero) queda hueca.
 */
function letterC(): string {
  const { radius: r, stroke, opening } = ISOTIPO_GEOMETRY;
  const h = stroke / 2;
  const a = opening / 2;
  const outerStart = polar(r + h, -a);
  const outerEnd = polar(r + h, a);
  const innerEnd = polar(r - h, a);
  const innerStart = polar(r - h, -a);
  return (
    `M${pt(outerStart)}A${fmt(r + h)} ${fmt(r + h)} 0 1 0 ${pt(outerEnd)}` +
    `A${fmt(h)} ${fmt(h)} 0 0 0 ${pt(innerEnd)}` +
    `A${fmt(r - h)} ${fmt(r - h)} 0 1 1 ${pt(innerStart)}` +
    `A${fmt(h)} ${fmt(h)} 0 0 0 ${pt(outerStart)}Z`
  );
}

/** Isotipo de una tinta (regla nonzero): la placa con la «C» hueca. */
export const ISOTIPO_PATH = plate() + letterC();

/** Versión a color: la placa (turquesa) y la «C» encima (papel o tinta). */
export const ISOTIPO_COLOR_PARTS = {
  plate: plate(),
  letter: letterC(),
};

/** Caja de lo dibujado (la placa, sin el resguardo), en la grilla de 48. */
export const ISOTIPO_BOUNDS = (() => {
  const { grid, plate: s } = ISOTIPO_GEOMETRY;
  const x0 = (grid - s) / 2;
  return { x0, y0: x0, x1: x0 + s, y1: x0 + s };
})();
