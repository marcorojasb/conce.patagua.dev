// Los nombres de paradero tal como los publica el GTFS, con un arreglo de
// forma al cargar los datos (src/data/gtfs-stops.ts), sin tocar el archivo
// generado:
// - Los que vienen enteros en mayúsculas («INES DE SUAREZ») y en la ficha, la
//   búsqueda y el planificador gritaban al lado de los demás: pasan a
//   mayúscula inicial.
// - Unos pocos traen en minúscula un nombre propio («hacia concepción»,
//   «Colo colo», «esq alvaro Jara»): esa palabra pasa a mayúscula inicial.
// Las palabras de enlace quedan en minúscula («de», «y», «esq.», «entre»), y
// también el artículo después de «de» o «hacia» («Ruta de la Madera», «hacia
// el Norte»); en otro lugar el artículo es parte del nombre y va con
// mayúscula («Plaza Los Conquistadores», «Camino El Patagual»).
//
// Desde la revisión general (8-12-2026), además (polishWord):
// - «esq», «Esq.» y «esquina» en medio del nombre son siempre «esq.» (venían
//   1.307 «esq» y 343 «esq.»), y «De»/«Del» en medio van en minúscula
//   («21 De Mayo» → «21 de Mayo»).
// - Las abreviaturas llevan su punto («Av» → «Av.», «Pje» → «Pje.») y las
//   que se leen mejor enteras se escriben enteras («Sn» → «San», «Bdo» →
//   «Bernardo», «Pque» → «Parque»).
// - Las tildes que faltan se ponen solo con la lista de WORDS: nombres y
//   palabras que el mismo GTFS escribe con tilde en otro paradero
//   («Rodriguez» 59 veces y «Rodríguez» en otros) o que no tienen otra forma
//   en castellano («Concepcion», «Maipu», «Estacion»). Una palabra que no
//   está en la lista queda como viene: no se adivina.
// - Erratas comprobadas una por una («Rodriguezz», «TERMINAR RURAL»,
//   «Treinte De Octubre»). Las dos «Parada ficticia» no llegan aquí: una
//   lleva un nombre por id y la otra ya no existe (gtfs-stops.ts).
// - «esq» pegado a los números de una dirección («Corral 958esq976») se
//   separa como en los demás: «Corral 958 esq. 976». No es una esquina de dos
//   calles sino una dirección, y stopCorner no la toma por esquina.

/** Siglas que siguen en mayúsculas. */
const ACRONYMS = new Set(['JJVV', 'CESFAM', 'CECOF', 'UDLA', 'UNAB', 'YMCA']);
/** Palabras de enlace: siempre en minúscula dentro del nombre. */
const CONNECTORS = new Set(['a', 'al', 'de', 'del', 'e', 'en', 'y', 'con', 'entre', 'hacia', 'sector', 'ex', 'esq', 'esq.', 'esquina']);
const ESQ = new Set(['esq', 'esq.', 'esquina']);
/** En medio del nombre van en minúscula aunque la fuente las traiga con mayúscula («21 De Mayo»). */
const LOWER_MID = new Set(['de', 'del']);
const ARTICLES = new Set(['el', 'la', 'las', 'lo', 'los']);
/** Después de estas, el artículo es parte de la frase, no del nombre. */
const ARTICLE_STAYS_LOWER_AFTER = new Set(['de', 'a', 'hacia', 'en', 'por', 'para', 'desde', 'hasta']);

const LETTERS = /\p{L}/gu;
/** «esq» o «esquina» pegado entre dos números («958esq976»). */
const GLUED_ESQ = /(\p{N})(esq(?:uina)?\.?)(?=\p{N})/giu;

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
export function tidyStopName(raw: string): string {
  // «958esq976»: «esq» entre dos números va suelto, como en los demás nombres.
  const name = raw.replace(GLUED_ESQ, '$1 $2 ');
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
      // minúscula, más «Esq»/«Esquina», «De»/«Del» y el artículo tras ellas
      // en medio («Ruben Hurtado A» sigue igual).
      const fixMid =
        !startsPhrase &&
        (ESQ.has(lower) ||
          LOWER_MID.has(lower) ||
          // «Treinta Y Dos», «Góngora Y Marmolejo»; al final, «Y» es el nombre de un pasaje.
          (lower === 'y' && i < words.length - 1) ||
          (ARTICLES.has(lower) && ARTICLE_STAYS_LOWER_AFTER.has(after) && after !== 'a'));
      if (!shouting && core !== lower && !fixMid) return lead + polishWord(core, startsPhrase);
      return lead + polishWord(out, startsPhrase);
    })
    .join(' ')
    .replace(PHRASES, (match) => (/higgins/i.test(match) ? 'O’Higgins' : (PHRASE_FIX[match.toLowerCase()] ?? match)))
    // «Camino A Lenga»: la preposición (la «A» sola de «Calle A» es el nombre).
    .replace(/\b(Camino|Cno\.) A (?=\p{Lu})/gu, '$1 a ');
}

