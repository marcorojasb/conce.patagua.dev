import { describe, expect, it } from 'vitest';
import { RIDE, ridePosition, rideTrack, type RideFix } from './ride-progress';
import type { LatLngTuple } from '@/types/transport';

// Un recorrido recto hacia el este por la latitud de Concepción, con un
// paradero cada 200 m: el i está a i × 200 m del inicio.
const LAT = -36.8;
const LNG = -73.05;
const M_PER_DEG_LNG = 111_320 * Math.cos((LAT * Math.PI) / 180);
const east = (m: number) => LNG + m / M_PER_DEG_LNG;
const north = (m: number) => LAT + m / 111_320;
const PATH: LatLngTuple[] = [
  [LAT, east(0)],
  [LAT, east(2_000)],
];
const STOPS = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, lat: LAT, lng: east(i * 200) }));
const at = (m: number, extra: Partial<RideFix> = {}): RideFix => ({ lat: LAT, lng: east(m), accuracy: 15, heading: null, ...extra });

describe('dónde vas respecto de la bajada', () => {
  const line = rideTrack(PATH, STOPS, 'p1', 'p7')!;

  it('ubica la subida y la bajada en orden, o no sirve', () => {
    expect(line).toMatchObject({ board: 1, alight: 7 });
    expect(rideTrack(PATH, STOPS, 'p7', 'p1')).toBeNull();
    expect(rideTrack(PATH, STOPS, 'p1', 'otro')).toBeNull();
  });

  it('cuenta las paradas que quedan, con la bajada, sin la de donde estás', () => {
    expect(ridePosition([line], at(400), null)).toMatchObject({ kind: 'on', stopsLeft: 5, near: false, arrived: false });
    expect(ridePosition([line], at(500), null)).toMatchObject({ kind: 'on', stopsLeft: 5 });
    const position = ridePosition([line], at(500), null);
    expect(position.kind === 'on' && Math.round(position.metersLeft)).toBe(900);
  });

  it('avisa con la bajada como próxima parada o a 300 m, y llegaste a 40 m', () => {
    expect(ridePosition([line], at(1_300), null)).toMatchObject({ stopsLeft: 1, near: true });
    // Dos paradas, pero a 250 m: también.
    expect(ridePosition([line], at(1_150), null)).toMatchObject({ stopsLeft: 2, near: true });
    expect(ridePosition([line], at(1_090), null)).toMatchObject({ stopsLeft: 2, near: false });
    expect(ridePosition([line], at(1_400 - RIDE.arrivedM + 1), null)).toMatchObject({ arrived: true, stopsLeft: 0 });
    expect(ridePosition([line], at(1_450), null)).toMatchObject({ arrived: true });
  });

  it('sin precisión o lejos del recorrido no cuenta nada', () => {
    expect(ridePosition([line], at(600, { accuracy: 150 }), null)).toEqual({ kind: 'imprecise' });
    expect(ridePosition([line], { ...at(600), lat: north(RIDE.maxOffsetM + 20) }, null)).toEqual({ kind: 'off' });
    expect(ridePosition([line], { ...at(600), lat: north(RIDE.maxOffsetM - 20) }, null)).toMatchObject({ kind: 'on' });
    // Muy antes de la subida (más de 1 km) o pasada la bajada, no es tu viaje.
    const long = rideTrack([[LAT, east(-2_000)], [LAT, east(2_000)]], STOPS, 'p1', 'p3')!;
    expect(ridePosition([long], at(-1_000), null)).toEqual({ kind: 'off' });
    expect(ridePosition([long], at(1_200), null)).toEqual({ kind: 'off' });
  });

  it('vale la línea más cercana de las que hacen el mismo tramo', () => {
    // Otra línea con los mismos paraderos de subida y bajada, por una calle 120 m al norte entre ellos.
    const other = rideTrack(
      [
        [LAT, east(0)],
        [LAT, east(300)],
        [north(120), east(400)],
        [north(120), east(1_200)],
        [LAT, east(1_300)],
        [LAT, east(2_000)],
      ],
      STOPS.filter((_, i) => i <= 1 || i >= 7),
      'p1',
      'p7',
    )!;
    const position = ridePosition([line, other], { ...at(800), lat: north(110) }, null);
    expect(position).toMatchObject({ kind: 'on', line: 1, stopsLeft: 1 });
  });

  it('en un recorrido que vuelve por la misma calle, sigue la pasada en que ibas', () => {
    // Ida hacia el este 1 km y vuelta 30 m al norte: los paraderos de la vuelta quedan junto a los de la ida.
    const loop = rideTrack(
      [
        [LAT, east(0)],
        [LAT, east(1_000)],
        [north(30), east(1_000)],
        [north(30), east(0)],
      ],
      [
        { id: 'ida0', lat: LAT, lng: east(0) },
        { id: 'ida1', lat: LAT, lng: east(400) },
        { id: 'ida2', lat: LAT, lng: east(800) },
        { id: 'vuelta0', lat: north(30), lng: east(600) },
        { id: 'vuelta1', lat: north(30), lng: east(200) },
      ],
      'ida1',
      'vuelta1',
    )!;
    // A medio camino entre las dos calles: de ida si venías de ida, de vuelta si venías de vuelta.
    const middle = { ...at(500), lat: north(15) };
    expect(ridePosition([loop], middle, { line: 0, along: 400 })).toMatchObject({ stopsLeft: 3 });
    expect(ridePosition([loop], middle, { line: 0, along: 1_400 })).toMatchObject({ stopsLeft: 1 });
    // Con el rumbo de la vuelta (oeste), sin saber dónde ibas.
    expect(ridePosition([loop], { ...middle, heading: 270 }, null)).toMatchObject({ stopsLeft: 1 });
  });
});
