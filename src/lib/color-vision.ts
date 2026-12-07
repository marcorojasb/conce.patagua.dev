// Cómo ve un color una persona con daltonismo, y cuánto se distinguen dos
// colores: para probar las escalas de datos del mapa (map-theme.test.ts) y
// mostrarlas en el manual (/wiki/sistema-grafico-interfaz). Sin datos ni
// dependencias: lo puede importar el wiki.
//
// La simulación es la de Machado, Oliveira y Fernandes (2009) con severidad
// 1 (la forma más fuerte de cada tipo), aplicada en sRGB lineal. La distancia
// es la euclidiana en OKLab (Björn Ottosson): 0,02 es apenas visible y una
// escala del mapa pide bastante más entre pasos vecinos.

export type ColorVision = 'normal' | 'protan' | 'deutan' | 'tritan';

export const COLOR_VISION_LABEL: Record<ColorVision, string> = {
  normal: 'Visión típica',
  protan: 'Protanopía (rojo)',
  deutan: 'Deuteranopía (verde)',
  tritan: 'Tritanopía (azul)',
};

type Rgb = readonly [number, number, number];

const MACHADO: Record<Exclude<ColorVision, 'normal'>, readonly [Rgb, Rgb, Rgb]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (c: number) => Math.min(1, Math.max(0, c));

/** `#rrggbb` a canales 0..1. */
function hexToRgb(hex: string): Rgb {
  const n = /^#([0-9a-f]{6})$/i.exec(hex.trim())?.[1];
  if (!n) throw new Error(`Color no es #rrggbb: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255) as unknown as Rgb;
}

function rgbToHex(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** El color como lo vería alguien con ese tipo de daltonismo. */
export function simulateColorVision(hex: string, vision: ColorVision): string {
  if (vision === 'normal') return hex.toLowerCase();
  const lin = hexToRgb(hex).map(toLinear);
  const out = MACHADO[vision].map((row) => clamp01(row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]));
  return rgbToHex(out.map(fromLinear) as unknown as Rgb);
}

/** OKLab de un `#rrggbb`. */
export function oklab(hex: string): Rgb {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Distancia entre dos colores en OKLab. */
export function colorDistance(a: string, b: string): number {
  const [l1, a1, b1] = oklab(a);
  const [l2, a2, b2] = oklab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** El color pintado con esa opacidad sobre un fondo, como lo mezcla el navegador (en sRGB). */
export function blendOver(hex: string, background: string, alpha: number): string {
  const top = hexToRgb(hex);
  const bottom = hexToRgb(background);
  return rgbToHex(top.map((c, i) => c * alpha + bottom[i] * (1 - alpha)) as unknown as Rgb);
}

export const COLOR_VISIONS: readonly ColorVision[] = ['normal', 'protan', 'deutan', 'tritan'];

/**
 * La menor distancia OKLab entre dos pasos cualesquiera de una escala, vista
 * con ese tipo de visión: quien mira el mapa compara un color con todos los
 * de la leyenda, no solo con sus vecinos. En una escala bien ordenada es la
 * de dos vecinos; en una de verde a rojo pueden ser los extremos.
 */
export function minStepDistance(colors: readonly string[], vision: ColorVision): number {
  const seen = colors.map((c) => simulateColorVision(c, vision));
  let min = Infinity;
  for (let i = 0; i < seen.length; i++) {
    for (let j = i + 1; j < seen.length; j++) min = Math.min(min, colorDistance(seen[i], seen[j]));
  }
  return min;
}