/**
 * Tildes, erratas y abreviaturas de una palabra ya con su mayúscula; la
 * puntuación final se conserva («Rodriguez,» → «Rodríguez,»).
 */
function polishWord(word: string, startsPhrase: boolean): string {
  const [, core, tail] = /^(.*?)([^\p{L}\p{N}.]*)$/u.exec(word) ?? ['', word, ''];
  const lower = core.toLowerCase();
  if (!startsPhrase && ESQ.has(lower)) return 'esq.' + tail;
  const bare = core.endsWith('.') ? core.slice(0, -1) : core;
  const abbr = ABBREVIATIONS[bare];
  if (abbr) return abbr + tail;
  const fixed = WORDS[core];
  return (fixed ?? core) + tail;
}

/**
 * Las dos calles de un paradero de esquina como las dice su nombre ya
 * arreglado: «Paicaví esq. Paredes» → Paicaví y Paredes, sin el lado entre
 * paréntesis («Av. Chacabuco esq. Ongolmo (N)» → Ongolmo). Null si el nombre
 * no es de una esquina, como una dirección con dos números («Corral 958 esq.
 * 976»: la calle termina en un número y lo que cruza es solo otro). Una calle
 * con número por nombre sí cruza («O esq. 52»).
 */
export function stopCorner(name: string): { street: string; cross: string } | null {
  const match = /^(.+?)\s+esq\.\s+(.+)$/.exec(name);
  if (!match) return null;
  const street = match[1].trim();
  const cross = match[2].replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (!street || !cross) return null;
  if (/\p{N}$/u.test(street) && !/\p{L}/u.test(cross)) return null;
  return { street, cross };
}

/** Abreviaturas, con o sin punto en la fuente: siempre con el suyo. */
const ABBREVIATIONS: Record<string, string> = {
  Av: 'Av.',
  Avda: 'Av.',
  Pje: 'Pje.',
  Psje: 'Pje.',
  Gral: 'Gral.',
  Sta: 'Sta.',
  Sto: 'Sto.',
  Sgto: 'Sgto.',
  Dr: 'Dr.',
  Univ: 'Univ.',
  Cno: 'Cno.',
  Pto: 'Pto.',
  Pdte: 'Pdte.',
  Mons: 'Mons.',
  Alte: 'Alte.',
  Nte: 'Nte.',
  Ote: 'Ote.',
  Pte: 'Pte.',
  // Las que se leen mejor enteras.
  Sn: 'San',
  Bdo: 'Bernardo',
  Cp: 'Capitán',
  Nva: 'Nueva',
  Pque: 'Parque',
};

/**
 * Palabras con su tilde (el GTFS las escribe así en otros paraderos, o no
 * tienen otra forma) y erratas comprobadas. Solo la palabra exacta, con su
 * mayúscula inicial.
 */
