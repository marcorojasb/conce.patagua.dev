// Buses rurales subsidiados de la provincia de Concepción: los siete servicios
// en bus que el MTT licita con la Ley 20.378 (programa de apoyo al transporte
// regional, conectividad rural CTR y zonas aisladas CTA). Ninguno está en el
// GTFS de la DTPR ni en un portal de datos abiertos: todo sale de las bases de
// licitación (anexo 4 «Información por servicio») y de los decretos de
// adjudicación que publica la Consulta de licitaciones de la DTPR
// (apps.dtpr.cl/ConsultaLicitaciones, en PDF con texto). Leídos el 2026-12-07.
//
// Lo que las bases dicen y lo que no:
// - el recorrido es una lista de localidades, sin calles, coordenadas ni
//   paraderos, y tampoco nombran el terminal urbano;
// - las horas son de salida desde cada cabecera, por día de la semana, y «los
//   días de operación incluyen los días festivos»: en festivo corren como el
//   día de la semana que es (la 201, en cambio, va con la del domingo);
// - las tarifas son máximas por tramo, para adultos; básica, menores de 7
//   años, adultos mayores y personas con discapacidad viajan gratis, y media y
//   superior pagan el 33 % del adulto.
//
// Cada localidad cita el elemento de OpenStreetMap que la ubica (un nodo
// place=* con ese nombre, o algo que lo lleva cuando no hay nodo, como la
// escuela o la posta del sector). Si no hay uno inequívoco, la localidad queda
// sin `at`: sale en la ficha pero no en el mapa, y el trazado no pasa por ella.
// El trazado (rural-routes.generated.ts, `npm run sync:rural-routes`) une las
// localidades ubicadas por los caminos de OSM: es aproximado y la ficha lo dice.
// Viene en tramos únicos con las rutas que pasan por cada uno, para no dibujar
// dos veces el mismo camino.
//
// Operadores: cuatro contratos son de personas naturales. Como con los
// comercios de BusApp, no se guarda su nombre: `operator.kind = 'person'` y el
// decreto que lo adjudica (rural-services.test.ts lo exige).

import type { RuralSegment } from '@/data/rural-routes.generated';
import type { LatLngTuple } from '@/types/transport';

/** Lunes a domingo, en el orden de chileClock().day (0 = lunes). */
export const RURAL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type RuralDay = (typeof RURAL_DAYS)[number];

export interface RuralPlace {
  name: string;
  /** Posición del elemento de OSM citado; sin él, la localidad no va al mapa. */
  at?: LatLngTuple;
  /** `node/123` o `way/123`. */
  osm?: string;
  /** Qué es el elemento citado cuando no es la localidad misma («Escuela Espigado»). */
  osmLabel?: string;
}

export interface RuralDepartures {
  days: readonly RuralDay[];
  /** "HH:MM", en orden. */
  times: readonly string[];
}

export interface RuralFare {
  from: string;
  to: string;
  /** Tarifa adulto máxima, en pesos. */
  clp: number;
}

export interface RuralRoute {
  /** El código de la licitación, con `-N` si el contrato tiene más de una ruta. */
  id: string;
  name: string;
  /** Largo por sentido según las bases. */
  km: number;
  /** Localidades en el orden de la ida, como las escriben las bases (puede repetir). */
  places: readonly string[];
  /** Salidas desde la primera localidad. */
  outbound: readonly RuralDepartures[];
  /** Salidas desde la última. */
  inbound: readonly RuralDepartures[];
  fares: readonly RuralFare[];
  /** Algo del horario o del recorrido que la ficha tiene que decir. */
  note?: string;
  /** Relación route=bus de ida en OSM con este código: el trazado sale de ahí y no es aproximado. */
  osmRelation?: number;
  /** Un chip junto a una localidad en la ficha: el terminal que las bases no nombran, el paradero de la 201. */
  tags?: Readonly<Record<string, RuralTag>>;
  /** Lo del horario que la tabla no muestra, cada dato en su chip («etapa 2: sin 17:45 desde Talcamávida»). */
  scheduleChips?: readonly string[];
  /** Tarifas de las bases a lugares que no están en el recorrido, en chips («San Juan $1.030»). */
  otherFares?: readonly string[];
}

/** Un chip junto a una localidad: un texto o una línea del visor que para ahí (su insignia). */
export type RuralTag = { text: string } | { route: string; title: string };

/**
 * Un hito de la historia del servicio, con su acto si lo hay: un contrato
 * anterior, un llamado desierto, las bases de una relicitación. Las bases y la
 * adjudicación del contrato vigente no van aquí: salen de `contract`.
 */
export interface RuralEvent {
  /** AAAA-MM-DD, AAAA-MM o AAAA; null si todavía no tiene fecha (lo que falta). */
  when: string | null;
  title: string;
  /** Datos cortos del hito, cada uno en su chip. */
  chips?: readonly string[];
  doc?: RuralDocument;
  link?: { label: string; href: string };
}

export interface RuralDocument {
  /** «D.Ex. 3720/2025». */
  label: string;
  /** documentoId de la Consulta de licitaciones de la DTPR. */
  documentId: number;
  /** Fecha del acto. */
  date: string;
}

export type RuralStatus = 'awarded' | 'running' | 'unknown';

