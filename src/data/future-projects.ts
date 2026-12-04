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
    // fecha estimada de la Circular Aclaratoria N.º 13 (19-mar-2025), no la
    // de una adjudicación publicada.
    backing: 'documento',
    act: {
      label:
        'Ficha de la licitación pública de EFE «Ingeniería de detalle Construcción Servicio Ferroviario Coronel-Lota», en estado «Adjudicado»; EFE no publica el acto ni su fecha (la Circular Aclaratoria N.º 13 la estimaba para abril de 2025)',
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
