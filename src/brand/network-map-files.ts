// Archivos publicados del plano de la red sobre la ciudad (npm run map:build),
// en papel y en oscuro («-oscuro» en el nombre, como el esquemático): aparte
// del dibujo (network-map.ts) para que el wiki los enlace sin cargarlo.

import type { PosterTheme } from './network-diagram-files.ts';

export function networkMapFiles(theme: PosterTheme = 'light') {
  const base = `/plano/red-gran-concepcion-ciudad${theme === 'dark' ? '-oscuro' : ''}`;
  return { svg: `${base}.svg`, png: `${base}.png`, pdf: `${base}.pdf` } as const;
}

/** El afiche en papel. */
export const NETWORK_MAP_FILES = networkMapFiles('light');
