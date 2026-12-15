// Tramos futuros: proyectos de transporte del Gran Concepción que todavía no
// existen pero ya tienen respaldo oficial verificable, leído en la fuente
// primaria (el organismo, Mercado Público, el SEIA, el Diario Oficial):
// - `acto`: un acto con número o publicación oficial (licitación publicada en
//   el Diario Oficial, adjudicación, contrato, decreto, RS, RCA);
// - `documento`: una publicación oficial del organismo sin número de acto a la
//   vista (por ejemplo, una ficha de licitación de EFE en estado «Adjudicado»).
//
// No entran: ideas, anuncios sin acto, promesas de campaña ni proyectos cuyo
// único respaldo es la prensa. X y las redes sociales no son fuente. La prensa
// sirve para fechas y plazos que dice un vocero con nombre, citada como tal.
//
// La geometría vive en future-projects-geometry.ts (chunk aparte) y cita de
// dónde sale el dibujo; aquí van los textos de la ficha, las fuentes y el
// encuadre (`bounds`) para centrar sin descargarla. Al agregar un proyecto:
// `id` estable (va en la URL), su geometría con procedencia y, si hay
// artículo, `wikiSlug`. future-projects.test.ts revisa lo demás.

import type { FutureProjectGeometry } from '@/data/future-projects-geometry';
import type { LatLngTuple } from '@/types/transport';

export type FutureProjectMode = 'tren' | 'corredor' | 'vialidad' | 'bus';
export type FutureProjectStage = 'estudio' | 'diseño' | 'licitación' | 'adjudicado' | 'contrato' | 'obras';
/** De dónde sale el dibujo: trazado publicado por el organismo, la faja en OSM o un dibujo aproximado. */
export type FutureProjectPrecision = 'oficial' | 'osm' | 'aproximado';
/** Qué respalda que el proyecto esté en la capa (ver la cabecera). */
export type FutureProjectBacking = 'acto' | 'documento';

export interface FutureProjectSource {
  label: string;
  href: string;
  /** AAAA-MM o AAAA-MM-DD: publicación o, si la fuente no la dice, la consulta (con `accessed`). */
  date: string;
  /** La fuente no tiene fecha: `date` es el día en que se consultó, y la ficha lo dice. */
  accessed?: true;
  /** Nombre corto para su chip en «Fuentes» de la ficha («Sabes.cl · 14 oct 2026»); sin esto va solo en «Sobre estos datos». */
  chip?: string;
}

/** Una etapa del proyecto en la ficha: hecha, en curso o por venir, con su plazo en dos o tres palabras. */
export interface FutureProjectStep {
  label: string;
  detail: string;
  state: 'done' | 'now' | 'next';
}

/** Un hito anunciado con fecha y su fuente («27 ene 2027 · Cierre de ofertas · Diario Oficial»). */
export interface FutureProjectMilestone {
  /** AAAA-MM-DD, AAAA-MM o AAAA, para ordenar. */
  when: string;
  /** Cómo se dice la fecha si no es la de `when` («fines de 2031»). */
  whenLabel?: string;
  title: string;
  chips?: string[];
  /** Quién lo dice: una fuente por dato del hito. */
  sources: FutureProjectSource[];
}

/** Una parada de la tira de la ficha: una estación que ya existe (con la línea que llega hoy) o una nueva. */
export interface FutureProjectStop {
  name: string;
  /** Línea del visor que ya llega ahí: la parada existe y lleva su insignia con «hoy». */
  route?: string;
  /** Chip corto junto al nombre: «nueva», la comuna. */
  tag?: string;
}

