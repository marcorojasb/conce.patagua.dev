import { describe, expect, it, vi } from 'vitest';
import * as data from '@/data/routes';
import { distanceMeters } from '@/lib/geo';
import { journeyGeometry, pointAlong } from '@/lib/journey-geometry';
import { planJourneys } from '@/lib/journeys';
import { parseTravelTimes } from '@/realtime/travel-times';
import { travelTimesFixture } from '@/realtime/travel-times.fixtures';
import type { LatLngTuple } from '@/types/transport';

const NOW = new Date('2026-12-09T13:00:00Z');
const near = (a: LatLngTuple, b: LatLngTuple) => distanceMeters([a[0], a[1]], [b[0], b[1]]) < 1;

async function journeysBetween(origin: LatLngTuple, destination: LatLngTuple) {
  await vi.waitFor(() => expect(data.microRoutesReady).toBe(true), { timeout: 10_000 });
  return planJourneys({ origin, destination, routes: data.ROUTES, travel: parseTravelTimes(travelTimesFixture(NOW.getTime(), 0)), now: NOW }).journeys;
}

describe('journeyGeometry', () => {
  // Talcahuano a la UdeC: directas.
  const origin: LatLngTuple = [-36.724, -73.117];
  const destination: LatLngTuple = [-36.8297, -73.0367];

  it('cada micro por su trazado, de la subida a la bajada', async () => {
    for (const journey of await journeysBetween(origin, destination)) {
      const geometry = journeyGeometry(journey, origin, destination);
      expect(geometry.rides).toHaveLength(journey.legs.length);
      geometry.rides.forEach((ride, i) => {
        const { trip } = journey.legs[i];
        expect(near(ride.path[0], [trip.board.lat, trip.board.lng])).toBe(true);
        expect(near(ride.path.at(-1)!, [trip.alight.lat, trip.alight.lng])).toBe(true);
        // Por las calles de la micro, no una recta: el trazado va cerca de los km que contó el motor.
        let meters = 0;
        for (let k = 1; k < ride.path.length; k++) meters += distanceMeters([ride.path[k - 1][0], ride.path[k - 1][1]], [ride.path[k][0], ride.path[k][1]]);
        expect(Math.abs(meters / 1000 - trip.km)).toBeLessThan(Math.max(0.5, trip.km * 0.1));
      });
    }
  });

  it('el código de la línea a mitad del trecho y los paraderos por los que pasa, sobre el trazado y en orden', async () => {
    for (const journey of await journeysBetween(origin, destination)) {
      const geometry = journeyGeometry(journey, origin, destination);
      geometry.rides.forEach((ride, i) => {
        const { trip } = journey.legs[i];
        expect(ride.code).toMatch(/^[0-9A-Z]+$/);
        expect(Math.abs(ride.meters / 1000 - trip.km)).toBeLessThan(Math.max(0.5, trip.km * 0.1));
        // La mitad queda sobre el trazado, tan lejos de la subida como de la bajada.
        const along = (to: LatLngTuple) => {
          let best = Infinity;
          let at = 0;
          let walked = 0;
          for (let k = 1; k < ride.path.length; k++) {
            walked += distanceMeters([ride.path[k - 1][0], ride.path[k - 1][1]], [ride.path[k][0], ride.path[k][1]]);
            const d = distanceMeters([ride.path[k][0], ride.path[k][1]], [to[0], to[1]]);
            if (d < best) {
              best = d;
              at = walked;
            }
          }
          return at;
        };
        // La mitad cae dentro de un tramo: el vértice más cercano queda a menos de un tramo largo.
        expect(Math.abs(along(ride.middle) - ride.meters / 2)).toBeLessThan(600);
        // Las paradas entre la subida y la bajada (sin ellas), salvo alguna lejos del trazado.
        expect(ride.passing.length).toBeLessThanOrEqual(Math.max(0, trip.stopsBetween - 1));
        expect(ride.passing.length).toBeGreaterThanOrEqual(Math.floor((trip.stopsBetween - 1) * 0.9));
        // En el orden del viaje: cada una más adelante que la anterior.
        const order = ride.passing.map(along);
        for (let k = 1; k < order.length; k++) expect(order[k]).toBeGreaterThanOrEqual(order[k - 1] - 1);
      });
    }
  });

  it('a pie desde A, en cada cambio y hasta B, y los paraderos en orden', async () => {
    // Chiguayante al Trébol: Biotrén y una micro, cambiando a pie.
    const [from, to]: LatLngTuple[] = [
      [-36.925, -73.028],
      [-36.7939, -73.0667],
    ];
    const journeys = await journeysBetween(from, to);
    const changing = journeys.find((journey) => journey.legs.length > 1 && journey.transfers.some((m) => m >= 15));
    expect(changing).toBeDefined();
    const geometry = journeyGeometry(changing!, from, to);
    expect(geometry.walks[0]).toMatchObject({ kind: 'access', from });
    expect(geometry.walks.at(-1)).toMatchObject({ kind: 'egress', to });
    expect(geometry.walks.filter((walk) => walk.kind === 'transfer').length).toBe(changing!.transfers.filter((m) => m >= 15).length);
    expect(geometry.stops[0].kind).toBe('board');
    expect(geometry.stops.at(-1)!.kind).toBe('alight');
    expect(geometry.stops.slice(1, -1).every((stop) => stop.kind === 'transfer')).toBe(true);
    expect(geometry.bounds).toContainEqual(from);
    expect(geometry.bounds).toContainEqual(to);
  });

  it('sin trecho a pie junto al paradero', async () => {
    const [journey] = await journeysBetween(origin, destination);
    const atStop = { ...journey, legs: journey.legs.map((leg, i) => (i === 0 ? { ...leg, trip: { ...leg.trip, boardMeters: 5 } } : leg)) };
    expect(journeyGeometry(atStop, origin, destination).walks.some((walk) => walk.kind === 'access')).toBe(false);
  });
});

describe('pointAlong', () => {
  const path: LatLngTuple[] = [
    [-36.8, -73.05],
    [-36.8, -73.04],
    [-36.79, -73.04],
  ];

  it('las puntas y la mitad por el largo del trazado', () => {
    expect(pointAlong(path, 0)).toEqual(path[0]);
    expect(pointAlong(path, 1)).toEqual(path[2]);
    // El primer tramo (~890 m) es más corto que el segundo (~1.110 m): la mitad cae en el segundo.
    const [lat, lng] = pointAlong(path, 0.5);
    expect(lng).toBeCloseTo(-73.04, 6);
    expect(lat).toBeGreaterThan(-36.8);
    expect(lat).toBeLessThan(-36.79);
  });

  it('un trazado de un solo punto', () => {
    expect(pointAlong([path[0]], 0.5)).toEqual(path[0]);
  });
});
