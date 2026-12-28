// Wiki article registry. Articles are lazy-loaded components so the
// wiki bundle stays small until the user navigates to one.

import { lazy, type LazyExoticComponent, type ComponentType } from 'react';

export interface ArticleMeta {
  slug: string;
  title: string;
  /**
   * Nombre en el índice lateral cuando el título no cabe en un renglón: bajo
   * su categoría se entiende igual («Perímetro de Tomé»). El título entero va
   * en el artículo, en el buscador y en la portada.
   */
  navTitle?: string;
  summary: string;
  /** Section grouping in the index — keeps related articles together. */
  section: 'estructural' | 'interurbanos' | 'urbanos' | 'fuentes' | 'marca' | 'metodologia';
  /** Last edited date for the "actualizado" hint in the article header. */
  updated: string;
  /** Palabras con que la gente lo busca y que no dicen el título ni el resumen («busapp», «tne»). */
  keywords?: string[];
  /** Lazy-load the article body. */
  Component: LazyExoticComponent<ComponentType>;
  /**
   * Body with a figure that needs the full column (a poster): the side table of
   * contents waits until 2xl, so between xl and 2xl the contents stay folded
   * under the title and the figure gets the column's whole width.
   */
  wide?: boolean;
}

export const ARTICLES: ArticleMeta[] = [
  {
    slug: 'seremitt-dtpr-biobio',
    title: 'SEREMITT Biobío y la DTPR',
    summary:
      'Quién decide el transporte público en el Biobío: qué hace la SEREMITT, qué hace la DTPR y por qué casi toda resolución, licitación y subsidio del wiki pasa por una de las dos.',
    section: 'estructural',
    updated: '2026-12-15',
    Component: lazy(() => import('./articles/seremitt-dtpr-biobio')),
  },
  {
    slug: 'perimetro-exclusion-gran-concepcion-2024',
    title: 'Perímetro de Exclusión del Gran Concepción 2024',
    navTitle: 'Perímetro del Gran Concepción',
    summary:
      'El régimen bajo el que operan las micros urbanas de 7 comunas desde 2024: tarifa, contrato y pago electrónico. Explica qué líneas trae el GTFS oficial.',
    section: 'estructural',
    updated: '2026-11-25',
    Component: lazy(() => import('./articles/perimetro-exclusion-gran-concepcion-2024')),
  },
  {
    slug: 'perimetro-exclusion-tome',
    title: 'Perímetro de Exclusión de Tomé',
    navTitle: 'Perímetro de Tomé',
    summary:
      'El segundo perímetro de exclusión del Biobío: un solo operador para los servicios 401, 401Y, 411 y 421 entre Concepción y Tomé, con sus tarifas y su pago electrónico.',
    section: 'estructural',
    updated: '2026-11-25',
    Component: lazy(() => import('./articles/perimetro-exclusion-tome')),
  },
  {
    slug: 'buspay',
    title: 'BusPay · pago electrónico del Gran Concepción',
    navTitle: 'BusPay · pago electrónico',
    summary:
      'El pago electrónico en las micros del Gran Concepción: medios de pago, marcha blanca desde el 1-dic-2026, dónde comprar y recargar la tarjeta, montos de recarga y qué comunas cubre.',
    section: 'estructural',
    updated: '2026-12-10',
    keywords: ['busapp', 'recarga', 'saldo', 'tarifa', 'pasaje', 'tne', 'estudiante', 'adulto mayor', 'persona mayor'],
    Component: lazy(() => import('./articles/buspay')),
  },
  {
    slug: 'corredores-transporte-publico-mop-biobio',
    title: 'Corredores de Transporte Público MOP del Biobío',
    navTitle: 'Corredores de transporte público',
    summary:
      'Los tres corredores exclusivos para buses que el MOP quiere construir en el Gran Concepción: las licitaciones de concesión que no se adjudicaron, el paso a obra pública y la licitación del diseño de la Ruta 160.',
    section: 'estructural',
    updated: '2026-12-04',
    Component: lazy(() => import('./articles/corredores-transporte-publico-mop-biobio')),
  },
  {
    slug: 'subsidio-ley-20378',
    title: 'Subsidio Nacional al Transporte Público (Ley 20.378)',
    navTitle: 'Subsidio Nacional (Ley 20.378)',
    summary:
      'La ley que financia el transporte público fuera de Santiago y qué paga en el Gran Concepción: perímetros, la Ruta 201 y los buses rurales licitados de la provincia.',
    section: 'estructural',
    updated: '2026-12-07',
    Component: lazy(() => import('./articles/subsidio-ley-20378')),
  },
  {
    slug: 'recorridos-interurbanos',
    title: 'Recorridos interurbanos del Gran Concepción',
    navTitle: 'Recorridos interurbanos',
    summary:
      'Qué servicios interurbanos muestra el visor (201, 401, 411, 421, 302 y 304), con qué datos, y por qué Florida y Yumbel aparecen solo como un pin.',
    section: 'interurbanos',
    updated: '2026-11-25',
    Component: lazy(() => import('./articles/recorridos-interurbanos')),
  },
  {
    slug: 'ruta-201-santa-juana',
    title: 'Ruta 201 y 201 AU · Concepción ↔ Santa Juana',
    navTitle: 'Ruta 201 · Santa Juana',
    summary:
      'El servicio rural subsidiado entre Santa Juana y Concepción: quién lo opera, cuánto cuesta, cómo se ve en el visor y qué falta para el pago electrónico.',
    section: 'interurbanos',
    updated: '2026-12-08',
    Component: lazy(() => import('./articles/ruta-201-santa-juana')),
  },
  {
    slug: 'servicios-rurales-subsidiados',
    title: 'Buses rurales subsidiados de la provincia de Concepción',
    navTitle: 'Buses rurales subsidiados',
    summary:
      'Los siete servicios rurales que licita el MTT en la provincia, de Lota–El Patagual–Santa Juana a Caleta Chome: recorridos, horarios, tarifas máximas, operadores y contratos.',
    section: 'interurbanos',
    updated: '2026-12-07',
    Component: lazy(() => import('./articles/servicios-rurales-subsidiados')),
  },
  {
    slug: 'concepcion-florida',
    title: 'Concepción ↔ Florida · corredor de El Pimentón',
    navTitle: 'Concepción ↔ Florida',
    summary:
      'Cómo se viaja entre Concepción y Florida por privados, sin contrato del MTT que obligue a mejorar frecuencias, y los dos contratos subsidiados que lo complementan: el nocturno y la zona norte.',
    section: 'interurbanos',
    updated: '2026-12-07',
    Component: lazy(() => import('./articles/concepcion-florida')),
  },
  {
    slug: 'concepcion-tome',
    title: 'Concepción ↔ Tomé · corredor norte',
    navTitle: 'Concepción ↔ Tomé',
    summary:
      'El corredor norte por la Ruta 150: servicios 401, 401Y, 411 y 421 de Transportes Tomé, sus tarifas vigentes, los refuerzos y cómo se ven en el visor.',
    section: 'interurbanos',
    updated: '2026-12-04',
    Component: lazy(() => import('./articles/concepcion-tome')),
  },
  {
    slug: 'concepcion-yumbel',
    title: 'Concepción ↔ Yumbel · corredor del valle central',
    navTitle: 'Concepción ↔ Yumbel',
    summary:
      'El corredor privado por la Ruta 146 hacia Yumbel: quién lo cubre, por qué no hay contrato ni frecuencia garantizada y cómo se satura en las fiestas de San Sebastián.',
    section: 'interurbanos',
    updated: '2026-11-25',
    Component: lazy(() => import('./articles/concepcion-yumbel')),
  },
  {
    slug: 'concepcion-coronel-lota',
    title: 'Concepción ↔ Coronel ↔ Lota · corredor sur',
    summary:
      'El corredor sur por la Ruta 160: sin operador único ni perímetro formal, con una licitación pendiente. Qué muestra el visor (302, 304 y Biotrén L2) y qué no.',
    section: 'interurbanos',
    updated: '2026-12-04',
    Component: lazy(() => import('./articles/concepcion-coronel-lota')),
  },
  {
    slug: 'micros-urbanas-gran-concepcion',
    title: 'Las micros urbanas del Gran Concepción',
    navTitle: 'Micros urbanas',
    summary:
      'Cómo leer las micros urbanas del Gran Concepción: qué significan la línea, el número y la letra de un servicio, quién las opera y cómo las muestra el visor.',
    section: 'urbanos',
    updated: '2026-11-25',
    Component: lazy(() => import('./articles/micros-urbanas-gran-concepcion')),
  },
  {
    slug: 'recorrido-80tc-las-galaxias',
    title: '80 TC · Valle La Piedra ↔ San Guillermo',
    navTitle: '80 TC · Las Galaxias',
    summary:
      'El recorrido nuevo de Las Galaxias, con micros eléctricas: de Valle La Piedra, en Chiguayante, a Palomares y San Guillermo por el centro y Collao. Calles, horario, en el mapa desde el 20-dic y qué micros la hacen.',
    section: 'urbanos',
    updated: '2026-12-20',
    keywords: ['80TC', '80T', '80C', 'Las Galaxias', 'eléctricas', 'buses eléctricos', 'Yutong', 'Chiguayante', 'Palomares', 'San Guillermo', 'Collao', 'UBB'],
    Component: lazy(() => import('./articles/recorrido-80tc-las-galaxias')),
  },
  {
    slug: 'viaducto-chacabuco',
    title: 'Viaducto Chacabuco · Puente Bicentenario ↔ Av. Chacabuco',
    navTitle: 'Viaducto Chacabuco',
    summary:
      'El viaducto que une el Puente Bicentenario con Av. Chacabuco, abierto el 22-dic-2026: el cambio en el viraje de Costanera a Esmeralda, los ocho servicios de micros que lo hacen y lo que ve el GPS desde que abrió.',
    section: 'urbanos',
    updated: '2026-12-23',
    keywords: ['Puente Chacabuco', 'Puente Bicentenario', 'Costanera', 'Esmeralda', 'San Pedro de la Paz', 'MOP', '20J', '21Q', '22J', '22R', '22S', '22X', '40N', '63G', '40G', '63I', '22C', 'desvío'],
    Component: lazy(() => import('./articles/viaducto-chacabuco')),
  },
  {
    slug: 'micros-alto-estandar',
    title: 'Micros de alto estándar',
    summary:
      'Las micros nuevas con piso bajo, rampa, aire y cargadores: cuántas con acceso universal ve el GPS en cada línea, qué recorridos las tienen la mayoría de los días, qué trae cada tanda, cómo se pagó y la flota micro por micro, con patente, modelo y año.',
    section: 'urbanos',
    updated: '2026-12-20',
    keywords: ['acceso universal', 'silla de ruedas', 'estándar red', 'eléctricas', 'buses eléctricos', 'piso bajo', 'wifi', 'aire acondicionado', 'patente', 'flota', 'modelo', 'año', 'Renueva tu Micro', 'registro nacional'],
    Component: lazy(() => import('./articles/micros-alto-estandar')),
  },
  {
    slug: 'plano-red-gran-concepcion',
    title: 'Plano esquemático de la red',
    summary:
      'La red del Gran Concepción en una hoja: Biotrén, los tramos de micros urbanas entre lugares clave e interurbanos, en un plano propio a 0, 45 y 90 grados generado desde el GTFS, y otro sobre la ciudad, por las calles que recorren. Para ver en línea o descargar en PDF, PNG y SVG.',
    section: 'urbanos',
    updated: '2026-12-23',
    Component: lazy(() => import('./articles/plano-red-gran-concepcion')),
    wide: true,
  },
  {
    slug: 'biotren',
    title: 'Biotrén',
    summary:
      'El tren urbano del Gran Concepción: líneas, estaciones, tarifas por zona, itinerarios oficiales de EFE y cómo el visor proyecta cada tren sin usar GPS.',
    section: 'urbanos',
    updated: '2026-12-08',
    Component: lazy(() => import('./articles/biotren')),
  },
  {
    slug: 'biotren-extensiones-proyectos',
    title: 'Biotrén · extensiones y proyectos',
    navTitle: 'Extensiones del Biotrén',
    summary:
      'Qué se sabe de las extensiones del Biotrén a Penco-Lirquén y Lota, y de las ideas sin estudio para Tomé y Carriel Sur: costos, plazos y dudas.',
    section: 'urbanos',
    updated: '2026-12-04',
    Component: lazy(() => import('./articles/biotren-extensiones-proyectos')),
  },
  {
    slug: 'taxis-colectivos-gran-concepcion',
    title: 'Taxis colectivos del Gran Concepción',
    navTitle: 'Taxis colectivos',
    summary:
      'Qué son los taxis colectivos, cómo se regulan y por qué el visor no los muestra ni entran al pago electrónico.',
    section: 'urbanos',
    updated: '2026-11-25',
    Component: lazy(() => import('./articles/taxis-colectivos-gran-concepcion')),
  },
  {
    slug: 'ferias-libres',
    title: 'Ferias libres y desvíos de las micros',
    summary:
      'Dónde y qué días se ponen las ferias libres del Gran Concepción, qué desvíos y tacos les ve el GPS de las micros y cómo lo muestra el visor.',
    section: 'urbanos',
    updated: '2026-12-15',
    keywords: ['feria', 'feria libre', 'desvío', 'taco', 'odepa', 'domingo', 'sábado', 'puestos', 'eventos', 'aviso oficial', 'corte', 'transporte informa'],
    Component: lazy(() => import('./articles/ferias-libres')),
  },
  {
    slug: 'gtfs-gran-concepcion',
    title: 'GTFS Gran Concepción',
    summary:
      'El GTFS oficial de la DTPR que alimenta los buses del visor: qué cubre, qué no, por qué su calendario está vencido y cómo se mantiene al día.',
    section: 'fuentes',
    updated: '2026-12-20',
    Component: lazy(() => import('./articles/gtfs-gran-concepcion')),
  },
  {
    slug: 'openstreetmap-fuente-visor',
    title: 'OpenStreetMap como fuente del visor',
    navTitle: 'OpenStreetMap',
    summary:
      'Qué datos del visor vienen de OpenStreetMap (Biotrén, terminales, capas, mapa base), cómo se sincronizan y cómo corregirlos.',
    section: 'fuentes',
    updated: '2026-11-25',
    Component: lazy(() => import('./articles/openstreetmap-fuente-visor')),
  },
  {
    slug: 'como-calcula-el-planificador',
    title: 'Cómo calcula el planificador',
    summary:
      'De dónde salen las opciones, los minutos, la caminata y el pasaje del planificador de viajes, qué mira en vivo con «Ahora» y lo que todavía no sabe.',
    section: 'fuentes',
    updated: '2026-12-11',
    keywords: ['planificador', 'cómo llegar', 'viaje', 'combinación', 'transbordo', 'tiempo de viaje', 'gps', 'raptor'],
    Component: lazy(() => import('./articles/como-calcula-el-planificador')),
  },
  {
    slug: 'sistema-grafico',
    title: 'Sistema gráfico del visor',
    summary:
      'El manual de normas gráficas de conce.patagua.dev: la marca «C de recorrido», colores, letra, los pictogramas propios de transporte, cómo se dibujan micros y paraderos, y los archivos para descargar.',
    section: 'marca',
    updated: '2026-12-08',
    Component: lazy(() => import('./articles/sistema-grafico')),
  },
  {
    slug: 'sistema-grafico-interfaz',
    title: 'Sistema gráfico · interfaz',
    navTitle: 'Interfaz',
    summary:
      'Segunda parte del manual: espaciado, radios, superficies, foco, movimiento y temas; los componentes del visor con muestras vivas y la regla de cada uno; la paleta del mapa base y de las capas, y la escala de datos probada con daltonismo.',
    section: 'marca',
    updated: '2026-12-14',
    Component: lazy(() => import('./articles/sistema-grafico-interfaz')),
  },
  {
    slug: 'sistema-grafico-piezas',
    title: 'Sistema gráfico · piezas para compartir',
    navTitle: 'Piezas para compartir',
    summary:
      'Tercera parte del manual: la pieza de una línea, el aviso y las del GPS (desvío y taco) para redes, cómo se arman, qué llevan siempre para no parecer oficiales, sus formatos y su texto alternativo.',
    section: 'marca',
    updated: '2026-12-12',
    Component: lazy(() => import('./articles/sistema-grafico-piezas')),
  },
  {
    slug: 'sistema-grafico-ir',
    title: 'Sistema gráfico · Ir paso a paso',
    navTitle: 'Ir paso a paso',
    summary:
      'Cuarta parte del manual: «Ir», el modo del planificador que guía un viaje con tu ubicación. La isla sobre el mapa, sus etapas, la tira del viaje, cómo habla y cuándo avisa.',
    section: 'marca',
    updated: '2026-12-15',
    keywords: ['ir', 'navegación', 'paso a paso', 'guía', 'bajar', 'isla'],
    Component: lazy(() => import('./articles/sistema-grafico-ir')),
  },
  {
    slug: 'sobre-este-wiki',
    title: 'Sobre este wiki',
    summary:
      'Qué es este wiki, qué no es y cómo contribuir. Incluye el glosario de siglas que se repiten en los artículos.',
    section: 'metodologia',
    updated: '2026-12-11',
    Component: lazy(() => import('./articles/sobre-este-wiki')),
  },
  {
    slug: 'privacidad',
    title: 'Privacidad y medición de visitas',
    navTitle: 'Privacidad',
    summary:
      'Qué cuenta el sitio y para qué, qué queda solo en tu teléfono y a qué servicios de afuera les habla el visor. Sin cuentas, cookies propias ni publicidad.',
    section: 'metodologia',
    updated: '2026-12-11',
    Component: lazy(() => import('./articles/privacidad')),
  },
  {
    slug: 'contacto',
    title: 'Contacto y licencia',
    summary:
      'A quién escribir por un error o una pregunta, qué se corrige dónde (el visor, la DTPR u OpenStreetMap) y bajo qué licencia se pueden reusar el código, los textos y los datos.',
    section: 'metodologia',
    updated: '2026-12-11',
    keywords: ['correo', 'email', 'reportar', 'error', 'mit', 'cc by', 'código abierto', 'reusar'],
    Component: lazy(() => import('./articles/contacto')),
  },
  {
    slug: 'editor-de-avisos',
    title: 'Editor de avisos',
    summary:
      'Arma la pieza de aviso del manual para publicar en redes: título, líneas afectadas, vigencia y fuente, con vista previa en vivo, texto alternativo y descarga en PNG.',
    section: 'marca',
    updated: '2026-12-07',
    Component: lazy(() => import('./articles/editor-de-avisos')),
  },
];

