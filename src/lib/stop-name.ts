// Los nombres de paradero tal como los publica el GTFS de la DTPR, con un solo
// arreglo de forma: 26 vienen enteros en mayúsculas («INES DE SUAREZ») y en
// la ficha, la búsqueda y el planificador gritaban al lado de los demás. Se
// pasan a mayúscula inicial al cargar los datos (src/data/gtfs-stops.ts), sin
// tocar el archivo generado. Las tildes que faltan no se inventan.

/** Siglas que siguen en mayúsculas. */
const ACRONYMS = new Set(['JJVV', 'CESFAM', 'CECOF', 'UDLA', 'UNAB', 'YMCA']);
/** Palabras que van en minúscula dentro del nombre. */
const MINOR = new Set(['a', 'al', 'de', 'del', 'e', 'el', 'en', 'la', 'las', 'lo', 'los', 'y']);

const LETTERS = /\p{L}/gu;

function isShouting(name: string): boolean {
  const letters = name.match(LETTERS)?.join('') ?? '';
  return letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
}

/**
 * «INES DE SUAREZ» → «Ines de Suarez», «JJVV COSMITO» → «JJVV Cosmito»,
 * «RUBEN HURTADO A» → «Ruben Hurtado A» (la letra final es el lado de la
 * calle). Un nombre que no viene entero en mayúsculas queda igual.
 */
export function tidyStopName(name: string): string {
  if (!isShouting(name)) return name;
  const words = name.split(' ');
  return words
    .map((word, i) => {
      if (ACRONYMS.has(word)) return word;
      const lower = word.toLowerCase();
      // Letra suelta al final: el lado o la vereda («A», «B»).
      if (i > 0 && i === words.length - 1 && /^\p{L}$/u.test(word)) return word;
      if (i > 0 && MINOR.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}
