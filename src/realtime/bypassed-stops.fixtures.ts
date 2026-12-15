// Paraderos por donde las micros van por otra calle, de ejemplo, para pruebas
// y smokes (/api/bypassed-stops, como lo deja el Worker). Son los pares que
// la medición del recolector marcó la noche del 9-12-2026 (17:30 a 23:15 en
// Chile, con el GPS cada 30 s; lib/bypass.ts del recolector sobre una copia
// de Neon), como si se hubieran repetido dos días: los días son anteayer y
// ayer de `nowMs` y las micros, las de esa noche (por otra calle y las que
// pasaron por el paradero o a menos de 50 m). Cada línea lleva en el
// comentario el servicio de la fuente. La lista real empieza a salir el
// 12-12-2026, con el 10 y el 11 procesados.
// Sin imports del visor: lo leen también los scripts de Playwright.

export interface BypassedStopsFixtureStop {
  stop: string;
  days: number;
  of: number;
  micros: number;
  passed: number;
  last: string;
}

export interface BypassedStopsFixture {
  network: string;
  at: string | null;
  days: string[];
  lines: { route: string; directionId: 0 | 1; stops: BypassedStopsFixtureStop[] }[];
}

/** [stop_id, micros por otra calle, micros que pasaron] */
type StopRow = [stop: string, micros: number, passed: number];
/** [código de la línea, sentido, paraderos en el orden del sentido] */
type Row = [route: string, directionId: 0 | 1, stops: StopRow[]];

/** Los mismos números en paraderos seguidos (las mismas micros). */
const same = (stops: string[], micros: number, passed = 0): StopRow[] => stops.map((stop) => [stop, micros, passed]);

const ROWS: Row[] = [
  // 401R: Portal, San Martín esq. Serrano, Serrano esq. Chacabuco.
  ['401', 1, same(['1566281', '42315', '35223'], 37)],
  ['411', 1, same(['1566281', '42315', '35223'], 6)], // 411R
  // Diego Portales: 11F, 12R, 14Z, 17A, 17M, 18P y 80L.
  ['11FR', 0, [['49281', 13, 0]]],
  ['12RB', 0, [['49281', 7, 1]]],
  ['14ZU', 0, [['49281', 13, 0]]],
  ['17AW', 0, [['49281', 11, 2]]],
  ['17MC', 0, [['49281', 4, 0]]],
  ['18PY', 0, [['49281', 8, 0]]],
  ['80LZ', 0, [['49281', 12, 0]]], // 80L
  ['72ZK', 1, [['90003', 11, 0]]], // 72K: Las Heras esq. Cardenio Avello
  ['41CR', 0, same(['38500', '35808'], 12)], // 41C: Carrera, Los Carrera esq. Fresia
  ['62ON', 1, [['40831', 13, 0]]], // 62N: Vilumilla esq. Maipú
  ['50SU', 1, same(['39397', '39398'], 17)], // 50U: Lago y Río Llanquihue
  ['16IV', 1, same(['43329', '43330', '43331', '43332', '42390', '43334'], 13)], // 16V
  ['17MC', 1, same(['91175', '34529', '51040', '51039', '51038', '51037', '51036'], 7)], // 17C: Cochrane
  ['17AW', 1, [...same(['91175', '34529', '51040', '51039'], 12, 1), ...same(['51038', '51037', '51036'], 13)]], // 17W
  // Caleta Los Lobos: 02A, 02K y 02L a la ida; 02D, 02P y 10P al regreso.
  ['02AD', 0, same(['40543', '40544', '16705477'], 3)],
  ['02KP', 0, same(['40543', '40544', '16705477'], 3)],
  ['02LH', 0, same(['40543', '40544', '16705477'], 2)],
  ['02AD', 1, same(['40351', '40352', '41970'], 3)],
  ['02KP', 1, same(['40351', '40352', '41970'], 2)],
  ['10CP', 1, [['41970', 2, 0]]],
];

const chileDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });

/** El día de Chile `days` días antes de `nowMs` ("YYYY-MM-DD"). */
function dayBefore(nowMs: number, days: number): string {
  return chileDay.format(new Date(nowMs - days * 86_400_000));
}

export function bypassedStopsFixture(nowMs: number): BypassedStopsFixture {
  const days = [dayBefore(nowMs, 2), dayBefore(nowMs, 1)];
  const last = days[1];
  return {
    network: 'fixture',
    // El recolector la arma de madrugada: unas horas antes de `nowMs`.
    at: new Date(nowMs - 3 * 3_600_000).toISOString(),
    days,
    lines: ROWS.map(([route, directionId, stops]) => ({
      route,
      directionId,
      stops: stops.map(([stop, micros, passed]) => ({ stop, days: 2, of: 2, micros, passed, last })),
    })),
  };
}

/** Sin lista (o vieja): lo que responde el Worker. */
export function emptyBypassedStops(): BypassedStopsFixture {
  return { network: 'fixture', at: null, days: [], lines: [] };
}
