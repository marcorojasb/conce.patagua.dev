// Corredores interurbanos del Gran Concepción que NO están en el GTFS
// oficial de la DTPR: hoy Florida y Yumbel, buses privados sin contrato con
// el Ministerio, sin horario ni paraderos publicados. Los interurbanos que sí
// publica (201 a Santa Juana, 401/401Y/411/421 a Tomé y Dichato, 302/304 a
// Lota) son recorridos normales del visor.
//
// Lo que sabemos sale de los artículos del wiki (`wikiSlug`), con sus fuentes:
// dónde se toma en Concepción, por qué camino va, quién lo opera, cuánto
// demora y una tarifa de referencia. El trazado sale de
// `npm run sync:corridor-routes` (interurban-corridors.generated.ts): une
// `from`, los `via` de cada variante y `to` por los caminos de OpenStreetMap,
// nunca con una recta. Cada punto cita su nodo o vía de OSM.
//
// Si un corredor aparece en el GTFS oficial, pasa a ser un recorrido del
// visor y sale de este archivo. Sin fuente abierta, no se agrega.

import type { LatLngTuple } from '@/types/transport';

export interface CorridorPlace {
  /** Cómo se dice en la ficha y en el globo. */
  name: string;
  at: LatLngTuple;
  /** `node/…` o `way/…` de OpenStreetMap de donde sale `at`. */
  osm: string;
}

export interface CorridorVariant {
  /** Clave del trazado en el archivo generado. */
  id: string;
  /** «Por la Ruta del Itata». */
  name: string;
  /** Por dónde pasa y cuánto demora, en una frase. */
  detail: string;
  /** Puntos de paso, en orden, entre la salida y la llegada: fijan el camino cuando hay más de uno. */
  via: CorridorPlace[];
}

export interface InterurbanCorridor {
  /**
   * ID estable usado en URLs (`?corredor=…`) y como ancla desde el wiki
   * (`<MapLink corridor="concepcion-florida" />`).
   */
  id: string;
  /** Slug del artículo del wiki que documenta el corredor. */
  wikiSlug: string;
  title: string;
  /** Rótulo del pin en el mapa: el pueblo al que va. */
  destination: string;
  /** Debajo del título: régimen y lo que falta. */
  subtitle: string;
  /** Dónde se toma en Concepción. */
  from: CorridorPlace;
  /** Otras salidas en Concepción, en palabras. */
  fromNote?: string;
  to: CorridorPlace;
  variants: CorridorVariant[];
  operators: Array<{ name: string; detail: string }>;
  /** Viaje, tarifa y frecuencia: de referencia, con su origen en el texto. */
  facts: Array<{ label: string; value: string }>;
  notes?: string[];
  /** Buses rurales subsidiados (rural-services.ts) que también llegan al pueblo, con horario fijo. */
  ruralCodes?: string[];
  /** Fecha del cotejo de los datos del wiki (AAAA-MM-DD). */
  checked: string;
  sources: Array<{ label: string; href: string }>;
}

