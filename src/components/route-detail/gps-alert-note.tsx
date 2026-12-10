// Nota arriba de la ficha de una línea: los sentidos en que la app no tiene
// ninguna micro con GPS ahora (src/realtime/gps-alerts.ts). Solo mientras la
// línea opera según su horario: fuera de él no se espera ninguna y la nota
// no dice nada. Un renglón, como manda la anatomía de una ficha; de dónde
// sale va en «Sobre estos datos» (GpsAlertAbout).

import { Notice } from '@/components/ui/notice';
import { useClock } from '@/hooks/use-clock';
import { isRouteOperatingAt } from '@/lib/operating-hours';
import { directionName } from '@/lib/route-labels';
import { directionsWithoutGps, useGpsAlerts } from '@/realtime/gps-alerts';
import { visorServiceName } from '@/realtime/source-names';
import type { Route } from '@/types/transport';

const CLOCK_MS = 60_000;

/**
 * Los sentidos de la línea en que la app no tiene ninguna micro con GPS
 * ahora, si la línea opera a esta hora. Una línea que la fuente no sigue
 * (Biotrén, 302 y 304) no pide la lista.
 */
export function useRouteWithoutGps(route: Route): (0 | 1)[] {
  const tracked = route.directions?.some((d) => visorServiceName(route.code, d) != null) ?? false;
  const now = useClock(CLOCK_MS, tracked);
  const alerts = useGpsAlerts(tracked);
  if (!tracked || !isRouteOperatingAt(route, new Date(now))) return [];
  const own = new Set(route.directions?.map((d) => d.directionId));
  return directionsWithoutGps(alerts, route.code, now).filter((d) => own.has(d));
}

/** «24F a Candelaria: ninguna micro con GPS ahora.»; si son todos sus sentidos, sin nombrarlos. */
export function gpsAlertText(route: Pick<Route, 'code' | 'directions'>, directions: readonly (0 | 1)[]): string {
  const total = route.directions?.length ?? 0;
  if (directions.length >= total) return total > 1 ? 'Ninguna micro con GPS ahora, en ningún sentido.' : 'Ninguna micro con GPS ahora.';
  return directions.map((d) => `${directionName(route, d)}: ninguna micro con GPS ahora.`).join(' ');
}

export function RouteGpsAlertNote({ route, className }: { route: Route; className?: string }) {
  const directions = useRouteWithoutGps(route);
  if (directions.length === 0) return null;
  return (
    <Notice className={className} data-route-no-gps={directions.join(' ')}>
      <p className="font-medium text-foreground">{gpsAlertText(route, directions)}</p>
    </Notice>
  );
}

/** Rótulo de la fuente de la nota en el resumen de «Sobre estos datos». */
export const GPS_ALERT_SOURCE = 'alertas GPS de la app, cada 5 min';

/** De dónde sale la nota, en «Sobre estos datos» de la ficha (solo si la nota está). */
export function GpsAlertAbout() {
  return (
    <p data-route-no-gps-about>
      «Ninguna micro con GPS ahora» lo avisa la app de la fuente en vivo («no está enviando información en tiempo real»)
      en casi todos los paraderos de ese sentido, sin anunciar en ninguno una micro suya con GPS. El visor junta esos
      avisos de todos los paraderos cada 5 minutos. Puede ser que no haya micros en servicio en ese sentido o que no estén
      transmitiendo su posición.
    </p>
  );
}
