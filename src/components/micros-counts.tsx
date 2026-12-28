// Las cifras de la barra «Ahora en el mapa» (micros-control.tsx): lo que
// dibuja el mapa, cada cifra con la forma que tiene en él («706 con GPS ·
// hace 12 s» y «20 estimadas · 16 sin medición») y, sin micros, por qué.
// «sin medición»: las estimadas que no salen con lo que midió el GPS en su
// sentido (la 302, la 304 y el Biotrén siempre), las menos confiables.

import type { ReactNode } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { VehicleSwatch } from '@/components/map/map-swatches';
import { estimatesText } from '@/lib/micros-meta';
import type { GpsHeadline } from '@/realtime/gps-mode-summary';
import { formatAge } from '@/realtime/live-arrivals';
import type { GpsModeView } from '@/types/ui-contracts';

export function ActionLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="font-medium text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground focus-ring"
    >
      {children}
    </button>
  );
}

/** Sin líneas en el mapa la barra no cuenta nada (micros-control.tsx). */
export type BarState = Exclude<GpsHeadline['state'], 'no-lines'> | 'off';

/**
 * Lo que dibuja el mapa, en dos renglones: las micros con GPS y la hora del
 * dato; las estimadas. Sin micros, por qué.
 */
export function MicrosCounts({
  state,
  gps,
  now,
}: {
  state: BarState;
  gps: GpsModeView;
  now: number;
}) {
  const icon = (node: ReactNode) => <span className="grid size-4 shrink-0 place-items-center">{node}</span>;
  const lines: ReactNode[] = [];
  const warn = icon(<AlertTriangle className="size-3.5 text-stale" aria-hidden />);
  switch (state) {
    case 'off':
      lines.push(<span className="text-muted-foreground">Micros ocultas</span>);
      break;
    case 'loading':
      lines.push(
        <>
          {icon(<Loader2 className="size-3.5 animate-spin" aria-hidden />)}
          Buscando micros con GPS…
        </>,
      );
      break;
    case 'empty':
      lines.push(gps.lines.some((l) => l.status === 'no-gps') ? 'Ninguna micro con GPS ahora' : 'Sin micros a esta hora');
      break;
    case 'down':
    case 'live': {
      if (state === 'down') {
        lines.push(
          <>
            {warn}
            Sin GPS ahora
          </>,
        );
      }
      if (gps.vehicles > 0) {
        const age = gps.fetchedAt != null ? formatAge(Math.max(0, now - gps.fetchedAt)) : null;
        lines.push(
          <>
            {icon(<VehicleSwatch kind="gps" size={16} />)}
            <span>
              {gps.vehicles.toLocaleString('es-CL')} con GPS
              {age && <span className="font-normal text-muted-foreground"> · {age}</span>}
            </span>
            {(gps.stale > 0 || gps.failure) && <AlertTriangle className="size-3 shrink-0 text-stale" aria-label="Con dato viejo" />}
          </>,
        );
      }
      if (gps.estimated > 0) {
        lines.push(
          <>
            {icon(<VehicleSwatch kind="estimate" size={16} />)}
            {estimatesText(gps.estimated, gps.unmeasured)}
          </>,
        );
      }
      if (lines.length === 0) lines.push('Sin micros a esta hora');
      break;
    }
  }
  return (
    <div data-micros-status data-state={state} className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-1.5 py-1 leading-tight">
      {lines.map((line, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
          {line}
        </span>
      ))}
    </div>
  );
}
