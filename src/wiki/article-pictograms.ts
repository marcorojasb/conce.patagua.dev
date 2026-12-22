// Pictograma del medio o del tema de un artículo, para sus enlaces en la
// portada, las categorías y «Véase también». Solo los artículos que tratan de
// un medio de transporte o de un concepto con pictograma propio; los demás
// (instituciones, normas, el propio wiki) van sin ícono.

import type { PictogramId } from '@/brand/pictograms';

export const ARTICLE_PICTOGRAM: Partial<Record<string, PictogramId>> = {
  'micros-urbanas-gran-concepcion': 'micro',
  'micros-alto-estandar': 'micro',
  'recorrido-80tc-las-galaxias': 'micro',
  'viaducto-chacabuco': 'micro',
  'corredores-transporte-publico-mop-biobio': 'micro',
  'plano-red-gran-concepcion': 'paradero',
  'recorridos-interurbanos': 'interurbano',
  'ruta-201-santa-juana': 'interurbano',
  'servicios-rurales-subsidiados': 'interurbano',
  'concepcion-florida': 'interurbano',
  'concepcion-tome': 'interurbano',
  'concepcion-yumbel': 'interurbano',
  'concepcion-coronel-lota': 'interurbano',
  biotren: 'biotren',
  'biotren-extensiones-proyectos': 'biotren',
  'taxis-colectivos-gran-concepcion': 'colectivo',
  buspay: 'tarjeta',
  'gtfs-gran-concepcion': 'horario',
};