const WORDS: Record<string, string> = {
  // Tildes
  Abdon: 'Abdón',
  Alamos: 'Álamos',
  Alarcon: 'Alarcón',
  Alvaro: 'Álvaro',
  Americo: 'Américo',
  Andalien: 'Andalién',
  Andres: 'Andrés',
  Angel: 'Ángel',
  Anibal: 'Aníbal',
  Atletico: 'Atlético',
  Aviacion: 'Aviación',
  Bahia: 'Bahía',
  Bastias: 'Bastías',
  Belen: 'Belén',
  Belgica: 'Bélgica',
  Benjamin: 'Benjamín',
  Bergantin: 'Bergantín',
  Biobio: 'Biobío',
  Biotren: 'Biotrén',
  Bolivar: 'Bolívar',
  Bretana: 'Bretaña',
  Caiquen: 'Caiquén',
  Callejon: 'Callejón',
  Canete: 'Cañete',
  Capellan: 'Capellán',
  Capitan: 'Capitán',
  Castellon: 'Castellón',
  Caupolican: 'Caupolicán',
  Chacon: 'Chacón',
  Chaiten: 'Chaitén',
  Chillan: 'Chillán',
  Clinica: 'Clínica',
  Clinico: 'Clínico',
  Colon: 'Colón',
  Concepcion: 'Concepción',
  Cristobal: 'Cristóbal',
  Curico: 'Curicó',
  Dario: 'Darío',
  Diaz: 'Díaz',
  Duran: 'Durán',
  Egana: 'Egaña',
  Ejercito: 'Ejército',
  Electrica: 'Eléctrica',
  Errazuriz: 'Errázuriz',
  Escuadron: 'Escuadrón',
  Espana: 'España',
  Espanol: 'Español',
  Estacion: 'Estación',
  Evangelico: 'Evangélico',
  Fernandez: 'Fernández',
  Futbol: 'Fútbol',
  Galvez: 'Gálvez',
  Garcia: 'García',
  Gomez: 'Gómez',
  Gongora: 'Góngora',
  Gonzalez: 'González',
  Gutierrez: 'Gutiérrez',
  Guzman: 'Guzmán',
  Henriquez: 'Henríquez',
  Hernan: 'Hernán',
  Hernandez: 'Hernández',
  Hipico: 'Hípico',
  Horcon: 'Horcón',
  Hormazabal: 'Hormazábal',
  Hualpen: 'Hualpén',
  Huascar: 'Huáscar',
  Hungria: 'Hungría',
  Ines: 'Inés',
  Jardin: 'Jardín',
  Jeronimo: 'Jerónimo',
  Jose: 'José',
  Lapices: 'Lápices',
  Leon: 'León',
  Lider: 'Líder',
  Lilen: 'Lilén',
  Lincoyan: 'Lincoyán',
  Lirquen: 'Lirquén',
  Llacolen: 'Llacolén',
  Loberias: 'Loberías',
  Lucia: 'Lucía',
  Mafil: 'Máfil',
  Maipu: 'Maipú',
  Maiten: 'Maitén',
  Malaquias: 'Malaquías',
  Maria: 'María',
  Martin: 'Martín',
  Martinez: 'Martínez',
  Matias: 'Matías',
  Maullin: 'Maullín',
  Monaco: 'Mónaco',
  Nonguen: 'Nonguén',
  Nunez: 'Núñez',
  Oceano: 'Océano',
  Pacifico: 'Pacífico',
  Paicavi: 'Paicaví',
  Parron: 'Parrón',
  Pehuen: 'Pehuén',
  Pena: 'Peña',
  Perez: 'Pérez',
  Peru: 'Perú',
  Pilmaiquen: 'Pilmaiquén',
  Poblacion: 'Población',
  Quillon: 'Quillón',
  Ramirez: 'Ramírez',
  Ramon: 'Ramón',
  Refineria: 'Refinería',
  Remodelacion: 'Remodelación',
  Rene: 'René',
  Republica: 'República',
  Rio: 'Río',
  Rios: 'Ríos',
  Rodriguez: 'Rodríguez',
  Ruben: 'Rubén',
  Salvacion: 'Salvación',
  Sanchez: 'Sánchez',
  Sebastian: 'Sebastián',
  Simon: 'Simón',
  Sofia: 'Sofía',
  Suarez: 'Suárez',
  Tolten: 'Toltén',
  Tome: 'Tomé',
  Traiguen: 'Traiguén',
  Trebol: 'Trébol',
  Union: 'Unión',
  Valdes: 'Valdés',
  Valparaiso: 'Valparaíso',
  Victor: 'Víctor',
  Volcan: 'Volcán',
  Zoologico: 'Zoológico',
  // Erratas
  Addon: 'Abdón',
  Andailen: 'Andalién',
  Aquirre: 'Aguirre',
  Bergantian: 'Bergantín',
  Caludio: 'Claudio',
  Caupolicon: 'Caupolicán',
  Cousioo: 'Cousiño',
  Finladia: 'Finlandia',
  Igancio: 'Ignacio',
  Lietur: 'Lientur',
  Nonhuen: 'Nonguén',
  Puierto: 'Puerto',
  Rodriguezz: 'Rodríguez',
  Terminar: 'Terminal',
  Thompaon: 'Thompson',
  Treinte: 'Treinta',
  Yugoeslavia: 'Yugoslavia',
};

/**
 * Frases que se escriben de otra forma: el río y la región («Bio Bio»),
 * O’Higgins (con apóstrofo tipográfico, como en el resto del visor, venga
 * como «O Higgins», «O`Higgins» u «Ohiggins»).
 */
const PHRASE_FIX: Record<string, string> = {
  'bio bio': 'Biobío',
  'bío bío': 'Biobío',
  'bío bio': 'Biobío',
  'bio bío': 'Biobío',
};
const PHRASES = /\bB[ií]o B[ií]o\b|\bO ?[`'’´]? ?Higgins\b/giu;

