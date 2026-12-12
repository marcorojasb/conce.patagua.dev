// Desvíos de ejemplo para pruebas y smokes (/api/detours, como lo deja el
// Worker): tramos reales que armó el detector del recolector repitiendo con la
// copia de Neon el 8-12-2026 a las 10:00 (la calle de Lientur cortada por la
// fiesta del cerro La Virgen, Bulgaria y Grecia en Hualpencillo y la 12Q por
// Gran Bretaña) y uno que terminó, el de La Reconquista en Hualpén del
// 6-12-2026, con sus horas llevadas a `nowMs`. La calle por donde iban las
// micros de Lientur (por Freire y Paicaví, como lo anunció la autoridad) es el
// ajuste a las calles de OpenStreetMap del mismo servicio que usa el
// recolector: ese día todavía no guardaba posiciones fuera del trazado. Los
// otros tramos van sin calle, como cuando el recolector no la puede ajustar.
// Uno «se repite»: el de Víctor Lamas y Esmeralda de las mañanas hábiles,
// como lo vio el detector con la copia de Neon el 9-12-2026 a las 09:00, con
// el aviso del día anterior a la misma hora (lib/detours.ts, repeatsOf).
// `withHabit` le pone lo que dirá de él lo normal por hora y tipo de día del
// recolector (lib/detour-hours.ts): con la copia de Neon del 9 al 11-12-2026,
// los días hábiles de 7 a 9 ninguna micro de sus líneas pasa por ahí.
// Sin imports del visor: lo leen también los scripts de Playwright.

export interface GpsDetoursFixtureLine {
  route: string;
  directionId: 0 | 1;
  stops: string[];
  from: string | null;
  to: string | null;
  micros: number;
  since: string;
  lastJump: string;
  /** Lo que hicieron sus últimas micros en sus paraderos; no va si el recolector no lo manda. */
  recent?: { passed: number; skipped: number };
}

export interface GpsDetoursFixturePath {
  lines: { route: string; directionId: 0 | 1 }[];
  /** Polilínea codificada (5 decimales). */
  points: string;
}

export interface GpsDetoursFixtureSection {
  id: string;
  kind: 'calle' | 'linea';
  stops: string[];
  from: string | null;
  to: string | null;
  lines: GpsDetoursFixtureLine[];
  micros: number;
  since: string;
  detectedAt: string;
  endedAt: string | null;
  /** Desde cuándo volvieron a pasar (la primera micro); solo con `endedAt`, y no va si el recolector no lo manda. */
  backAt?: string;
  /** Lo que hicieron las últimas micros de sus líneas en sus paraderos; no va si el recolector no lo manda. */
  recent?: { passed: number; skipped: number };
  paths: GpsDetoursFixturePath[];
  /** Los días anteriores en que se repite a la misma hora (ISO, el más reciente primero); no va si no se repite. */
  repeats?: string[];
  /** Si a esta hora es lo de siempre (tipo de día y horas de Chile [desde, hasta), o null si es novedad); no va si no se sabe. */
  habit?: { dayType: 0 | 1 | 2; hours: [number, number] | null };
}

/** Lientur esq. Freire → Freire → Paicaví → O'Higgins esq. Orompello (routing.openstreetmap.de, servicio match, como el recolector). */
export const LIENTUR_STREET = '|hv_Fh~w|L@FbBlFf@|AX`A`@lADL|@rCb@tADN^jAFP|@rC@BBHDNv@fCX`A@DFPFNJGvBiAt@a@BCLGLGr@a@lAo@h@[DAJGHZfAhDLb@DN`@nAPh@Rn@';

export interface GpsDetoursFixture {
  network: string;
  generatedAt: string;
  sections: GpsDetoursFixtureSection[];
  detours: { route: string; directionId: 0 | 1; stops: string[]; micros: number; since: string; lastJump: string }[];
}

const MIN = 60_000;

