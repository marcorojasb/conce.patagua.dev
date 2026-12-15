// El viaje que sigue «Ir» (src/lib/trip-guide.ts), armado con una opción del
// planificador: cada tramo con el trazado de su línea y de las que hacen el
// mismo tramo (da igual en cuál se sube), sus paraderos y lo que dice el
// pase (paradas, km, horario o cada cuánto pasa), y lo que se camina antes de
// cada tramo y al final. Vive solo en memoria, como el viaje que lo guía.

import { walkMinutesOf, type Journey } from '@/lib/journeys';
import { legsOf } from '@/lib/planner';
import { directionCode, routeMode } from '@/lib/route-labels';
import { guideStages, type GuideLeg, type GuideTrip } from '@/lib/trip-guide';
import type { LatLng } from '@/types/ui-contracts';

/** ¿El sentido pasa por la subida y, después, por la bajada? */
function servesInOrder(stops: readonly { id: string }[], boardId: string, alightId: string): boolean {
  const board = stops.findIndex((stop) => stop.id === boardId);
  return board >= 0 && stops.findIndex((stop, i) => i > board && stop.id === alightId) >= 0;
}

/** Una espera que no se sabe pesa esto en la tira de avance: se ve la etapa, sin decir cuánto dura. */
const UNKNOWN_WAIT_SHARE_MIN = 1;

export function guideTripOf(journey: Journey, a: LatLng, b: LatLng): GuideTrip {
  const legs: GuideLeg[] = journey.legs.map(({ trip, also, time }) => {
    const own = legsOf(trip.route).filter((leg) => leg.key === trip.directionKey);
    const others = also.flatMap((route) => legsOf(route).filter((leg) => servesInOrder(leg.stops, trip.board.id, trip.alight.id)));
    return {
      lines: [...own, ...others].map(({ path, stops }) => ({ path, stops })),
      code: directionCode(trip.route, trip.directionId),
      color: trip.route.color,
      mode: routeMode(trip.route),
      destination: trip.destination,
      routeIds: [trip.route.id, ...also.map((route) => route.id)],
      others: also.map((route) => ({ code: route.code, color: route.color })),
      board: { id: trip.board.id, name: trip.board.name, lat: trip.board.lat, lng: trip.board.lng },
      alight: { id: trip.alight.id, name: trip.alight.name, lat: trip.alight.lat, lng: trip.alight.lng },
      stops: trip.stopsBetween,
      km: trip.km,
      departure: time.source === 'horario' ? time.departure : null,
      headwayMin: time.headwayS != null ? time.headwayS / 60 : null,
    };
  });
  const walks = [journey.legs[0].trip.boardMeters, ...journey.transfers, journey.legs[journey.legs.length - 1].trip.alightMeters];
  const base = { legs, walks };
  // Con minutos medidos, cada etapa de la tira es tan larga como sus minutos (como la barra de la opción).
  const minutes = journey.time
    ? guideStages(base).map((stage) => {
        if (stage.kind === 'walk') return Math.max(1, walkMinutesOf(stage.meters));
        const { time } = journey.legs[stage.leg];
        if (stage.kind === 'wait') return time.waitS != null ? Math.max(0.5, time.waitS / 60) : UNKNOWN_WAIT_SHARE_MIN;
        return Math.max(1, time.rideS / 60);
      })
    : null;
  return { key: journey.key, a: { lat: a.lat, lng: a.lng }, b: { lat: b.lat, lng: b.lng }, legs, walks, minutes, journey };
}
