// Pasaje del Biotrén por par de zonas, vigente desde el 2-ene-2026. EFE cobra
// según la zona de la estación donde se sube y la de la estación donde se baja
// (10 zonas, las mismas en L1 y L2); un viaje con transbordo en Concepción paga
// un solo pasaje entre sus dos extremos.
//
// - Zonas y pasaje hacia Concepción: tabla de EFE Sur del reajuste 2026
//   (comunicado del 30-dic-2025, reproducido por Diario Concepción).
// - Resto de los pares (adulto, estudiante y persona mayor): la matriz que
//   publica mibiotren.cl, un sitio no oficial; calza con la tabla de EFE en
//   los nueve pares con Concepción y en Hualqui–Coronel ($970), cotejado en la
//   calculadora de efe.cl el 8-dic-2026. Falta cotejar el resto.
// - Dentro de una misma zona solo se conoce Concepción ↔ Lorenzo Arenas
//   ($420 adulto, tabla de EFE); los demás pares de una misma zona no están
//   publicados y el visor no los inventa.

/** [adulto, estudiante (TNE), persona mayor] en pesos. */
export type BiotrenFareTriple = readonly [adult: number, student: number, senior: number];

export const BIOTREN_FARES_SINCE = '2026-01-02';

/** Zona tarifaria (1 a 10) de cada estación, por su id del visor (nodo de OSM). */
export const BIOTREN_FARE_ZONE: Readonly<Record<string, number>> = {
  'osm-4455930417': 1, // Hualqui
  'osm-4514615375': 2, // La Leonera
  'osm-4514615376': 2, // Manquimávida
  'osm-4514589079': 2, // Pedro Medina
  'osm-4514590030': 2, // Chiguayante
  'osm-310000768': 3, // Concepción
  'osm-332795804': 3, // Lorenzo Arenas
  'osm-5583753385': 4, // UTF Santa María
  'osm-4514677144': 4, // Los Cóndores
  'osm-4514677093': 4, // Higueras
  'osm-332793725': 5, // El Arenal
  'osm-2063360442': 5, // Mercado de Talcahuano
  'osm-315019820': 6, // Juan Pablo II
  'osm-353772399': 6, // Diagonal Bío-Bío
  'osm-3369569831': 6, // Alborada
  'osm-4593412640': 7, // Costa Mar
  'osm-4593443220': 7, // El Parque
  'osm-4593412639': 7, // Lomas Coloradas
  'osm-4124945257': 7, // Cardenal Raúl Silva Henríquez
  'osm-4124947356': 8, // Hito Galvarino
  'osm-4124944293': 8, // Los Canelos
  'osm-6329456006': 9, // Huinca
  'osm-4124950639': 9, // Cristo Redentor
  'osm-4124951369': 10, // Laguna Quiñenco
  'osm-4124952607': 10, // Coronel
};

/** Matriz simétrica: fila = zona de subida − 1, columna = zona de bajada − 1; null en la diagonal. */
export const BIOTREN_ZONE_FARES: readonly (readonly (BiotrenFareTriple | null)[])[] = [
  [null, [500, 170, 250], [550, 180, 280], [560, 190, 280], [580, 190, 290], [600, 200, 300], [600, 200, 300], [910, 300, 460], [960, 320, 480], [970, 320, 490]],
  [[500, 170, 250], null, [510, 170, 260], [540, 180, 270], [550, 180, 280], [590, 200, 300], [590, 200, 300], [900, 300, 450], [910, 300, 460], [910, 300, 460]],
  [[550, 180, 280], [510, 170, 260], null, [500, 170, 250], [540, 180, 270], [570, 190, 290], [570, 190, 290], [850, 280, 430], [850, 280, 430], [880, 290, 440]],
  [[560, 190, 280], [540, 180, 270], [500, 170, 250], null, [490, 160, 250], [560, 190, 280], [590, 200, 300], [870, 290, 440], [880, 290, 440], [900, 300, 450]],
  [[580, 190, 290], [550, 180, 280], [540, 180, 270], [490, 160, 250], null, [560, 190, 280], [590, 200, 300], [880, 290, 440], [900, 300, 450], [910, 300, 460]],
  [[600, 200, 300], [590, 200, 300], [570, 190, 290], [560, 190, 280], [560, 190, 280], null, [510, 170, 260], [650, 220, 330], [680, 230, 340], [790, 260, 400]],
  [[600, 200, 300], [590, 200, 300], [570, 190, 290], [590, 200, 300], [590, 200, 300], [510, 170, 260], null, [610, 200, 310], [630, 210, 320], [650, 220, 330]],
  [[910, 300, 460], [900, 300, 450], [850, 280, 430], [870, 290, 440], [880, 290, 440], [650, 220, 330], [610, 200, 310], null, [460, 150, 230], [530, 180, 270]],
  [[960, 320, 480], [910, 300, 460], [850, 280, 430], [880, 290, 440], [900, 300, 450], [680, 230, 340], [630, 210, 320], [460, 150, 230], null, [450, 150, 230]],
  [[970, 320, 490], [910, 300, 460], [880, 290, 440], [900, 300, 450], [910, 300, 460], [790, 260, 400], [650, 220, 330], [530, 180, 270], [450, 150, 230], null],
];

/** Pasaje adulto dentro de una misma zona, donde EFE lo publica: Concepción ↔ Lorenzo Arenas (Z3). */
export const BIOTREN_SAME_ZONE_ADULT: Readonly<Partial<Record<number, number>>> = { 3: 420 };

export const BIOTREN_FARE_SOURCES = [
  {
    label: 'EFE Sur · tabla del reajuste 2026 (Diario Concepción, 31 dic 2025)',
    href: 'https://www.diarioconcepcion.cl/ciudad/2025/12/31/cuanto-subira-revisa-aqui-las-nuevas-tarifas-del-biotren-a-partir-del-2-de-enero-2026.html',
  },
  { label: 'mibiotren.cl · matriz por zonas (sitio no oficial)', href: 'https://mibiotren.cl/' },
] as const;
