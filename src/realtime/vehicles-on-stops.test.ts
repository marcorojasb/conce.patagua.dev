import { describe, expect, it } from 'vitest';
import { AHEAD } from '@/realtime/gps-ahead';
import { vehiclesOnStops } from '@/realtime/vehicles-on-stops';
import type { LatLngTuple, RouteDirection, Stop } from '@/types/transport';
import type { MapVehicle } from '@/types/ui-contracts';

// Un sentido recto hacia el norte de 900 m con un paradero cada 300 m.
const M_PER_DEG_LAT = 111_320;
const LAT0 = -36.83;
const LNG0 = -73.05;
const north = (m: number): LatLngTuple => [LAT0 + m / M_PER_DEG_LAT, LNG0];
const east = (m: number) => m / (M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180));
const stop = (id: string, m: number): Stop => ({ id, name: id, lat: north(m)[0], lng: LNG0 }) as Stop;

const STOPS = [stop('a', 0), stop('b', 300), stop('c', 600), stop('d', 900)];
const DIRECTION = {
  directionId: 0,
  headsign: 'Norte',
  path: Array.from({ length: 10 }, (_, i) => north(i * 100)),
  stops: STOPS,
} as RouteDirection;

let n = 0;
const vehicle = (m: number, fields: Partial<MapVehicle> = {}): MapVehicle =>
  ({
    id: `v${n++}`,
    kind: 'gps',
    routeId: 'r',
    directionId: 0,
    lat: north(m)[0],
    lng: LNG0,
    bearing: 0,
    color: '#000',
    code: 'X',
    stale: false,
    ...fields,
  }) as MapVehicle;

describe('las micros del mapa sobre la lista de paraderos', () => {
  it('cada una entre los paraderos donde va y qué parte del tramo lleva, de atrás hacia adelante', () => {
    const placed = vehiclesOnStops(DIRECTION, STOPS, [vehicle(750, { id: 'tres' }), vehicle(150, { id: 'uno' }), vehicle(450, { id: 'dos' })]);
    expect(placed.map((p) => p.id)).toEqual(['uno', 'dos', 'tres']);
    expect(placed.map((p) => p.stopIndex)).toEqual([0, 1, 2]);
    for (const p of placed) expect(p.fraction).toBeCloseTo(0.5, 2);
  });

  it('en la cabecera va en el primer paradero; en el terminal, en el último', () => {
    const [atEnd] = vehiclesOnStops(DIRECTION, STOPS, [vehicle(900)]);
    expect(atEnd).toMatchObject({ stopIndex: 3, fraction: 0 });
    const [atHead] = vehiclesOnStops(DIRECTION, STOPS, [vehicle(0)]);
    expect(atHead).toMatchObject({ stopIndex: 0, fraction: 0 });
  });

  it('como la dibuja el mapa: con GPS, con GPS viejo o estimada', () => {
    const placed = vehiclesOnStops(DIRECTION, STOPS, [
      vehicle(100),
      vehicle(200, { stale: true }),
      vehicle(400, { kind: 'estimate', bearing: null }),
    ]);
    expect(placed.map((p) => p.symbol)).toEqual(['gps', 'gpsStale', 'estimate']);
  });

  it('una lejos del trazado, con el rumbo contrario o del otro sentido no se ubica', () => {
    const offRoute = { ...vehicle(450), lng: LNG0 + east(AHEAD.maxOffsetM + 40) };
    const nearRoute = { ...vehicle(450), lng: LNG0 + east(AHEAD.maxOffsetM - 20) };
    expect(vehiclesOnStops(DIRECTION, STOPS, [offRoute])).toEqual([]);
    expect(vehiclesOnStops(DIRECTION, STOPS, [nearRoute])).toHaveLength(1);
    expect(vehiclesOnStops(DIRECTION, STOPS, [vehicle(450, { bearing: 180 })])).toEqual([]);
    expect(vehiclesOnStops(DIRECTION, STOPS, [vehicle(450, { directionId: 1 })])).toEqual([]);
  });

  it('si la lista trae un paradero que el trazado no ubicó, el tramo se reparte entre sus filas', () => {
    // La lista tiene «x» entre «a» y «b»; el sentido (y su trazado) no.
    const list = [STOPS[0], stop('x', 150), ...STOPS.slice(1)];
    const [early] = vehiclesOnStops(DIRECTION, list, [vehicle(75)]);
    expect(early.stopIndex).toBe(0);
    expect(early.fraction).toBeCloseTo(0.5, 2);
    const [late] = vehiclesOnStops(DIRECTION, list, [vehicle(225)]);
    expect(late.stopIndex).toBe(1);
    expect(late.fraction).toBeCloseTo(0.5, 2);
    const [after] = vehiclesOnStops(DIRECTION, list, [vehicle(450)]);
    expect(after).toMatchObject({ stopIndex: 2 });
  });
});
