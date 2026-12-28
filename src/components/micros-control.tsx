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
// Sin líneas en el mapa no hay nada que contar: con el mapa vacío la barra
// dice por dónde partir (start-points.tsx) y con una ficha abierta no va (la
// fila de avisos sí). Antes «Sin líneas en el mapa» acompañaba a cada ficha,
// también con un viaje dibujado.
//
// En el teléfono queda en una fila (≤ 52 px): las dos cifras, ocultar y un
// chevron que abre el resto. En escritorio el resto está siempre abierto y
// «Ocultar» lleva la palabra. Sin título a la vista (la región se llama
// «Ahora en el mapa»): con el alcance para todas las micros, el título sumaba
// un renglón de mapa tapado. Lo que la persona abre o pliega se recuerda
// mientras dure la visita (useStickyState).

import { useId, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, EyeOff } from 'lucide-react';
import { GpsLineSummary, GpsLinesTally, GpsStatusList } from '@/components/gps-status-list';
import { ActionLink, MicrosCounts, type BarState } from '@/components/micros-counts';
import { ServiceNoticeRow } from '@/components/service-notice';
import { StartPoints } from '@/components/start-points';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { useClock } from '@/hooks/use-clock';
import { useIsDesktop } from '@/hooks/use-media-query';
import { useStickyState } from '@/hooks/use-sticky-state';
import { cn } from '@/lib/utils';
import { gpsHeadline, selectedLineToName } from '@/realtime/gps-mode-summary';
import { useSimulationStatus } from '@/realtime/use-simulated-vehicles';
import type { GpsModeView, MicrosControlProps, SimulationScope } from '@/types/ui-contracts';

const AGE_TICK_MS = 5_000;

const BAR = 'surface-control w-[min(20rem,calc(100vw-4.5rem))] text-detalle md:w-80 md:text-cuerpo';

const SCOPE_OPTIONS: readonly SegmentedOption<SimulationScope>[] = [
  { value: 'visible', name: 'Mis líneas', label: 'Mis líneas' },
  { value: 'all', name: 'Toda la red', label: 'Toda la red' },
];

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
  // El detalle por línea arranca abierto en escritorio y plegado en el teléfono, hasta que la persona elige.
  const desktop = useIsDesktop();
  const [detailChoice, setDetailChoice] = useStickyState<boolean | null>('micros.detailOpen', null);
  const detailOpen = detailChoice ?? desktop;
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
    setDetailChoice(!detailOpen);
  };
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
      {/* Con el detalle plegado, la línea elegida sin GPS igual se nombra. */}
      {!open && <CompactNotice gps={gps} selectedRouteId={selectedRouteId} />}
      {gps.lines.length > 0 && (
        <>
          <button
            type="button"
            onClick={toggleDetail}
            aria-expanded={open}
            aria-controls={open ? detailId : undefined}
            className="-mx-1 flex min-h-10 items-center gap-1 rounded-md px-1 text-nota font-medium text-muted-foreground transition-colors hover:text-foreground focus-ring md:min-h-6"
          >
            <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', !open && '-rotate-90')} />
            Detalle por línea
            <GpsLinesTally lines={gps.lines} dots={!open} />
          </button>
          {open && <GpsStatusList id={detailId} lines={gps.lines} />}
        </>
      )}
    </div>
  );
}

/**
 * La línea de la ficha, si no tiene GPS por algo que arriba no se dice, como
 * en el detalle por línea: «401 · sin GPS ahora». Va con el detalle plegado
 * y, en un teléfono con una ficha abierta (`compact`), sola bajo la fila de
 * las cifras, que ya dice por qué el mapa no tiene micros o solo estimadas.
 */
function CompactNotice({ gps, selectedRouteId, compact = false }: { gps: GpsModeView; selectedRouteId: string | null; compact?: boolean }) {
  const line = selectedLineToName(gps, selectedRouteId);
  if (!line) return null;
  return (
    <p
      data-micros-status={compact || undefined}
      data-state={compact ? 'compact' : undefined}
      data-gps-selected-line={line.code}
      className={cn('flex min-w-0 items-center gap-2', compact && 'border-t px-2.5 py-1.5 text-nota')}
    >
      <GpsLineSummary line={line} />
    </p>
  );
}

export function MicrosControl({
  mode,
  onModeChange,
  scope,
  onScopeChange,
  gps,
  start,
  compact = false,
  onRetrySchedule,
  selectedRouteId = null,
  detailCollapsed = false,
  onOpenNotices,
}: MicrosControlProps) {
  const desktop = useIsDesktop();
  const statusId = useId();
  const now = useClock(AGE_TICK_MS, mode === 'on' && gps.fetchedAt != null);
  const [statusOpen, setStatusOpen] = useStickyState('micros.statusOpen', false);
  const toggleStatus = () => setStatusOpen(!statusOpen);
  const headline = gpsHeadline(gps).state;
  if (mode === 'on' && headline === 'no-lines') {
    if (!start && !onOpenNotices) return null;
    return (
      <section
        aria-label={start ? 'Por dónde partir' : 'Avisos de servicio'}
        data-micros-control
        data-mode={mode}
        // Sin puertas ni avisos no queda una tarjeta vacía.
        className={cn(BAR, 'empty:hidden')}
      >
        {start ? <StartPoints actions={start} onOpenNotices={onOpenNotices} /> : onOpenNotices && <ServiceNoticeRow onOpen={onOpenNotices} />}
      </section>
    );
  }
  const state: BarState = mode === 'off' || headline === 'no-lines' ? 'off' : headline;
  const showStatus = mode === 'on' && !compact && (desktop || statusOpen);

  return (
    <section
      aria-label="Ahora en el mapa"
      data-micros-control
      data-mode={mode}
      className={BAR}
    >
      {/* Sin título a la vista: las cifras dicen qué es («con GPS», «estimadas») y la región lleva el nombre.
          En el teléfono 2 px de margen: con botones de 40 px la fila mide 44–50 px (G13 pide ≤ 52). */}
      <div className="p-0.5 md:p-1">
        <div className="flex min-h-10 items-center gap-0.5">
          <MicrosCounts state={state} gps={gps} now={now} />
          <button
            type="button"
            onClick={() => onModeChange(mode === 'off' ? 'on' : 'off')}
            aria-pressed={mode === 'off'}
            aria-label="Ocultar micros"
            title={mode === 'off' ? 'Mostrar micros' : 'Ocultar micros'}
            className={cn(
              'flex size-10 shrink-0 items-center justify-center gap-1.5 rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:h-8 md:w-auto md:px-2 md:text-detalle md:font-medium',
              mode === 'off' && 'bg-foreground text-background hover:bg-foreground/90 hover:text-background',
            )}
          >
            <EyeOff className="size-4 shrink-0" />
            <span className="hidden md:inline">Ocultar</span>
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
      {mode === 'on' && compact && <CompactNotice gps={gps} selectedRouteId={selectedRouteId} compact />}
      {onOpenNotices && <ServiceNoticeRow onOpen={onOpenNotices} />}
    </section>
  );
}
