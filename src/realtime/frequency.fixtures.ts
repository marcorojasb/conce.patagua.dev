// Frecuencia medida de ejemplo para pruebas y smokes (/api/frequency, como la
// deja el Worker). Los sentidos de MEASURED son los de verdad: el intervalo
// mediano entre micros y la espera media de las 9 franjas de /travel-times de
// producción del 11-12-2026 (día hábil, 21 días, 3 con datos), repetidas en
// cada hora como hace el Worker mientras el /service del recolector no tiene
// días. El resto de los sentidos de micro lleva un intervalo de 8 a 26 min
// según la línea (determinista) de 06:00 a 23:00 y nada de madrugada. El
// sábado las micros van 1,3 veces más espaciadas y el domingo 1,6.
// En día hábil, los sentidos que pasan por el paradero 37520 traen además la
// primera y la última pasada de ese paradero y de dos vecinos a cada lado,
// como las dio el /service de producción del 11-12-2026 (2 días hábiles):
// unos calzan, otros no (la última de 22XE#1 salta entre vecinos; 10TK#1 y
// 63IG#0 tienen paraderos con un solo día y 20NF#1 solo días sueltos).
// Sin imports del visor: lo leen también los scripts de Playwright.

import { GTFS_BUS_ROUTES } from '../data/gtfs-bus-routes.generated.ts';

const BANDS = [
  [0, 6],
  [6, 7],
  [7, 9],
  [9, 12],
  [12, 14],
  [14, 17],
  [17, 20],
  [20, 22],
  [22, 24],
] as const;

/** [sentido, intervalo mediano por franja (s), espera media por franja (s)]; 0 = menos de 8 intervalos. */
type Row = [key: string, h: number[], w: number[]];

const MEASURED: Row[] = [
  ['30QE#0', [572, 617, 765, 722, 758, 746, 822, 1586, 902], [285, 329, 456, 402, 539, 498, 605, 935, 978]],
  ['30QE#1', [0, 0, 710, 777, 709, 722, 756, 1229, 1439], [0, 0, 395, 462, 579, 512, 537, 774, 917]],
  ['17AW#0', [0, 602, 483, 484, 501, 509, 594, 1102, 3384], [0, 347, 297, 324, 391, 369, 405, 1275, 1670]],
  ['17AW#1', [0, 684, 565, 461, 446, 616, 537, 1104, 2980], [0, 436, 443, 354, 445, 458, 442, 885, 1486]],
  ['401#0', [355, 310, 275, 330, 268, 252, 296, 717, 2540], [185, 191, 215, 234, 201, 178, 267, 605, 1186]],
  ['401#1', [0, 1162, 401, 255, 255, 315, 283, 436, 742], [0, 517, 287, 182, 255, 215, 211, 322, 429]],
  ['201#0', [0, 815, 695, 1412, 1401, 1416, 1204, 2155, 3480], [0, 572, 1325, 1311, 1533, 1455, 1077, 1343, 1805]],
  ['201#1', [0, 1475, 1434, 1127, 2748, 1181, 829, 2394, 1872], [0, 711, 1058, 1291, 1697, 1265, 957, 1458, 1539]],
  ['62HM#0', [840, 736, 549, 634, 580, 737, 686, 1177, 3231], [429, 599, 417, 389, 429, 432, 458, 1033, 1828]],
  ['62HM#1', [0, 730, 595, 552, 574, 593, 723, 854, 1480], [0, 437, 460, 459, 486, 517, 599, 949, 1184]],
  ['11EQ#0', [0, 517, 546, 524, 566, 636, 735, 1161, 1198], [0, 412, 431, 396, 396, 502, 576, 715, 716]],
  ['13GS#0', [0, 275, 280, 308, 358, 344, 407, 575, 1262], [0, 204, 224, 239, 250, 248, 317, 569, 892]],
  ['10TK#0', [0, 766, 1563, 1845, 2053, 2183, 2396, 3581, 0], [0, 450, 1107, 1109, 1524, 1391, 1645, 1668, 0]],
  ['10TK#1', [0, 0, 0, 0, 0, 1237, 2401, 3341, 3264], [0, 0, 0, 0, 0, 1087, 1668, 1677, 2484]],
  ['81SC#0', [0, 1168, 1130, 1749, 2304, 2214, 3134, 3295, 3943], [0, 651, 751, 997, 1458, 1373, 1985, 2036, 1879]],
  ['52AD#0', [0, 0, 1122, 2140, 4394, 2472, 3449, 3490, 0], [0, 0, 1301, 1855, 2249, 1916, 1772, 2304, 0]],
  ['20VA#1', [0, 0, 828, 730, 752, 949, 914, 1876, 3965], [0, 0, 542, 524, 559, 701, 754, 1458, 2177]],
  ['20NF#1', [0, 0, 1278, 1545, 0, 1351, 1874, 0, 0], [0, 0, 644, 831, 0, 678, 1035, 0, 0]],
  ['20TM#1', [0, 0, 771, 727, 856, 931, 792, 3031, 2422], [0, 0, 521, 511, 585, 685, 662, 2026, 1706]],
  ['21QB#1', [0, 0, 467, 422, 455, 487, 527, 1149, 1992], [0, 0, 342, 246, 279, 304, 373, 682, 1014]],
  ['22RC#1', [0, 0, 990, 1019, 1096, 1154, 1219, 1888, 2657], [0, 0, 695, 695, 1116, 1119, 1077, 1336, 1463]],
  ['22KD#1', [0, 1100, 1118, 1376, 1286, 1520, 1489, 0, 0], [0, 535, 805, 920, 934, 1010, 1169, 0, 0]],
  ['22XE#1', [0, 0, 549, 430, 509, 496, 512, 576, 1023], [0, 0, 390, 313, 399, 324, 387, 394, 590]],
  ['24MF#1', [0, 1874, 435, 492, 492, 484, 536, 564, 0], [0, 906, 471, 299, 338, 317, 444, 414, 0]],
  ['40GN#0', [0, 630, 740, 773, 780, 830, 1129, 1316, 1674], [0, 528, 493, 606, 499, 521, 819, 850, 1777]],
  ['63IG#0', [0, 1221, 1371, 1185, 1212, 1221, 1520, 2490, 2978], [0, 607, 797, 689, 775, 704, 900, 1268, 1505]],
];

