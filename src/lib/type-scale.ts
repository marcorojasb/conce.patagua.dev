// Escala de letras del visor: cinco tamaños de Inter con nombre, más la letra
// de la insignia, y tres grosores. Cada uso dice su papel («text-detalle»),
// no un número suelto, para que dos cosas del mismo rango se vean iguales en
// todas las pantallas. tailwind.config.js tiene los mismos valores (la prueba
// lo exige) y el manual (Sistema gráfico › Tipografía) los muestra desde aquí.
//
// Fuera de la escala, a propósito y vigilado por type-scale.test.ts:
// - el wiki, que tiene su propia escala de lectura (16/15 px el texto);
// - los campos de texto en pantallas táctiles, a 16 px: con menos, Safari del
//   iPhone agranda la página al escribir;
// - los créditos del mapa (10 px) y las cifras dentro de una marca del mapa.

export type TypeRole = 'nota' | 'detalle' | 'cuerpo' | 'destacado' | 'titulo' | 'insignia';

export interface TypeStep {
  role: TypeRole;
  px: number;
  /** Nombre en el manual. */
  label: string;
  /** Para qué se usa. */
  use: string;
}

export const TYPE_SCALE: readonly TypeStep[] = [
  { role: 'nota', px: 11, label: 'Nota', use: 'Notas al pie, rótulos de un dato, contadores y ayudas de un campo.' },
  { role: 'detalle', px: 12, label: 'Detalle', use: 'El renglón gris bajo una fila: distancia, patente, «luego…», cuándo.' },
  { role: 'cuerpo', px: 13, label: 'Cuerpo', use: 'Filas, botones, pestañas y párrafos de una ficha.' },
  { role: 'destacado', px: 15, label: 'Destacado', use: 'Títulos de sección, la hora o los minutos de una fila y una cifra que manda.' },
  { role: 'titulo', px: 18, label: 'Título', use: 'El título de una ficha, un panel o un cuadro.' },
  { role: 'insignia', px: 22, label: 'Insignia', use: 'Solo el código en la insignia, en Roboto Condensed 700.' },
];

/**
 * Grosores: 400 normal, 500 medio (filas, botones), 600 seminegrita (títulos,
 * horas). Los títulos van en Archivo (font-display) con los mismos grosores; el
 * 700 queda para la insignia y el nombre del sitio en la cabecera, como el logotipo.
 */
export const TYPE_WEIGHTS = ['normal', 'medium', 'semibold'] as const;

export const TYPE_PX: Readonly<Record<TypeRole, number>> = Object.fromEntries(
  TYPE_SCALE.map((step) => [step.role, step.px]),
) as Record<TypeRole, number>;
