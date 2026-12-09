// Los horarios GTFS (stop_times, frequencies) y las ventanas de operación son
// hora de Chile continental. `Date#getHours()`/`getDay()` usan la zona del
// navegador, así que un visitante fuera de Chile (o CI en UTC) vería el día y
// la hora corridos. Intl resuelve la hora de pared en America/Santiago,
// incluido el cambio CLT (-04) / CLST (-03).

const chileFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Santiago',
  hourCycle: 'h23',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

export interface ChileClock {
  /** 0=lunes..6=domingo (mismo orden que RouteSchedule y STOP_FREQUENCY). */
  day: number;
  /** Minutos desde la medianoche en Chile; los segundos van como fracción. */
  minutes: number;
}

export function chileClock(date: Date): ChileClock {
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of chileFormatter.formatToParts(date)) {
    if (part.type === 'weekday') day = WEEKDAY_INDEX[part.value] ?? 0;
    else if (part.type === 'hour') hour = Number(part.value) % 24; // algunos motores emiten "24" a medianoche
    else if (part.type === 'minute') minute = Number(part.value);
    else if (part.type === 'second') second = Number(part.value);
  }
  return { day, minutes: hour * 60 + minute + second / 60 };
}

const chileDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santiago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Fecha de pared en Chile como "YYYY-MM-DD" (para comparar con fechas de un cronograma). */
export function chileDate(date: Date): string {
  const parts = Object.fromEntries(chileDateFormatter.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** La fecha de Chile `isoDate` corrida `days` días ("2026-12-09", 1 → "2026-12-10"). */
export function shiftIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * El instante en que en Chile es `isoDate` a los `minutes` del día (hora de
 * pared, con el cambio de hora). En la hora que se salta al adelantar el
 * reloj, la siguiente que existe.
 */
export function chileWallTime(isoDate: string, minutes: number): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  const wall = Date.UTC(year, month - 1, day, 0, Math.round(minutes));
  for (const offsetHours of [3, 4]) {
    const date = new Date(wall + offsetHours * 3_600_000);
    if (chileDate(date) === isoDate && Math.round(chileClock(date).minutes) === Math.round(minutes)) return date;
  }
  return new Date(wall + 3 * 3_600_000);
}

/**
 * Feriados legales de Chile hasta julio de 2027 (Ley 2.977 y sus
 * modificaciones; Viernes y Sábado Santo según la Pascua; la Ley 19.668 corre
 * San Pedro y San Pablo al lunes y la Ley 21.357 fija el Día de los Pueblos
 * Indígenas en el solsticio de invierno). Solo sirven para que en un festivo
 * la 201 vaya con la lista de los festivos del operador (la del domingo, igual
 * el martes festivo 8-12-2026) y no con la de su día de la semana. Ninguno cae
 * en domingo hasta entonces. data:validate avisa antes de que se acabe la lista.
 */
export const CHILE_HOLIDAYS: readonly string[] = [
  '2026-12-08', // Inmaculada Concepción
  '2026-12-25', // Navidad
  '2027-01-01', // Año Nuevo
  '2027-03-26', // Viernes Santo
  '2027-03-27', // Sábado Santo
  '2027-05-01', // Día del Trabajo (sábado)
  '2027-05-21', // Glorias Navales
  '2027-06-21', // Pueblos Indígenas (solsticio)
  '2027-06-28', // San Pedro y San Pablo (29-jun, martes, corrido al lunes)
  '2027-07-16', // Virgen del Carmen
];
const HOLIDAY_SET = new Set(CHILE_HOLIDAYS);

/** El día de pared en Chile de `date`, corrido `offsetDays` días, es feriado de la lista. */
export function isChileHoliday(date: Date, offsetDays = 0): boolean {
  const [year, month, day] = chileDate(date).split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + offsetDays)).toISOString().slice(0, 10);
  return HOLIDAY_SET.has(shifted);
}

/**
 * Días de la semana (0 = lunes) que son feriado entre ayer y dentro de cinco
 * días, en Chile. Son siete fechas seguidas, así que cada día de la semana
 * nombra una sola: el de ayer cubre los viajes de anoche que pasan de las
 * 24:00 y los siguientes, la próxima salida.
 */
export function holidayWeekdaysAround(date: Date): number[] {
  const [year, month, day] = chileDate(date).split('-').map(Number);
  const out: number[] = [];
  for (let offset = -1; offset <= 5; offset++) {
    const shifted = new Date(Date.UTC(year, month - 1, day + offset));
    if (HOLIDAY_SET.has(shifted.toISOString().slice(0, 10))) out.push((shifted.getUTCDay() + 6) % 7);
  }
  return out;
}

/** Meses abreviados de las fechas cortas («1 dic», «14 oct 2026»), sin punto como en el wiki. */
export const MONTH_ABBREVIATIONS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * La única forma de escribir una fecha en el visor (hoja de estilo de textos
 * del manual): "2026-12-01" → «1 dic 2026», "2025-04" → «abr 2025». Antes
 * convivían «1-12-2026», «01-12-2026», «1-dic-2026» y «1 dic 2026». El wiki
 * cita sus fuentes con la suya («1-dic-2026»).
 */
export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  const month = MONTH_ABBREVIATIONS[Number(m) - 1] ?? m;
  return d ? `${Number(d)} ${month} ${y}` : `${month} ${y}`;
}

/**
 * Una fecha del visor dentro de un texto («23 feb 2025»), en un grupo para
 * `split`: la ficha la envuelve en un span sin cortes de línea, y el informe de
 * datos saca de una fuente la fecha en que se leyó.
 */
export const VISOR_DATE_IN_TEXT = new RegExp(`(\\d{1,2} (?:${MONTH_ABBREVIATIONS.join('|')}) \\d{4})`);
