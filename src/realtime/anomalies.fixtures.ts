// Detecciones de ejemplo para pruebas, smokes y capturas (/api/anomalies, como
// lo deja el Worker). anomaliesFixture no sale de una evaluación real: son
// trechos y líneas reales del visor con cifras como las que pide cada regla
// (un taco, al menos 3 micros a 70 % o menos de lo común; una línea que no
// pasa, mucho más que su intervalo común), para que cada caso del visor tenga
// su ejemplo. Paicaví hacia el centro, de Paredes a General Cruz (3 tramos,
// 33 líneas), y 21 de Mayo en Laguna Redonda (2 tramos); la 62M y la 11Q no
// pasan (ninguna de las dos va sin GPS en gps-alerts.fixtures.ts); el taco de
// 21 de Mayo y la 11Q se juzgaron con pocos días de su tipo (1 y 2: «pocos
// días medidos»), los demás con 4 o 5; el de Paicaví se repite (el día
// anterior de su tipo y el tercero antes de hoy: «Se repite · ayer y el
// jueves 10» un martes); la 24F va sin GPS (la app también lo dice), y los
// buses con acceso universal de la 201, que la fuente sigue aparte, tampoco
// (el visor no los dice).
//
// replayAnomaliesFixture sí es real: la evaluación con más tacos a la vez de
// la repetición del viernes 11-12-2026 a las 18:15 (scripts/replay-anomalies.ts
// del recolector, reglas del 13-12-2026, lo normal del 9 y el 10): 10 trechos
// y 13 tramos, Autopista Concepción–Talcahuano, Gran Bretaña, Camino a Penco,
// Pedro Aguirre Cerda, el centro. Sin líneas: esa tarde no hubo ninguna que no
// pasara, y las sin GPS el visor no las dice.
// Sin imports del visor: lo leen también los scripts de Playwright.

export interface AnomaliesFixtureTaco {
  segments: string[];
  from: string;
  to: string;
  meters: number;
  kmh: number;
  typicalKmh: number;
  micros: number;
  of: number;
  since: string;
  routes: string[];
  /** Días de su tipo que respaldan lo normal (desde el 13-12-2026; sin él, una evaluación de antes). */
  days?: number;
  /** Días anteriores de su tipo con un taco ahí a esta hora (desde el 18-12-2026). */
  repeats?: string[];
}

export interface AnomaliesFixtureLine {
  route: string;
  directionId: 0 | 1;
  universal: boolean;
  kind: 'sin-gps' | 'no-pasa';
  since: string;
  expectedMicros: number;
  gpsNow: number;
  minutes: number | null;
  typicalMinutes: number | null;
  days?: number;
}

export interface AnomaliesFixture {
  network: string;
  at: string | null;
  outage: boolean;
  tacos: AnomaliesFixtureTaco[];
  lines: AnomaliesFixtureLine[];
}

const MIN = 60_000;
const DAY = 1440 * MIN;

const chileDay = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });

/** La fecha de Chile («2026-12-14») y su tipo de día (0 hábil, 1 sábado, 2 domingo; sin feriados). */
function chileDayOf(ms: number): { date: string; type: number } {
  const parts = Object.fromEntries(chileDay.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, type: parts.weekday === 'Sat' ? 1 : parts.weekday === 'Sun' ? 2 : 0 };
}

/** Los días anteriores del mismo tipo que el de `nowMs` (el primero es el más reciente), los de los lugares `nth` (1 es el anterior). */
function daysOfTypeBefore(nowMs: number, nth: readonly number[]): string[] {
  const { type } = chileDayOf(nowMs);
  const out: string[] = [];
  for (let back = 1; back <= 21 && out.length < Math.max(...nth); back++) {
    const day = chileDayOf(nowMs - back * DAY);
    if (day.type === type) out.push(day.date);
  }
  return nth.map((n) => out[n - 1]).filter(Boolean);
}

/** Las líneas que pasan por todo Paicaví de Paredes a General Cruz, hacia el centro. */
const PAICAVI_ROUTES = [
  '10AN', '10BO', '10CP', '10DM', '10JL', '10TK', '11EQ', '11FR', '11M', '13GS', '14HT', '16HK', '16IV', '20JL', '20NF', '20TM', '20VA',
  '20ZW', '30NC', '40GN', '41QV', '42FW', '50S-Y', '50SU', '50YP', '60XL', '60YK', '70H-Y', '70KH', '80JQ', '80KH', '80LZ', 'B02',
];

