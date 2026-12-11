// Sentidos sin GPS según la app de ejemplo, para pruebas y smokes
// (/api/gps-alerts, como lo deja el Worker): la última de las primeras rondas
// de toda la red que juntaron las «Alerta GPS» (9-12-2026, 22:25 en Chile,
// informe «recoleccion» del recolector), con la ronda llevada a 3 minutos
// antes de `nowMs`. Cada línea lleva en el comentario el servicio de la fuente.
// Esa noche la ronda todavía no contaba las micros con GPS de cada sentido:
// van en 0, salvo la 201 (la única que esa noche tenía micros con GPS en la
// misma ronda). Dos sentidos van parciales (la app lo dijo en una parte de sus
// paraderos), como salen a veces: el visor no los da por sin GPS.
// Sin imports del visor: lo leen también los scripts de Playwright.

export interface GpsAlertsFixtureLine {
  route: string;
  directionId: 0 | 1;
  universal: boolean;
  stops: number;
  of: number | null;
  gps: number | null;
}

export interface GpsAlertsFixture {
  network: string;
  at: string | null;
  answered: number;
  lines: GpsAlertsFixtureLine[];
}

const MIN = 60_000;

/** [código de la línea, sentido, paraderos que lo dijeron, de los consultados por donde pasa, micros con GPS en la ronda] */
type Row = [route: string, directionId: 0 | 1, stops: number, of: number, gps: number];

const ROWS: Row[] = [
  ['10BO', 0, 114, 114, 0], // 10B
  ['10BO', 1, 96, 104, 0], // 10O
  ['10CP', 0, 134, 134, 0], // 10C
  ['10DM', 1, 105, 109, 0], // 10M
  ['10JL', 0, 110, 110, 0], // 10J
  ['10TK', 0, 115, 115, 0], // 10T
  ['12QA', 0, 105, 105, 0], // 12Q
  ['12RB', 0, 105, 105, 0], // 12R
  ['13GS', 0, 88, 88, 0], // 13G
  ['14ZU', 0, 58, 68, 0], // 14Z
  ['16HK', 0, 96, 96, 0], // 16H
  ['16IV', 0, 100, 101, 0], // 16I
  ['17AW', 0, 86, 86, 0], // 17A
  ['17MC', 0, 16, 89, 0], // 17M, parcial
  ['17OX', 0, 79, 79, 0], // 17O
  ['18PY', 0, 93, 105, 0], // 18P
  ['201', 0, 51, 52, 1], // 201I
  ['201', 1, 42, 41, 1], // 201R
  ['22KD', 0, 59, 59, 0], // 22K
  ['22RC', 0, 70, 70, 0], // 22R
  ['22SN', 0, 63, 63, 0], // 22S
  ['24MF', 1, 61, 61, 0], // 24F
  ['40GN', 0, 75, 75, 0], // 40G
  ['411', 1, 76, 76, 0], // 411R
  ['41CR', 0, 72, 72, 0], // 41C
  ['41QV', 0, 59, 59, 0], // 41Q
  ['421', 1, 69, 69, 0], // 421R
  ['50SU', 0, 49, 49, 0], // 50S
  ['50YP', 0, 73, 73, 0], // 50Y
  ['52AD', 0, 75, 75, 0], // 52A
  ['56VO', 0, 75, 75, 0], // 56V
  ['60YK', 0, 87, 92, 0], // 60Y
  ['63IG', 0, 48, 48, 0], // 63I
  ['63KP', 1, 13, 48, 0], // 63P, parcial
];

export function gpsAlertsFixture(nowMs: number): GpsAlertsFixture {
  return {
    network: 'fixture',
    at: new Date(nowMs - 3 * MIN).toISOString(),
    answered: 2_093,
    lines: [
      ...ROWS.map(([route, directionId, stops, of, gps]) => ({ route, directionId, universal: false, stops, of, gps })),
      // 201AUR: los buses con acceso universal de la 201, que la fuente sigue aparte.
      { route: '201', directionId: 1, universal: true, stops: 45, of: 41, gps: 0 },
    ],
  };
}

/** Sin ronda reciente: lo que responde el Worker cuando el recolector no tiene una lista de hace menos de 15 min. */
export function emptyGpsAlerts(): GpsAlertsFixture {
  return { network: 'fixture', at: null, answered: 0, lines: [] };
}
