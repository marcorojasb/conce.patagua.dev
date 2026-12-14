// Error de los minutos de la app de ejemplo, para pruebas y smokes
// (/api/app-error, como lo deja el Worker). Las tablas por tipo de día, bloque
// de horas y plazo son las que midió el recolector con el 6 al 9-12-2026
// (lib/app-error.ts sobre una copia de Neon: el sábado, sin días propios,
// lleva lo de todos); las líneas y los paraderos son unos pocos de esa misma
// medición: las líneas de los ejemplos de llegadas (30Q y 62H), la 201 y la
// 401, que llegan antes de lo anunciado, la 50S y la 90X, que llegan
// después, y los paraderos del 30Q y la 62H junto a Plaza Perú (el de
// Arturo Prat esq. Hipermercado Líder es donde la app es más optimista). Cada
// línea lleva en el comentario el servicio de la fuente. Los días son los
// cuatro antes de `nowMs`.
// Sin imports del visor: lo leen también los scripts de Playwright.

export interface AppErrorFixture {
  network: string;
  at: string | null;
  days: string[];
  bands: number[];
  hours: number[];
  bias: number[][][];
  typical: number[][][];
  p90: number[][][];
  n: number[][][];
  lines: { route: string; directionId: 0 | 1; universal: boolean; bias: number[] }[];
  stops: Record<string, number[]>;
  visor: { bias: number[][][]; typical: number[][][]; p90: number[][][]; n: number[][][]; days: number[][][] } | null;
}

// Por tipo de día (0 hábil, 1 sábado, 2 domingo o festivo), bloque de horas (antes de las 6, desde las 6, 9, 12, 15, 17 y 20) y plazo.
const BIAS = [
  [[-0.2, -1, -1.7, -3.3, -6.2], [0, -0.1, -0.1, -0.6, -1.5], [0, 0.1, 0, 0, -0.3], [0.4, 0.6, 0.8, 1.3, 1.7], [0.3, 0.3, 0.4, 0.9, 1.2], [0.4, 0.6, 0.8, 1.7, 2.4], [0, 0.1, 0, 0.1, -0.4]],
  [[-0.6, -1.2, -1.5, -2.9, -6.2], [-0.2, -0.3, -0.3, -1, -1.9], [0, 0.1, 0, -0.2, -0.8], [0.2, 0.3, 0.3, 0.7, 0.4], [0.2, 0.3, 0.3, 0.9, 0.8], [0.2, 0.5, 0.5, 1.2, 1.4], [0.1, 0.1, 0.1, 0.3, -0.1]],
  [[-0.7, -1.2, -1.5, -2, -6.2], [-0.2, -0.4, -0.6, -1.2, -2.5], [-0.1, -0.1, 0, -0.2, -1.1], [0.1, 0.1, 0.3, 0.7, 0.4], [0.1, 0.2, 0.3, 0.9, 0.8], [0.1, 0.1, 0.4, 1.2, 1.4], [0.2, 0.1, 0.4, 1.1, 1.4]],
];
const TYPICAL = [
  [[0.6, 1.6, 1.8, 2.8, 4.1], [0.7, 1.1, 1.5, 2.4, 3.4], [0.7, 1.1, 1.6, 2.3, 3], [0.8, 1.3, 1.9, 2.8, 3.6], [0.7, 1.2, 1.7, 2.5, 3.3], [0.8, 1.3, 1.9, 2.8, 3.7], [0.7, 1.3, 1.9, 2.8, 3.8]],
  [[0.6, 1.5, 2.2, 3.2, 5.6], [0.6, 1, 1.5, 2.2, 2.9], [0.7, 1.1, 1.6, 2.3, 3], [0.8, 1.2, 1.9, 2.7, 3.4], [0.8, 1.2, 1.7, 2.5, 3.1], [0.8, 1.3, 1.9, 2.7, 3.6], [0.8, 1.3, 1.9, 3, 4.2]],
  [[0.7, 1.2, 2.4, 3.2, 6.2], [0.6, 1, 1.5, 2.2, 2.9], [0.6, 1.1, 1.6, 2.3, 3], [0.8, 1.2, 1.7, 2.5, 3], [0.8, 1.2, 1.7, 2.5, 3.1], [0.8, 1.2, 1.8, 2.7, 3.3], [0.8, 1.3, 2.2, 3.4, 4.7]],
];
const P90 = [
  [[1.2, 3.1, 3.8, 6, 8.8], [1.9, 2.9, 4, 5.9, 8.4], [1.9, 3, 4.3, 5.9, 8.2], [4.8, 5.3, 7.5, 8.2, 11.1], [2.7, 4, 5.2, 6.7, 8.7], [3.3, 5.3, 6.4, 8.2, 10.1], [2, 3.5, 4.6, 6.5, 8.7]],
  [[1.3, 2.9, 4.3, 6.5, 9.8], [1.8, 3, 4.3, 5.8, 7.4], [2, 3, 4.3, 6.1, 8.2], [3.3, 5.2, 6.1, 7.2, 9.4], [2.4, 3.3, 4.9, 7, 8.3], [3.1, 4.8, 6.2, 7.9, 10.1], [2.2, 3.5, 4.6, 6.9, 9.5]],
  [[1.3, 1.9, 6.2, 7.2, 9.8], [1.6, 3.2, 4.4, 5.8, 7.4], [2, 3.2, 4.3, 6.1, 8.2], [2.6, 3.5, 4.8, 6.8, 7.8], [2.4, 3.3, 4.9, 7, 8.3], [2.6, 3.5, 5.3, 6.9, 8.5], [3.3, 4.5, 6.9, 9.5, 12.4]],
];
const N = [
  [[34, 64, 143, 352, 381], [4082, 6401, 10774, 17557, 9665], [5630, 8408, 13895, 21499, 9638], [6259, 9037, 14695, 21194, 9845], [3815, 5829, 9329, 14653, 6700], [5696, 8628, 13027, 19915, 9857], [10327, 14660, 21912, 36054, 27233]],
  [[37, 66, 151, 377, 408], [4767, 7564, 12769, 21154, 12536], [7212, 10909, 18075, 28644, 14501], [8067, 11613, 18828, 27945, 13983], [5102, 7614, 12469, 20094, 10112], [7303, 11055, 17148, 26903, 14593], [11603, 16521, 24828, 41294, 30742]],
  [[3, 2, 8, 25, 27], [685, 1163, 1995, 3597, 2871], [1582, 2501, 4180, 7145, 4863], [1808, 2576, 4133, 6751, 4138], [1287, 1785, 3140, 5441, 3412], [1607, 2427, 4121, 6988, 4736], [1276, 1861, 2916, 5240, 3509]],
];