export function gpsDetoursFixture(nowMs: number): GpsDetoursFixture {
  const at = (minutesAgo: number) => new Date(nowMs - minutesAgo * MIN).toISOString();
  /** Una línea del tramo; las horas en minutos antes de `nowMs`. */
  const line = (
    route: string,
    directionId: 0 | 1,
    stops: string[],
    from: string | null,
    to: string | null,
    micros: number,
    since: number,
    lastJump: number,
  ): GpsDetoursFixtureLine => ({ route, directionId, stops, from, to, micros, since: at(since), lastJump: at(lastJump) });
  const section = (
    s: {
      anchor: string;
      kind: 'calle' | 'linea';
      stops: string[];
      from: string;
      to: string;
      micros: number;
      since: number;
      detectedAt: number;
      endedAt: number | null;
      repeats?: number[];
    },
    lines: GpsDetoursFixtureLine[],
    paths: GpsDetoursFixturePath[] = [],
  ): GpsDetoursFixtureSection => ({
    id: `${s.anchor}@${at(s.since)}`,
    kind: s.kind,
    stops: s.stops,
    from: s.from,
    to: s.to,
    lines,
    micros: s.micros,
    since: at(s.since),
    detectedAt: at(s.detectedAt),
    endedAt: s.endedAt == null ? null : at(s.endedAt),
    paths,
    ...(s.repeats ? { repeats: s.repeats.map(at) } : {}),
  });
  const sections = [
    // Bajando por Lientur hacia el centro: dejan el recorrido después de Lientur esq. Freire y lo retoman en O'Higgins esq. Orompello.
    section({ anchor: '39600', kind: 'calle', stops: ['39600', '37496', '45064', '49496', '49497', '39602'], from: '39599', to: '37506', micros: 98, since: 839, detectedAt: 828, endedAt: null }, [
      line('43JT', 1, ['39600', '37496', '45064', '49496', '49497'], '40831', '39624', 9, 825, 55),
      line('90YX', 1, ['39600', '37496', '45064'], '39599', '37506', 8, 810, 27),
      line('62ON', 1, ['39600', '37496', '45064'], '39599', '45069', 7, 780, 29),
      line('24MF', 1, ['39600', '37496', '45064'], '39599', '37506', 6, 838, 24),
      line('30QE', 0, ['39600', '37496', '45064'], '39599', '37506', 5, 151, 10),
      line('50YP', 1, ['39600', '37496', '45064'], '39599', '37523', 5, 751, 24),
      line('70I', 0, ['39600', '37496', '45064'], '90001', '37506', 5, 717, 12),
      line('14ZU', 1, ['39600', '37496', '45064'], '39599', '37506', 4, 752, 45),
      line('30RD', 0, ['39600', '37496', '45064'], null, null, 4, 822, 103),
      line('63FH', 1, ['39600', '39602'], '39599', '39604', 4, 839, 55),
      line('70J', 0, ['39600', '37496', '45064'], '90001', '37506', 4, 702, 40),
      line('17AW', 1, ['39600', '37496', '45064'], '40831', '37506', 3, 823, 43),
      line('18PY', 1, ['39600', '37496', '45064'], '90001', '37506', 3, 809, 9),
      line('31DF', 0, ['39600', '37496', '45064'], '37465', '45069', 3, 751, 73),
      line('32EG', 0, ['39600', '37496', '45064'], '39599', '37506', 3, 105, 27),
      line('72JW', 0, ['39600', '37496', '45064'], '39599', '37506', 3, 824, 59),
      line('72ZK', 1, ['39600', '37496', '45064'], '40831', '37506', 3, 839, 39),
      line('17MC', 1, ['39600', '37496', '45064'], '90002', '37506', 2, 761, 13),
      line('17OX', 1, ['39600', '37496', '45064'], '90001', '45068', 2, 778, 45),
      line('21QB', 1, ['39600', '37496', '45064'], '37465', '37506', 2, 751, 88),
      line('22KD', 1, ['39600', '37496', '45064'], '90001', '37520', 2, 689, 45),
      line('22RC', 1, ['39600', '37496', '45064'], '50035', '37506', 2, 764, 43),
      line('32JK', 0, ['39600', '37496', '45064'], '37465', '45069', 2, 106, 74),
      line('56VO', 1, ['39600', '37496', '45064'], '90001', '45069', 2, 824, 75),
      line('62HM', 1, ['39600', '37496', '45064'], '40101', '37506', 2, 102, 69),
      line('63LB', 1, ['39600', '39602'], '39599', '39605', 2, 777, 27),
      line('70KH', 0, ['39600', '37496', '45064'], '39599', '45069', 2, 115, 54),
    ], [
      // Las líneas que dejan el recorrido en Lientur esq. Freire y lo retoman en O'Higgins esq. Orompello.
      {
        lines: [
          { route: '90YX', directionId: 1 },
          { route: '24MF', directionId: 1 },
          { route: '30QE', directionId: 0 },
          { route: '14ZU', directionId: 1 },
          { route: '32EG', directionId: 0 },
          { route: '72JW', directionId: 0 },
        ],
        points: LIENTUR_STREET,
      },
    ]),
    // Hualpencillo, Bulgaria y Grecia.
    section({ anchor: '39660', kind: 'calle', stops: ['39660', '39659', '37581', '39658', '37579', '37580', '37582', '39665'], from: '42432', to: '39662', micros: 32, since: 144, detectedAt: 708, endedAt: null }, [
      line('30QE', 1, ['39660', '39659', '37581'], '42432', '37583', 5, 119, 9),
      line('43JT', 1, ['39658', '39659', '39660'], '37435', '37440', 4, 92, 14),
      line('71ZI', 0, ['39658', '39659', '39660'], '37435', '39662', 4, 92, 14),
      line('71ZI', 1, ['37579', '37580', '37581', '37582'], '42432', '40749', 4, 121, 41),
      line('30MB', 0, ['39658', '39659', '39660'], '37434', '39662', 3, 106, 40),
      line('40GN', 1, ['39658', '39659', '39660'], '37435', '39661', 3, 103, 72),
      line('41CR', 1, ['39658', '39659', '39660', '39665'], '36554', '39662', 3, 104, 55),
      line('30RD', 1, ['39660', '39659', '37581'], '42432', '37435', 2, 105, 84),
      line('40BP', 1, ['39658', '39659', '39660'], '40725', '39663', 2, 86, 60),
      line('42UH', 1, ['39665'], '39663', '39666', 2, 85, 58),
      line('02AD', 1, ['39665'], '39664', '42522', 1, 55, 55),
      line('12QA', 0, ['37580', '39665'], '42609', '49342', 1, 42, 41),
      line('40GN', 0, ['39660', '39659', '37581'], '42431', '37435', 1, 44, 43),
    ]),
    // La 12Q por Gran Bretaña, desde la noche anterior.
    section({ anchor: '91164', kind: 'linea', stops: ['42521', '91164'], from: '42428', to: '42436', micros: 5, since: 810, detectedAt: 708, endedAt: null }, [
      line('12QA', 1, ['42521', '91164'], '42428', '42436', 5, 810, 24),
    ]),
    // Víctor Lamas y Esmeralda hacia Candelaria y el sur, una mañana hábil: dejan el recorrido después de Serrano esq. Chacabuco
    // y lo retoman en Costanera esq. Central Norte. Se repite: el día anterior, a la misma hora, también tuvo aviso.
    section({ anchor: '39547', kind: 'calle', stops: ['39547', '35224'], from: '35223', to: '35225', micros: 21, since: 114, detectedAt: 90, endedAt: null, repeats: [1530] }, [
      line('24MF', 1, ['39547', '35224'], '35223', '35225', 8, 97, 5),
      line('21QB', 1, ['39547', '35224'], '35223', '35225', 4, 95, 6),
      line('22RC', 1, ['39547', '35224'], '35223', '35225', 3, 52, 5),
      line('40GN', 0, ['39547', '35224'], '35223', '35225', 3, 114, 21),
      line('22KD', 1, ['39547', '35224'], '35223', '35225', 2, 114, 22),
      line('20VA', 1, ['39547', '35224'], '35223', '35225', 1, 52, 52),
    ]),
    // La Reconquista en Hualpén, el 6 dic: las micros volvieron a pasar.
    section({ anchor: '49335', kind: 'calle', stops: ['49137', '49138'], from: '49135', to: '40760', micros: 15, since: 401, detectedAt: 374, endedAt: 20 }, [
      line('44AB', 0, ['49137', '49138', '37590'], '49135', '37590', 8, 350, 71),
      line('44EU', 0, ['49137', '49138', '37590'], '4831075', '40760', 7, 385, 85),
      line('81SC', 1, ['49137', '49138'], '4831075', '49142', 3, 325, 65),
    ]),
  ];
  // La lista de antes, por línea y sentido: las de los tramos que siguen.
  const detours = sections
    .filter((s) => s.endedAt == null)
    .flatMap((s) => s.lines.map(({ route, directionId, stops, micros, since, lastJump }) => ({ route, directionId, stops, micros, since, lastJump })));
  return { network: '3e1a4837d13c', generatedAt: at(3), sections, detours };
}