export interface RuralService {
  /** Código de la licitación: va en la URL (`?rural=CTR0402`) y en `<MapLink rural>`. */
  code: string;
  name: string;
  /** Comuna de la ficha de la DTPR. */
  commune: string;
  kind: 'CTR' | 'CTA';
  routes: readonly RuralRoute[];
  operator: { kind: 'company'; name: string } | { kind: 'person' };
  contract: {
    /** El acto que adjudica el contrato vigente. */
    award: RuralDocument;
    /** Las bases de ese contrato (anexo 4: recorrido, horas y tarifas). */
    bases: RuralDocument;
    monthlyClp: number;
    months?: number;
    /** Fin del contrato, si las bases lo fijan. */
    until?: string;
    /** Lo que pide el contrato, en chips («dos buses: 23 y 28 asientos»). */
    chips?: readonly string[];
  };
  status: RuralStatus;
  /** Una frase: qué se sabe de hoy (el wiki la lee entera). */
  statusText: string;
  /** Desde cuándo corre el contrato vigente (AAAA-MM), si se sabe; sin esto y adjudicado, «inicio sin fecha». */
  since?: string;
  /** Lo demás que se sabe de hoy, en chips, junto al estado («relicitación en evaluación»). */
  stateChips?: readonly string[];
  /** Hitos con fuente fuera del contrato vigente, para la línea de tiempo de la ficha. */
  history: readonly RuralEvent[];
  /** Hechos con fuente que no caben en los campos (contratos anteriores, relicitaciones). */
  notes: readonly string[];
  /** Otros actos citados en las notas. */
  documents: readonly RuralDocument[];
  /** Fuentes fuera del portal de la DTPR (municipalidad, prensa oficial). */
  links?: ReadonlyArray<{ label: string; href: string }>;
}

