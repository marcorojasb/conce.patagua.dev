// Tiempos de viaje de ejemplo para pruebas y smokes (/api/travel-times): todos
// los sentidos de micro del visor con tramos de 50 a 90 s, un día lento 25 %
// más largo y una espera de 3 a 8 min según la línea (determinista, para que
// el orden por tiempo total no cambie entre corridas). Los de verdad los mide
// el GPS del recolector. `generatedAt` va una hora antes del reloj de la prueba.

import { GTFS_BUS_ROUTES } from '../data/gtfs-bus-routes.generated.ts';

const BANDS = [
  [0, 6],
  [6, 7],
  [7, 9],
  [9, 12],
  [12, 14],
  [14, 17],
  [17, 20],
  [20, 22],
  [22, 24],
] as const;

/** Un número fijo por texto, para repartir esperas y tramos sin azar. */
function spread(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
}

let directions: Record<string, unknown> | null = null;

function fixtureDirections(): Record<string, unknown> {
  if (directions) return directions;
  directions = {};
  for (const route of GTFS_BUS_ROUTES) {
    for (const d of route.directions ?? []) {
      const stops = d.stopIds.map((id) => id.replace(/^gtfs-stop-/, ''));
      if (stops.length < 2) continue;
      const key = `${route.ref}#${d.directionId}`;
      const seed = spread(key);
      const legs = stops.slice(1).map((_, i) => 50 + ((seed + i * 7) % 5) * 10);
      const wait = 180 + (seed % 6) * 60;
      directions[key] = {
        s: stops,
        t: BANDS.map(() => legs),
        src: BANDS.map(() => '1'.repeat(legs.length)),
        r: BANDS.map(() => 125),
        w: BANDS.map(() => wait),
        h: BANDS.map(() => Math.round(wait * 1.6)),
      };
    }
  }
  return directions;
}

export function travelTimesFixture(nowMs: number, dayType: 0 | 1 | 2) {
  return {
    network: 'fixture',
    generatedAt: new Date(nowMs - 3_600_000).toISOString(),
    dayType,
    days: 21,
    serviceDays: 12,
    bands: BANDS,
    directions: fixtureDirections(),
  };
}

/** Lo que responde el recolector antes de medir nada. */
export function emptyTravelTimes(dayType: 0 | 1 | 2) {
  return { network: 'fixture', generatedAt: null, dayType, days: 21, serviceDays: 0, bands: BANDS, directions: {} };
}