export function findArticle(slug: string): ArticleMeta | null {
  return ARTICLES.find((a) => a.slug === slug) ?? null;
}

/**
 * Categorías del wiki, en el orden de la portada y del índice. El nombre dice
 * de qué trata en palabras de quien viaja (no «régimen estructural»); la
 * descripción va bajo el nombre en la portada.
 */
export const SECTIONS: Array<{ id: ArticleMeta['section']; label: string; description: string }> = [
  {
    id: 'estructural',
    label: 'Reglas, contratos y pago',
    description: 'Quién decide el transporte en el Biobío, bajo qué contratos corren las micros, quién las paga y cómo se paga el pasaje.',
  },
  {
    id: 'urbanos',
    label: 'Micros, tren y colectivos',
    description: 'Cómo se mueve el Gran Concepción por dentro: las micros urbanas, el Biotrén y los taxis colectivos.',
  },
  {
    id: 'interurbanos',
    label: 'Recorridos interurbanos',
    description: 'Los buses entre Concepción y las comunas vecinas: quién los opera, cuánto cuestan y qué muestra el visor.',
  },
  {
    id: 'fuentes',
    label: 'Fuentes de datos',
    description: 'De dónde salen los datos del visor, qué tan al día están y cómo se corrigen.',
  },
  {
    id: 'marca',
    label: 'Sistema gráfico',
    description: 'La marca, la interfaz y las piezas para compartir, con el editor de avisos para redes.',
  },
  {
    id: 'metodologia',
    label: 'Sobre este wiki',
    description: 'Qué es este wiki, cómo se escribe y el glosario de siglas.',
  },
];

export const SECTION_LABELS = Object.fromEntries(SECTIONS.map((s) => [s.id, s.label])) as Record<
  ArticleMeta['section'],
  string
>;

/** Artículos de una categoría, en el orden del registro. */
export function articlesIn(section: ArticleMeta['section']): ArticleMeta[] {
  return ARTICLES.filter((a) => a.section === section);
}

/**
 * Partes del manual de normas gráficas, en el orden del índice: la portada
 * (`sistema-grafico`) y cada `sistema-grafico-<tema>`. Una parte nueva entra
 * sola a la edición impresa y al PDF (src/wiki/manual-print.tsx).
 */
export const MANUAL_PARTS = ARTICLES.filter((a) => a.slug === 'sistema-grafico' || a.slug.startsWith('sistema-grafico-'));
