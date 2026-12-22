// Avisos oficiales de ejemplo para pruebas, smokes y capturas
// (/api/official-notices, como lo deja el Worker) con los desvíos del GPS de
// esa misma hora (/api/detours): el sábado 12-12-2026 a las 12:00 de Chile,
// mientras regía la poda de Abdón Cifuentes en Santa Sabina (Transporte
// Informa Biobío, de 09:00 a 16:00, con los dos puntos del mapa de su ficha).
// Los tramos son la lista que armó el detector del recolector repitiendo con
// la copia de Neon a esa hora (scripts/replay-detours.ts, con las calles por
// donde van ajustadas a OpenStreetMap). Dos son por la poda: Abdón Cifuentes
// esq. Sady Zañartu, con su paradero saltado a 4 m de un punto del aviso, y
// el de la 60XL en Abdón Cifuentes esq. Benjamín Subercasseaux, a 81 m. Los
// otros tres no: O'Carrol en San Pedro de la Paz, Andalién y Brasil esq.
// Talcahuano, que ya terminó. Las horas son las de ese día: van con el reloj
// en PODA_SATURDAY.
//
// Los de X (xNoticesFixture) son dos avisos de @TTIBiobio: el incendio real
// de Chiguayante del lunes 21-12-2026, que corta Manuel Rodríguez (va con el
// reloj en INCENDIO_MONDAY), y un choque junto al taco de ejemplo de 21 de
// Mayo (anomaliesFixture), con sus horas.
// Sin imports del visor: lo leen también los scripts de Playwright.

import type { GpsDetoursFixture, GpsDetoursFixtureSection } from './gps-detours.fixtures';

/** El sábado 12-12-2026 a las 12:00 de Chile, la hora de las dos listas. */
export const PODA_SATURDAY = '2026-12-12T12:00:00-03:00';

/** Un aviso como lo deja el Worker (worker/velocidad.ts, readOfficialNotices y readXNotices). */
export interface OfficialNoticeFixture {
  id: string;
  source: 'transporte-informa' | 'x';
  author: string | null;
  url: string;
  title: string;
  kind: string;
  comuna: string;
  streets: string[];
  publishedAt: string;
  modifiedAt: string;
  closes: boolean;
  blocks: boolean;
  from: string | null;
  to: string | null;
  estimatedEnd: boolean;
  points: [number, number][];
  lines: [number, number][][];
  placed: 'mapa' | 'calles' | null;
}

/** La poda de Abdón Cifuentes, como la publicó Transporte Informa Biobío el viernes 11 a las 19:09. */
export const PODA_NOTICE: OfficialNoticeFixture = {
  id: 'este-sabado-12-12-se-restringe-el-transito-vehicular-por-la-calle-abdon-cifuentes-en-santa-sabina-de-concepcion-por-trabajos-de-poda-entre-jeronimo-de-quiroga-y-sady-zanartu-de-0900-a-1600-hrs',
  source: 'transporte-informa',
  author: null,
  url: 'https://biobio.transporteinforma.cl/estado-de-la-movilidad/este-sabado-12-12-se-restringe-el-transito-vehicular-por-la-calle-abdon-cifuentes-en-santa-sabina-de-concepcion-por-trabajos-de-poda-entre-jeronimo-de-quiroga-y-sady-zanartu-de-0900-a-1600-hrs/',
  title: 'Este sábado 12/12 se restringe el tránsito vehicular por la calle Abdón Cifuentes en Santa Sabina de Concepción, por trabajos de poda entre Jerónimo de Quiroga y Sady Zañartu de 09:00 a 16:00 hrs.',
  kind: 'Trabajos',
  comuna: 'Concepción',
  streets: ['Abdón Cifuentes', 'Jerónimo de Quiroga'],
  publishedAt: '2026-12-11T22:09:05.000Z',
  modifiedAt: '2026-12-11T22:09:05.000Z',
  closes: true,
  blocks: true,
  from: '2026-12-12T12:00:00.000Z',
  to: '2026-12-12T19:00:00.000Z',
  estimatedEnd: false,
  points: [
    [-36.7908839208851, -73.04583191871643],
    [-36.79030248612166, -73.04528474807739],
  ],
  lines: [],
  placed: 'mapa',
};

