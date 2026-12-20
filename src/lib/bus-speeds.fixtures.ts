// Respuestas de ejemplo de /api/speed-segments y /api/speeds con la forma que
// entrega worker/velocidad.ts: cinco tramos reales del centro de Concepción
// (paraderos y trazados del GTFS) con velocidades inventadas, una por tramo de
// la leyenda. Las usan las pruebas y el smoke con navegador: ninguno consulta
// el recolector.

export const SPEEDS_FIXTURE_NETWORK = '3e1a4837d13c';

export const SPEED_SEGMENTS_FIXTURE = {
  version: SPEEDS_FIXTURE_NETWORK,
  segments: {
    '45069>37520': 'ruw_Flbz|LtApE',
    '39624>39496': '`fw_Fddz|LrGvS',
    '40999>40998': 'bqw_Fnf{|LrHaExAy@',
    '42319>42320': 'hax_Fxkz|LQm@eH}T',
    '49394>37470': 'pxw_Fva{|L`GcD~DhM',
  },
};

/** Velocidades de la última hora; `generatedAt` 3 min antes de `nowMs`. */
export function speedsFixture(nowMs: number) {
  return {
    network: SPEEDS_FIXTURE_NETWORK,
    generatedAt: new Date(nowMs - 3 * 60_000).toISOString(),
    windowMinutes: 60,
    cycles: 4,
    segments: {
      '45069>37520': [34.2, 5],
      '39624>39496': [24.8, 7],
      '40999>40998': [17.1, 3],
      '42319>42320': [12.4, 9],
      '49394>37470': [6.3, 1],
    },
  };
}

/**
 * Las de speedsFixture más los tramos de unos tacos a la velocidad que les
 * dieron los detectores, con todas las micros que los recorrieron: la última
 * hora calza con anomaliesFixture (los minutos de «Recorrido» con el taco de
 * hoy, smoke D16).
 */
export function speedsWithTacosFixture(nowMs: number, tacos: ReadonlyArray<{ segments: readonly string[]; kmh: number; of: number }>) {
  const base = speedsFixture(nowMs);
  const segments: Record<string, number[]> = { ...base.segments };
  for (const taco of tacos) for (const segment of taco.segments) segments[segment] = [taco.kmh, taco.of];
  return { ...base, segments };
}
