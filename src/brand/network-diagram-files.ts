// Los afiches del plano esquemático publicados en public/plano/ (npm run
// diagram:build): la red entera y uno por medio de transporte, cada uno en
// papel y en oscuro. Aparte del
// dibujo (network-diagram.ts) para que un artículo del wiki los enlace sin
// cargar el trazado ni los datos.

/** Qué muestra un afiche: la red entera o un solo medio, con el mismo trazado. */
export type DiagramView = 'red' | 'biotren' | 'urbanos' | 'interurbanos';

export const DIAGRAM_VIEWS: Record<DiagramView, { file: string; title: string; label: string }> = {
  red: { file: 'red-gran-concepcion', title: 'Red de transporte público\ndel Gran Concepción', label: 'La red completa' },
  biotren: { file: 'biotren', title: 'Biotrén\ndel Gran Concepción', label: 'Biotrén' },
  urbanos: { file: 'micros-urbanas', title: 'Micros urbanas\ndel Gran Concepción', label: 'Micros urbanas' },
  interurbanos: { file: 'interurbanos', title: 'Interurbanos\ndel Gran Concepción', label: 'Interurbanos' },
};

/**
 * Todos los afiches publicados: las vistas del plano de la red y el de los
 * buses rurales, que cubre la provincia y tiene su propio trazado
 * (rural-diagram.ts).
 */
export type PosterId = DiagramView | 'rurales';

export const POSTERS: Record<PosterId, { file: string; title: string; label: string }> = {
  ...DIAGRAM_VIEWS,
  rurales: { file: 'buses-rurales', title: 'Buses rurales subsidiados\nde la provincia de Concepción', label: 'Buses rurales' },
};

/** Los planos de un solo medio, en el orden en que se muestran. */
export const MODE_POSTERS = ['biotren', 'urbanos', 'interurbanos', 'rurales'] as const satisfies readonly PosterId[];

/** Tema de un afiche publicado: en papel o sobre tinta (el oscuro lleva «-oscuro» en el nombre). */
export type PosterTheme = 'light' | 'dark';

export const POSTER_THEMES = ['light', 'dark'] as const satisfies readonly PosterTheme[];

/** Los archivos publicados de un afiche, rutas en public/. */
export function diagramFiles(id: PosterId, theme: PosterTheme = 'light') {
  const base = `/plano/${POSTERS[id].file}${theme === 'dark' ? '-oscuro' : ''}`;
  return { svg: `${base}.svg`, png: `${base}.png`, pdf: `${base}.pdf` } as const;
}
