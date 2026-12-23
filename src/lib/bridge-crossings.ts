// Qué recorridos cruzan cada puente del Biobío (src/data/biobio-bridges.ts),
// con sus trazados del GTFS: los builds de los planos de la red lo anotan en
// sus datos generados y la clave de los puentes lo dice. Así el número no se
// escribe a mano ni queda distinto en un plano y en el otro.

export type BridgeLatLng = readonly [number, number];
/** De orilla a orilla, por el tablero. */
export type BridgeAxis = readonly [BridgeLatLng, BridgeLatLng];

export interface BridgeRouteInput {
  code: string;
  network?: string;
  directions: ReadonlyArray<{ path: ReadonlyArray<BridgeLatLng> }>;
}

/**
 * Un trazado cruza el puente si atraviesa tres cortes de través al 30, 50 y
 * 70 % del eje, de `CUT_HALF_M` metros a cada lado: va a lo largo del tablero,
 * no lo cruza por debajo ni corre por la orilla.
 */
const CUTS = [0.3, 0.5, 0.7];
const CUT_HALF_M = 40;
const M_PER_DEG = 111_320;

type XY = readonly [number, number];

function toXY(p: BridgeLatLng, origin: BridgeLatLng): XY {
  return [(p[1] - origin[1]) * M_PER_DEG * Math.cos((origin[0] * Math.PI) / 180), (p[0] - origin[0]) * M_PER_DEG];
}

function segmentsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const r = [b[0] - a[0], b[1] - a[1]];
  const s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return false;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/** Si un trazado va por el puente. */
export function pathCrossesBridge(path: ReadonlyArray<BridgeLatLng>, axis: BridgeAxis): boolean {
  const origin = axis[0];
  const a = toXY(axis[0], origin);
  const b = toXY(axis[1], origin);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const n = [-u[1], u[0]];
  const pts = path.map((p) => toXY(p, origin));
  return CUTS.every((t) => {
    const m = [a[0] + u[0] * len * t, a[1] + u[1] * len * t];
    const c: XY = [m[0] - n[0] * CUT_HALF_M, m[1] - n[1] * CUT_HALF_M];
    const d: XY = [m[0] + n[0] * CUT_HALF_M, m[1] + n[1] * CUT_HALF_M];
    return pts.some((p, i) => i > 0 && segmentsCross(pts[i - 1], p, c, d));
  });
}

const isInterurban = (r: BridgeRouteInput) => r.network?.startsWith('Interurbano') === true;

/**
 * Códigos de los recorridos que cruzan el puente en algún sentido: primero
 * los interurbanos y después las micros urbanas, cada grupo en orden.
 */
export function bridgeRouteCodes(routes: ReadonlyArray<BridgeRouteInput>, axis: BridgeAxis): string[] {
  const crossing = routes.filter((r) => r.directions.some((d) => pathCrossesBridge(d.path, axis)));
  const sorted = (list: BridgeRouteInput[]) => list.map((r) => r.code).sort((x, y) => x.localeCompare(y, 'es', { numeric: true }));
  return [...sorted(crossing.filter(isInterurban)), ...sorted(crossing.filter((r) => !isInterurban(r)))];
}

/** Hasta cuántos códigos se nombran; con más, la cuenta. */
export const BRIDGE_LIST_MAX = 4;

/** Lo que dice la clave de un puente: sus códigos, cuántos son o, sin ninguno, `otherwise`. */
export function bridgeCrossingText(codes: readonly string[], otherwise: string): string {
  if (codes.length === 0) return otherwise;
  if (codes.length > BRIDGE_LIST_MAX) return `${codes.length} recorridos`;
  if (codes.length === 1) return codes[0];
  return `${codes.slice(0, -1).join(', ')} y ${codes[codes.length - 1]}`;
}
