// Detalle por línea de la barra «Ahora en el mapa»: una fila por línea con
// lo que el mapa dibuja de ella, en texto del color de su estado y sin
// pastilla. «4 con GPS»; «sin GPS ahora · 3 estimadas» (el GPS de verdad no
// está en algún sentido); «sin GPS ahora» (entre viajes, nada se inventa);
// «sin micros a esta hora»; «sin GPS · 2 estimadas» (la fuente no la sigue:
// Biotrén, 302/304) y «no se pudo consultar». Las estimadas que no salen con
// lo medido en su sentido lo dicen («3 estimadas sin medición»), salvo en las
// que la fuente no sigue, donde «sin GPS» ya lo dice. Primero las líneas con
// micros en el mapa. Se consultan todas las líneas del mapa, sin tope.

import { RouteBadge } from '@/components/route-badge';
import { List, ListRow } from '@/components/ui/list';
import { ROUTES_BY_ID } from '@/data/routes';
import { routePillCode } from '@/lib/route-labels';
import { estimatesText } from '@/lib/micros-meta';
import { cn } from '@/lib/utils';
import { linesByMicros, noGpsText, queriedLines } from '@/realtime/gps-mode-summary';
import type { GpsLineStatus } from '@/types/ui-contracts';

// En vivo en verde; "no se pudo consultar" en el tono de advertencia; la
// fuente que no sigue la línea, apagada (no es un fallo: nunca tendrá GPS); el
// resto, neutro. foreground/70 y no muted: AA a 11 px sobre la barra.
const STATUS_TONE: Record<GpsLineStatus['status'], string> = {
  live: 'text-live',
  estimated: 'text-foreground/70',
  'no-gps': 'text-foreground/70',
  off: 'text-foreground/70',
  untracked: 'text-muted-foreground',
  unavailable: 'text-stale',
  pending: 'text-muted-foreground',
};

function statusText(line: GpsLineStatus): string {
  const estimated = line.estimated ?? 0;
  // Sin GPS en la fuente, ninguna tiene medición propia: «sin GPS» ya lo dice.
  const unmeasured = line.status === 'untracked' ? 0 : (line.unmeasured ?? 0);
  const withEstimates = (text: string) => (estimated > 0 ? `${text} · ${estimatesText(estimated, unmeasured)}` : text);
  switch (line.status) {
    case 'live':
      return withEstimates(`${line.vehicles.toLocaleString('es-CL')} con GPS`);
    case 'estimated':
      return withEstimates('sin GPS ahora');
    case 'no-gps':
      return noGpsText(line);
    case 'off':
      return 'sin micros a esta hora';
    case 'untracked':
      return withEstimates('sin GPS');
    case 'unavailable':
      return withEstimates('no se pudo consultar');
    case 'pending':
      return 'consultando…';
  }
}

/** La línea y lo que el mapa dibuja de ella: la fila del detalle, y la línea elegida en la barra. */
export function GpsLineSummary({ line }: { line: GpsLineStatus }) {
  const route = ROUTES_BY_ID.get(line.routeId);
  return (
    <>
      <RouteBadge code={route ? routePillCode(route) : line.code} color={line.color} size="sm" />
      <span data-gps-line-status className={cn('min-w-0 font-medium', STATUS_TONE[line.status])}>
        {statusText(line)}
      </span>
    </>
  );
}

export function GpsStatusList({ lines, id }: { lines: readonly GpsLineStatus[]; id?: string }) {
  return (
    <div id={id} data-gps-status className="thin-scroll max-h-44 overflow-y-auto text-nota md:max-h-[30vh]">
      <List lines aria-label="GPS por línea">
        {linesByMicros(lines).map((line) => (
          <ListRow key={line.routeId} data-gps-line={line.code} data-status={line.status} className="py-0.5">
            <GpsLineSummary line={line} />
          </ListRow>
        ))}
      </List>
    </div>
  );
}

// Más puntos que estos no se cuentan de un vistazo: queda la cifra sola.
const MAX_DOTS = 24;

/**
 * Lo que dice el detalle por línea, para el botón que lo abre: «1 de 3 con
 * GPS» entre las líneas consultadas y, si caben, un punto por cada una en el
 * orden de las filas (lleno con micros con GPS, hueco sin GPS, punteado si la
 * consulta falló). Las que la fuente no sigue no cuentan: nunca tienen GPS.
 */
export function GpsLinesTally({ lines, dots }: { lines: readonly GpsLineStatus[]; dots: boolean }) {
  const queried = linesByMicros(queriedLines(lines));
  if (queried.length === 0) return null;
  const live = queried.filter((line) => line.status === 'live').length;
  return (
    <span data-gps-tally className="ml-auto flex min-w-0 items-center gap-2 font-normal">
      {dots && queried.length <= MAX_DOTS && (
        <span aria-hidden data-gps-dots className="flex items-center gap-0.5">
          {queried.map((line) => (
            <span
              key={line.routeId}
              data-dot={line.status}
              className={cn(
                'size-2 shrink-0 rounded-full',
                line.status === 'live' && 'bg-live',
                line.status === 'unavailable' && 'border border-dashed border-stale',
                line.status !== 'live' && line.status !== 'unavailable' && 'border border-foreground/50',
              )}
            />
          ))}
        </span>
      )}
      <span className="whitespace-nowrap tabular-nums">
        {live.toLocaleString('es-CL')} de {queried.length.toLocaleString('es-CL')} con GPS
      </span>
    </span>
  );
}
