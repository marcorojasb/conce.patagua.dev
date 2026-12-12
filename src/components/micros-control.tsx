// «Ahora en el mapa»: la barra de arriba a la izquierda. Dice qué micros
// dibuja el mapa y deja ocultarlas; ya no hay que elegir entre Horario y GPS
// (unificación del 11-12-2026). El mapa dibuja las micros con GPS y, solo en
// los sentidos donde el GPS de verdad no está, estimadas
// (src/realtime/gps-coverage.ts). La barra lo cuenta por separado, cada cifra
// con la forma que tiene en el mapa:
// - «706 con GPS · hace 12 s» y «162 estimadas»;
// - el alcance (Mis líneas / Toda la red), el aviso si el GPS no está y el
//   detalle por línea (con GPS, sin GPS ahora y estimadas, sin micros a esta
//   hora, sin GPS en la fuente);
// - abajo, en la misma tarjeta, la fila de avisos de servicio (antes un chip
//   suelto debajo).
//
// En el teléfono queda en una fila (≤ 52 px): las dos cifras, ocultar y un
// chevron que abre el resto. En escritorio el resto está siempre abierto. Sin
// título a la vista (la región se llama «Ahora en el mapa»): con el alcance
// para todas las micros, el título sumaba un renglón de mapa tapado.

import { useId, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, EyeOff, Loader2 } from 'lucide-react';
import { GpsStatusList } from '@/components/gps-status-list';
import { VehicleSwatch } from '@/components/map/map-swatches';
import { ServiceNoticeRow } from '@/components/service-notice';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { ROUTES_BY_ID } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { useIsDesktop } from '@/hooks/use-media-query';
import { DESKTOP_QUERY, matchesMedia } from '@/lib/breakpoints';
import { plural } from '@/lib/micros-meta';
import { routePillCode } from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import { compactGpsNotice, gpsHeadline, selectedLineNotice, type GpsHeadline } from '@/realtime/gps-mode-summary';
import { formatAge } from '@/realtime/live-arrivals';
import { useSimulationStatus } from '@/realtime/use-simulated-vehicles';
import type { GpsLineStatus, GpsModeView, MicrosControlProps, SimulationScope } from '@/types/ui-contracts';

const AGE_TICK_MS = 5_000;

// El detalle por línea arranca abierto en escritorio y plegado en móvil; en
// el teléfono el resto de la barra también arranca plegado. Lo que elija la
// persona se recuerda mientras dure la visita.
let detailOpenChoice: boolean | null = null;
let statusOpenChoice = false;

function initialDetailOpen(): boolean {
  if (detailOpenChoice != null) return detailOpenChoice;
  return matchesMedia(DESKTOP_QUERY, true);
}

const SCOPE_OPTIONS: readonly SegmentedOption<SimulationScope>[] = [
  { value: 'visible', name: 'Mis líneas', label: 'Mis líneas' },
  { value: 'all', name: 'Toda la red', label: 'Toda la red' },
];

function ActionLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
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

/** Píldora de la línea tal como la muestran la lista y el detalle ("30Q/E"). */
function lineLabel(line: GpsLineStatus): string {
  const route = ROUTES_BY_ID.get(line.routeId);
  return route ? routePillCode(route) : line.code;
}

type BarState = GpsHeadline['state'] | 'off';

/**
 * Lo que dibuja el mapa, en dos renglones: las micros con GPS y la hora del
 * dato; las estimadas. Sin micros, por qué.
 */
