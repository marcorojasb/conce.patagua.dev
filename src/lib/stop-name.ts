// Los nombres de paradero tal como los publica el GTFS de la DTPR, con un
// arreglo de forma al cargar los datos (src/data/gtfs-stops.ts), sin tocar el
// archivo generado:
// - 26 vienen enteros en mayúsculas («INES DE SUAREZ») y en la ficha, la
//   búsqueda y el planificador gritaban al lado de los demás: pasan a
//   mayúscula inicial.
// - Unos pocos traen en minúscula un nombre propio («hacia concepción»,
//   «Colo colo», «esq alvaro Jara»): esa palabra pasa a mayúscula inicial.
// Las palabras de enlace quedan en minúscula («de», «y», «esq», «entre»), y
// también el artículo después de «de» o «hacia» («Ruta de la Madera», «hacia
// el Norte»); en otro lugar el artículo es parte del nombre y va con
// mayúscula («Plaza Los Conquistadores», «Camino El Patagual»). Las tildes
// que faltan no se inventan.

/** Siglas que siguen en mayúsculas. */
const ACRONYMS = new Set(['JJVV', 'CESFAM', 'CECOF', 'UDLA', 'UNAB', 'YMCA']);
/** Palabras de enlace: siempre en minúscula dentro del nombre. */
const CONNECTORS = new Set(['a', 'al', 'de', 'del', 'e', 'en', 'y', 'con', 'entre', 'hacia', 'sector', 'ex', 'esq', 'esq.', 'esquina']);
const ESQ = new Set(['esq', 'esq.', 'esquina']);
const ARTICLES = new Set(['el', 'la', 'las', 'lo', 'los']);
/** Después de estas, el artículo es parte de la frase, no del nombre. */
const ARTICLE_STAYS_LOWER_AFTER = new Set(['de', 'a', 'hacia', 'en', 'por', 'para', 'desde', 'hasta']);

const LETTERS = /\p{L}/gu;

function isShouting(name: string): boolean {
  const letters = name.match(LETTERS)?.join('') ?? '';
  return letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * «INES DE SUAREZ» → «Ines de Suarez», «JJVV COSMITO» → «JJVV Cosmito»,
 * «RUBEN HURTADO A» → «Ruben Hurtado A» (la letra final es el lado de la
 * calle), «Camino el Patagual hacia concepción» → «Camino El Patagual hacia
 * Concepción». En un nombre con minúsculas solo cambian las palabras que
 * vienen enteras en minúscula y «Esq»/«Esquina» en medio del nombre.
 */
export function tidyStopName(name: string): string {
  const shouting = isShouting(name);
  const words = name.split(' ');
  let previous = '';
  let phraseStart = true;
  return words
    .map((word, i) => {
      // Puntuación al inicio («(Entre», «(PF)»): se conserva y lo de adentro empieza frase.
      const [, lead, core] = /^([^\p{L}\p{N}]*)(.*)$/u.exec(word) ?? ['', '', word];
      const lower = core.toLowerCase();
      const startsPhrase = phraseStart || lead.includes('(');
      const after = previous;
      previous = lower;
      // Tras « - » empieza otra frase («Ruta de la Madera - el Madrigal»).
      phraseStart = word === '-';
      if (!/\p{L}/u.test(core)) return word;

      let out: string;
      if (ACRONYMS.has(core)) out = core;
      // Letra suelta al final: el lado o la vereda («A», «B»).
      else if (shouting && i > 0 && i === words.length - 1 && /^\p{L}$/u.test(core)) out = core;
      else if (startsPhrase) out = capitalize(lower);
      else if (CONNECTORS.has(lower)) out = lower;
      else if (ARTICLES.has(lower)) out = ARTICLE_STAYS_LOWER_AFTER.has(after) ? lower : capitalize(lower);
      else out = capitalize(lower);

      // Un nombre con minúsculas solo se corrige donde la palabra venía en
      // minúscula, más «Esq»/«Esquina» en medio («Ruben Hurtado A» sigue igual).
      if (!shouting && core !== lower && !(ESQ.has(lower) && !startsPhrase)) return word;
      return lead + out;
    })
    .join(' ');
}
