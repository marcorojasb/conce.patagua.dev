// Detalle por línea de la barra «Ahora en el mapa»: una fila por línea con
// lo que el mapa dibuja de ella. «4 con GPS»; «sin GPS ahora · 3 estimadas»
// (el GPS de verdad no está en algún sentido); «sin GPS ahora» (entre viajes,
// nada se inventa); «sin micros a esta hora»; «sin GPS · 2 estimadas» (la
// fuente no la sigue: Biotrén, 302/304) y «no se pudo consultar». Se
// consultan todas las líneas del mapa, sin tope.

import { RouteBadge } from '@/components/route-badge';
import { StatusChip, type StatusChipTone } from '@/components/ui/status-chip';
import { ROUTES_BY_ID } from '@/data/routes';
import { routePillCode } from '@/lib/route-labels';
import { noGpsText } from '@/realtime/gps-mode-summary';
import type { GpsLineStatus } from '@/types/ui-contracts';

// En vivo en verde; "no se pudo consultar" en el tono de advertencia; la
// fuente que no sigue la línea con borde punteado (no es un fallo, nunca
// tendrá GPS); el resto, neutro.
const STATUS_TONE: Record<GpsLineStatus['status'], StatusChipTone> = {
  live: 'live',
  estimated: 'muted',
  'no-gps': 'muted',
  off: 'muted',
  untracked: 'dashed',
  unavailable: 'stale',
  pending: 'muted',
};

const estimates = (n: number) => (n === 1 ? '1 estimada' : `${n.toLocaleString('es-CL')} estimadas`);

function statusText(line: GpsLineStatus): string {
  const estimated = line.estimated ?? 0;
  const withEstimates = (text: string) => (estimated > 0 ? `${text} · ${estimates(estimated)}` : text);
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
      <StatusChip tone={STATUS_TONE[line.status]} className="min-w-0">
        <span className="truncate">{statusText(line)}</span>
      </StatusChip>
    </>
  );
}

function LineRow({ line }: { line: GpsLineStatus }) {
  return (
    <li data-gps-line={line.code} data-status={line.status} className="flex min-h-5 items-center gap-2">
      <GpsLineSummary line={line} />
    </li>
  );
}

export function GpsStatusList({ lines, id }: { lines: readonly GpsLineStatus[]; id?: string }) {
  return (
    <div id={id} data-gps-status className="thin-scroll max-h-44 overflow-y-auto text-nota md:max-h-[30vh]">
      <ul aria-label="GPS por línea" className="space-y-0.5">
        {lines.map((line) => (
          <LineRow key={line.routeId} line={line} />
        ))}
      </ul>
    </div>
  );
}
