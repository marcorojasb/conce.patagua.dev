// Lupa del plano esquemático (src/brand/network-diagram.ts): lleva un punto
// (lat, lng) a los kilómetros del dibujo, con el centro de Concepción
// agrandado y la escala bajando hacia afuera. Es la misma de
// scripts/diagram-layout/lens.py, que arma el trazado: los parámetros van en
// network-diagram-skeleton.generated.ts y las dos la calculan igual.
//
// La escala a r km del centro es (1 + (s0 − 1)·e^(−(r/r1)²)) / √(1 + (r/r0)²):
// s0 veces en el centro, que baja suave y afuera se aprieta como asinh. Se
// integra la escala, así la lupa nunca aprieta un anillo más que el de afuera
// (no dobla calles sobre sí mismas) y su derivada es acotada.

export interface DiagramLens {
  /** Aumento en el centro. */
  s0: number;
  /** Radio (km) en que el aumento se va. */
  r1: number;
  /** Radio (km) desde donde la escala baja como asinh. */
  r0: number;
  /** Centro de la lupa (lat, lng): la plaza de la Independencia. */
  center: readonly [number, number];
  /**
   * Lupas de más para otros núcleos densos, aplicadas en orden sobre la del
   * centro: `s` veces en su centro, con la escala 1 + (s − 1)·e^(−(ρ/r)²)
   * integrada (empuja hacia afuera, no aprieta), `r` en km del dibujo.
   */
  foci?: ReadonlyArray<{ center: readonly [number, number]; s: number; r: number }>;
}

export type LensPoint = [number, number];

// Proyección plana en km (equirectangular a la latitud del Gran Concepción).
const LAT0 = -36.85;
const KX = 111.32 * Math.cos((LAT0 * Math.PI) / 180);
const KY = 110.57;

/** (lat, lng) en km planos, con el origen en (−36.85, −73). */
export const kmPoint = (lat: number, lng: number): LensPoint => [(lng + 73) * KX, (lat - LAT0) * KY];

const STEP = 0.01;
const SAMPLES = 8001;

/** h(r): distancia del dibujo a r km del centro (integral de la escala, por trapecios). */
function integrate(scale: (r: number) => number): Float64Array {
  const h = new Float64Array(SAMPLES);
  for (let i = 1; i < SAMPLES; i++) h[i] = h[i - 1] + ((scale((i - 1) * STEP) + scale(i * STEP)) / 2) * STEP;
  return h;
}

/** Un punto llevado por una lupa redonda de centro `c` y tabla `h`. */
function radial([x, y]: LensPoint, [cx, cy]: LensPoint, h: Float64Array): LensPoint {
  const [dx, dy] = [x - cx, y - cy];
  const r = Math.hypot(dx, dy);
  if (r < 1e-9) return [cx, cy];
  const f = Math.min(r / STEP, SAMPLES - 1.000001);
  const i = Math.floor(f);
  const hr = h[i] + (h[i + 1] - h[i]) * (f - i);
  return [cx + (dx * hr) / r, cy + (dy * hr) / r];
}

/** La lupa como función: (lat, lng) → km del dibujo. */
export function makeLens(lens: DiagramLens): (lat: number, lng: number) => LensPoint {
  const main = integrate((r) => (1 + (lens.s0 - 1) * Math.exp(-((r / lens.r1) ** 2))) / Math.sqrt(1 + (r / lens.r0) ** 2));
  const center = kmPoint(lens.center[0], lens.center[1]);
  // Cada lupa de más con su centro ya pasado por las anteriores, como en lens.py.
  const foci: Array<{ c: LensPoint; h: Float64Array }> = [];
  const apply = (p: LensPoint) => foci.reduce((q, f) => radial(q, f.c, f.h), radial(p, center, main));
  for (const f of lens.foci ?? []) {
    const c = apply(kmPoint(f.center[0], f.center[1]));
    foci.push({ c, h: integrate((r) => 1 + (f.s - 1) * Math.exp(-((r / f.r) ** 2))) });
  }
  return (lat, lng) => apply(kmPoint(lat, lng));
}
