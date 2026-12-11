// Isla del aviso antes de bajar, primera en la columna sobre el mapa: dónde
// te bajas, en qué micro y cuántas paradas quedan según tu ubicación
// (src/lib/ride-alert.ts). Con la bajada cerca se invierte y avisa una vez
// (role="alert", con la vibración del módulo). Tocarla centra el mapa en ti.

import { BellRing, X } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { setMyLocationFollow, startMyLocation } from '@/lib/my-location';
import { stopRideAlert, type RideAlert } from '@/lib/ride-alert';
import { cn } from '@/lib/utils';

/** «250 m», «1,2 km» (con espacio que no parte): a 10 m, que el GPS del teléfono no da más. */
export function rideMeters(meters: number): string {
  const rounded = Math.round(meters / 10) * 10;
  return rounded < 1_000 ? `${rounded}\u00a0m` : `${(meters / 1_000).toFixed(1).replace('.', ',')}\u00a0km`;
}

function stopsText(n: number): string {
  return n === 1 ? 'falta 1 parada' : `faltan ${n} paradas`;
}

/** El título: dónde te bajas, o que es la próxima, o que llegaste. */
export function rideTitle(alert: RideAlert): string {
  const leg = alert.legs[alert.leg];
  if (alert.phase === 'arrived') return `Llegaste a ${leg.alightName}`;
  if (alert.phase === 'near') return alert.stopsLeft != null && alert.stopsLeft > 1 ? `Bajas en ${alert.stopsLeft} paradas` : 'Bájate en la próxima';
  return `Bajas en ${leg.alightName}`;
}

/** El renglón de abajo, junto a la insignia. */
export function rideDetail(alert: RideAlert): string {
  const leg = alert.legs[alert.leg];
  const next = alert.legs[alert.leg + 1];
  switch (alert.phase) {
    case 'locating':
      return 'Buscando tu ubicación';
    case 'no-location':
      return alert.locationError === 'unsupported'
        ? 'Sin ubicación en este navegador'
        : alert.locationError
          ? 'Sin acceso a tu ubicación'
          : 'Ubicación apagada';
    case 'imprecise':
      return 'Ubicación imprecisa';
    case 'waiting':
      return `Sube en ${leg.boardName}`;
    case 'lost':
      return 'Fuera del recorrido';
    case 'arrived':
      return next ? `Sube en ${next.boardName}` : 'Fin del viaje';
    case 'near':
      return `${leg.alightName}${alert.metersLeft != null ? ` · ${rideMeters(alert.metersLeft)}` : ''}`;
    case 'riding':
      return alert.stopsLeft != null && alert.metersLeft != null
        ? `${stopsText(alert.stopsLeft)} · ${rideMeters(alert.metersLeft)}`
        : 'Buscando tu ubicación';
  }
}

/** Lo que se anuncia sin interrumpir: cambia con cada parada, no con cada metro. */
function statusText(alert: RideAlert): string {
  const leg = alert.legs[alert.leg];
  if (alert.phase === 'riding' && alert.stopsLeft != null) return `${rideTitle(alert)}: ${stopsText(alert.stopsLeft)}`;
  if (alert.phase === 'near') return '';
  if (alert.phase === 'arrived') return `${rideTitle(alert)}. ${rideDetail(alert)}`;
  return `${rideTitle(alert)}, en la ${leg.code}: ${rideDetail(alert)}`;
}

export function RideIsland({ alert }: { alert: RideAlert }) {
  const leg = alert.legs[alert.leg];
  // Al llegar a una bajada con otro tramo después, la insignia es la de la micro que sigue.
  const badge = alert.phase === 'arrived' ? (alert.legs[alert.leg + 1] ?? leg) : leg;
  const near = alert.phase === 'near' || alert.phase === 'arrived';
  const title = rideTitle(alert);
  return (
    <section
      aria-label={`Aviso antes de bajar en ${leg.alightName}`}
      data-ride-island={alert.phase}
      className={cn(
        'surface-control flex w-[min(20rem,calc(100vw-4.5rem))] items-stretch text-cuerpo animate-fade-in',
        near && 'border-foreground bg-foreground text-background',
      )}
    >
      <button
        type="button"
        onClick={() => {
          // Tocarla te muestra en el mapa (y vuelve a pedir la ubicación si estaba apagada).
          if (alert.phase === 'no-location') startMyLocation(true);
          else setMyLocationFollow(true);
        }}
        className={cn(
          'min-w-0 flex-1 rounded-md px-3 py-1.5 text-left transition-colors focus-ring',
          near ? 'hover:bg-background/15' : 'hover:bg-accent',
        )}
      >
        {/* El nombre de la bajada pasa de renglón: nunca se corta. */}
        <span className="flex min-w-0 items-start gap-1.5">
          <BellRing aria-hidden className={cn('mt-[3px] size-3.5 shrink-0', near ? 'text-background' : 'text-muted-foreground')} />
          <span className="min-w-0 break-words font-semibold">{title}</span>
        </span>
        <span className="mt-0.5 flex min-w-0 items-start gap-1.5 text-detalle leading-5">
          <RouteBadge size="sm" code={badge.code} color={badge.color} />
          <span className={cn('min-w-0 break-words tabular-nums', near ? 'text-background' : 'text-muted-foreground')} data-ride-detail>
            {rideDetail(alert)}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={stopRideAlert}
        aria-label="Dejar de avisar"
        title="Dejar de avisar"
        className={cn(
          'grid w-10 shrink-0 place-items-center rounded-md transition-colors focus-ring md:w-8',
          near ? 'text-background hover:bg-background/15' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
      >
        <X className="size-4" />
      </button>
      <span role="status" className="sr-only">
        {statusText(alert)}
      </span>
      {/* Una vez por bajada: el texto entra al acercarse y no cambia hasta el tramo siguiente. */}
      <span role="alert" className="sr-only">
        {alert.warned ? `Bajas pronto en ${leg.alightName}` : ''}
      </span>
    </section>
  );
}