/**
 * Los desvíos de ejemplo con lo que dice lo normal por hora y tipo de día del
 * que se repite (Víctor Lamas): lo de siempre los días hábiles de 7 a 9 o, con
 * `hours` null, novedad a esta hora.
 */
export function withHabit(fixture: GpsDetoursFixture, hours: [number, number] | null = [7, 9]): GpsDetoursFixture {
  return { ...fixture, sections: fixture.sections.map((s) => (s.repeats?.length ? { ...s, habit: { dayType: 0, hours } } : s)) };
}

/**
 * Dos desvíos reales que no son de todas las micros, como los armó el
 * detector del recolector repitiendo con la copia de Neon el 11-12-2026, con
 * cuántas de sus últimas micros pasaron por esos paraderos (`recent`) y sus
 * horas llevadas a `nowMs`:
 * - Juan Antonio Ríos en Hualpén, entre Gran Bretaña y La Marina, que sigue:
 *   en la lista de las 18:30, de las últimas micros de sus 7 líneas pasaron
 *   32 veces por esos paraderos y 118 se los saltaron (unas 2 de cada 10).
 * - La Reconquista en Hualpén, que terminó: en la lista de las 17:15, sus
 *   micros habían vuelto a pasar desde 24 minutos antes de que se supiera
 *   (`backAt` antes de `endedAt`).
 * Sin la calle por donde van: el recolector no la pudo ajustar.
 */
