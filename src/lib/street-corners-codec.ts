// Formato de src/data/street-corners.generated.ts (lo escribe
// scripts/extract-street-corners.ts y lo lee src/lib/street-corners.ts).
//
// - CORNER_STREETS: los nombres de las calles en orden alfabético; su
//   posición es su índice.
// - CORNER_POINTS: cuatro números por esquina, ordenadas por la calle a: el
//   índice de a menos el de la esquina anterior, el de b menos el de a, y la
//   posición en diezmilésimas de grado (~11 m) desde CORNER_LAT0 y
//   CORNER_LNG0, menos la de la esquina anterior.
// - CORNER_COMMUNES: las comunas, de más a menos habitantes.
// - CORNER_COMMUNE_OF: una letra de CORNER_ALPHABET por esquina, en el mismo
//   orden, con el índice de su comuna; la última letra es «sin comuna».

export const CORNER_LAT0 = -37.2;
export const CORNER_LNG0 = -73.25;
export const CORNER_SCALE = 10_000;
export const CORNER_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

export interface StreetCorner {
  /** Índices en CORNER_STREETS (a va antes que b en el alfabeto). */
  a: number;
  b: number;
  lat: number;
  lng: number;
  /** Índice en CORNER_COMMUNES; −1 sin comuna. */
  commune: number;
}

const NO_COMMUNE = CORNER_ALPHABET.length - 1;
const COMMUNE_CODE = new Map([...CORNER_ALPHABET].map((ch, i) => [ch, i]));

export function decodeCorners(points: readonly number[], communeOf = ''): StreetCorner[] {
  const corners: StreetCorner[] = [];
  let a = 0;
  let y = 0;
  let x = 0;
  for (let i = 0; i + 3 < points.length; i += 4) {
    a += points[i];
    y += points[i + 2];
    x += points[i + 3];
    const code = COMMUNE_CODE.get(communeOf[i / 4]) ?? NO_COMMUNE;
    corners.push({
      a,
      b: a + points[i + 1],
      lat: CORNER_LAT0 + y / CORNER_SCALE,
      lng: CORNER_LNG0 + x / CORNER_SCALE,
      commune: code === NO_COMMUNE ? -1 : code,
    });
  }
  return corners;
}
