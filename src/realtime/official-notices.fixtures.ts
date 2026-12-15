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
// Sin imports del visor: lo leen también los scripts de Playwright.

import type { GpsDetoursFixture, GpsDetoursFixtureSection } from './gps-detours.fixtures';

/** El sábado 12-12-2026 a las 12:00 de Chile, la hora de las dos listas. */
export const PODA_SATURDAY = '2026-12-12T12:00:00-03:00';

/** Un aviso como lo deja el Worker (worker/velocidad.ts, readOfficialNotices). */
export interface OfficialNoticeFixture {
  id: string;
  url: string;
  title: string;
  kind: string;
  comuna: string;
  streets: string[];
  publishedAt: string;
  modifiedAt: string;
  closes: boolean;
  from: string | null;
  to: string | null;
  points: [number, number][];
  lines: [number, number][][];
  placed: 'mapa' | 'calles' | null;
}

/** La poda de Abdón Cifuentes, como la publicó Transporte Informa Biobío el viernes 11 a las 19:09. */
export const PODA_NOTICE: OfficialNoticeFixture = {
  id: 'este-sabado-12-12-se-restringe-el-transito-vehicular-por-la-calle-abdon-cifuentes-en-santa-sabina-de-concepcion-por-trabajos-de-poda-entre-jeronimo-de-quiroga-y-sady-zanartu-de-0900-a-1600-hrs',
  url: 'https://biobio.transporteinforma.cl/estado-de-la-movilidad/este-sabado-12-12-se-restringe-el-transito-vehicular-por-la-calle-abdon-cifuentes-en-santa-sabina-de-concepcion-por-trabajos-de-poda-entre-jeronimo-de-quiroga-y-sady-zanartu-de-0900-a-1600-hrs/',
  title: 'Este sábado 12/12 se restringe el tránsito vehicular por la calle Abdón Cifuentes en Santa Sabina de Concepción, por trabajos de poda entre Jerónimo de Quiroga y Sady Zañartu de 09:00 a 16:00 hrs.',
  kind: 'Trabajos',
  comuna: 'Concepción',
  streets: ['Abdón Cifuentes', 'Jerónimo de Quiroga'],
  publishedAt: '2026-12-11T22:09:05.000Z',
  modifiedAt: '2026-12-11T22:09:05.000Z',
  closes: true,
  from: '2026-12-12T12:00:00.000Z',
  to: '2026-12-12T19:00:00.000Z',
  points: [
    [-36.7908839208851, -73.04583191871643],
    [-36.79030248612166, -73.04528474807739],
  ],
  lines: [],
  placed: 'mapa',
};

export function officialNoticesFixture(): { fetchedAt: string; notices: OfficialNoticeFixture[] } {
  return { fetchedAt: '2026-12-12T14:40:00.000Z', notices: [PODA_NOTICE] };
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