export interface FutureProject {
  /** Kebab, estable: va en la URL (`?proyecto=`) y en `<MapLink project>`. */
  id: string;
  title: string;
  mode: FutureProjectMode;
  stage: FutureProjectStage;
  /** Frase corta del estado ("Ingeniería de detalle y EIA en curso"). */
  statusLabel: string;
  agency: string;
  backing: FutureProjectBacking;
  /** El acto o documento oficial que lo hace entrar a la capa, con un nombre corto (va en su chip). Sin respaldo oficial no entra. */
  act: FutureProjectSource;
  /** Qué es ese acto o documento, para «Sobre estos datos». */
  backingAbout: string;
  /** Las etapas, de la primera al servicio: la ficha las dibuja en una fila. */
  stages: FutureProjectStep[];
  /** Cifras del proyecto con su rótulo corto («~9 km» · «largo»). */
  figures: { value: string; label: string }[];
  /** Inversión anunciada, en una cifra corta con su rótulo y su fuente. */
  investment: { amount: string; label: string; source: FutureProjectSource } | null;
  /** Lo demás que se sabe, en chips cortos («por la vía del ramal de carga»). */
  chips: string[];
  /** Hitos anunciados con fecha, para la línea de tiempo de la ficha. */
  milestones: FutureProjectMilestone[];
  /** La tira de la ficha: estaciones anunciadas (aunque no tengan ubicación publicada) o las puntas del tramo. */
  line: { label: string; stops: FutureProjectStop[] };
  wikiSlug: string | null;
  precision: FutureProjectPrecision;
  /** De dónde sale el dibujo, para «Sobre estos datos» y el pie de la figura del wiki. */
  precisionAbout: string;
  /** Encuadre [suroeste, noreste] que contiene toda la geometría. */
  bounds: [LatLngTuple, LatLngTuple];
  sources: FutureProjectSource[];
  /** AAAA-MM-DD en que se verificó contra las fuentes. */
  checkedAt: string;
}

export const FUTURE_MODE_LABEL: Record<FutureProjectMode, string> = {
  tren: 'tren',
  corredor: 'corredor de buses',
  vialidad: 'vialidad',
  bus: 'bus',
};

export const FUTURE_BACKING_LABEL: Record<FutureProjectBacking, string> = {
  acto: 'Acto oficial',
  documento: 'Documento oficial (sin número de acto)',
};

export const FUTURE_PRECISION_LABEL: Record<FutureProjectPrecision, string> = {
  oficial: 'Trazado oficial',
  osm: 'Trazado de referencia',
  aproximado: 'Trazado aproximado',
};

const EFE_OTROS_DESARROLLOS = 'https://www.efe.cl/proyectos/otros-desarrollos/';
const R160_AVISO =
  'https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/30/44612/04/2909031.pdf';
const R160_MERCADO_PUBLICO =
  'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=5048-74-O126';
const R160_CANAL_9 =
  'https://www.canal9.cl/episodios/2026/12/01/bio-bio-publican-bases-de-licitacion-para-disenar-corredor-del-transporte-publico-en-la-ruta-160';
const R160_MOP_2031 =
  'https://www.mop.gob.cl/biministro-louis-de-grange-entrega-certezas-sobre-corredores-de-transporte-publico-del-gran-concepcion-el-compromiso-del-gobierno-es-cumplir-con-los-plazos-y-los-estandares-de-la-obra/';
const R160_BIOBIO_ATRASO =
  'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/21/de-grange-corredores-del-gran-concepcion-se-atrasaran-solo-de-2-a-11-meses-al-pasar-a-obra-publica.shtml';

