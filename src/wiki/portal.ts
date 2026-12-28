// Contenido de la portada del wiki que cambia cada día: el artículo destacado
// y los «¿Sabías que…?». Cada texto resume lo que ya dice su artículo (con sus
// fuentes allá): al cambiar un dato en el artículo, se corrige también aquí.

import type { PosterId } from '@/brand/network-diagram-files';
import { chileDate } from '@/lib/chile-time';

export interface FeaturedArticle {
  slug: string;
  /**
   * Un párrafo, como la entrada del artículo: qué es y lo que más sirve saber.
   * El tema va entre corchetes, como en «¿Sabías que…?»: es el enlace, en negrita.
   */
  blurb: string;
  /** El plano del medio, como la imagen del artículo destacado de un wiki. */
  image?: PosterId;
}

export const FEATURED_ARTICLES: readonly FeaturedArticle[] = [
  {
    slug: 'biotren',
    image: 'biotren',
    blurb:
      'El [Biotrén] es el único tren urbano de Chile en operación regular fuera del Metro de Santiago. Lo opera EFE Sur en dos líneas: la L1, de Hualqui al Mercado de Talcahuano, con 12 estaciones, y la L2, de Coronel a Concepción, con 14; las dos se juntan en la estación Concepción. Se paga por zonas con la tarjeta Conecta, no con BusPay. EFE no publica GTFS: el visor dibuja cada tren según el itinerario oficial, sin GPS.',
  },
  {
    slug: 'buspay',
    blurb:
      'Desde el 1-dic-2026, cerca de 2.000 micros del Gran Concepción aceptan [pago electrónico]: la tarjeta Gran Concepción Conectado, una tarjeta bancaria o el celular sin contacto, o un código QR en la app BusApp. Es una marcha blanca: hasta el 28-feb-2027 también se paga en efectivo y desde el 1-mar-2027, solo electrónico. La tarjeta cuesta $1.550 y el pasaje adulto sigue en $580.',
  },
  {
    slug: 'ruta-201-santa-juana',
    image: 'interurbanos',
    blurb:
      'La [201] une Santa Juana y Concepción en unos 52 km y cruza el Biobío por el puente Juan Pablo II. Es un servicio rural subsidiado que opera desde el 15-jul-2024 con 23 buses nuevos. El pasaje adulto cuesta $1.000; adultos mayores, personas con discapacidad y menores de 7 años van gratis. Fue el primer servicio rural del país con pago electrónico.',
  },
  {
    slug: 'micros-urbanas-gran-concepcion',
    image: 'urbanos',
    blurb:
      'Las [micros urbanas] son el servicio licitado del perímetro de exclusión del Gran Concepción. La «línea» es la empresa y el recorrido es el servicio: número, letra y destino. El número no dice adónde va la micro, sino la zona donde estaba el terminal de su empresa en la licitación de 2002. El visor junta los dos sentidos de un servicio en un solo código: el 10AN es la 10A más la 10N.',
  },
  {
    slug: 'servicios-rurales-subsidiados',
    image: 'rurales',
    blurb:
      'La provincia de Concepción tiene siete [buses rurales] que el MTT subsidia con la Ley 20.378: cinco de conectividad rural, uno de zona aislada y el contrato de Florida, que suma un nocturno a Concepción. Corren pocas veces, de una salida por semana a seis por día, y son gratis para estudiantes de básica, menores de 7 años, adultos mayores y personas con discapacidad. Ninguno está en el GTFS: el visor los muestra en una capa aparte.',
  },
];

/** Un dato curioso: el texto entre corchetes enlaza al artículo que lo cuenta. */
export interface DidYouKnow {
  text: string;
  slug: string;
}

export const DID_YOU_KNOW: readonly DidYouKnow[] = [
  {
    text: '… que el número de una [micro urbana] dice dónde estaba el terminal de su empresa en la licitación de 2002, no adónde va?',
    slug: 'micros-urbanas-gran-concepcion',
  },
  { text: '… que la tarjeta BusApp no sirve en el [Biotrén], que se paga con la tarjeta Conecta?', slug: 'biotren' },
  {
    text: '… que en los [interurbanos a Tomé] se valida al subir y otra vez al bajar, para pagar solo el tramo del viaje?',
    slug: 'concepcion-tome',
  },
  {
    text: '… que el visor no sabe por GPS dónde va cada tren del [Biotrén]: lo calcula con el itinerario oficial de EFE?',
    slug: 'biotren',
  },
  { text: '… que en el [Biotrén] las bicicletas comunes suben solo los domingos y las plegables, todos los días?', slug: 'biotren' },
  {
    text: '… que el [Biotrén] cobra según la zona donde subes y la zona donde bajas, y que de Hualqui a Coronel, con transbordo en Concepción, es un solo pasaje?',
    slug: 'biotren',
  },
  {
    text: '… que ninguno de los siete [buses rurales subsidiados] de la provincia está en el GTFS oficial?',
    slug: 'servicios-rurales-subsidiados',
  },
  {
    text: '… que la Fiesta de San Sebastián, cada 20 de enero y 20 de marzo, satura la [ruta a Yumbel] con 250 a 350 mil personas por jornada, según la prensa?',
    slug: 'concepcion-yumbel',
  },
  { text: '… que la [201 a Santa Juana] fue el primer servicio rural del país con pago electrónico?', slug: 'ruta-201-santa-juana' },
  {
    text: '… que el calendario del [GTFS oficial] de las micros venció el 31-dic-2025?',
    slug: 'gtfs-gran-concepcion',
  },
  {
    text: '… que los [buses rurales subsidiados] corren en los festivos como el día de la semana que es, al revés que las micros, que van como el domingo?',
    slug: 'servicios-rurales-subsidiados',
  },
  {
    text: '… que el [planificador] calcula los minutos con lo que tardaron las micros según su GPS en los últimos 21 días, y no con el programa oficial de frecuencias?',
    slug: 'como-calcula-el-planificador',
  },
  {
    text: '… que una [feria libre] corta su calle desde unas tres horas antes de abrir hasta casi cuatro después de cerrar, según el GPS de las micros que se desvían?',
    slug: 'ferias-libres',
  },
];

