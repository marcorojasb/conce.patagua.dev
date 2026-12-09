// Cuándo se va en el planificador: «Ahora», «Salir a las» o «Llegar a las»,
// con el día (hoy y los seis siguientes, diciendo cuál es festivo) y la hora
// de Chile. Solo en memoria (src/lib/journey-when.ts).

import { useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { fieldClass } from '@/components/ui/input-variants';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { WHEN_STEP_MIN, clockText, defaultWhen, whenDays, type PlannerWhen, type WhenMode } from '@/lib/journey-when';
import { cn } from '@/lib/utils';

const WHEN_OPTIONS: readonly SegmentedOption<WhenMode>[] = [
  { value: 'now', label: 'Ahora', name: 'Salir ahora' },
  { value: 'depart', label: 'Salir a las' },
  { value: 'arrive', label: 'Llegar a las' },
];

export function PlannerWhenControls({ when, onWhenChange }: { when: PlannerWhen; onWhenChange: (when: PlannerWhen) => void }) {
  // Los días cambian al pasar la medianoche: se rehacen al cambiar lo elegido.
  const days = useMemo(() => whenDays(new Date()), [when]);
  const verb = when.mode === 'arrive' ? 'llegada' : 'salida';
  const onModeChange = (mode: WhenMode) => {
    if (mode === when.mode) return;
    // Desde «Ahora», una hora que sirva (en 15 min para salir, en una hora para llegar); entre las otras dos, la misma.
    onWhenChange(mode === 'now' || when.mode !== 'now' ? { ...when, mode } : defaultWhen(mode, new Date()));
  };
  return (
    <div
      className="mb-2 grid gap-x-2 gap-y-1.5 border-b pb-2 min-[360px]:grid-cols-[auto_minmax(0,1fr)] min-[360px]:items-center"
      data-planner-when={when.mode}
    >
      <span aria-hidden className="text-nota text-muted-foreground">
        Cuándo
      </span>
      <SegmentedControl label="Cuándo" variant="radio" size="sm" fit="content" value={when.mode} options={WHEN_OPTIONS} onChange={onModeChange} />
      {when.mode !== 'now' && (
        <>
          <span aria-hidden className="max-[359px]:hidden" />
          <div className="flex min-w-0 gap-2">
            <select
              aria-label={`Día de ${verb}`}
              value={when.date}
              onChange={(e) => onWhenChange({ ...when, date: e.target.value })}
              // Como `Input`: un `select` del sistema, que en el teléfono abre su propia lista.
              className={cn(fieldClass, 'min-w-0 flex-1 px-2')}
              data-planner-when-day
            >
              {days.map((day) => (
                <option key={day.date} value={day.date}>
                  {day.label}
                </option>
              ))}
            </select>
            <Input
              type="time"
              aria-label={`Hora de ${verb}`}
              required
              step={WHEN_STEP_MIN * 60}
              value={clockText(when.minutes)}
              onChange={(e) => {
                const [hours, minutes] = e.target.value.split(':').map(Number);
                if (Number.isInteger(hours) && Number.isInteger(minutes)) onWhenChange({ ...when, minutes: hours * 60 + minutes });
              }}
              className="w-auto shrink-0 px-2 tabular-nums"
              data-planner-when-time
            />
          </div>
        </>
      )}
    </div>
  );
}