export function gpsPartialDetoursFixture(nowMs: number): GpsDetoursFixture {
  const at = (minutesAgo: number) => new Date(nowMs - minutesAgo * MIN).toISOString();
  const line = (
    route: string,
    directionId: 0 | 1,
    stops: string[],
    from: string,
    to: string,
    micros: number,
    since: number,
    lastJump: number,
    passed: number,
    skipped: number,
  ): GpsDetoursFixtureLine => ({ route, directionId, stops, from, to, micros, since: at(since), lastJump: at(lastJump), recent: { passed, skipped } });
  const sections: GpsDetoursFixtureSection[] = [
    {
      id: `42365@${at(145)}`,
      kind: 'calle',
      stops: ['42365', '49349', '49350', '49351', '49352', '49353'],
      from: '38630',
      to: '38566',
      lines: [
        line('11FR', 0, ['42365', '49349', '49350', '49352', '49353'], '38630', '49355', 8, 132, 7, 6, 21),
        line('62HM', 1, ['42365', '49349', '49352', '49353'], '38630', '38566', 8, 147, 5, 3, 21),
        line('62ON', 1, ['42365', '49349', '49350', '49351', '49352', '49353'], '38630', '38566', 7, 145, 33, 2, 28),
        line('12QA', 0, ['49349', '49350', '49351', '49352', '49353'], '49348', '49356', 5, 145, 23, 3, 14),
        line('32JK', 0, ['42365', '49349', '49350', '49353'], '38630', '49352', 4, 116, 2, 1, 7),
        line('12RB', 0, ['49349', '49350', '49351', '49352', '49353'], '49348', '49355', 3, 114, 48, 1, 9),
        line('50YP', 1, ['49349', '49350', '49351', '49352'], '38630', '38566', 3, 74, 7, 2, 12),
      ],
      micros: 38,
      since: at(145),
      detectedAt: at(135),
      endedAt: null,
      recent: { passed: 32, skipped: 118 },
      paths: [],
    },
    {
      id: `37840@${at(638)}`,
      kind: 'calle',
      stops: ['37840'],
      from: '40714',
      to: '49142',
      lines: [
        line('40GN', 0, ['37840'], '37589', '49142', 28, 633, 52, 0, 6),
        line('41QV', 0, ['8606049', '37840'], '40714', '49142', 25, 637, 41, 3, 9),
        line('02AD', 0, ['37840'], '37589', '49142', 20, 641, 36, 0, 6),
        line('44AB', 1, ['37840', '39653'], '40714', '39654', 18, 621, 40, 1, 11),
        line('44EU', 1, ['37840', '39653'], '8606049', '49334', 18, 607, 51, 2, 10),
      ],
      micros: 98,
      since: at(638),
      detectedAt: at(630),
      endedAt: at(5),
      backAt: at(29),
      recent: { passed: 2, skipped: 28 },
      paths: [],
    },
  ];
  const detours = sections
    .filter((s) => s.endedAt == null)
    .flatMap((s) => s.lines.map(({ route, directionId, stops, micros, since, lastJump }) => ({ route, directionId, stops, micros, since, lastJump })));
  return { network: '3e1a4837d13c', generatedAt: at(3), sections, detours };
}
