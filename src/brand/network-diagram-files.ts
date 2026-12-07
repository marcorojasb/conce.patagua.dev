// Los afiches del plano esquemático publicados en public/plano/ (npm run
// diagram:build): la red entera y uno por medio de transporte. Aparte del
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

/** Los planos de un solo medio, en el orden en que se muestran. */
export const MODE_VIEWS = ['biotren', 'urbanos', 'interurbanos'] as const satisfies readonly DiagramView[];

/** Los archivos publicados de un afiche, rutas en public/. */
export function diagramFiles(view: DiagramView) {
  const base = `/plano/${DIAGRAM_VIEWS[view].file}`;
  return { svg: `${base}.svg`, png: `${base}.png`, pdf: `${base}.pdf` } as const;
}