/** Las que pasan por 21 de Mayo de Argomedo a Magallanes. */
const VEINTIUNO_ROUTES = [
  '12QA', '12RB', '201', '23AQ', '30MB', '30NC', '30QE', '30RD', '30ZH', '31DF', '32EG', '32JK', '40BP', '41CR', '42UH', '43JT', '44AB',
  '44EU', '50SU', '50YP', '52AD', '56VO', '60XL', '60YK', '62HM', '62ON', '65ER', '70I', '70J', '70KH', '71ZI', '81SC',
];

/** Una evaluación de hace 2 min con dos tacos, dos líneas que no pasan y una sin GPS. */
export function anomaliesFixture(nowMs: number): AnomaliesFixture {
  const ago = (minutes: number) => new Date(nowMs - minutes * MIN).toISOString();
  return {
    network: 'fixture',
    at: ago(2),
    outage: false,
    tacos: [
      {
        segments: ['39615>39616', '39616>39617', '39617>39618'],
        from: '39615',
        to: '39618',
        meters: 815,
        kmh: 6.8,
        typicalKmh: 18.6,
        micros: 5,
        of: 6,
        since: ago(24),
        routes: PAICAVI_ROUTES,
        days: 4,
        repeats: daysOfTypeBefore(nowMs, [1, 3]),
      },
      {
        segments: ['39637>49317', '49317>49318'],
        from: '39637',
        to: '49318',
        meters: 468,
        kmh: 9.4,
        typicalKmh: 24.1,
        micros: 3,
        of: 4,
        since: ago(11),
        routes: VEINTIUNO_ROUTES,
        days: 1,
      },
    ],
    lines: [
      { route: '24MF', directionId: 1, universal: false, kind: 'sin-gps', since: ago(22), expectedMicros: 4.2, gpsNow: 0, minutes: null, typicalMinutes: null, days: 4 },
      { route: '62HM', directionId: 1, universal: false, kind: 'no-pasa', since: ago(9), expectedMicros: 6.4, gpsNow: 3, minutes: 38, typicalMinutes: 9.2, days: 5 },
      { route: '11EQ', directionId: 1, universal: false, kind: 'no-pasa', since: ago(4), expectedMicros: 5.1, gpsNow: 4, minutes: 27, typicalMinutes: 7.5, days: 2 },
      // 201AUR: los buses con acceso universal de la 201.
      { route: '201', directionId: 1, universal: true, kind: 'no-pasa', since: ago(30), expectedMicros: 1.1, gpsNow: 1, minutes: 74, typicalMinutes: 21, days: 5 },
    ],
  };
}

/** La fuente no manda el GPS de la mayoría de las líneas que suelen tenerlo: no se dice línea por línea. */
export function outageAnomaliesFixture(nowMs: number): AnomaliesFixture {
  return { network: 'fixture', at: new Date(nowMs - 2 * MIN).toISOString(), outage: true, tacos: [], lines: [] };
}

/** Sin evaluación reciente: lo que responde el Worker cuando los detectores no evaluaron en 15 min. */
export function emptyAnomalies(): AnomaliesFixture {
  return { network: 'fixture', at: null, outage: false, tacos: [], lines: [] };
}

/** Un taco de la repetición, con `since` en minutos antes de la evaluación. */
type ReplayTaco = Omit<AnomaliesFixtureTaco, 'since'> & { sinceMin: number };

