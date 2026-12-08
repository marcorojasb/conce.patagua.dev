// Cómo se conocen las micros: datos curados a mano (no se generan).
//
// En el Gran Concepción la "línea" es la empresa, la unidad de negocio (UN)
// con su número: la prensa escribe "la línea 14 de microbuses Chiguayante
// Sur", "línea 56 Base Naval" o solo "Las Galaxias". El recorrido es el
// servicio del letrero (número + letra + destino: "10A Centinela").
//
// El GTFS de la DTPR no trae empresas (agency.txt solo dice "DTPR"): el
// operador sale del prefijo del letrero, que a veces no es el nombre
// comercial ("Buses Condor" sin tilde, "Ruta del Mar" para la 31 y la 32,
// que son empresas distintas, y la 50 con dos nombres). Por eso el nombre
// de cada línea sale de aquí y no del letrero, en la lista y también en las
// fichas y el comparador de operadores (src/data/routes.ts).
//
// Fuentes: Wikipedia, "Perímetro de Exclusión del Gran Concepción" (tabla de
// unidades de negocio y servicios; cita la Res. Ex. DTPR 2166/2023, manual de
// normas gráficas), y la prensa regional: BioBioChile (11-11-2019,
// 01-02-2020, 04-03-2024), Diario Concepción (01-04-2024), Chilevisión
// (30-06-2025), CNN Chile (27-11-2025) y Diario Oficial (Res. Ex. 2044/2025,
// "Unidad de Negocios Nº 60"). Las comunas cuadran con los destinos de cada
// sentido en el GTFS.

export interface BusLine {
  /** Número de la unidad de negocio: "02", "10", "B0" (Biobús). */
  number: string;
  /** Nombre con que la nombran la prensa y la gente. */
  name: string;
  /** Comunas que recorre; la primera y la última son los extremos que muestra la lista. */
  communes: readonly string[];
  /** Otras formas del nombre (prensa, razón social, letrero del GTFS) para la búsqueda. */
  aliases?: readonly string[];
  /**
   * La línea junta empresas distintas: cada recorrido conserva la de su
   * letrero en las fichas y el comparador (la 50: Buses Campanil o Denavi Sur).
   */
  operatorPerRoute?: true;
}

const CHIGUAYANTE_TALCAHUANO = ['Chiguayante', 'Concepción', 'Talcahuano'];
const SAN_PEDRO_CONCEPCION = ['San Pedro de la Paz', 'Concepción'];
const HUALPEN_CONCEPCION = ['Hualpén', 'Concepción'];

