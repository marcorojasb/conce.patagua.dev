// Lo que se dibuja en el mapa de una opción del planificador: cada micro o
// tren en su color solo entre la subida y la bajada (por su trazado), los
// trechos a pie (de A a la subida, en cada cambio y de la bajada a B) y los
// paraderos donde se sube, se cambia y se baja. Los trechos a pie van de
// punta a punta: sus metros por calles los cuenta el motor en el navegador y
// A y B no salen a ningún servicio para trazarlos, salvo que se pida en el
// pase (routing.walkPaths, con estos mismos trechos y en su orden).

import { legsOf, pathBetween } from '@/lib/planner';
import type { Journey } from '@/lib/journeys';
import type { LatLngTuple, Route } from '@/types/transport';

/** Menos que esto es el mismo punto: no hay trecho a pie (como AT_STOP_M del motor). */
const SAME_SPOT_M = 15;

export interface RideLine {
  leg: number;
  route: Route;
  path: LatLngTuple[];
}

export interface WalkLine {
  /** 'access': de A a la subida; 'transfer': en un cambio; 'egress': de la bajada a B. */
  kind: 'access' | 'transfer' | 'egress';
  from: LatLngTuple;
  to: LatLngTuple;
  /** Metros a pie que contó el motor. */
  meters: number;
}

export interface StopMark {
  /** 'board': la primera subida; 'transfer': donde se baja para cambiar o se sube después; 'alight': la última bajada. */
  kind: 'board' | 'transfer' | 'alight';
  at: LatLngTuple;
  name: string;
  /** La micro de ese paradero: su color marca el punto. */
  route: Route;
}

export interface JourneyGeometry {
  rides: RideLine[];
  walks: WalkLine[];
  stops: StopMark[];
  /** Todos los puntos, para encuadrar el viaje. */
  bounds: LatLngTuple[];
}

/** El dibujo de una opción de A a B. */
export function journeyGeometry(journey: Journey, origin: LatLngTuple, destination: LatLngTuple): JourneyGeometry {
  const rides: RideLine[] = [];
  const walks: WalkLine[] = [];
  const stops: StopMark[] = [];
  const last = journey.legs.length - 1;
  journey.legs.forEach(({ trip }, i) => {
    const board: LatLngTuple = [trip.board.lat, trip.board.lng];
    const alight: LatLngTuple = [trip.alight.lat, trip.alight.lng];
    const leg = legsOf(trip.route).find((candidate) => candidate.key === trip.directionKey);
    rides.push({ leg: i, route: trip.route, path: leg ? pathBetween(leg.path, trip.board, trip.alight) : [board, alight] });
    if (i === 0) {
      if (trip.boardMeters >= SAME_SPOT_M) walks.push({ kind: 'access', from: origin, to: board, meters: trip.boardMeters });
      stops.push({ kind: 'board', at: board, name: trip.board.name, route: trip.route });
    } else {
      const before = journey.legs[i - 1].trip;
      const meters = journey.transfers[i - 1] ?? 0;
      if (meters >= SAME_SPOT_M) walks.push({ kind: 'transfer', from: [before.alight.lat, before.alight.lng], to: board, meters });
      // En el mismo paradero, un solo punto.
      if (before.alight.id !== trip.board.id) stops.push({ kind: 'transfer', at: board, name: trip.board.name, route: trip.route });
    }
    stops.push({ kind: i === last ? 'alight' : 'transfer', at: alight, name: trip.alight.name, route: trip.route });
    if (i === last && trip.alightMeters >= SAME_SPOT_M) walks.push({ kind: 'egress', from: alight, to: destination, meters: trip.alightMeters });
  });
  const bounds = [origin, destination, ...rides.flatMap((ride) => ride.path)];
  return { rides, walks, stops, bounds };
}