const WEEKDAYS: readonly RuralDay[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** Artículo del wiki con todos los servicios. */
export const RURAL_WIKI_SLUG = 'servicios-rurales-subsidiados';

export const DTPR_TENDERS_URL =
  'https://apps.dtpr.cl/ConsultaLicitaciones?TipoSubsidio=GRUPO_RURAL&RegionesSeleccionadas=8';

export function dtprDocumentUrl(documentId: number): string {
  return `https://apps.dtpr.cl/ConsultaLicitaciones/Descargar?documentoId=${documentId}`;
}

// Nodos place=* de OSM (Overpass, 2026-12-07) salvo donde dice otra cosa.
export const RURAL_PLACES: Record<string, RuralPlace> = {
  // Ciudades y pueblos cabecera: el punto es el nodo del lugar, no un terminal.
  lota: { name: 'Lota', at: [-37.09445, -73.1564], osm: 'node/214194166' },
  coronel: { name: 'Coronel', at: [-37.01647, -73.1562], osm: 'node/214215898' },
  'santa-juana': { name: 'Santa Juana', at: [-37.17378, -72.94259], osm: 'node/214222226' },
  concepcion: { name: 'Concepción', at: [-36.82707, -73.05021], osm: 'node/330756068' },
  florida: { name: 'Florida', at: [-36.8253, -72.66145], osm: 'node/214185774' },
  hualqui: { name: 'Hualqui', at: [-36.97594, -72.93839], osm: 'node/214179836' },
  hualpen: { name: 'Hualpén', at: [-36.79276, -73.09434], osm: 'node/1235426142' },
  talcahuano: { name: 'Talcahuano', at: [-36.71449, -73.11411], osm: 'node/1888417070' },

  // CTR0402
  quetra: { name: 'Quetra', at: [-37.03628, -73.05819], osm: 'node/10681450917' },
  'san-ricardo': { name: 'San Ricardo', at: [-37.04509, -73.03565], osm: 'node/1659155573' },
  // El único «Santa Rosa» cerca queda al este de El Patagual, fuera del orden de las bases.
  'santa-rosa': { name: 'Santa Rosa' },
  'el-patagual': { name: 'El Patagual', at: [-37.01014, -72.99947], osm: 'node/1659153672' },
  pileo: { name: 'Pileo', at: [-37.01354, -73.00123], osm: 'node/214191912' },
  // No es la Colcura de la costa de Lota: OSM tiene un caserío Colcura junto a Pileo.
  colcura: { name: 'Colcura', at: [-37.01696, -72.98733], osm: 'node/5732816993' },

  // CTR0345 y CTA0691 (Florida)
  'puente-seis': { name: 'Puente Seis', at: [-36.81267, -72.8488], osm: 'node/5732752647', osmLabel: 'Puente 6' },
  ponen: { name: 'Poñén', at: [-36.77657, -72.81514], osm: 'node/6001289737' },
  'nueva-esperanza': { name: 'Nueva Esperanza', at: [-36.75367, -72.7919], osm: 'node/5732752642' },
  bodega: { name: 'Bodega', at: [-36.75915, -72.7785], osm: 'node/6001289735' },
  roa: { name: 'Roa', at: [-36.73651, -72.78949], osm: 'node/5732752643' },
  'puente-siete': { name: 'Puente Siete', at: [-36.80554, -72.79597], osm: 'node/5732752645', osmLabel: 'Puente 7' },
  'el-sauco': { name: 'El Sauco' },
  'campo-lindo': { name: 'Campo Lindo' },
  'san-miguel': { name: 'San Miguel' },
  villamavida: { name: 'Villamávida', at: [-36.80922, -72.84036], osm: 'node/6001289743' },
  constanza: { name: 'Constanza', at: [-36.82167, -72.87611], osm: 'node/6040608965' },
  'santa-pilar': { name: 'Santa Pilar' },
  'san-ignacio': { name: 'San Ignacio', at: [-36.82575, -72.92861], osm: 'node/6374763897' },
  'el-laurel': { name: 'El Laurel', at: [-36.80469, -72.94493], osm: 'node/6040608973' },
  'san-valentin': { name: 'San Valentín', at: [-36.80799, -72.97829], osm: 'node/6040608971' },
  'el-triangulo': { name: 'El Triángulo', at: [-36.81328, -72.97687], osm: 'node/6040608970' },
  'rahuil-alto': { name: 'Rahuil Alto', at: [-36.67066, -72.68033], osm: 'node/5874626849', osmLabel: 'Ráhuil Alto' },
  granerillo: { name: 'Granerillo', at: [-36.70881, -72.67648], osm: 'node/5732752641', osmLabel: 'Granerillos' },
  trecacura: { name: 'Trecacura', at: [-36.75505, -72.73781], osm: 'node/6001218974' },
  manco: { name: 'Manco', at: [-36.76573, -72.72116], osm: 'node/6001218973' },
  panquehua: { name: 'Panquehua' },
  'el-naranjo': { name: 'El Naranjo' },
  'las-lajuelas': { name: 'Las Lajuelas', at: [-36.79192, -72.68265], osm: 'node/6001218971' },

  // CTR0201
  talcamavida: { name: 'Talcamávida', at: [-37.16247, -72.90764], osm: 'node/214222195' },
  chanco: { name: 'Chanco', at: [-37.13839, -72.92772], osm: 'node/5714577275', osmLabel: 'Valle Chanco' },
  unihue: { name: 'Unihue', at: [-37.11781, -72.94168], osm: 'node/214199141' },
  quilacoya: { name: 'Quilacoya', at: [-37.05454, -72.96285], osm: 'node/1425374479' },

  // CTR0222
  'caleta-chome': { name: 'Caleta Chome', at: [-36.77336, -73.21057], osm: 'node/1846290190' },
  'las-escaleras': { name: 'Las Escaleras', at: [-36.78855, -73.18391], osm: 'node/5716066058' },
  'lomas-de-hualpen': { name: 'Lomas de Hualpén' },
  'hualpen-penuelas': { name: 'Hualpén Peñuelas' },
  'santa-eloisa': { name: 'Santa Eloísa' },
  gualpen: { name: 'Gualpén' },

  // CTR0237
  'bajo-la-huerta': { name: 'Bajo La Huerta', at: [-37.28822, -72.74672], osm: 'node/6211712105' },
  balseadero: { name: 'Balseadero', at: [-37.26904, -72.73575], osm: 'node/5886065291', osmLabel: 'Villa Balseadero' },
  curamavida: { name: 'Curamávida', at: [-37.26951, -72.77996], osm: 'node/6211712125' },
  'torre-dorada': { name: 'Torre Dorada', at: [-37.28498, -72.80758], osm: 'node/6211712106' },
  'el-venado': { name: 'El Venado', at: [-37.24723, -72.77352], osm: 'node/6211712124' },
  tanahullin: {
    name: 'Tanahullín',
    at: [-37.24486, -72.81408],
    osm: 'node/7317192424',
    osmLabel: 'Posta de Salud Rural Tanahuillín',
  },

  // CTR0238
  espigado: { name: 'Espigado', at: [-37.39622, -73.01257], osm: 'node/3440324696', osmLabel: 'Escuela Espigado' },
  'los-cruceros': { name: 'Los Cruceros' },
  'alto-cabrera': { name: 'Alto Cabrera' },
  'la-generala': { name: 'La Generala', at: [-37.38409, -72.96548], osm: 'node/6471370783' },
  chacay: { name: 'Chacay', at: [-37.31641, -72.92203], osm: 'node/3400365713' },
  'lo-martinez': { name: 'Lo Martínez', at: [-37.3072, -72.92512], osm: 'node/6471370779' },
  curali: { name: 'Curalí', at: [-37.23721, -72.96396], osm: 'node/4976332073' },
  'paso-largo': { name: 'Paso Largo', at: [-37.20107, -72.94933], osm: 'node/5735310044' },
  'colico-bajo': { name: 'Colico Bajo', at: [-37.27469, -72.85518], osm: 'node/214187497' },
  // OSM tiene dos nodos «Colico Alto»: no se sabe cuál es el de las bases.
  'colico-alto': { name: 'Colico Alto' },
  'las-corrientes': { name: 'Las Corrientes', at: [-37.35538, -72.83594], osm: 'node/5458453969' },
  'paso-hondo': { name: 'Paso Hondo', at: [-37.25252, -72.89836], osm: 'node/6211712119' },
  palihue: { name: 'Palihue', at: [-37.30077, -72.83751], osm: 'node/6211712114' },
  'tres-rosas': { name: 'Tres Rosas', at: [-37.2628, -72.83313], osm: 'node/6211712116' },
};

function faresTo(to: string, from: Record<string, number>): RuralFare[] {
  return Object.entries(from).map(([place, clp]) => ({ from: place, to, clp }));
}

export const RURAL_SERVICES: readonly RuralService[] = [
  {
    code: 'CTR0402',
    name: 'Lota – El Patagual – Santa Juana',
    commune: 'Coronel',
    kind: 'CTR',
    routes: [
      {
        id: 'CTR0402',
        name: 'Lota – El Patagual – Santa Juana',
        km: 48,
        places: ['lota', 'coronel', 'quetra', 'san-ricardo', 'santa-rosa', 'el-patagual', 'pileo', 'colcura', 'santa-juana'],
        outbound: [
          { days: WEEKDAYS, times: ['06:40', '13:00', '17:40'] },
          { days: ['sat'], times: ['06:40', '14:00'] },
          { days: ['sun'], times: ['14:00'] },
        ],
        inbound: [
          { days: WEEKDAYS, times: ['08:30', '14:45', '19:30'] },
          { days: ['sat'], times: ['08:30', '15:45'] },
          { days: ['sun'], times: ['15:45'] },
        ],
        fares: [
          ...faresTo('santa-juana', { quetra: 1000, 'san-ricardo': 900, 'santa-rosa': 900, 'el-patagual': 900, pileo: 900, colcura: 900 }),
          ...faresTo('coronel', { quetra: 500, 'san-ricardo': 600, 'santa-rosa': 600, 'el-patagual': 700, pileo: 800, colcura: 800 }),
        ],
        note: 'Parte de un terminal en Lota que las bases no nombran. Las tarifas de 2025 no traen tramos hasta Lota.',
        tags: {
          lota: { text: 'terminal sin nombre' },
          'el-patagual': { route: '201', title: 'Paradero «Camino el Patagual» de la 201 (P20317 y P20318)' },
        },
      },
    ],
    operator: { kind: 'person' },
    contract: {
      award: { label: 'D.Ex. 4805/2025', documentId: 22625553, date: '2025-10-30' },
      bases: { label: 'D.Ex. 3720/2025', documentId: 22446552, date: '2025-08-20' },
      monthlyClp: 2_100_000,
      months: 36,
    },
    status: 'awarded',
    statusText: 'Adjudicado el 30 oct 2025 a una persona natural; la fecha de inicio no está publicada.',
    notes: [
      'El primer contrato (D.Ex. 3770/2023, Transportes MG SpA) partió el 22 ene 2024 con 2 salidas por sentido de lunes a viernes y 1 el sábado.',
      'En El Patagual pasa junto al paradero «Camino el Patagual» de la 201 (P20317 y P20318).',
    ],
    history: [
      { when: '2023-10-19', title: 'Primer contrato', chips: ['Transportes MG SpA'], doc: { label: 'D.Ex. 3770/2023', documentId: 21424747, date: '2023-10-19' } },
      {
        when: '2024-01-22',
        title: 'Parte el primer contrato',
        chips: ['2 salidas por sentido L a V · 1 sáb'],
        link: {
          label: 'DTPR · inauguración',
          href: 'https://dtpr.gob.cl/mtt-inaugura-nuevo-servicio-rural-subsidiado-que-unira-santa-juana-con-patagual/',
        },
      },
    ],
    documents: [{ label: 'D.Ex. 3770/2023', documentId: 21424747, date: '2023-10-19' }],
    links: [
      {
        label: 'DTPR · inauguración del primer contrato (2024)',
        href: 'https://dtpr.gob.cl/mtt-inaugura-nuevo-servicio-rural-subsidiado-que-unira-santa-juana-con-patagual/',
      },
    ],
  },
  {
    code: 'CTR0345',
    name: 'Puente Seis – Roa – Concepción y Florida – Concepción',
    commune: 'Florida',
    kind: 'CTR',
    routes: [
      {
        id: 'CTR0345-1',
        name: 'Puente Seis – Roa – Concepción',
        km: 58,
        places: [
          'puente-seis', 'ponen', 'nueva-esperanza', 'bodega', 'nueva-esperanza', 'roa',
          'nueva-esperanza', 'bodega', 'puente-siete', 'concepcion',
        ],
        outbound: [{ days: ['tue', 'thu'], times: ['08:30'] }],
        inbound: [{ days: ['tue', 'thu'], times: ['18:00'] }],
        fares: faresTo('concepcion', {
          'puente-seis': 930, ponen: 1230, roa: 1430, 'nueva-esperanza': 1330, bodega: 1230, 'puente-siete': 1030,
        }),
      },
      {
        id: 'CTR0345-2',
        name: 'Florida – Concepción (nocturno)',
        km: 46,
        places: [
          'florida', 'el-sauco', 'campo-lindo', 'san-miguel', 'villamavida', 'constanza', 'santa-pilar',
          'san-ignacio', 'el-laurel', 'san-valentin', 'el-triangulo', 'concepcion',
        ],
        outbound: [
          { days: WEEKDAYS, times: ['20:00', '20:45'] },
          { days: ['sat', 'sun'], times: ['14:00', '20:00'] },
        ],
        inbound: [
          { days: WEEKDAYS, times: ['21:45', '22:30'] },
          { days: ['sat', 'sun'], times: ['15:30', '21:30'] },
        ],
        fares: faresTo('concepcion', {
          florida: 1030, 'el-sauco': 1030, 'campo-lindo': 1030, 'san-miguel': 1030, villamavida: 1030,
          constanza: 830, 'santa-pilar': 830, 'san-ignacio': 830, 'el-laurel': 830, 'san-valentin': 830, 'el-triangulo': 830,
        }),
        note: 'Es el «nocturno» a Florida: corre desde el 26 sep 2022 como ruta 2 de este contrato. Las tarifas también nombran San Juan ($1.030) y Aguas de la Gloria ($830).',
        tags: { concepcion: { text: 'terminal' } },
        otherFares: ['San Juan $1.030', 'Aguas de la Gloria $830'],
      },
    ],
    operator: { kind: 'person' },
    contract: {
      award: { label: 'D.Ex. 96/2026', documentId: 22752771, date: '2026-01-27' },
      bases: { label: 'D.Ex. 3721/2025', documentId: 22446602, date: '2025-08-20' },
      monthlyClp: 4_200_000,
      months: 36,
      chips: ['dos buses: 23 y 28 asientos'],
    },
    status: 'awarded',
    statusText: 'Adjudicado el 27 ene 2026 a una persona natural; la fecha de inicio no está publicada.',
    notes: [
      'Contratos anteriores: D.Ex. 1381/2021 (36 meses; el nocturno se sumó el 26 sep 2022) y D.Ex. 2482/2024 (18 meses), ambos de personas naturales.',
      'Las bases piden dos buses, de 23 y 28 asientos, con terminal en Concepción.',
    ],
    history: [
      { when: '2021-04-19', title: 'Contrato', chips: ['persona natural', '36 meses'], doc: { label: 'D.Ex. 1381/2021', documentId: 18985373, date: '2021-04-19' } },
      { when: '2022-09-26', title: 'Se suma el nocturno', chips: ['Florida – Concepción'] },
      { when: '2024-06-05', title: 'Contrato', chips: ['persona natural', '18 meses'], doc: { label: 'D.Ex. 2482/2024', documentId: 21753355, date: '2024-06-05' } },
    ],
    documents: [
      { label: 'D.Ex. 1381/2021', documentId: 18985373, date: '2021-04-19' },
      { label: 'D.Ex. 2482/2024', documentId: 21753355, date: '2024-06-05' },
    ],
  },
  {
    code: 'CTA0691',
    name: 'Rahuil Alto – Florida',
    commune: 'Florida',
    kind: 'CTA',
    routes: [
      {
        id: 'CTA0691',
        name: 'Rahuil Alto – Florida',
        km: 43,
        places: ['rahuil-alto', 'granerillo', 'roa', 'trecacura', 'manco', 'panquehua', 'el-naranjo', 'las-lajuelas', 'florida'],
        outbound: [{ days: WEEKDAYS, times: ['07:00'] }],
        inbound: [{ days: WEEKDAYS, times: ['17:00'] }],
        fares: faresTo('florida', {
          'rahuil-alto': 1500, granerillo: 1000, roa: 700, trecacura: 500,
          manco: 400, panquehua: 400, 'el-naranjo': 400, 'las-lajuelas': 400,
        }),
      },
    ],
    operator: { kind: 'company', name: 'Transportes Hugo Loyola Valderrama EIRL' },
    contract: {
      award: { label: 'D.Ex. 3491/2025', documentId: 22408836, date: '2025-08-05' },
      bases: { label: 'D.Ex. 91/2025', documentId: 22169559, date: '2025-01-20' },
      monthlyClp: 1_770_000,
      months: 36,
    },
    status: 'running',
    statusText: 'Corre desde octubre de 2025: es el servicio «zona norte» que inauguró la Municipalidad de Florida.',
    since: '2025-10',
    stateChips: ['«zona norte» de la Municipalidad de Florida'],
    history: [],
    notes: ['36 meses a $1.770.000 suman $63.720.000, la inversión que anunció la municipalidad para la zona norte.'],
    documents: [],
    links: [
      {
        label: 'Municipalidad de Florida · nuevo servicio rural',
        href: 'https://muniflorida.cl/florida-cuenta-con-nuevo-servicio-de-transporte-rural/',
      },
    ],
  },
  {
    code: 'CTR0201',
    name: 'Talcamávida – Hualqui',
    commune: 'Hualqui',
    kind: 'CTR',
    routes: [
      {
        id: 'CTR0201',
        name: 'Talcamávida – Hualqui',
        km: 27,
        places: ['talcamavida', 'chanco', 'unihue', 'quilacoya', 'hualqui'],
        outbound: [
          { days: WEEKDAYS, times: ['06:15', '09:00', '14:30', '17:45', '19:30', '21:15'] },
          { days: ['sat', 'sun'], times: ['06:30', '18:30'] },
        ],
        inbound: [
          { days: WEEKDAYS, times: ['07:30', '12:00', '17:00', '18:30', '20:30', '22:00'] },
          { days: ['sat', 'sun'], times: ['12:00', '20:00'] },
        ],
        fares: faresTo('hualqui', { talcamavida: 760, chanco: 650, unihue: 650, quilacoya: 430 }),
        osmRelation: 18354823,
        note: 'Horario de la etapa 1, mientras las obras cambian el itinerario del Corto Laja. En la etapa 2 se quitan las 17:45 desde Talcamávida y las 17:00 desde Hualqui.',
        scheduleChips: ['etapa 1: obras del Corto Laja', 'etapa 2: sin 17:45 desde Talcamávida', 'etapa 2: sin 17:00 desde Hualqui'],
      },
    ],
    operator: { kind: 'person' },
    contract: {
      award: { label: 'D.Ex. 3729/2025', documentId: 22481849, date: '2025-08-20' },
      bases: { label: 'D.Ex. 2570/2025', documentId: 22330243, date: '2025-06-02' },
      monthlyClp: 2_680_000,
      months: 36,
      chips: ['etapa 2: 86,94 % del subsidio'],
    },
    status: 'awarded',
    statusText: 'Adjudicado el 20 ago 2025 a una persona natural; la fecha de inicio no está publicada.',
    notes: [
      'En la etapa 2 el subsidio baja al 86,94 % del de la etapa 1.',
      'El contrato anterior (D.Ex. 1150/2021) era de otra persona natural; la licitación de 2024 quedó desierta.',
    ],
    history: [
      { when: '2021-04-01', title: 'Contrato anterior', chips: ['otra persona natural'], doc: { label: 'D.Ex. 1150/2021', documentId: 18985381, date: '2021-04-01' } },
      { when: '2024', title: 'Licitación desierta' },
    ],
    documents: [{ label: 'D.Ex. 1150/2021', documentId: 18985381, date: '2021-04-01' }],
  },
  {
    code: 'CTR0222',
    name: 'Caleta Chome – Talcahuano',
    commune: 'Hualpén',
    kind: 'CTR',
    routes: [
      {
        id: 'CTR0222',
        name: 'Caleta Chome – Talcahuano',
        km: 24,
        places: [
          'caleta-chome', 'las-escaleras', 'lomas-de-hualpen', 'hualpen-penuelas', 'santa-eloisa', 'gualpen', 'hualpen', 'talcahuano',
        ],
        outbound: [{ days: ['tue', 'fri', 'sat'], times: ['08:30'] }],
        inbound: [{ days: ['tue', 'fri', 'sat'], times: ['15:30'] }],
        fares: [
          ...faresTo('talcahuano', {
            'caleta-chome': 850, 'las-escaleras': 750, 'lomas-de-hualpen': 650, 'hualpen-penuelas': 650, 'santa-eloisa': 550, gualpen: 550,
          }),
          ...faresTo('hualpen', {
            'caleta-chome': 550, 'las-escaleras': 450, 'lomas-de-hualpen': 400, 'hualpen-penuelas': 400, 'santa-eloisa': 350, gualpen: 350,
          }),
        ],
        note: 'Tiene terminal en Talcahuano o en Hualpén, que las bases no nombran.',
        tags: { hualpen: { text: 'terminal aquí o en Talcahuano' } },
        osmRelation: 18354872,
      },
    ],
    operator: { kind: 'person' },
    contract: {
      award: { label: 'D.Ex. 3710/2025', documentId: 22455431, date: '2025-08-19' },
      bases: { label: 'D.Ex. 2568/2025', documentId: 22330184, date: '2025-06-02' },
      monthlyClp: 1_830_000,
      months: 36,
    },
    status: 'awarded',
    statusText: 'Adjudicado el 19 ago 2025 a la misma persona natural que lo opera desde 2021.',
    stateChips: ['mismo operador desde 2021'],
    notes: ['Las licitaciones de 2017, 2019 y 2024 quedaron desiertas. El contrato de 2021 es el D.Ex. 2536/2021.'],
    history: [
      { when: '2017', title: 'Licitación desierta' },
      { when: '2019', title: 'Licitación desierta' },
      { when: '2021-09-06', title: 'Contrato', chips: ['persona natural'], doc: { label: 'D.Ex. 2536/2021', documentId: 19070632, date: '2021-09-06' } },
      { when: '2024', title: 'Licitación desierta' },
    ],
    documents: [{ label: 'D.Ex. 2536/2021', documentId: 19070632, date: '2021-09-06' }],
  },
  {
    code: 'CTR0237',
    name: 'Bajo La Huerta – Santa Juana',
    commune: 'Santa Juana',
    kind: 'CTR',
    routes: [
      {
        id: 'CTR0237-1',
        name: 'Bajo La Huerta – Santa Juana',
        km: 27,
        places: ['bajo-la-huerta', 'curamavida', 'tanahullin', 'santa-juana'],
        outbound: [
          { days: ['wed', 'thu'], times: ['06:40'] },
          { days: ['sun'], times: ['18:00'] },
        ],
        inbound: [
          { days: ['wed', 'thu'], times: ['17:30'] },
          { days: ['sun'], times: ['19:00'] },
        ],
        fares: faresTo('santa-juana', { 'bajo-la-huerta': 800, curamavida: 650, tanahullin: 500 }),
      },
      {
        id: 'CTR0237-2',
        name: 'Bajo La Huerta – Torre Dorada – El Venado – Santa Juana',
        km: 43,
        places: ['bajo-la-huerta', 'curamavida', 'torre-dorada', 'el-venado', 'tanahullin', 'santa-juana'],
        outbound: [{ days: ['mon'], times: ['06:40'] }],
        inbound: [{ days: ['mon'], times: ['17:30'] }],
        fares: faresTo('santa-juana', {
          'bajo-la-huerta': 800, curamavida: 650, 'torre-dorada': 700, 'el-venado': 650, tanahullin: 500,
        }),
      },
      {
        id: 'CTR0237-3',
        name: 'Bajo La Huerta – Balseadero – Santa Juana',
        km: 35,
        places: ['bajo-la-huerta', 'balseadero', 'curamavida', 'tanahullin', 'santa-juana'],
        outbound: [{ days: ['tue'], times: ['06:20'] }],
        inbound: [{ days: ['tue'], times: ['17:30'] }],
        fares: faresTo('santa-juana', { 'bajo-la-huerta': 800, balseadero: 800, curamavida: 650, tanahullin: 500 }),
      },
      {
        id: 'CTR0237-4',
        name: 'Bajo La Huerta – Balseadero – Torre Dorada – El Venado – Santa Juana',
        km: 50,
        places: ['bajo-la-huerta', 'balseadero', 'curamavida', 'torre-dorada', 'el-venado', 'tanahullin', 'santa-juana'],
        outbound: [{ days: ['fri'], times: ['06:20'] }],
        inbound: [{ days: ['fri'], times: ['17:30'] }],
        fares: faresTo('santa-juana', {
          'bajo-la-huerta': 800, balseadero: 800, curamavida: 650, 'torre-dorada': 700, 'el-venado': 650, tanahullin: 500,
        }),
      },
    ],
    operator: { kind: 'company', name: 'Transportes Esperanza Ltda.' },
    contract: {
      award: { label: 'D.Ex. 4456/2023', documentId: 21497203, date: '2023-12-07' },
      bases: { label: 'D.Ex. 2745/2023', documentId: 21349937, date: '2023-07-12' },
      monthlyClp: 2_800_000,
      months: 36,
    },
    status: 'running',
    statusText: 'Corre con el contrato de diciembre de 2023; su relicitación está en evaluación.',
    since: '2023-12',
    stateChips: ['relicitación en evaluación'],
    notes: [
      'Las bases de la relicitación (D.Ex. 4211/2026) mueven la cabecera a Curamávida y dejan dos rutas y 8 viajes por semana.',
      'El primer llamado quedó desierto (D.Ex. 3652/2026). El segundo abrió el 29 oct 2026 con dos ofertas y sigue en evaluación.',
    ],
    history: [
      { when: '2026-09-24', title: 'Relicitación: primer llamado desierto', doc: { label: 'D.Ex. 3652/2026', documentId: 23272491, date: '2026-09-24' } },
      {
        when: '2026-10-09',
        title: 'Bases de la relicitación',
        chips: ['cabecera en Curamávida', '2 rutas · 8 viajes por semana'],
        doc: { label: 'D.Ex. 4211/2026', documentId: 23308967, date: '2026-10-09' },
      },
      { when: '2026-10-29', title: 'Segundo llamado: apertura', chips: ['2 ofertas'], doc: { label: 'Acta de apertura', documentId: 23373331, date: '2026-10-29' } },
      { when: null, title: 'Adjudicación' },
    ],
    documents: [
      { label: 'D.Ex. 4211/2026', documentId: 23308967, date: '2026-10-09' },
      { label: 'D.Ex. 3652/2026', documentId: 23272491, date: '2026-09-24' },
      { label: 'Acta de apertura', documentId: 23373331, date: '2026-10-29' },
    ],
  },
  {
    code: 'CTR0238',
    name: 'Espigado, Los Cruceros, Alto Cabrera y Lo Martínez – Santa Juana',
    commune: 'Santa Juana',
    kind: 'CTR',
    routes: [
      {
        id: 'CTR0238-1',
        name: 'Espigado – Santa Juana',
        km: 34,
        places: ['espigado', 'la-generala', 'chacay', 'lo-martinez', 'curali', 'paso-largo', 'santa-juana'],
        outbound: [{ days: ['wed'], times: ['06:50'] }],
        inbound: [{ days: ['wed'], times: ['18:00'] }],
        fares: faresTo('santa-juana', { espigado: 900, 'la-generala': 800, chacay: 650, 'lo-martinez': 550 }),
      },
      {
        id: 'CTR0238-2',
        name: 'Los Cruceros – Santa Juana',
        km: 39,
        places: ['los-cruceros', 'espigado', 'la-generala', 'chacay', 'lo-martinez', 'curali', 'paso-largo', 'santa-juana'],
        outbound: [{ days: ['mon', 'fri'], times: ['06:50'] }],
        inbound: [{ days: ['mon', 'fri'], times: ['18:00'] }],
        fares: faresTo('santa-juana', {
          'los-cruceros': 1000, espigado: 900, 'la-generala': 800, chacay: 650, 'lo-martinez': 550,
        }),
      },
      {
        id: 'CTR0238-3',
        name: 'Alto Cabrera – Santa Juana',
        km: 43,
        places: ['alto-cabrera', 'espigado', 'la-generala', 'chacay', 'lo-martinez', 'curali', 'paso-largo', 'santa-juana'],
        outbound: [{ days: ['tue', 'thu', 'sun'], times: ['06:50'] }],
        inbound: [
          { days: ['tue', 'thu'], times: ['18:00'] },
          { days: ['sun'], times: ['16:30'] },
        ],
        fares: faresTo('santa-juana', {
          'alto-cabrera': 1000, espigado: 900, 'la-generala': 800, chacay: 650, 'lo-martinez': 550,
        }),
      },
      {
        id: 'CTR0238-4',
        name: 'Lo Martínez – Colico Alto – Santa Juana',
        km: 41,
        places: ['lo-martinez', 'colico-bajo', 'colico-alto', 'las-corrientes', 'lo-martinez', 'paso-largo', 'santa-juana'],
        outbound: [
          { days: ['mon', 'fri'], times: ['09:00'] },
          { days: ['tue', 'thu'], times: ['06:15'] },
          { days: ['sun'], times: ['17:30'] },
        ],
        inbound: [
          { days: ['mon', 'fri'], times: ['15:00'] },
          { days: ['tue', 'thu'], times: ['18:30'] },
          { days: ['sun'], times: ['16:30'] },
        ],
        fares: faresTo('santa-juana', {
          'lo-martinez': 550, 'colico-bajo': 700, 'colico-alto': 800, 'las-corrientes': 800,
        }),
      },
      {
        id: 'CTR0238-5',
        name: 'Lo Martínez – Paso Hondo – Santa Juana',
        km: 60,
        places: ['lo-martinez', 'colico-bajo', 'paso-hondo', 'palihue', 'las-corrientes', 'lo-martinez', 'paso-largo', 'santa-juana'],
        outbound: [
          { days: ['mon', 'fri'], times: ['07:00'] },
          { days: ['sun'], times: ['18:00'] },
        ],
        inbound: [
          { days: ['mon', 'fri'], times: ['17:00'] },
          { days: ['sun'], times: ['16:00'] },
        ],
        fares: faresTo('santa-juana', {
          'lo-martinez': 550, 'colico-bajo': 700, 'paso-hondo': 800, palihue: 800, 'las-corrientes': 800,
        }),
      },
      {
        id: 'CTR0238-6',
        name: 'Lo Martínez – Paso Hondo – Tres Rosas – Santa Juana',
        km: 57,
        places: ['lo-martinez', 'paso-hondo', 'tres-rosas', 'colico-bajo', 'colico-alto', 'lo-martinez', 'paso-largo', 'santa-juana'],
        outbound: [{ days: ['wed'], times: ['07:00'] }],
        inbound: [{ days: ['wed'], times: ['17:00'] }],
        fares: faresTo('santa-juana', {
          'lo-martinez': 550, 'paso-hondo': 800, 'tres-rosas': 600, 'colico-bajo': 700, 'colico-alto': 800,
        }),
      },
    ],
    operator: { kind: 'company', name: 'Transportes Esperanza Ltda.' },
    contract: {
      award: { label: 'D.Ex. 1875/2023', documentId: 21231677, date: '2023-05-11' },
      bases: { label: 'D.Ex. 453/2023', documentId: 20876941, date: '2023-02-06' },
      monthlyClp: 5_940_000,
      until: '2026-04-30',
    },
    status: 'unknown',
    statusText: 'El contrato terminó el 30 abr 2026 y los dos llamados de 2026 no tuvieron ofertas: no hay acto publicado que diga quién lo opera hoy.',
    stateChips: ['operador de hoy sin acto publicado'],
    notes: [
      'Las bases de 2026 (D.Ex. 734/2026) repiten estas rutas y horarios con un tope de $6.700.000 al mes.',
      'Los dos llamados de 2026 se declararon desiertos (D.Ex. 457/2026 y D.Ex. 1865/2026).',
    ],
    history: [
      { when: '2026-02-11', title: 'Primer llamado desierto', doc: { label: 'D.Ex. 457/2026', documentId: 22797151, date: '2026-02-11' } },
      {
        when: '2026-02-25',
        title: 'Bases de 2026',
        chips: ['mismas rutas y horarios', 'tope $6.700.000 al mes'],
        doc: { label: 'D.Ex. 734/2026', documentId: 22844382, date: '2026-02-25' },
      },
      { when: '2026-05-04', title: 'Segundo llamado desierto', doc: { label: 'D.Ex. 1865/2026', documentId: 22950300, date: '2026-05-04' } },
    ],
    documents: [
      { label: 'D.Ex. 734/2026', documentId: 22844382, date: '2026-02-25' },
      { label: 'D.Ex. 457/2026', documentId: 22797151, date: '2026-02-11' },
      { label: 'D.Ex. 1865/2026', documentId: 22950300, date: '2026-05-04' },
    ],
  },
];

export const RURAL_SERVICE_BY_CODE = new Map(RURAL_SERVICES.map((s) => [s.code, s] as const));

/** Las localidades ubicadas de un servicio, sin repetir: encuadre y puntos del mapa. */
export function ruralServicePoints(service: RuralService): Array<{ id: string; place: RuralPlace; at: LatLngTuple }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; place: RuralPlace; at: LatLngTuple }> = [];
  for (const route of service.routes) {
    for (const id of route.places) {
      const place = RURAL_PLACES[id];
      if (seen.has(id) || !place?.at) continue;
      seen.add(id);
      out.push({ id, place, at: place.at });
    }
  }
  return out;
}

/** Encuadre de un servicio sin esperar el chunk del trazado. */
export function ruralServiceBounds(service: RuralService): LatLngTuple[] {
  const points = ruralServicePoints(service).map((p) => p.at);
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  return [
    [Math.min(...lats), Math.min(...lngs)],
    [Math.max(...lats), Math.max(...lngs)],
  ];
}

export type RuralSegments = readonly RuralSegment[];

// El trazado va en su propio chunk: la capa lo pide al encenderse o al abrir
// un servicio. Un solo pedido a la vez; si falla, el siguiente vuelve a pedirlo.
let geometryLoaded: RuralSegments | null = null;
let geometryPending: Promise<RuralSegments> | null = null;

export function loadedRuralGeometry(): RuralSegments | null {
  return geometryLoaded;
}

export function loadRuralGeometry(): Promise<RuralSegments> {
  if (geometryLoaded) return Promise.resolve(geometryLoaded);
  geometryPending ??= import('@/data/rural-routes.generated').then(
    (mod) => {
      geometryLoaded = mod.RURAL_SEGMENTS;
      return geometryLoaded;
    },
    (err: unknown) => {
      geometryPending = null;
      throw err;
    },
  );
  return geometryPending;
}
