// La estación del Biotrén más cercana en «Cerca de ti» (src/lib/nearby.ts, a
// 1.500 m o menos): su fila de estación con lo que queda a pie y, debajo, el
// próximo tren de cada sentido que sale de ella según el itinerario de EFE,
// con las mismas fuentes y reglas que «Próximas pasadas» de su ficha
// (getNextStopServices): «aprox.» fuera de la cabecera y nada en un festivo
// sin trenes. Tocarla abre la ficha de la estación.

import { useMemo } from 'react';
import { LineRow } from '@/components/line-row';
import { StopRow } from '@/components/stop-row';
import { List } from '@/components/ui/list';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import type { NearbyStation as NearbyStationState } from '@/lib/nearby';
import { isApproxPass } from '@/lib/stop-service-labels';
import { formatServiceClock, getNextStopServices, type NextStopService } from '@/lib/stop-services';

/** Los trenes cambian de minuto en minuto: la fila se rehace cada 30 s. */
const TICK_MS = 30_000;
/** El próximo tren de cada sentido, los tres más pronto; en el teléfono, solo el primero (la tarjeta no tapa medio mapa). */
const TRAINS_SHOWN = 3;

export function NearbyStation({ nearby, onSelect }: { nearby: NearbyStationState; onSelect: () => void }) {
  const { station, meters } = nearby;
  const now = useClock(TICK_MS);
  const routesVersion = useRoutesVersion();
  const routes = useMemo(() => {
    void routesVersion;
    return ROUTES.filter((route) => route.type === 'biotren' && route.stops.some((stop) => stop.id === station.id));
  }, [routesVersion, station.id]);
  const trains = useMemo(
    () => getNextStopServices({ stopId: station.id, routes, windows: undefined, now: new Date(now), limit: TRAINS_SHOWN }).services,
    [station.id, routes, now],
  );
  const routeById = new Map(routes.map((route) => [route.id, route] as const));
  return (
    <StopRow
      kind="estacion"
      name={`Estación ${station.name}`}
      meters={meters}
      onClick={onSelect}
      data-nearby-station={station.id}
      after={
        trains.length > 0 ? (
          <List lines className="border-t pb-1 max-sm:[&>li:nth-child(n+2)]:hidden" aria-label="Próximos trenes en esta estación">
            {trains.map((train) => {
              const route = routeById.get(train.routeId);
              return (
                <LineRow
                  key={`${train.routeId}-${train.destination}`}
                  code={route?.code ?? train.routeId}
                  color={route?.color ?? '#71717a'}
                  destination={train.destination}
                  badgeSize="sm"
                  time={<TrainClock train={train} />}
                  data-nearby-train={route?.code}
                />
              );
            })}
          </List>
        ) : undefined
      }
    />
  );
}

/** La hora del tren; la que calcula el visor, con «aprox.» en gris delante, y «mañana» si ya no quedan hoy. */
function TrainClock({ train }: { train: NextStopService }) {
  const tomorrow = train.scheduledMin >= 1440 && train.minutesUntil >= 60;
  return (
    <span className="whitespace-nowrap text-right text-cuerpo font-semibold tabular-nums">
      {(tomorrow || isApproxPass(train)) && (
        <span className="font-normal text-muted-foreground">{tomorrow ? 'mañana ' : 'aprox. '}</span>
      )}
      {formatServiceClock(train.scheduledMin)}
    </span>
  );
}
