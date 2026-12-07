// Nombres del directorio del Mineduc, que vienen en mayúsculas, escritos como
// se leen. Las tildes quedan como vienen: el directorio las pone a veces.

// Palabras que van en minúscula dentro del nombre. Los artículos solo después
// de una preposición («San Pedro de la Paz»): si no, son parte del nombre
// propio («Colegio Los Cóndores»).
const SMALL = new Set(['de', 'del', 'y', 'e', 'en', 'para', 'con', 'al']);
const ARTICLES = new Set(['el', 'la', 'los', 'las']);
// Siglas que el directorio escribe en mayúscula y deben quedar así.
const KEEP_UPPER = new Set(['INSUCO', 'CEIA', 'SLEP', 'UCSC', 'UDEC', 'INACAP', 'DUOC', 'UC', 'TP', 'HC', 'CFT', 'ENAP', 'ASMAR', 'ADV']);
const ROMAN = /^(?=[IVXLC]+$)C{0,3}(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;

/** «LICEO TÉCNICO FEMENINO A-29 DE CONCEPCIÓN» → «Liceo Técnico Femenino A-29 de Concepción». */
export function schoolName(raw: string): string {
  const words = raw.trim().replace(/\s+/g, ' ').split(' ');
  return words
    .map((word, i) => {
      if (/\d/.test(word) || KEEP_UPPER.has(word) || (word.length > 1 && ROMAN.test(word))) return word;
      const lower = word.toLocaleLowerCase('es');
      if (i > 0 && SMALL.has(lower)) return lower;
      if (i > 0 && ARTICLES.has(lower) && SMALL.has(words[i - 1].toLocaleLowerCase('es'))) return lower;
      // «O'HIGGINS», «JUAN-PABLO»: mayúscula después de apóstrofo o guion.
      return lower.replace(/(^|['’\-(".])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase('es'));
    })
    .join(' ');
}