export const INTERURBAN_CORRIDORS: InterurbanCorridor[] = [
  {
    id: 'concepcion-florida',
    wikiSlug: 'concepcion-florida',
    title: 'Concepción ↔ Florida',
    destination: 'Florida',
    subtitle: 'Buses privados · sin horario oficial',
    from: { name: 'Colo-Colo con Av. Los Carrera', at: [-36.822802, -73.0505494], osm: 'node/309996439' },
    fromNote: 'Paradero en la calle, donde terminan todos. Buses Delsal sale del Terminal Camilo Henríquez.',
    to: { name: 'Florida', at: [-36.8237723, -72.6608169], osm: 'node/7926543037' },
    variants: [
      {
        id: 'florida-itata',
        name: 'Por la Ruta del Itata',
        detail: 'Por Penco, el peaje Agua Amarilla y el enlace Florida. Es el más rápido: unos 50 min sin taco.',
        via: [
          { name: 'Peaje Agua Amarilla', at: [-36.73008, -72.8602168], osm: 'node/267235510' },
          { name: 'Enlace Florida', at: [-36.7341328, -72.7711067], osm: 'node/324664560' },
        ],
      },
      {
        id: 'florida-148',
        name: 'Por la Ruta 148',
        detail: 'Por el camino antiguo junto al río Andalién, con paradas en el camino. Unos 1 h 10 min.',
        via: [{ name: 'Salida a la Ruta 148', at: [-36.8307633, -72.9218213], osm: 'node/4172253339' }],
      },
    ],
    operators: [
      { name: 'Buses Nueva Libertadores', detail: 'Concepción ↔ Florida' },
      { name: 'Buses Biocosta', detail: 'Concepción ↔ Florida' },
      { name: 'Buses Delsal', detail: 'Concepción ↔ Quillón ↔ Bulnes, con paradas en Florida' },
      { name: 'Transportes Trinidad', detail: 'Concepción ↔ Copiulemu, Chaimávida y El Pino' },
    ],
    facts: [
      { label: 'Viaje', value: '50 min a 1 h 10, según el camino' },
      { label: 'Tarifa adulto', value: '$1.700 a $2.500, según sitios de venta de pasajes' },
      {
        label: 'Frecuencia',
        value: 'Pasan seguido en hora punta de lunes a viernes; el fin de semana y los festivos, poco y con esperas largas.',
      },
    ],
    notes: ['El Ministerio no puede obligar a los operadores a cumplir una frecuencia (SEREMI, julio de 2024).'],
    ruralCodes: ['CTR0345', 'CTA0691'],
    checked: '2026-11-25',
    sources: [
      {
        label: 'BioBioChile · paradero Colo-Colo con Los Carrera (14 mar 2024)',
        href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2024/03/14/pasajera-capta-violenta-pelea-entre-conductores-de-buses-que-unen-concepcion-con-florida.shtml',
      },
      {
        label: 'Diario Concepción · operadores y frecuencia (27 jul 2024)',
        href: 'https://www.diarioconcepcion.cl/ciudad/2024/07/27/transportes-no-puede-obligar-a-buses-a-florida-para-que-aumenten-su-frecuencia.html',
      },
      {
        label: 'MOP Biobío · enlace Florida de la Ruta del Itata (12 dic 2019)',
        href: 'https://biobio.mop.gob.cl/vecinos-de-florida-ya-pueden-usar-ruta-del-itata-para-llegar-a-concepcion/',
      },
    ],
  },
  {
    id: 'concepcion-yumbel',
    wikiSlug: 'concepcion-yumbel',
    title: 'Concepción ↔ Yumbel',
    destination: 'Yumbel',
    subtitle: 'Buses privados · sin horario oficial',
    from: { name: 'Terminal Collao', at: [-36.815597, -73.022371], osm: 'way/597586612' },
    fromNote: 'Según la empresa, también del Terminal Camilo Henríquez, a 1 km.',
    to: { name: 'Terminal San Francisco, Yumbel', at: [-37.103437, -72.56186], osm: 'way/116413519' },
    variants: [
      {
        id: 'yumbel-146',
        name: 'Por la autopista Concepción–Cabrero',
        detail: 'Ruta 146 por Chaimávida y Copiulemu hasta el enlace Yumbel, y de ahí al sur por la Q-630. Entre 1 h y 1 h 30.',
        via: [
          { name: 'Autopista Concepción–Cabrero', at: [-36.9320138, -72.7639277], osm: 'node/4087125376' },
          { name: 'Ruta Q-630, del enlace a Yumbel', at: [-37.0302335, -72.5496948], osm: 'node/7918639953' },
        ],
      },
    ],
    operators: [
      { name: 'Pullman Bus', detail: 'Concepción ↔ Yumbel, servicio propio del tramo' },
      { name: 'Buses Línea Azul', detail: 'Vende el tramo de una ruta más larga' },
      { name: 'Buses Bío Bío', detail: 'Concepción ↔ Los Ángeles por Yumbel' },
      { name: 'Pullman Santa María', detail: 'Buses de paso hacia el sur' },
    ],
    facts: [
      { label: 'Viaje', value: '1 h a 1 h 30' },
      { label: 'Tarifa adulto', value: '$2.000 a $4.000, según sitios de venta de pasajes' },
      { label: 'Frecuencia', value: 'Cada 30 a 60 min, de 6:00 a 22:00 aprox., según sitios de venta.' },
    ],
    notes: ['Cada 20 de enero y 20 de marzo la Fiesta de San Sebastián satura la ruta y los terminales.'],
    checked: '2026-11-25',
    sources: [
      { label: 'Biomex · buses de Concepción a Yumbel', href: 'https://biomex.cl/que-buses-hay-desde-concepcion-hacia-yumbel/' },
      { label: 'kupos · Concepción ↔ Yumbel', href: 'https://kupos.cl/en/bus/tickets/concepcion/yumbel' },
      {
        label: 'La Tribuna · Pullman Bus vuelve a Yumbel (9 ene 2024)',
        href: 'https://www.latribuna.cl/cronica-ciudadana/2024/01/09/empresa-de-bus-retomara-servicios-en-yumbel-tras-fin-de-pugna-con-municipio.html',
      },
    ],
  },
];

export const CORRIDOR_BY_ID = new Map(INTERURBAN_CORRIDORS.map((c) => [c.id, c] as const));

/** Variante → corredor, para el globo de cada tramo. */
export const CORRIDOR_BY_VARIANT = new Map(
  INTERURBAN_CORRIDORS.flatMap((c) => c.variants.map((v) => [v.id, { corridor: c, variant: v }] as const)),
);

/** Salida, puntos de paso y llegada: para encuadrar el corredor sin esperar el trazado. */
export function corridorBounds(corridor: InterurbanCorridor): LatLngTuple[] {
  return [corridor.from.at, ...corridor.variants.flatMap((v) => v.via.map((p) => p.at)), corridor.to.at];
}

/** Un tramo de camino y las variantes (`CorridorVariant.id`) que pasan por él. */
export interface CorridorSegment {
  variants: string[];
  line: LatLngTuple[];
}

export interface CorridorGeometry {
  segments: readonly CorridorSegment[];
  /** Largo de cada variante por el trazado, en km. */
  km: Readonly<Record<string, number>>;
}

// El trazado va en su propio chunk: la capa lo pide al encenderse o al abrir
// un corredor. Un solo pedido a la vez; si falla, el siguiente vuelve a pedirlo.
let geometryLoaded: CorridorGeometry | null = null;
let geometryPending: Promise<CorridorGeometry> | null = null;

export function loadedCorridorGeometry(): CorridorGeometry | null {
  return geometryLoaded;
}

export function loadCorridorGeometry(): Promise<CorridorGeometry> {
  if (geometryLoaded) return Promise.resolve(geometryLoaded);
  geometryPending ??= import('@/data/interurban-corridors.generated').then(
    (mod) => {
      geometryLoaded = { segments: mod.CORRIDOR_SEGMENTS, km: mod.CORRIDOR_KM };
      return geometryLoaded;
    },
    (err: unknown) => {
      geometryPending = null;
      throw err;
    },
  );
  return geometryPending;
}