function Counts({
  state,
  gps,
  now,
  onOpenLines,
}: {
  state: BarState;
  gps: GpsModeView;
  now: number;
  onOpenLines: () => void;
}) {
  const icon = (node: ReactNode) => <span className="grid size-4 shrink-0 place-items-center">{node}</span>;
  const lines: ReactNode[] = [];
  const warn = icon(<AlertTriangle className="size-3.5 text-stale" aria-hidden />);
  switch (state) {
    case 'off':
      lines.push(<span className="text-muted-foreground">Micros ocultas</span>);
      break;
    case 'no-lines':
      lines.push('Sin líneas en el mapa');
      lines.push(<ActionLink onClick={onOpenLines}>Elegir líneas</ActionLink>);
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
            {plural(gps.estimated, 'estimada', 'estimadas')}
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

/**
 * El resto de la barra: el alcance, lo que no está simplemente funcionando
 * (dato viejo, consulta que falló, horario sin cargar) y el detalle por línea.
 */
function StatusDetail({
  id,
  gps,
  scope,
  onScopeChange,
  onRetrySchedule,
  detailCollapsed,
  selectedRouteId,
}: {
  id: string;
  gps: GpsModeView;
  scope: SimulationScope;
  onScopeChange: (scope: SimulationScope) => void;
  onRetrySchedule?: () => void;
  detailCollapsed: boolean;
  selectedRouteId: string | null;
}) {
  const simulation = useSimulationStatus();
  const [detailOpen, setDetailOpen] = useState(initialDetailOpen);
  // Plegado por fuera (ficha abierta, avisos): se puede abrir un momento y al
  // dejar de estarlo vuelve a lo que eligió la persona.
  const [peek, setPeek] = useState(false);
  const [wasCollapsed, setWasCollapsed] = useState(detailCollapsed);
  if (detailCollapsed !== wasCollapsed) {
    setWasCollapsed(detailCollapsed);
    setPeek(false);
  }
  const detailId = useId();
  const open = detailCollapsed ? peek : detailOpen;
  const toggleDetail = () => {
    if (detailCollapsed) {
      setPeek(!peek);
      return;
    }
    detailOpenChoice = !detailOpen;
    setDetailOpen(!detailOpen);
  };
  // Con el detalle plegado, la línea elegida sin GPS igual se nombra.
  const selectedNotice = open ? null : selectedLineNotice(gps.lines, selectedRouteId, lineLabel);
  const notes: ReactNode[] = [];
  if (gps.stale > 0) notes.push(`${gps.stale.toLocaleString('es-CL')} con dato viejo`);
  if (gps.failure && gps.failure !== 'unconfigured') notes.push('No se pudo actualizar el GPS · reintentando');

  return (
    <div id={id} className="thin-scroll flex max-h-[45vh] flex-col gap-1.5 overflow-y-auto border-t px-2.5 py-2 text-nota text-muted-foreground">
      <SegmentedControl variant="radio" size="sm" label="Qué micros mostrar" value={scope} options={SCOPE_OPTIONS} onChange={onScopeChange} />
      {notes.length > 0 && (
        <p data-micros-notes className="flex items-start gap-1.5 leading-snug text-stale">
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0">{notes.map((note, i) => (i === 0 ? note : <span key={i}> · {note}</span>))}</span>
        </p>
      )}
      {simulation.error && (
        <div data-micros-schedule-error className="flex items-start gap-1.5 leading-snug">
          <AlertTriangle className="mt-px size-3.5 shrink-0 text-stale" aria-hidden />
          <span className="min-w-0">
            No se pudieron cargar las estimadas
            {onRetrySchedule && (
              <>
                {' · '}
                <ActionLink onClick={onRetrySchedule}>Reintentar</ActionLink>
              </>
            )}
          </span>
        </div>
      )}
      {selectedNotice && (
        <p data-gps-selected-line className="font-medium text-foreground">
          {selectedNotice}
        </p>
      )}
      {gps.lines.length > 0 && (
        <>
          <button
            type="button"
            onClick={toggleDetail}
            aria-expanded={open}
            aria-controls={open ? detailId : undefined}
            className="-mx-1 flex min-h-10 items-center gap-1 self-start rounded-md px-1 text-nota font-medium text-muted-foreground transition-colors hover:text-foreground focus-ring md:min-h-7"
          >
            <ChevronDown className={cn('size-3.5 transition-transform', !open && '-rotate-90')} />
            Detalle por línea
          </button>
          {open && <GpsStatusList id={detailId} lines={gps.lines} />}
        </>
      )}
    </div>
  );
}

/**
 * Con una ficha abierta en un teléfono la barra queda en su fila, pero si el
 * GPS no está simplemente funcionando lo dice en una línea: un mapa sin
 * micros, o solo con estimadas, nunca queda sin explicación.
 */
function CompactNotice({ gps, selectedRouteId }: { gps: GpsModeView; selectedRouteId: string | null }) {
  const text = compactGpsNotice(gps, selectedRouteId, lineLabel);
  if (!text) return null;
  return (
    <p
      data-micros-status
      data-state="compact"
      className="flex items-start gap-1.5 border-t px-2.5 py-1.5 text-nota leading-snug text-muted-foreground"
    >
      <AlertTriangle className="mt-px size-3.5 shrink-0 text-stale" aria-hidden />
      <span className="min-w-0">{text}</span>
    </p>
  );
}

export function MicrosControl({
  mode,
  onModeChange,
  scope,
  onScopeChange,
  gps,
  onOpenLines,
  compact = false,
  onRetrySchedule,
  selectedRouteId = null,
  detailCollapsed = false,
  onOpenNotices,
}: MicrosControlProps) {
  const desktop = useIsDesktop();
  const statusId = useId();
  const now = useClock(AGE_TICK_MS, mode === 'on' && gps.fetchedAt != null);
  const [statusOpen, setStatusOpen] = useState(statusOpenChoice);
  const toggleStatus = () => {
    statusOpenChoice = !statusOpen;
    setStatusOpen(!statusOpen);
  };
  const state: BarState = mode === 'off' ? 'off' : gpsHeadline(gps).state;
  const showStatus = mode === 'on' && !compact && (desktop || statusOpen);

  return (
    <section
      aria-label="Ahora en el mapa"
      data-micros-control
      data-mode={mode}
      className="surface-control w-[min(20rem,calc(100vw-4.5rem))] text-detalle md:w-80 md:text-cuerpo"
    >
      {/* Sin título a la vista: las cifras dicen qué es («con GPS», «estimadas») y la región lleva el nombre.
          En el teléfono 2 px de margen: con botones de 40 px la fila mide 44–50 px (G13 pide ≤ 52). */}
      <div className="p-0.5 md:p-1">
        <div className="flex min-h-10 items-center gap-0.5">
          <Counts state={state} gps={gps} now={now} onOpenLines={onOpenLines} />
          <button
            type="button"
            onClick={() => onModeChange(mode === 'off' ? 'on' : 'off')}
            aria-pressed={mode === 'off'}
            aria-label="Ocultar micros"
            title={mode === 'off' ? 'Mostrar micros' : 'Ocultar micros'}
            className={cn(
              'grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:size-8',
              mode === 'off' && 'bg-foreground text-background hover:bg-foreground/90 hover:text-background',
            )}
          >
            <EyeOff className="size-4" />
          </button>
          {!desktop && !compact && mode === 'on' && (
            <button
              type="button"
              onClick={toggleStatus}
              aria-expanded={statusOpen}
              aria-controls={statusOpen ? statusId : undefined}
              aria-label="Estado de las micros"
              className="grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring"
            >
              <ChevronDown className={cn('size-4 transition-transform', statusOpen && 'rotate-180')} />
            </button>
          )}
        </div>
      </div>
      {showStatus && (
        <StatusDetail
          id={statusId}
          gps={gps}
          scope={scope}
          onScopeChange={onScopeChange}
          onRetrySchedule={onRetrySchedule}
          detailCollapsed={detailCollapsed}
          selectedRouteId={selectedRouteId}
        />
      )}
      {mode === 'on' && compact && <CompactNotice gps={gps} selectedRouteId={selectedRouteId} />}
      {onOpenNotices && <ServiceNoticeRow onOpen={onOpenNotices} />}
    </section>
  );
}