/** Los 10 trechos del viernes 11-12-2026 a las 18:15, como los dejó el recolector (ver arriba). */
const FRIDAY_PEAK: readonly ReplayTaco[] = [
  { segments: ['8921285>38532', '38532>38533'], from: '8921285', to: '38533', meters: 847, kmh: 18.2, typicalKmh: 42.2, micros: 46, of: 48, sinceMin: 65, days: 2,
    routes: ['02LH', '10AN', '10BO', '10CP', '10DM', '10JL', '10TK', '11C', '11EQ', '11FR', '13GS', '14HT', '16HK', '16IV', '20JL', '20NF', '20TM', '20VA', '20ZW', '30QE', '30ZH', '50SU', '70KH', '80J-Y', '80JQ', '80KH', '80LZ'] },
  { segments: ['42210>42215', '42215>42216'], from: '42210', to: '42216', meters: 1107, kmh: 18.3, typicalKmh: 51.6, micros: 28, of: 28, sinceMin: 15, days: 2,
    routes: ['10AN', '10CP', '10DM', '10JL', '10TK', '11EQ', '11M', '12QA', '13GS', '14HT', '16HK', '16IV', '17OX', '80JQ', '80KH', '81SC'] },
  { segments: ['49346>49347', '49347>49348'], from: '49346', to: '49348', meters: 1375, kmh: 4, typicalKmh: 55.7, micros: 6, of: 6, sinceMin: 10, days: 2,
    routes: ['12QA', '12RB', '30MB', '30NC', '81SC'] },
  { segments: ['42247>42248'], from: '42247', to: '42248', meters: 235, kmh: 11.1, typicalKmh: 24.9, micros: 9, of: 12, sinceMin: 5, days: 2,
    routes: ['02C-Y', '11FR', '12QA', '12RB', '32JK', '50YP', '62HM', '62ON'] },
  { segments: ['42249>42250'], from: '42249', to: '42250', meters: 808, kmh: 11.3, typicalKmh: 28.4, micros: 9, of: 9, sinceMin: 65, days: 2,
    routes: ['02C-Y', '11FR', '32JK', '50YP', '62HM', '62ON'] },
  { segments: ['44897>40993'], from: '44897', to: '40993', meters: 1249, kmh: 15.8, typicalKmh: 37.5, micros: 45, of: 59, sinceMin: 25, days: 2,
    routes: ['02LH', '10AN', '10BO', '10CP', '10DM', '10JL', '10TK', '11EQ', '11FR', '11M', '13GS', '14HT', '16HK', '16IV', '20JL', '20NF', '20TM', '20VA', '20ZW', '30NC', '50S-Y', '50SU', '50YP', '70H-Y', '70KH', '80JQ', '80KH', '80LZ'] },
  { segments: ['51099>51100'], from: '51099', to: '51100', meters: 992, kmh: 21.7, typicalKmh: 35.6, micros: 20, of: 33, sinceMin: 10, days: 2,
    routes: ['17AW', '17MC', '30MB', '30NC', '30QE', '30RD', '30ZH', '31DF', '32EG', '32JK', '401', '411', '421', '62HM'] },
  { segments: ['35783>31013'], from: '35783', to: '31013', meters: 174, kmh: 1.1, typicalKmh: 7.9, micros: 7, of: 7, sinceMin: 5, days: 2,
    routes: ['20TM', '20ZW', '22JO', '23NT'] },
  { segments: ['35859>35665'], from: '35859', to: '35665', meters: 160, kmh: 2.4, typicalKmh: 18.5, micros: 12, of: 12, sinceMin: 25, days: 2,
    routes: ['22XE', '23AQ', '24MF', '24TR', '40GN'] },
  { segments: ['35700>35701'], from: '35700', to: '35701', meters: 143, kmh: 3.4, typicalKmh: 6.5, micros: 38, of: 51, sinceMin: 20, days: 2,
    routes: ['23AQ', '40BP', '41CR', '41QV', '42FW', '43JT', '52AD', '60XL', '60YK', '60ZM', '62ON', '63KP', '65DQ', '65ER', '65FS', '70F', '70F-Y', '70G', '70H-Y', '70KH', '71ZI', '90EJ', '90YX'] },
];

/** La punta de la tarde del viernes 11-12-2026 (repetida con las reglas del 13), como si fuera de hace 2 min. */
export function replayAnomaliesFixture(nowMs: number): AnomaliesFixture {
  const at = nowMs - 2 * MIN;
  return {
    network: 'fixture',
    at: new Date(at).toISOString(),
    outage: false,
    tacos: FRIDAY_PEAK.map(({ sinceMin, ...taco }) => ({ ...taco, since: new Date(at - sinceMin * MIN).toISOString() })),
    lines: [],
  };
}