export const FUTURE_PROJECTS: FutureProject[] = [
  {
    id: 'biotren-extension-coronel-lota',
    title: 'Biotrén a Lota (extensión de la L2 desde Coronel)',
    mode: 'tren',
    stage: 'diseño',
    statusLabel: 'Ingeniería de detalle y estudio de impacto ambiental en curso',
    agency: 'EFE (EFE Sur)',
    // La ficha dice «Adjudicado» sin fecha ni acto; «abril de 2025» era la
    // fecha estimada de la Circular Aclaratoria N° 13 (19-mar-2025), no la
    // de una adjudicación publicada.
    backing: 'documento',
    act: {
      label: 'EFE · ficha de licitación',
      date: '2026-12-03',
      href: 'https://www.efe.cl/licitacion/ingenieria-de-detalle-coronel-lota/',
      accessed: true,
    },
    backingAbout:
      'La ficha de EFE de la licitación «Ingeniería de detalle Construcción Servicio Ferroviario Coronel-Lota» dice «Adjudicado», pero EFE no publica el acto ni su fecha. La Circular Aclaratoria N° 13 la estimaba para abril de 2025.',
    // Sabag da 2028 como fin de la ingeniería y del EIA y posible inicio de
    // obras, sujeto al EIA y a recursos en la Ley de Presupuestos; Sabes.cl
    // aclara que no es una fecha confirmada. Sin año de servicio.
    stages: [
      { label: 'Licitación', detail: 'adjudicada', state: 'done' },
      { label: 'Ingeniería y EIA', detail: 'hasta 2028', state: 'now' },
      { label: 'Obras', detail: 'sin financiamiento', state: 'next' },
      { label: 'Servicio', detail: 'sin año', state: 'next' },
    ],
    figures: [
      { value: '~9 km', label: 'largo' },
      { value: '5', label: 'estaciones nuevas' },
    ],
    investment: {
      amount: 'US$ 155 M',
      label: 'inversión anunciada',
      source: { label: 'EFE · Otros desarrollos', href: EFE_OTROS_DESARROLLOS, date: '2026-12-03', accessed: true, chip: 'EFE · otros desarrollos' },
    },
    chips: ['por la vía del ramal de carga'],
    milestones: [],
    line: {
      label: 'Estaciones',
      stops: [
        { name: 'Coronel', route: 'L2' },
        { name: 'Coronel Sur', tag: 'nueva' },
        { name: 'Playa Blanca', tag: 'nueva' },
        { name: 'Cousiño', tag: 'nueva' },
        { name: 'Chiflón', tag: 'nueva' },
        { name: 'Lota', tag: 'nueva' },
      ],
    },
    wikiSlug: 'biotren-extensiones-proyectos',
    precision: 'osm',
    precisionAbout:
      'sigue la vía del ramal Concepción–Curanilahue en OpenStreetMap, de la estación Coronel a la antigua estación Lota; EFE no ha publicado el trazado ni la ubicación de las estaciones nuevas.',
    bounds: [
      [-37.096, -73.16],
      [-37.024, -73.14],
    ],
    sources: [
      {
        label: 'EFE · licitación de la ingeniería de detalle Coronel-Lota',
        href: 'https://www.efe.cl/licitacion/ingenieria-de-detalle-coronel-lota/',
        date: '2024-09',
      },
      { label: 'EFE · Bases administrativas especiales', href: 'https://efe.cl/wp-content/uploads/2024/12/BAE-44.pdf', date: '2024-08' },
      { label: 'EFE · Otros desarrollos', href: EFE_OTROS_DESARROLLOS, date: '2026-12-03', accessed: true },
      {
        label: 'BioBioChile · EFE presenta el avance: 9 km, 5 estaciones, diseño listo en 2028',
        href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2025/06/12/efe-anuncia-avances-en-proyecto-de-extension-del-biotren-que-conectara-lota-con-coronel-y-concepcion.shtml',
        date: '2025-06-12',
      },
      {
        label: 'Municipalidad de Coronel · 2.º taller de participación ciudadana temprana',
        href: 'https://www.coronel.cl/noticias/realizan-segundo-taller-ciudadano-por-extension-del-biotren-coronel-lota/',
        date: '2026-03-20',
      },
      {
        label: 'Sabes.cl · estado de las extensiones a Lota y Penco',
        href: 'https://sabes.cl/2026/10/14/en-que-estan-los-proyectos-de-extension-del-biotren-a-lota-y-penco',
        date: '2026-10-14',
        chip: 'Sabes.cl · 14 oct 2026',
      },
    ],
    checkedAt: '2026-12-03',
  },
  {
    id: 'corredor-ruta-160',
    title: 'Corredor de buses Ruta 160 (San Pedro de la Paz–Coronel)',
    mode: 'corredor',
    // Se licita el estudio de ingeniería de detalle, no la obra.
    stage: 'diseño',
    statusLabel: 'Ingeniería de detalle en licitación; obras sin licitar',
    agency: 'MOP · Dirección de Vialidad',
    backing: 'acto',
    act: {
      label: 'Diario Oficial · aviso de licitación',
      date: '2026-11-30',
      href: R160_AVISO,
    },
    backingAbout:
      'Aviso de licitación pública de la Dirección de Vialidad «Estudio de ingeniería de detalle Ampliación Ruta 160, sector: San Pedro de la Paz - Coronel, Región del Biobío», Mercado Público 5048-74-O126, en el Diario Oficial N° 44.612 (CVE 2909031).',
    // El MOP mantuvo la apertura de los corredores a fines de 2031 (6 ago
    // 2026); De Grange estimó después ~2 meses de atraso en la Ruta 160 por el
    // paso a obra pública (BioBioChile, 21 ago 2026).
    stages: [
      { label: 'RS', detail: 'oct 2026', state: 'done' },
      { label: 'Ingeniería', detail: 'en licitación', state: 'now' },
      { label: 'Obras', detail: 'sin licitar', state: 'next' },
      { label: 'Servicio', detail: 'fines de 2031', state: 'next' },
    ],
    figures: [
      { value: '14,2 km', label: 'largo en 2024' },
      { value: '29', label: 'paradas en 2024' },
      { value: '600 días', label: 'de estudio' },
    ],
    investment: {
      amount: 'UF 4.414.000',
      label: 'concesión 2024, sin IVA',
      source: {
        label: 'MOP Concesiones · bases de la concesión R160, parte 1 (presupuesto oficial, art. 1.3.2)',
        href: 'https://concesiones.mop.gob.cl/uploads/sites/4/2025/03/Bases-de-Licitacion-Parte-1-TPR160.pdf',
        date: '2024-09-12',
        chip: 'MOP Concesiones · bases 2024',
      },
    },
    chips: ['calzada central para buses', 'obra pública y estudio sin monto publicado'],
    milestones: [
      {
        when: '2027-01-27',
        title: 'Cierre de ofertas',
        chips: ['apertura técnica'],
        sources: [{ label: 'Diario Oficial', href: R160_AVISO, date: '2026-11-30' }],
      },
      {
        when: '2027-02-10',
        title: 'Apertura económica',
        chips: ['presupuesto del estudio'],
        sources: [{ label: 'Diario Oficial', href: R160_AVISO, date: '2026-11-30' }],
      },
      {
        when: '2027-03',
        title: 'Parte el estudio',
        chips: ['seremi MOP'],
        sources: [{ label: 'Canal 9', href: R160_CANAL_9, date: '2026-12-01' }],
      },
      {
        when: '2027-08-11',
        title: 'Adjudicación estimada',
        sources: [{ label: 'Mercado Público', href: R160_MERCADO_PUBLICO, date: '2026-11-30' }],
      },
      {
        when: '2031-12',
        whenLabel: 'fines de 2031',
        title: 'Apertura de los corredores',
        chips: ['+2 meses, según De Grange'],
        sources: [
          { label: 'MOP', href: R160_MOP_2031, date: '2026-08-06' },
          { label: 'BioBioChile', href: R160_BIOBIO_ATRASO, date: '2026-08-21' },
        ],
      },
    ],
    line: {
      label: 'Tramo',
      stops: [
        { name: 'Daniel Belmar', tag: 'San Pedro de la Paz' },
        { name: 'Acceso a Escuadrón', tag: 'Coronel' },
      ],
    },
    wikiSlug: 'corredores-transporte-publico-mop-biobio',
    precision: 'osm',
    precisionAbout:
      'sigue el eje de la Ruta 160 en OpenStreetMap entre Daniel Belmar (Dm 1.200) y el acceso al Parque Industrial Escuadrón I (Dm 15.400), extremos de las bases de la concesión de 2024; Vialidad no ha publicado el trazado del estudio.',
    bounds: [
      [-36.968, -73.162],
      [-36.839, -73.127],
    ],
    sources: [
      {
        label: 'Diario Oficial · aviso de licitación del estudio de ingeniería de detalle (CVE 2909031)',
        href: R160_AVISO,
        date: '2026-11-30',
      },
      {
        label: 'Mercado Público · ficha 5048-74-O126 (calendario y adjudicación estimada)',
        href: R160_MERCADO_PUBLICO,
        date: '2026-11-30',
      },
      {
        label: 'Canal 9 · seremi MOP José Piña: es el diseño del corredor; consultoría desde marzo de 2027',
        href: R160_CANAL_9,
        date: '2026-12-01',
      },
      {
        label: 'MOP · el corredor de buses de la Ruta 160 tiene RS',
        href: 'https://www.mop.gob.cl/plan-chile-despega-mop-proyecta-inversion-adicional-en-region-del-biobio-por-37-000-millones-para-crear-2-300-nuevos-empleos/',
        date: '2026-10-06',
      },
      {
        label: 'Diario Concepción · la RS cubre el estudio de ingeniería de detalle',
        href: 'https://www.diarioconcepcion.cl/ciudad/2026/10/06/corredor-ruta-160-rs.html',
        date: '2026-10-06',
      },
      {
        label: 'BioBioChile · De Grange: 2 meses de atraso en la Ruta 160',
        href: R160_BIOBIO_ATRASO,
        date: '2026-08-21',
      },
      {
        label: 'MOP · De Grange: ingeniería en 2027-2028 y apertura a fines de 2031',
        href: R160_MOP_2031,
        date: '2026-08-06',
      },
      {
        label: 'MOP Concesiones · ficha Electrocorredores de Concepción R160 (14,2 km, 29 paradas)',
        href: 'https://concesiones.mop.gob.cl/uploads/sites/4/2025/12/8.-Concesion-Electrocorredores-de-Concepcion-R160-Dic-25.pdf',
        date: '2025-12',
      },
      {
        label: 'MOP Concesiones · bases de la concesión R160, parte 2 (extremos y Dm, art. 2.2.2.2)',
        href: 'https://concesiones.mop.gob.cl/uploads/sites/4/2025/03/Bases-de-Licitacion-Parte-2-TPR160.pdf',
        date: '2024-09-12',
      },
    ],
    checkedAt: '2026-12-04',
  },
];

export const FUTURE_PROJECT_BY_ID = new Map(FUTURE_PROJECTS.map((p) => [p.id, p] as const));

export type FutureProjectGeometryById = Record<string, FutureProjectGeometry>;

// Un solo pedido del chunk de geometría para el mapa y las figuras del wiki;
// si falla, el siguiente intento vuelve a pedirlo.
let geometryLoaded: FutureProjectGeometryById | null = null;
let geometryPending: Promise<FutureProjectGeometryById> | null = null;

export function loadedFutureProjectGeometry(): FutureProjectGeometryById | null {
  return geometryLoaded;
}

export function loadFutureProjectGeometry(): Promise<FutureProjectGeometryById> {
  if (geometryLoaded) return Promise.resolve(geometryLoaded);
  geometryPending ??= import('@/data/future-projects-geometry').then(
    (mod) => {
      geometryLoaded = mod.FUTURE_PROJECT_GEOMETRY;
      return geometryLoaded;
    },
    (err: unknown) => {
      geometryPending = null;
      throw err;
    },
  );
  return geometryPending;
}