export const BUS_LINES: readonly BusLine[] = [
  { number: '02', name: 'Hualpensan', communes: ['Hualpén', 'Talcahuano'], aliases: ['Buses Hualpensan'] },
  { number: '10', name: 'Vía Láctea', communes: CHIGUAYANTE_TALCAHUANO },
  { number: '11', name: 'Vía Futuro', communes: CHIGUAYANTE_TALCAHUANO },
  {
    number: '12',
    name: 'Nueva Sotrapel',
    communes: ['Chiguayante', 'Concepción', 'Hualpén', 'Talcahuano'],
    aliases: ['Sotrapel'],
  },
  { number: '13', name: 'Vía Siglo XXI', communes: CHIGUAYANTE_TALCAHUANO, aliases: ['Siglo XXI'] },
  { number: '14', name: 'Chiguayante Sur', communes: CHIGUAYANTE_TALCAHUANO },
  { number: '16', name: 'Vía Universo', communes: CHIGUAYANTE_TALCAHUANO },
  {
    number: '17',
    name: 'Expresos Chiguayante',
    communes: ['Chiguayante', 'Concepción', 'Penco'],
    aliases: ['Expreso Chiguayante'],
  },
  // Número de los 10, pero su terminal está en la zona Hualqui.
  { number: '18', name: 'Palomares', communes: ['Hualqui', 'Chiguayante', 'Concepción'], aliases: ['Buses Palomares'] },
  { number: '20', name: 'Nueva Llacolén', communes: ['San Pedro de la Paz', 'Concepción', 'Talcahuano'] },
  { number: '21', name: 'Riviera Bío Bío', communes: SAN_PEDRO_CONCEPCION, aliases: ['Riviera Biobío'] },
  // Así la rotula la micro (no «Buses San Pedro»).
  { number: '22', name: 'San Pedro', communes: SAN_PEDRO_CONCEPCION, aliases: ['Buses San Pedro'] },
  { number: '23', name: 'San Pedro del Mar', communes: SAN_PEDRO_CONCEPCION, aliases: ['Buses San Pedro del Mar'] },
  { number: '24', name: 'San Remo', communes: SAN_PEDRO_CONCEPCION },
  // Ruta Las Playas S.A. también opera la UN 50 (Campanil), que es otra línea.
  { number: '30', name: 'Ruta Las Playas', communes: ['Penco', 'Concepción', 'Hualpén', 'Talcahuano'] },
  // La 31 y la 32 son dos unidades de negocio de casi la misma empresa y el
  // letrero del GTFS dice "Ruta del Mar" en las dos (la micro de la 32 dice
  // "Buses Ruta del Mar"): las separa el número.
  { number: '31', name: 'Ruta del Mar', communes: ['Penco', 'Concepción', 'Talcahuano'] },
  { number: '32', name: 'Ruta del Mar', communes: ['Penco', 'Concepción', 'Talcahuano'], aliases: ['Buses Ruta del Mar'] },
  { number: '40', name: 'Las Golondrinas', communes: ['Hualpén', 'Concepción', 'San Pedro de la Paz'] },
  { number: '41', name: 'Mini Verde', communes: HUALPEN_CONCEPCION, aliases: ['Buses Mini Verde'] },
  { number: '42', name: 'Hualpencillo', communes: HUALPEN_CONCEPCION, aliases: ['Buses Hualpencillo', 'Mini Buses Hualpencillo'] },
  { number: '43', name: 'Flota Las Lilas', communes: HUALPEN_CONCEPCION },
  { number: '44', name: 'Flota Centauro', communes: HUALPEN_CONCEPCION },
  // La UN 50 es Buses Campanil; la 50YP reemplazó a la 57YP de Denavi Sur y
  // en el GTFS sigue con ese letrero. Cada fila dice cuál es cuál.
  {
    number: '50',
    name: 'Campanil y Denavi Sur',
    communes: ['Talcahuano', 'Concepción', 'Penco'],
    aliases: ['Buses Campanil', 'Denavi Sur'],
    operatorPerRoute: true,
  },
  { number: '52', name: 'Géminis Sur', communes: ['Talcahuano', 'Concepción'], aliases: ['Buses Géminis Sur'] },
  { number: '56', name: 'Base Naval', communes: ['Talcahuano', 'Concepción'] },
  { number: '60', name: 'Tucapel', communes: ['Concepción', 'Hualpén'], aliases: ['Buses Tucapel'] },
  { number: '62', name: 'Mi Expreso', communes: ['Talcahuano', 'Concepción', 'Penco'] },
  { number: '63', name: 'Rengo Lientur', communes: ['Concepción', 'San Pedro de la Paz'] },
  { number: '65', name: 'Cóndor', communes: ['Concepción', 'Hualpén'], aliases: ['Buses Cóndor', 'Buses Condor'] },
  { number: '70', name: 'Las Bahías', communes: ['Concepción', 'Talcahuano'] },
  { number: '71', name: 'Puchacay', communes: ['Concepción', 'Hualpén'], aliases: ['Buses Puchacay'] },
  { number: '72', name: 'Pedro de Valdivia', communes: ['Concepción'] },
  { number: '80', name: 'Las Galaxias', communes: ['Hualqui', 'Chiguayante', 'Concepción', 'Talcahuano'] },
  { number: '81', name: 'Vía del Sol', communes: ['Hualqui', 'Chiguayante', 'Concepción', 'Hualpén', 'Talcahuano'] },
  { number: '90', name: 'Nueva Sol Yet', communes: HUALPEN_CONCEPCION },
  // UN B0, la única con micros naranjas; sus servicios son B01 y B02.
  { number: 'B0', name: 'Biobús', communes: ['Concepción', 'Talcahuano'] },
];

/**
 * El nombre como va pintado en la micro, en sus renglones, junto al número
 * grande: «22 | San / Pedro», «30 | Ruta / Las Playas», sin «Buses» ni «Mini
 * Buses» delante (decisión de diseño, 7-12-2026; la 32, «Buses Ruta del
 * Mar» en la micro, queda «Ruta del Mar» como la 31). Es la
 * identificación de cada unidad de negocio del Manual de Normas Gráficas del
 * Perímetro de Exclusión (Res. Ex. DTPR 2166/2023, segunda versión por la Res.
 * Ex. 266/2024), según las láminas de la tabla de unidades de negocio de
 * Wikipedia («Perímetro de Exclusión del Gran Concepción», revisadas el
 * 8-12-2026) y las micros (la 22, la 30 eléctrica). La micro va en
 * mayúsculas y sin tildes; aquí, con las tildes. Sin «Buses», un nombre de
 * una palabra va en un renglón. La B0 lleva el logo de Biobús. Forma «como
 * en la micro» de RouteBadge.
 */
