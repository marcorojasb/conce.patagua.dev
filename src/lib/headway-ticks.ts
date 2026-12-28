// Las rayas de «cada cuánto pasa» (ui/headway-ticks.tsx), en minutos desde el
// comienzo de una hora: la primera a medio intervalo, porque la espera al
// llegar cualquiera es esa, y las demás a un intervalo entero.

const HOUR = 60;
/** Más juntas que esto las rayas se tocan: de ahí para abajo se dibujan así, y la cifra dice el resto. */
const MIN_GAP = 3;

export function headwayTicks(minutes: number): number[] {
  if (!Number.isFinite(minutes) || minutes <= 0) return [];
  const gap = Math.max(minutes, MIN_GAP);
  // Más de una hora entre una y otra: una raya al final dice «a lo más una».
  if (gap / 2 >= HOUR) return [HOUR - 1];
  const ticks: number[] = [];
  for (let at = gap / 2; at < HOUR; at += gap) ticks.push(Math.round(at * 10) / 10);
  return ticks;
}