/** Cuántos «¿Sabías que…?» se ven por día. */
export const DID_YOU_KNOW_PER_DAY = 5;

/**
 * «Actualidad», como la caja de noticias de un wiki: lo último que cambió en el
 * transporte, una oración por hecho, con su artículo entre corchetes. Cada una
 * resume lo que ya dice ese artículo (sus novedades, con la fuente allá). La
 * más nueva primero.
 */
export interface NewsItem {
  /** Día del hecho, «2026-12-22». */
  date: string;
  text: string;
  slug: string;
}

export const NEWS: readonly NewsItem[] = [
  {
    date: '2026-12-22',
    text: 'Abre el [viaducto Chacabuco], de 540 m, entre el Puente Bicentenario y la Av. Chacabuco: ocho servicios de micros cambian su viraje a Esmeralda.',
    slug: 'viaducto-chacabuco',
  },
  {
    date: '2026-12-16',
    text: 'Empieza la [80 TC], de Valle La Piedra a Palomares y San Guillermo, el primer recorrido directo de la zona al Terminal Collao y la UBB.',
    slug: 'recorrido-80tc-las-galaxias',
  },
  {
    date: '2026-12-10',
    text: 'El seremi de Transportes no descarta alargar la marcha blanca de [BusPay] si las fallas de los validadores siguen a fines de enero.',
    slug: 'buspay',
  },
  {
    date: '2026-12-02',
    text: 'Quedan admisibles las cinco ofertas de la licitación del [corredor sur], a Coronel y Lota: cuatro por los 50 buses eléctricos y una por los 30 diésel.',
    slug: 'concepcion-coronel-lota',
  },
  {
    date: '2026-12-01',
    text: 'Parte la marcha blanca del [pago electrónico] en cerca de 2.000 micros de nueve comunas, de Tomé a Santa Juana.',
    slug: 'buspay',
  },
  {
    date: '2026-11-30',
    text: 'Vialidad licita el diseño de la ampliación de la Ruta 160 entre San Pedro de la Paz y Coronel, uno de los [corredores de transporte público] del MOP.',
    slug: 'corredores-transporte-publico-mop-biobio',
  },
  {
    date: '2026-11-24',
    text: 'EFE Sur dice que en el corto plazo no habrá estaciones nuevas del [Biotrén] entre Concepción y Chiguayante.',
    slug: 'biotren-extensiones-proyectos',
  },
];

/** Cuántas noticias se ven en «Actualidad». */
export const NEWS_COUNT = 5;

/** «En curso», al pie de «Actualidad»: lo que sigue abierto, con su artículo. */
export const ONGOING: readonly { text: string; slug: string }[] = [
  { text: '[Marcha blanca del pago electrónico], hasta el 28-feb-2027', slug: 'buspay' },
  { text: '[Licitación del corredor sur], con la evaluación final hasta el 20-ene-2027', slug: 'concepcion-coronel-lota' },
];

/** Días desde 1970 según la fecha de Chile: la portada cambia a medianoche de Concepción. */
export function chileDayNumber(date: Date): number {
  const [year, month, day] = chileDate(date).split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** `count` elementos seguidos de la lista a partir del día, dando la vuelta al final. */
export function forDay<T>(list: readonly T[], count: number, day: number): T[] {
  if (list.length === 0) return [];
  const start = ((day % list.length) + list.length) % list.length;
  return Array.from({ length: Math.min(count, list.length) }, (_, i) => list[(start + i) % list.length]);
}

/** «… que la [201] fue…» → el texto antes, el del enlace y el de después. */
export function splitLink(text: string): { before: string; link: string; after: string } {
  const match = text.match(/^(.*?)\[(.+?)\](.*)$/);
  if (!match) return { before: text, link: '', after: '' };
  return { before: match[1], link: match[2], after: match[3] };
}