export const LIVERY_LINES: Readonly<Record<string, readonly [string] | readonly [string, string]>> = {
  '02': ['Hualpensan'],
  '10': ['Vía', 'Láctea'],
  '11': ['Vía', 'Futuro'],
  '12': ['Nueva', 'Sotrapel'],
  '13': ['Vía', 'Siglo XXI'],
  '14': ['Chiguayante', 'Sur'],
  '16': ['Vía', 'Universo'],
  '17': ['Expresos', 'Chiguayante'],
  '18': ['Palomares'],
  '20': ['Nueva', 'Llacolén'],
  '21': ['Riviera', 'Bío Bío'],
  '22': ['San', 'Pedro'],
  '23': ['San Pedro', 'del Mar'],
  '24': ['San', 'Remo'],
  '30': ['Ruta', 'Las Playas'],
  '31': ['Ruta', 'del Mar'],
  '32': ['Ruta', 'del Mar'],
  '40': ['Las', 'Golondrinas'],
  '41': ['Mini', 'Verde'],
  '42': ['Hualpencillo'],
  '43': ['Flota', 'Las Lilas'],
  '44': ['Flota', 'Centauro'],
  '50': ['Campanil'],
  '52': ['Géminis', 'Sur'],
  '56': ['Base', 'Naval'],
  '60': ['Tucapel'],
  '62': ['Mi', 'Expreso'],
  '63': ['Rengo', 'Lientur'],
  '65': ['Cóndor'],
  '70': ['Las', 'Bahías'],
  '71': ['Puchacay'],
  '72': ['Pedro', 'de Valdivia'],
  '80': ['Las', 'Galaxias'],
  '81': ['Vía', 'del Sol'],
  '90': ['Nueva', 'Sol Yet'],
  B0: ['Biobús'],
};

/**
 * Lo mismo para los nombres que no son de una unidad de negocio: la empresa
 * de cada recorrido de la 50 (la 50YP es de Denavi Sur), los corredores
 * interurbanos y el Biotrén. Un nombre de una palabra va en un renglón.
 */
export const LIVERY_BY_NAME: Readonly<Record<string, readonly [string] | readonly [string, string]>> = {
  'Buses Campanil': ['Campanil'],
  'Denavi Sur': ['Denavi', 'Sur'],
  'Santa Juana': ['Santa', 'Juana'],
  'Tomé – Dichato': ['Tomé –', 'Dichato'],
};

/**
 * Nombre bajo el código de la insignia (routeLineName) cuando no es el de la
 * línea, ajustado a mano para que se lea como se dice: sin «Buses» delante
 * (las líneas ya se llaman así: «Cóndor», «Ruta del Mar» la 31 y la 32). La
 * 17 va en plural, «Expresos Chiguayante», como está pintada y como la nombran
 * la prensa y el GTFS. Por nombre de la línea o, en la 50, de la empresa de
 * cada recorrido.
 */
export const BADGE_NAMES: Readonly<Record<string, string>> = {
  'Buses Campanil': 'Campanil',
};

/** Recorridos con nombre propio en la insignia: la 411, del corredor de Tomé, termina en Dichato. */
export const BADGE_NAME_BY_ROUTE: Readonly<Record<string, string>> = {
  '411': 'Tomé – Dichato',
};

export interface InterurbanNetwork {
  /** Red del GTFS ("Interurbano Tomé"). */
  network: string;
  /** Destino con que se conoce el corredor desde Concepción. */
  name: string;
  /** Operador con fuente; null si no hay una que lo confirme. */
  operator: string | null;
}

export const INTERURBAN_NETWORKS: readonly InterurbanNetwork[] = [
  // 201 (con sus buses de acceso universal, 201 AU): contrato con el MTT de la Sociedad de Transporte de
  // Pasajeros Santa Juana SpA (Diario Concepción, 30-01-2024).
  { network: 'Interurbano Santa Juana', name: 'Santa Juana', operator: 'Transportes Santa Juana' },
  // 302 y 304: el GTFS no trae operador y no hay fuente que lo relacione con
  // estos códigos (la wiki lo deja pendiente).
  { network: 'Interurbano Lota', name: 'Lota', operator: null },
  // 401, 401Y, 411 y 421: el Perímetro de Exclusión de Tomé tiene un solo
  // contrato, con la Sociedad de Transportes Tomé SpA (UNBT). DTPR, Res. Ex.
  // 2731/2026 (modifica la Res. 22/2021) e Informe Tomé (índices UNBT 401 y 411).
  { network: 'Interurbano Tomé', name: 'Tomé', operator: 'Transportes Tomé' },
];

/** Operador de un interurbano por su red del GTFS; undefined si no hay uno confirmado. */
export function interurbanOperator(network: string | undefined): string | undefined {
  return INTERURBAN_NETWORKS.find((c) => c.network === network)?.operator ?? undefined;
}
