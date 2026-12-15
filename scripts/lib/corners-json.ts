// La lista abierta de esquinas de calles del Gran Concepción que el visor
// publica en cada despliegue, `conce.patagua.dev/data/street-corners.json` (la
// escribe scripts/build-corners-json.ts en dist/data/ dentro de `npm run
// build`, nunca en el repo): las de src/data/street-corners.generated.ts
// (OpenStreetMap, `npm run sync:corners`), cada una con sus dos calles, su
// punto y su comuna. La baja el recolector (conce-velocidad) para ubicar por
// las calles que nombran los avisos oficiales de cortes que no traen mapa
// («Abdón Cifuentes, entre Jerónimo de Quiroga y Sady Zañartu»), y sirve a
// cualquiera. Puro: las esquinas entran como argumentos.

import { decodeCorners } from '../../src/lib/street-corners-codec.ts';

/** Cambia si cambia la forma del archivo. */
export const CORNERS_JSON_VERSION = 1;
/** Dónde queda en el sitio. */
export const CORNERS_JSON_PATH = '/data/street-corners.json';

/** Una esquina: [calle a, calle b, lat, lng, comuna], con los índices de `streets` y `communes` (−1 sin comuna). */
export type CornerJson = [number, number, number, number, number];

export interface CornersJson {
  version: typeof CORNERS_JSON_VERSION;
  /** Cómo se lee, para quien lo abra sin conocer el visor. */
  about: string;
  source: {
    name: string;
    license: string;
    /** Cuándo el visor leyó las calles de OpenStreetMap. */
    fetchedAt: string;
  };
  communes: readonly string[];
  streets: readonly string[];
  corners: CornerJson[];
}

/** Los grados con cuatro decimales (~11 m): la precisión con que el visor guarda las esquinas. */
const round4 = (value: number) => Math.round(value * 10_000) / 10_000;

/** El archivo entero: la fuente, cómo se lee y cada esquina con sus dos calles, su punto y su comuna. */
export function cornersJson(data: {
  streets: readonly string[];
  points: readonly number[];
  communes: readonly string[];
  communeOf: string;
  fetchedAt: string;
}): CornersJson {
  return {
    version: CORNERS_JSON_VERSION,
    about:
      'Esquinas de calles con nombre del Gran Concepción: donde se tocan dos calles de nombre distinto. corners: ' +
      '[calle a, calle b, lat, lng, comuna], con la posición de las calles en streets (a antes que b en el alfabeto) ' +
      'y de la comuna en communes (−1 si ninguna); lat y lng con cuatro decimales (~11 m). Una avenida con bandejón ' +
      'cruza la misma calle una vez: los cruces a 120 m o menos son una sola esquina. «Avenida» va como «Av.».',
    source: {
      name: 'OpenStreetMap',
      license: '© OpenStreetMap contributors (ODbL)',
      fetchedAt: data.fetchedAt,
    },
    communes: data.communes,
    streets: data.streets,
    corners: decodeCorners(data.points, data.communeOf).map((c) => [c.a, c.b, round4(c.lat), round4(c.lng), c.commune]),
  };
}