export interface OfficialNoticesFixture {
  fetchedAt: string | null;
  xFetchedAt: string | null;
  notices: OfficialNoticeFixture[];
}

export function officialNoticesFixture(): OfficialNoticesFixture {
  return { fetchedAt: '2026-12-12T14:40:00.000Z', xFetchedAt: null, notices: [PODA_NOTICE] };
}

/** El lunes 21-12-2026 a las 11:30 de Chile, mientras se atendía un incendio en Manuel Rodríguez, en Chiguayante. */
export const INCENDIO_MONDAY = '2026-12-21T11:30:00-03:00';

/**
 * El incendio, como lo dejaba el Worker a esa hora (readXNotices, con el
 * post real de @TTIBiobio de las 10:58 y el lugar que le dio el recolector,
 * Manuel Rodríguez esq. Guacolda): corta las dos vías, así que va entre los
 * cortes de hoy. A las 11:30 nadie había dicho hasta cuándo (el tránsito
 * volvió a las 12:28): su fin es el estimado, 3 h de una emergencia.
 */
export const INCENDIO_X_NOTICE: OfficialNoticeFixture = {
  id: 'x-2135011983346880786',
  source: 'x',
  author: 'TTIBiobio',
  url: 'https://x.com/TTIBiobio/status/2135011983346880786',
  title:
    'Atención de incendio estructural en local comercial de Chiguayante suspende el tránsito en ambas vías de la Av. Manuel Rodríguez con calle Guacolda y en dirección a 8 Oriente.',
  kind: 'Emergencia',
  comuna: 'Chiguayante',
  streets: ['Manuel Rodríguez', 'Guacolda'],
  publishedAt: '2026-12-21T13:58:18.000Z',
  modifiedAt: '2026-12-21T13:58:18.000Z',
  closes: true,
  blocks: true,
  from: '2026-12-21T13:58:00.000Z',
  to: '2026-12-21T16:58:00.000Z',
  estimatedEnd: true,
  points: [
    [-36.9195, -73.0274],
    [-36.9182, -73.0279],
  ],
  lines: [
    [
      [-36.9195, -73.0274],
      [-36.9187, -73.0279],
      [-36.9182, -73.0279],
    ],
  ],
  placed: 'calles',
};

/**
 * Un choque en X junto al taco de 21 de Mayo de anomaliesFixture (desde
 * Argomedo, src/realtime/anomalies.fixtures.ts), con las horas de `nowMs`
 * como el taco: dicho 5 min antes de que empiece, sin hora de fin. El texto es
 * el de un post real de @TTIBiobio (lunes 21-12-2026, 16:52); el lugar, la
 * esquina del paradero 39637 (21 de Mayo esq. Argomedo), puesto aquí: el
 * recolector no lo ubicó, porque en OpenStreetMap Argomedo no toca 21 de Mayo.
 * Un choque no corta la calle: sale junto al taco, no entre los cortes.
 */
export function xChoqueNoticeFixture(nowMs: number): OfficialNoticeFixture {
  const ago = (minutes: number) => new Date(Math.floor((nowMs - minutes * 60_000) / 60_000) * 60_000).toISOString();
  return {
    id: 'x-2135101359938834625',
    source: 'x',
    author: 'TTIBiobio',
    url: 'https://x.com/TTIBiobio/status/2135101359938834625',
    title: 'Colisión en la Av. 21 de Mayo con calle Argomedo del sector Lorenzo Arenas de Concepción.',
    kind: 'Choque',
    comuna: 'Concepción',
    streets: ['21 de Mayo', 'Argomedo'],
    publishedAt: ago(16),
    modifiedAt: ago(16),
    closes: true,
    blocks: false,
    from: ago(16),
    to: ago(16 - 120),
    estimatedEnd: true,
    points: [[-36.8153, -73.0671]],
    lines: [],
    placed: 'calles',
  };
}

