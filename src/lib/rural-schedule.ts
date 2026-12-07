// Horario de los buses rurales subsidiados (src/data/rural-services.ts): las
// bases dan horas de salida por día de la semana, no un programa. Los días
// de operación «incluyen los días festivos»: un festivo corre como el día de
// la semana que es, así que aquí no se mira CHILE_HOLIDAYS.

import { RURAL_DAYS, type RuralDay, type RuralDepartures } from '@/data/rural-services';
import { chileClock } from '@/lib/chile-time';

export const RURAL_DAY_NAME: Record<RuralDay, string> = {
  mon: 'lunes',
  tue: 'martes',
  wed: 'miércoles',
  thu: 'jueves',
  fri: 'viernes',
  sat: 'sábado',
  sun: 'domingo',
};

/** Salidas de un día, en orden. */
export function departuresOn(list: readonly RuralDepartures[], day: RuralDay): string[] {
  return list
    .filter((entry) => entry.days.includes(day))
    .flatMap((entry) => entry.times)
    .sort();
}

/** Día de la semana y minutos de ahora en Chile. */
export function ruralNow(date: Date): { day: RuralDay; minutes: number } {
  const clock = chileClock(date);
  return { day: RURAL_DAYS[clock.day], minutes: clock.minutes };
}

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/**
 * La próxima salida de una cabecera desde `date`, buscando hasta siete días
 * adelante: `inDays` 0 es hoy, 1 mañana.
 */
export function nextDeparture(
  list: readonly RuralDepartures[],
  date: Date,
): { day: RuralDay; inDays: number; time: string } | null {
  const now = ruralNow(date);
  const today = RURAL_DAYS.indexOf(now.day);
  for (let inDays = 0; inDays < 7; inDays++) {
    const day = RURAL_DAYS[(today + inDays) % 7];
    const time = departuresOn(list, day).find((t) => inDays > 0 || minutesOf(t) >= now.minutes);
    if (time) return { day, inDays, time };
  }
  return null;
}

/**
 * Días como se dicen: «lunes a viernes», «martes y jueves», «martes, viernes
 * y sábado», «todos los días». Tres o más días seguidos van como rango.
 */
export function formatRuralDays(days: readonly RuralDay[]): string {
  const sorted = RURAL_DAYS.filter((d) => days.includes(d));
  if (sorted.length === 7) return 'todos los días';
  const runs: RuralDay[][] = [];
  for (const day of sorted) {
    const last = runs.at(-1);
    if (last && RURAL_DAYS.indexOf(day) === RURAL_DAYS.indexOf(last[last.length - 1]) + 1) last.push(day);
    else runs.push([day]);
  }
  const parts = runs.flatMap((run) =>
    run.length >= 3 ? [`${RURAL_DAY_NAME[run[0]]} a ${RURAL_DAY_NAME[run[run.length - 1]]}`] : run.map((d) => RURAL_DAY_NAME[d]),
  );
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

/**
 * Filas del horario de la semana: los días con las mismas salidas en los dos
 * sentidos van juntos («lunes a viernes»), en el orden de la semana.
 */
export function weeklyRows(
  outbound: readonly RuralDepartures[],
  inbound: readonly RuralDepartures[],
): Array<{ days: RuralDay[]; outbound: string[]; inbound: string[] }> {
  const rows: Array<{ days: RuralDay[]; outbound: string[]; inbound: string[]; key: string }> = [];
  for (const day of RURAL_DAYS) {
    const out = departuresOn(outbound, day);
    const back = departuresOn(inbound, day);
    if (out.length === 0 && back.length === 0) continue;
    const key = `${out.join(',')}|${back.join(',')}`;
    const row = rows.find((r) => r.key === key);
    if (row) row.days.push(day);
    else rows.push({ days: [day], outbound: out, inbound: back, key });
  }
  return rows.map(({ days, outbound: out, inbound: back }) => ({ days, outbound: out, inbound: back }));
}

/** «$1.000». */
export function formatClp(clp: number): string {
  return `$${clp.toLocaleString('es-CL')}`;
}
