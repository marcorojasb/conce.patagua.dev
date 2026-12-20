// Presupuesto de texto de la pantalla (AGENTS.md, «Mostrar antes que
// escribir»; manual, Redacción): cuántas palabras y oraciones puede tener un
// bloque de texto según dónde está. Lo usa smoke-texts.ts sobre lo que el
// visor y el wiki dibujan de verdad, con los textos ya armados (una frase
// hecha de varias piezas cuenta entera).
//
// Las zonas:
// - `pantalla`: todo lo que se ve sin abrir nada que diga «leer más»: fichas,
//   avisos, filas, controles y globos del mapa. Nombra y da datos.
// - `lectura`: lo que se abre para leer la explicación: «Sobre estos datos»
//   (`data-about-data`), Fuentes de datos y Privacidad (`data-reading`).
// - `wiki`: lo de un artículo o la portada del wiki (su `main`); el índice y la
//   cabecera del wiki se miden como pantalla.

export type TextZone = 'pantalla' | 'lectura' | 'wiki';

export interface TextLimit {
  /** Palabras de un bloque (un renglón, un párrafo, una celda). */
  words: number;
  /** Oraciones de un bloque. */
  sentences: number;
}

export const TEXT_LIMITS: Record<TextZone, TextLimit> = {
  // Un rótulo, un dato o una frase de estado. Más que eso ya explica: va a «Sobre estos datos».
  pantalla: { words: 16, sentences: 1 },
  // Un párrafo de lectura corto; lo que enumera va en lista o tabla.
  lectura: { words: 60, sentences: 3 },
  // Un párrafo de wiki; lo que tiene cifras en serie va en tabla, ficha o gráfico.
  wiki: { words: 90, sentences: 5 },
};

/** Una palabra es lo que va entre espacios y tiene una letra o una cifra («05:00–22:00» es una, «·» ninguna). */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

// Abreviaturas en minúscula que llevan punto sin cerrar la oración («Lientur esq. Freire», «aprox. 5 min»).
const LOWER_ABBREVIATIONS = new Set(['esq', 'aprox', 'etc', 'art', 'arts', 'km', 'min', 'pág', 'núm', 'vs', 'dpto', 'depto', 'ej']);

/**
 * Oraciones: un punto, un signo de cierre o de interrogación seguido de otra que empieza. Para no cortar en los
 * nombres abreviados de calles y paraderos («Pta. Los Leones», «Term. Collao», «D.Ex. 3720/2025»), un punto cierra
 * solo detrás de una palabra en minúscula que no es abreviatura, de una en mayúscula de cinco letras o más, o de una
 * cifra, un paréntesis o unas comillas.
 */
export function countSentences(text: string): number {
  let count = 1;
  for (const match of text.matchAll(/(\S+?)([.!?…])\s+(?=[\p{Lu}¿¡«\d])/gu)) {
    const [, before, mark] = match;
    const word = before.replace(/^[(«"“¿¡]+/u, '');
    if (mark !== '.') count++;
    else if (/[\d)»"”%]$/u.test(word)) count++;
    else if (/^\p{Ll}[\p{Ll}]*$/u.test(word) && !LOWER_ABBREVIATIONS.has(word)) count++;
    else if (/^\p{Lu}\p{Ll}{4,}$/u.test(word)) count++;
  }
  return countWords(text) === 0 ? 0 : count;
}

export interface TextBlock {
  text: string;
  zone: TextZone;
}

export interface TextExcess {
  words: number;
  sentences: number;
  limit: TextLimit;
}

/** Lo que el bloque se pasa de su zona, o null si cabe. */
export function textExcess(block: TextBlock): TextExcess | null {
  const limit = TEXT_LIMITS[block.zone];
  const words = countWords(block.text);
  const sentences = countSentences(block.text);
  return words > limit.words || sentences > limit.sentences ? { words, sentences, limit } : null;
}

/**
 * La clave de un texto en la base de lo que ya estaba (`smoke-texts.baseline.json`): la
 * pantalla, la zona y el comienzo del texto con las cifras como «#», para que un número que
 * cambia (minutos, paraderos, fechas) no lo vuelva otro.
 */
export function textKey(state: string, block: TextBlock): string {
  const start = block.text.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 70);
  return `${state} · ${block.zone} · ${start}`;
}