/** [sentido, paraderos, primera, última, días] alrededor del 37520, en minutos desde las 00:00. */
type EdgeRow = [key: string, s: string[], f: (number | null)[], l: (number | null)[], d: number[]];

const STOP_EDGES: EdgeRow[] = [
  ['10TK#1', ['45068', '45069', '37520', '37480', '20154'], [553, 531, 532, 556, 534], [1305, null, null, 1309, null], [2, 1, 1, 2, 1]],
  ['20VA#1', ['38281', '37506', '37520', '37470', '37477'], [456, 458, 459, 460, 461], [1329, 1330, 1332, 1334, 1335], [2, 2, 2, 2, 2]],
  ['20NF#1', ['38281', '37506', '37520', '37470', '37477'], [484, 486, 488, 491, 491], [null, null, null, null, null], [1, 1, 1, 1, 1]],
  ['20TM#1', ['38281', '37506', '37520', '37470', '37477'], [487, 488, 490, 492, 492], [1328, 1330, 1333, 1335, 1335], [2, 2, 2, 2, 2]],
  ['21QB#1', ['45064', '37506', '37520', '37470', '37477'], [429, 421, 424, 427, 428], [1333, 1335, 1338, 1342, 1342], [2, 2, 2, 2, 2]],
  ['22RC#1', ['45064', '37506', '37520', '37470', '37477'], [440, 442, 444, 445, 446], [1365, 1367, 1369, 1372, 1373], [2, 2, 2, 2, 2]],
  ['22KD#1', ['45064', '37506', '37520', '37470', '37477'], [413, 414, 416, 418, 418], [1357, 1359, 1361, 1366, 1366], [2, 2, 2, 2, 2]],
  ['22XE#1', ['45064', '37506', '37520', '37470', '37477'], [574, 522, 523, 471, 472], [1146, 1223, 1253, 1292, 1293], [2, 2, 2, 2, 2]],
  ['24MF#1', ['45064', '37506', '37520', '37470', '37477'], [388, 389, 391, 393, 393], [1276, 1277, 1281, 1284, 1284], [2, 2, 2, 2, 2]],
  ['40GN#0', ['38281', '37506', '37520', '37470', '37477'], [384, 385, 386, 389, 389], [1302, 1303, 1308, 1310, 1311], [2, 2, 2, 2, 2]],
  ['63IG#0', ['38281', '37506', '37520', '37470', '37477'], [401, 401, 404, 426, 427], [null, null, null, 1307, 1307], [1, 1, 1, 2, 2]],
];

export interface FrequencyFixtureDirection {
  h: number[];
  w: number[];
  s?: string[];
  f?: (number | null)[];
  l?: (number | null)[];
  d?: number[];
}

export interface FrequencyFixture {
  network: string;
  generatedAt: string | null;
  dayType: 0 | 1 | 2;
  window: number;
  days: number;
  source: 'service' | 'travel-times';
  directions: Record<string, FrequencyFixtureDirection>;
}

/** Un número fijo por texto, para repartir intervalos sin azar. */
function spread(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
}

const bandOf = (hour: number) => BANDS.findIndex(([from, to]) => hour >= from && hour < to);
const SCALE = { 0: 1, 1: 1.3, 2: 1.6 } as const;

function fixtureDirections(dayType: 0 | 1 | 2): Record<string, FrequencyFixtureDirection> {
  const scale = SCALE[dayType];
  const directions: Record<string, FrequencyFixtureDirection> = {};
  for (const route of GTFS_BUS_ROUTES) {
    for (const d of route.directions ?? []) {
      const key = `${route.ref}#${d.directionId}`;
      const headway = (8 + (spread(key) % 10) * 2) * 60;
      const h = Array.from({ length: 24 }, (_, hour) => (hour >= 6 && hour < 23 ? Math.round(headway * scale) : 0));
      directions[key] = { h, w: h.map((v) => Math.round(v * 0.65)) };
    }
  }
  for (const [key, h, w] of MEASURED) {
    const hourly = (bands: number[]) => Array.from({ length: 24 }, (_, hour) => Math.round(bands[bandOf(hour)] * scale));
    directions[key] = { h: hourly(h), w: hourly(w) };
  }
  if (dayType === 0) {
    for (const [key, ids, f, l, d] of STOP_EDGES) {
      if (directions[key]) directions[key] = { ...directions[key], s: ids, f, l, d };
    }
  }
  return directions;
}

export function frequencyFixture(nowMs: number, dayType: 0 | 1 | 2): FrequencyFixture {
  return {
    network: 'fixture',
    generatedAt: new Date(nowMs - 3_600_000).toISOString(),
    dayType,
    window: 21,
    days: 3,
    source: 'travel-times',
    directions: fixtureDirections(dayType),
  };
}

/** Lo que responde el Worker antes de que el recolector mida nada. */
export function emptyFrequency(dayType: 0 | 1 | 2): FrequencyFixture {
  return { network: 'fixture', generatedAt: null, dayType, window: 21, days: 0, source: 'travel-times', directions: {} };
}
