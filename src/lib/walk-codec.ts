// Formato de src/data/walk-links.generated.ts (lo escribe
// scripts/extract-walk-links.ts y lo lee src/lib/street-walk.ts).
//
// - WALK_STOP_IDS: ids de paraderos y estaciones; su posición es su índice.
// - WALK_FACTORS: por paradero, WALK_SECTORS × WALK_RINGS_M.length letras de
//   WALK_FACTOR_ALPHABET. La letra k vale WALK_FACTOR_MIN + k × WALK_FACTOR_STEP
//   (cuánto más que la línea recta se camina); la última letra es «sin dato».
//   El orden es distancia por distancia y, dentro, sector por sector desde el
//   norte en el sentido del reloj.
// - WALK_LINKS: por paradero, separados por coma, sus vecinos de índice mayor:
//   2 letras de WALK_LINK_ALPHABET con el índice (base 64) y 1 con los metros a
//   pie dividido por WALK_LINK_STEP_M.

export const WALK_SECTORS = 16;
/**
 * Hasta dónde llega cada anillo de distancia, en metros en línea recta. El
 * último es hasta dónde busca paraderos a pie el planificador (WALK_REACH_M de
 * src/lib/journeys.ts): más allá no hay medición.
 */
export const WALK_RINGS_M = [250, 500, 900, 1400, 2000] as const;
export const WALK_FACTOR_MIN = 0.8;
export const WALK_FACTOR_STEP = 0.05;
/** 63 valores (0,8 a 3,9) más «sin dato». */
export const WALK_FACTOR_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
export const WALK_FACTOR_MAX = WALK_FACTOR_MIN + (WALK_FACTOR_ALPHABET.length - 2) * WALK_FACTOR_STEP;
export const WALK_LINK_ALPHABET = WALK_FACTOR_ALPHABET;
export const WALK_LINK_STEP_M = 10;
/** Un cambio a pie entre paraderos se guarda hasta esto (una letra de metros ÷ WALK_LINK_STEP_M llega a 630). */
export const WALK_LINK_MAX_M = 600;

const SLOTS = WALK_SECTORS * WALK_RINGS_M.length;
const NO_DATA = WALK_FACTOR_ALPHABET.length - 1;
const CODE = new Map([...WALK_FACTOR_ALPHABET].map((ch, i) => [ch, i]));

export interface WalkTables {
  index: ReadonlyMap<string, number>;
  /** Factor por paradero y casilla; NaN sin dato. */
  factors: Float32Array;
  /** Vecinos a pie de cada paradero (índice → metros), en los dos sentidos. */
  links: ReadonlyArray<ReadonlyMap<number, number>>;
  /** Paraderos sobre la red peatonal (los demás no tienen factor ni vecinos). */
  onNetwork: Uint8Array;
}

export function decodeWalkTables(ids: readonly string[], factorText: string, linkText: string): WalkTables {
  const index = new Map(ids.map((id, i) => [id, i]));
  const factors = new Float32Array(ids.length * SLOTS);
  const onNetwork = new Uint8Array(ids.length);
  for (let i = 0; i < ids.length; i++) {
    for (let k = 0; k < SLOTS; k++) {
      const code = CODE.get(factorText[i * SLOTS + k]) ?? NO_DATA;
      const value = code === NO_DATA ? Number.NaN : WALK_FACTOR_MIN + code * WALK_FACTOR_STEP;
      factors[i * SLOTS + k] = value;
      if (code !== NO_DATA) onNetwork[i] = 1;
    }
  }
  const links: Array<Map<number, number>> = ids.map(() => new Map());
  linkText.split(',').forEach((row, i) => {
    if (i >= ids.length) return;
    for (let p = 0; p + 2 < row.length; p += 3) {
      const j = (CODE.get(row[p]) ?? 0) * 64 + (CODE.get(row[p + 1]) ?? 0);
      const meters = (CODE.get(row[p + 2]) ?? 0) * WALK_LINK_STEP_M;
      if (j >= ids.length) continue;
      links[i].set(j, meters);
      links[j].set(i, meters);
      onNetwork[i] = 1;
      onNetwork[j] = 1;
    }
  });
  return { index, factors, links, onNetwork };
}

/**
 * El factor de rodeo del paradero `i` hacia un punto a `straight` metros, con
 * el rumbo `bearing` (radianes desde el norte, en el sentido del reloj):
 * interpolado entre los dos sectores más cercanos. Una casilla sin dato toma
 * `fallback`. NaN si el paradero no tiene ningún dato.
 */
export function walkFactor(tables: WalkTables, i: number, bearing: number, straight: number, fallback: number): number {
  if (!tables.onNetwork[i]) return Number.NaN;
  let ring = WALK_RINGS_M.findIndex((limit) => straight <= limit);
  if (ring < 0) ring = WALK_RINGS_M.length - 1;
  const turn = ((bearing % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const pos = (turn / (2 * Math.PI)) * WALK_SECTORS - 0.5;
  const k0 = Math.floor(pos);
  const t = pos - k0;
  const at = (k: number) => {
    const value = tables.factors[i * SLOTS + ring * WALK_SECTORS + (((k % WALK_SECTORS) + WALK_SECTORS) % WALK_SECTORS)];
    return Number.isNaN(value) ? fallback : value;
  };
  return (1 - t) * at(k0) + t * at(k0 + 1);
}