const LINES: AppErrorFixture['lines'] = [
  { route: '30QE', directionId: 0, universal: false, bias: [0.4, 0.6, -0.4, -1.8, -2.4] }, // 30Q
  { route: '62HM', directionId: 0, universal: false, bias: [-0.5, -0.7, -0.9, -0.7, -0.2] }, // 62H
  { route: '201', directionId: 0, universal: false, bias: [-0.2, -0.5, -1.3, -4.5, -6.5] }, // 201I
  { route: '201', directionId: 0, universal: true, bias: [-0.2, -0.6, -0.3, -4.3, -5.9] }, // 201AUI
  { route: '401', directionId: 0, universal: false, bias: [-0.8, -1.5, -2.2, -3.7, -5.8] }, // 401I
  { route: '50SU', directionId: 0, universal: false, bias: [0, -0.5, 2.5, 6.5, 11.2] }, // 50S
  { route: '90YX', directionId: 1, universal: false, bias: [0.7, 3, 3.3, 5.9, 11.2] }, // 90X
];

const STOPS: Record<string, number[]> = {
  '49311': [1.7, 4.2, 5.3, 3.6, 1.5], // Arturo Prat esq. Hipermercado Líder
  '49310': [0.6, 2.2, 2.5, 2.4, 0.6], // Plaza España
  '39633': [0.7, 2.3, 3.9, 3, 0.8], // Arturo Prat esq. Los Carrera
  '39634': [0.5, 2.1, 4, 3.2, 0.7], // Arturo Prat esq. Las Heras
  '35797': [1.2, 1, 0.4, 0.3, 0.6], // Carrera - Angol
  '39778': [0, -0.2, -0.2, -0.2, -0.2], // Las Heras Poniente esq. Arturo Prat
};

// Los minutos del visor (lib/visor-eta.ts del recolector) en las mismas
// micros: lo medido la tarde-noche del viernes 11-12-2026 desde las 17:40, el
// primer día con ellos (un día: `days` 1). El atraso es el de cada bloque (17
// y 20 h); el error típico, el del 90 % y las micros medidas, los de toda la
// tarde-noche en los dos. Los otros bloques, sin dato; el sábado y el
// domingo, sin días propios, sin dato (el recolector no los rellena con los
// de otro tipo de día).
const VISOR_EVENING = {
  bias: [
    [0, -0.1, -0.2, -0.4, -0.9],
    [0, -0.1, -0.1, -0.4, -0.8],
  ],
  typical: [0.4, 0.7, 1.1, 1.7, 2.5],
  p90: [1.6, 2.6, 3.5, 5.1, 6.7],
  n: [23181, 32681, 48386, 77376, 55275],
};
const NO_DATA = [0, 0, 0, 0, 0];
const visorGrid = (evening: (block: 0 | 1) => number[]) =>
  Array.from({ length: 3 }, (_, t) => Array.from({ length: 7 }, (_, h) => (t === 0 && h >= 5 ? evening(h === 5 ? 0 : 1) : NO_DATA)));
const VISOR: NonNullable<AppErrorFixture['visor']> = {
  bias: visorGrid((block) => VISOR_EVENING.bias[block]),
  typical: visorGrid(() => VISOR_EVENING.typical),
  p90: visorGrid(() => VISOR_EVENING.p90),
  n: visorGrid(() => VISOR_EVENING.n),
  days: visorGrid(() => [1, 1, 1, 1, 1]),
};

const chileDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });

export function appErrorFixture(nowMs: number): AppErrorFixture {
  return {
    network: 'fixture',
    at: new Date(nowMs - 5 * 3_600_000).toISOString(),
    days: [4, 3, 2, 1].map((back) => chileDay.format(new Date(nowMs - back * 86_400_000))),
    bands: [2, 5, 10, 20],
    hours: [6, 9, 12, 15, 17, 20],
    bias: BIAS,
    typical: TYPICAL,
    p90: P90,
    n: N,
    lines: LINES,
    stops: STOPS,
    visor: VISOR,
  };
}

/** Sin medición: el planificador vuelve al error fijo por plazo. */
export function emptyAppError(): AppErrorFixture {
  return { network: 'fixture', at: null, days: [], bands: [], hours: [], bias: [], typical: [], p90: [], n: [], lines: [], stops: {}, visor: null };
}
