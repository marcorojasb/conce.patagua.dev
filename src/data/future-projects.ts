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
  /** El acto o documento oficial que lo hace entrar a la capa. Sin respaldo oficial no entra. */
  act: FutureProjectSource;
  /** Próximo hito con fecha y quién la dice. */
  next: string | null;
  /** Plazo anunciado, con quién lo anuncia. */
  years: string | null;
  /** Inversión anunciada, con su fuente. */
  investment: { amount: string; source: FutureProjectSource } | null;
  /** ≤ 200 caracteres, sin adjetivos. */
  summary: string;
  /** Nombres anunciados, aunque no tengan ubicación publicada. */
  stations: string[];
  wikiSlug: string | null;
  precision: FutureProjectPrecision;
  /** De dónde sale el dibujo, en una frase. */
  precisionNote: string;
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
      label:
        'Ficha de la licitación pública de EFE «Ingeniería de detalle Construcción Servicio Ferroviario Coronel-Lota», en estado «Adjudicado»; EFE no publica el acto ni su fecha (la Circular Aclaratoria N° 13 la estimaba para abril de 2025)',
      date: '2026-12-03',
      href: 'https://www.efe.cl/licitacion/ingenieria-de-detalle-coronel-lota/',
      accessed: true,
    },
    next: 'Fin de la ingeniería y del EIA en 2028, según Jorge Sabag, presidente del directorio de EFE Sur (Sabes.cl, 14-oct-2026); obras sin financiamiento comprometido.',
    // Sabag da 2028 como posible inicio de obras, sujeto al EIA y a recursos
    // en el presupuesto; Sabes.cl aclara que no es una fecha confirmada.
    years:
      'Ingeniería y EIA hasta 2028; según Jorge Sabag (EFE Sur, oct-2026), las obras podrían partir al terminar si se aprueba el EIA y hay recursos en la Ley de Presupuestos. Fecha no confirmada; sin año de servicio.',
    investment: {
      amount: 'US$ 155 millones',
      source: { label: 'EFE · Otros desarrollos', href: EFE_OTROS_DESARROLLOS, date: '2026-12-03', accessed: true },
    },
    summary:
      'Prolongación de la Línea 2 del Biotrén desde Coronel hasta Lota, unos 9 km por la vía del ramal de carga existente, con 5 estaciones. Hoy está en ingeniería de detalle y EIA.',
    stations: ['Coronel Sur', 'Playa Blanca', 'Cousiño', 'Chiflón', 'Lota'],
    wikiSlug: 'biotren-extensiones-proyectos',
    precision: 'osm',
    precisionNote:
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
    statusLabel: 'Ingeniería de detalle en licitación (ofertas hasta el 27-ene-2027); obras sin licitar',
    agency: 'MOP · Dirección de Vialidad',
    backing: 'acto',
    act: {
      label:
        'Aviso de licitación pública de la Dirección de Vialidad «Estudio de ingeniería de detalle Ampliación Ruta 160, sector: San Pedro de la Paz - Coronel, Región del Biobío» (Mercado Público 5048-74-O126), Diario Oficial N° 44.612, CVE 2909031',
      date: '2026-11-30',
      href: 'https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/30/44612/04/2909031.pdf',
    },
    next: 'Cierre de ofertas y apertura técnica el 27-ene-2027; apertura económica, con el presupuesto oficial del estudio, el 10-feb-2027 (aviso del Diario Oficial). Mercado Público estima adjudicar el 11-ago-2027; el seremi MOP José Piña espera que la consultoría parta en marzo de 2027 (Canal 9, 1-dic-2026).',
    years:
      'Estudio de 600 días (aviso del Diario Oficial); obras sin licitar. El MOP mantuvo la apertura de los corredores a fines de 2031 (comunicado del 6-ago-2026); el biministro de Obras Públicas y de Transportes, Louis de Grange, estimó después unos 2 meses de atraso en la Ruta 160 por el paso a obra pública (BioBioChile, 21-ago-2026).',
    investment: {
      amount:
        'UF 4.414.000 sin IVA: presupuesto oficial de la concesión licitada en 2024 (obras, expropiaciones e ingeniería); la obra pública y el estudio no tienen monto publicado',
      source: {
        label: 'MOP Concesiones · bases de la concesión R160, parte 1 (presupuesto oficial, art. 1.3.2)',
        href: 'https://concesiones.mop.gob.cl/uploads/sites/4/2025/03/Bases-de-Licitacion-Parte-1-TPR160.pdf',
        date: '2024-09-12',
      },
    },
    summary:
      'Calzada central para buses en la Ruta 160, de Daniel Belmar (San Pedro de la Paz) al acceso a Escuadrón (Coronel): 14,2 km en el proyecto de 2024. Se licita su ingeniería de detalle.',
    stations: [],
    wikiSlug: 'corredores-transporte-publico-mop-biobio',
    precision: 'osm',
    precisionNote:
      'sigue el eje de la Ruta 160 en OpenStreetMap entre Daniel Belmar (Dm 1.200) y el acceso al Parque Industrial Escuadrón I (Dm 15.400), extremos de las bases de la concesión de 2024; Vialidad no ha publicado el trazado del estudio.',
    bounds: [
      [-36.968, -73.162],
      [-36.839, -73.127],
    ],
    sources: [
      {
        label: 'Diario Oficial · aviso de licitación del estudio de ingeniería de detalle (CVE 2909031)',
        href: 'https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/30/44612/04/2909031.pdf',
        date: '2026-11-30',
      },
      {
        label: 'Mercado Público · ficha 5048-74-O126 (calendario y adjudicación estimada)',
        href: 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=5048-74-O126',
        date: '2026-11-30',
      },
      {
        label: 'Canal 9 · seremi MOP José Piña: es el diseño del corredor; consultoría desde marzo de 2027',
        href: 'https://www.canal9.cl/episodios/2026/12/01/bio-bio-publican-bases-de-licitacion-para-disenar-corredor-del-transporte-publico-en-la-ruta-160',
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
        label: 'BioBioChile · De Grange: atraso de 2 meses en la Ruta 160 y 11 en la Ruta 150',
        href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/21/de-grange-corredores-del-gran-concepcion-se-atrasaran-solo-de-2-a-11-meses-al-pasar-a-obra-publica.shtml',
        date: '2026-08-21',
      },
      {
        label: 'MOP · De Grange: ingeniería en 2027-2028 y apertura a fines de 2031',
        href: 'https://www.mop.gob.cl/biministro-louis-de-grange-entrega-certezas-sobre-corredores-de-transporte-publico-del-gran-concepcion-el-compromiso-del-gobierno-es-cumplir-con-los-plazos-y-los-estandares-de-la-obra/',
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