/** Los avisos de X de ejemplo a `nowMs` (va con `clock: INCENDIO_MONDAY`): el incendio de Chiguayante y el choque de 21 de Mayo. */
export function xNoticesFixture(nowMs: number): OfficialNoticesFixture {
  return { fetchedAt: '2026-12-21T14:00:00.000Z', xFetchedAt: new Date(nowMs - 3 * 60_000).toISOString(), notices: [INCENDIO_X_NOTICE, xChoqueNoticeFixture(nowMs)] };
}

export function gpsPodaDetoursFixture(): GpsDetoursFixture {
  const sections: GpsDetoursFixtureSection[] = [
    {
      id: '39537@2026-12-12T13:16:17.465Z',
      kind: 'calle',
      stops: ['39537'],
      from: '16206048',
      to: '39562',
      lines: [
        { route: '43JT', directionId: 1, stops: ['39537'], from: '39536', to: '39428', micros: 7, since: '2026-12-12T13:16:17.465Z', lastJump: '2026-12-12T14:52:14.730Z', recent: { passed: 2, skipped: 4 } },
        { route: '60YK', directionId: 0, stops: ['39537'], from: '16206048', to: '39562', micros: 5, since: '2026-12-12T13:20:08.086Z', lastJump: '2026-12-12T14:49:01.764Z', recent: { passed: 1, skipped: 5 } },
        { route: '60XL', directionId: 0, stops: ['39537'], from: '39536', to: '39562', micros: 2, since: '2026-12-12T14:11:18.035Z', lastJump: '2026-12-12T14:25:50.719Z', recent: { passed: 1, skipped: 2 } },
        { route: '65DQ', directionId: 1, stops: ['39537'], from: '16206048', to: '39428', micros: 1, since: '2026-12-12T14:38:20.076Z', lastJump: '2026-12-12T14:38:20.076Z', recent: { passed: 0, skipped: 1 } },
        { route: '65ER', directionId: 1, stops: ['39537'], from: '39536', to: '39428', micros: 1, since: '2026-12-12T13:42:25.325Z', lastJump: '2026-12-12T13:42:25.325Z', recent: { passed: 0, skipped: 1 } },
        { route: '65FS', directionId: 1, stops: ['39537'], from: '39536', to: '39428', micros: 1, since: '2026-12-12T14:12:12.524Z', lastJump: '2026-12-12T14:12:12.524Z', recent: { passed: 0, skipped: 1 } },
      ],
      micros: 17,
      since: '2026-12-12T13:20:08.086Z',
      detectedAt: '2026-12-12T13:45:00.000Z',
      endedAt: null,
      recent: { passed: 4, skipped: 14 },
      paths: [
        { lines: [{ route: '43JT', directionId: 1 }, { route: '65ER', directionId: 1 }, { route: '65FS', directionId: 1 }], points: 'rmp_Ffoy|LA?GDaAd@e@Ru@ZIDq@ZIB_A`@OHKDMDMBM@E?q@DC?O@?H@F@FBHDFDFFBDBfBv@HBHDHBH@J@H?b@@P?R@PB??TDRB\\H`@Jd@Jj@NzCv@' },
        { lines: [{ route: '60XL', directionId: 0 }], points: '~np_Fjky|LJfBvAKfBQ?@DbAPnE@PCN|@Gt@G??' },
      ],
    },
    {
      id: '91033@2026-12-12T13:37:54.969Z',
      kind: 'linea',
      stops: ['91033'],
      from: '35759',
      to: '91034',
      lines: [
        { route: '20ZW', directionId: 0, stops: ['91033'], from: '35759', to: '91034', micros: 3, since: '2026-12-12T13:37:54.969Z', lastJump: '2026-12-12T14:37:31.950Z', recent: { passed: 1, skipped: 3 } },
      ],
      micros: 3,
      since: '2026-12-12T13:37:54.969Z',
      detectedAt: '2026-12-12T14:45:00.000Z',
      endedAt: null,
      recent: { passed: 1, skipped: 3 },
      paths: [
        { lines: [{ route: '20ZW', directionId: 0 }], points: 'buy_Fh_l}L@ZDlABjADtA@VHAH?vCMh@C\\CPAF?F@FB^N@@B?D?B?PAj@Ej@EdAITAXC|@GRAl@ErAKZAJCPKPODGFEFCHCJClAIB?r@GJA@?F?VfFNfD@X@DLtC@ZHbB@TB^LfC@N@X' },
      ],
    },
    {
      id: '40193@2026-12-12T13:39:38.561Z',
      kind: 'linea',
      stops: ['40193'],
      from: '40192',
      to: '38024',
      lines: [
        { route: '60XL', directionId: 1, stops: ['40193'], from: '40192', to: '38024', micros: 3, since: '2026-12-12T13:39:38.561Z', lastJump: '2026-12-12T14:23:09.591Z', recent: { passed: 1, skipped: 3 } },
      ],
      micros: 3,
      since: '2026-12-12T13:39:38.561Z',
      detectedAt: '2026-12-12T14:30:00.000Z',
      endedAt: null,
      recent: { passed: 1, skipped: 3 },
      paths: [
        { lines: [{ route: '60XL', directionId: 1 }], points: 'bvp_Fdvy|LU}FAQi@F}@HSsD?CAC?AACCAC?A?kAJcCT??' },
      ],
    },
    {
      id: '39763@2026-12-12T11:45:38.877Z',
      kind: 'linea',
      stops: ['39763'],
      from: '39511',
      to: '39708',
      lines: [
        { route: '62ON', directionId: 0, stops: ['39763'], from: '39511', to: '39708', micros: 4, since: '2026-12-12T13:52:16.592Z', lastJump: '2026-12-12T14:45:30.688Z', recent: { passed: 0, skipped: 4 } },
      ],
      micros: 4,
      since: '2026-12-12T13:52:16.592Z',
      detectedAt: '2026-12-12T14:30:00.000Z',
      endedAt: null,
      recent: { passed: 0, skipped: 4 },
      paths: [
        { lines: [{ route: '62ON', directionId: 0 }], points: 'dmr_Ft~v|L??BJ@DV~@HZ`@tABL\\lAHVd@bBDN`@rAHZZhADN@J?L@nAAn@?D?F@D@FV~@' },
      ],
    },
    {
      id: '40947@2026-12-12T14:06:25.711Z',
      kind: 'calle',
      stops: ['40947'],
      from: '40946',
      to: '42245',
      lines: [
        { route: '50SU', directionId: 0, stops: ['40947'], from: '40946', to: '40932', micros: 1, since: '2026-12-12T14:09:40.608Z', lastJump: '2026-12-12T14:09:40.608Z', recent: { passed: 0, skipped: 1 } },
        { route: '62HM', directionId: 0, stops: ['40947'], from: '40946', to: '42245', micros: 1, since: '2026-12-12T14:12:16.656Z', lastJump: '2026-12-12T14:12:16.656Z', recent: { passed: 0, skipped: 1 } },
        { route: '62ON', directionId: 0, stops: ['40947'], from: '40946', to: '42245', micros: 1, since: '2026-12-12T14:06:25.711Z', lastJump: '2026-12-12T14:06:25.711Z', recent: { passed: 0, skipped: 1 } },
      ],
      micros: 3,
      since: '2026-12-12T14:09:40.608Z',
      detectedAt: '2026-12-12T14:15:00.000Z',
      endedAt: '2026-12-12T14:18:46.233Z',
      backAt: '2026-12-12T14:15:34.138Z',
      recent: { passed: 0, skipped: 3 },
      paths: [
      ],
    },

  ];
  const detours = sections
    .filter((s) => s.endedAt == null)
    .flatMap((s) => s.lines.map(({ route, directionId, stops, micros, since, lastJump }) => ({ route, directionId, stops, micros, since, lastJump })));
  return { network: '1d1a4b379f3d', generatedAt: '2026-12-12T15:00:00.000Z', sections, detours };
}
