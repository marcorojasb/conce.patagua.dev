// Detecciones de ejemplo para pruebas, smokes y capturas (/api/anomalies, como
// lo deja el Worker). Los detectores del recolector hablan recién cuando lo
// normal junta días de su tipo (las líneas sin GPS desde el 11-12-2026; los
// tacos y las líneas que no pasan, desde el 15-12-2026), así que no salen de
// una evaluación real: son trechos y líneas reales del visor con cifras como
// las que pide cada regla (un taco, al menos 3 micros a 70 % o menos de lo
// común; una línea que no pasa, mucho más que su intervalo común). Paicaví
// hacia el centro, de Paredes a General Cruz (3 tramos, 33 líneas), y 21 de
// Mayo en Laguna Redonda (2 tramos); la 62M y la 11Q no pasan (ninguna de las
// dos va sin GPS en gps-alerts.fixtures.ts); el taco de 21 de Mayo y la 11Q se
// juzgaron con pocos días de su tipo (1 y 2: «pocos días medidos»), los demás
// con 4 o 5; la 24F va sin GPS (la app
// también lo dice), y los buses con
// acceso universal de la 201, que la fuente sigue aparte, tampoco (el visor
// no los dice).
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

/** Las líneas que pasan por todo Paicaví de Paredes a General Cruz, hacia el centro. */
const PAICAVI_ROUTES = [
  '10AN', '10BO', '10CP', '10DM', '10JL', '10TK', '11EQ', '11FR', '11M', '13GS', '14HT', '16HK', '16IV', '20JL', '20NF', '20TM', '20VA',
  '20ZW', '30NC', '40GN', '41QV', '42FW', '50S-Y', '50SU', '50YP', '60XL', '60YK', '70H-Y', '70KH', '80H', '80Q', '80Z', 'B02',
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
