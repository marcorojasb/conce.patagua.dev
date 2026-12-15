import { describe, expect, it, vi } from 'vitest';
import * as data from '@/data/routes';
import { guideTripOf } from '@/lib/guide-trip';
import { planJourneys } from '@/lib/journeys';
import { rideTrack } from '@/lib/ride-progress';
import { guideStages } from '@/lib/trip-guide';
import { parseTravelTimes } from '@/realtime/travel-times';
import { travelTimesFixture } from '@/realtime/travel-times.fixtures';
import type { LatLngTuple } from '@/types/transport';

const NOW = new Date('2026-12-09T13:00:00Z');

async function journeysBetween(origin: LatLngTuple, destination: LatLngTuple) {
  await vi.waitFor(() => expect(data.microRoutesReady).toBe(true), { timeout: 10_000 });
  return planJourneys({ origin, destination, routes: data.ROUTES, travel: parseTravelTimes(travelTimesFixture(NOW.getTime(), 0)), now: NOW }).journeys;
}

describe('guideTripOf', () => {
  // Talcahuano a la UdeC: directas y con cambio.
  const origin: LatLngTuple = [-36.724, -73.117];
  const destination: LatLngTuple = [-36.8297, -73.0367];
  const a = { lat: origin[0], lng: origin[1] };
  const b = { lat: destination[0], lng: destination[1] };

  it('cada tramo con sus paraderos, sus líneas juntas y un trazado que va de la subida a la bajada', async () => {
    const journeys = await journeysBetween(origin, destination);
    expect(journeys.length).toBeGreaterThan(0);
    for (const journey of journeys) {
      const trip = guideTripOf(journey, a, b);
      expect(trip.key).toBe(journey.key);
      expect(trip.legs).toHaveLength(journey.legs.length);
      expect(trip.walks).toHaveLength(journey.legs.length + 1);
      trip.legs.forEach((leg, i) => {
        const { trip: planned, also } = journey.legs[i];
        expect(leg.board.id).toBe(planned.board.id);
        expect(leg.alight.id).toBe(planned.alight.id);
        expect(leg.routeIds).toEqual([planned.route.id, ...also.map((route) => route.id)]);
        // Cada línea del tramo sirve para contar las paradas: pasa por la subida y después por la bajada.
        expect(leg.lines.length).toBeGreaterThan(0);
        for (const line of leg.lines) expect(rideTrack(line.path, line.stops, leg.board.id, leg.alight.id)).not.toBeNull();
      });
      // La tira de avance tiene un peso por etapa.
      if (trip.minutes) expect(trip.minutes).toHaveLength(guideStages(trip).length);
    }
  });
});
