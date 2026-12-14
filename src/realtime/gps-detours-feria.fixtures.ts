// Desvíos de ejemplo de un domingo de ferias libres para pruebas, smokes y
// capturas (/api/detours, como lo deja el Worker): la lista que armó el
// detector del recolector repitiendo con la copia de Neon el domingo
// 13-12-2026 a las 11:00 (scripts/replay-detours.ts, con las calles por
// donde van ajustadas a OpenStreetMap). Cuatro tramos están junto a ferias
// libres de ese día (src/data/ferias.generated.ts): La Reconquista en Hualpén
// (Feria Libre Hualpén 3), Calle 5 en Chiguayante (Leonera) y Av. Central y
// Lautaro en San Pedro de la Costa; el de la 30N en Penco no lo está. Las
// horas son las de ese día: van con el reloj en FERIA_SUNDAY.
// Sin imports del visor: lo leen también los scripts de Playwright.

import type { Feria } from '../data/ferias.generated';
import type { GpsDetoursFixture, GpsDetoursFixtureSection } from './gps-detours.fixtures';

/** El domingo 13-12-2026 a las 11:00 de Chile, la hora de la lista. */
export const FERIA_SUNDAY = '2026-12-13T11:00:00-03:00';

/**
 * Ferias de ODEPA como las trajo src/data/ferias.generated.ts el 14-12-2026,
 * copiadas para que las pruebas no cambien con el sync diario: las tres de
 * ese domingo junto a los desvíos (la de Hualpén 3 sin tramo de calle: queda
 * como punto), la de Hualpén 2, que es de los viernes, y la de Penco, de los
 * sábados, a ~110 m del desvío de la 30N.
 */
export const FERIAS_FIXTURE: Feria[] = [
  { id: 985, name: 'Feria Libre Hualpén 3', commune: 'Hualpén', street: 'Reconquista/Grecia/Suecia', from: 'Rotonda Corral', to: 'Suecia (Hasta Patria Vieja)', days: [6], daysText: 'Domingo', monthWeek: null, opens: 570, closes: 990, lat: -36.789554, lng: -73.096548, onStreet: true, path: null },
  { id: 948, name: 'Leonera', commune: 'Chiguayante', street: 'Los Andes/Escocia', from: 'Los Andes', to: 'Italia', days: [6], daysText: 'Domingo', monthWeek: null, opens: 540, closes: 960, lat: -36.955231, lng: -73.017063, onStreet: true, path: [[-36.95504, -73.01575], [-36.95412, -73.01594], [-36.95407, -73.01605], [-36.95307, -73.01627]] },
  { id: 961, name: 'Feria San Pedro de la Costa (Avenida Central)', commune: 'San Pedro de la Paz', street: 'Avenida Central', from: 'Las Torres', to: 'Lautaro', days: [6], daysText: 'Domingo', monthWeek: null, opens: 420, closes: 960, lat: -36.852823, lng: -73.139903, onStreet: true, path: [[-36.853, -73.13809], [-36.85265, -73.14177]] },
  { id: 984, name: 'Feria Libre Hualpén 2', commune: 'Hualpén', street: 'Reconquista', from: 'Bremen', to: 'Curanilahue', days: [4], daysText: 'Viernes', monthWeek: null, opens: 570, closes: 930, lat: -36.793888, lng: -73.0963, onStreet: true, path: [[-36.79566, -73.09902], [-36.79283, -73.09487], [-36.7927, -73.09441], [-36.79108, -73.09439]] },
  { id: 956, name: 'Feria Libre Penco', commune: 'Penco', street: 'El Roble', from: 'Las Heras', to: 'Cruz', days: [5], daysText: 'Sábado', monthWeek: null, opens: 480, closes: 960, lat: -36.73912, lng: -72.991147, onStreet: true, path: [[-36.73758, -72.99204], [-36.74068, -72.99035]] },
];

export function gpsFeriaDetoursFixture(): GpsDetoursFixture {
  const sections: GpsDetoursFixtureSection[] = [
    {
      id: '49136@2026-12-13T09:35:56.288Z',
      kind: 'calle',
      stops: ['49137', '49138', '49139', '36683', '37840', '49140', '49335', '49336', '39653', '39654', '49334', '39652'],
      from: '49135',
      to: '49336',
      lines: [
        { route: '44AB', directionId: 0, stops: ['49137', '49138', '49139', '36683'], from: '49135', to: '40760', micros: 10, since: '2026-12-13T09:49:08.805Z', lastJump: '2026-12-13T13:47:28.717Z', recent: { passed: 1, skipped: 23 } },
        { route: '44EU', directionId: 0, stops: ['49137', '49138', '49139', '36683'], from: '49135', to: '37590', micros: 9, since: '2026-12-13T09:36:55.847Z', lastJump: '2026-12-13T13:36:20.879Z', recent: { passed: 1, skipped: 23 } },
        { route: '40GN', directionId: 0, stops: ['37840', '49140'], from: '37589', to: '49142', micros: 8, since: '2026-12-13T09:16:19.159Z', lastJump: '2026-12-13T12:36:27.015Z', recent: { passed: 0, skipped: 12 } },
        { route: '42UH', directionId: 1, stops: ['49335', '49336'], from: '42608', to: '49337', micros: 6, since: '2026-12-13T11:31:06.258Z', lastJump: '2026-12-13T13:38:39.369Z', recent: { passed: 1, skipped: 6 } },
        { route: '44AB', directionId: 1, stops: ['37840', '39653', '39654', '49334', '49335'], from: '8606049', to: '49336', micros: 6, since: '2026-12-13T11:22:38.711Z', lastJump: '2026-12-13T13:27:03.720Z', recent: { passed: 0, skipped: 30 } },
        { route: '44EU', directionId: 1, stops: ['37840', '39653', '39654', '49334', '49335'], from: '40714', to: '49336', micros: 6, since: '2026-12-13T11:03:16.138Z', lastJump: '2026-12-13T13:49:20.785Z', recent: { passed: 2, skipped: 28 } },
        { route: '42FW', directionId: 1, stops: ['49336'], from: '42608', to: '37437', micros: 4, since: '2026-12-13T11:31:32.913Z', lastJump: '2026-12-13T13:38:29.346Z', recent: { passed: 0, skipped: 1 } },
        { route: '60XL', directionId: 0, stops: ['39652', '39653', '39654', '49334', '49335'], from: '49329', to: '49336', micros: 4, since: '2026-12-13T12:00:52.307Z', lastJump: '2026-12-13T13:10:16.347Z', recent: { passed: 1, skipped: 19 } },
        { route: '81SC', directionId: 0, stops: ['39652', '39653', '39654', '49334', '49335'], from: '49329', to: '49336', micros: 4, since: '2026-12-13T10:07:20.258Z', lastJump: '2026-12-13T13:13:38.586Z', recent: { passed: 0, skipped: 25 } },
        { route: '81SC', directionId: 1, stops: ['49137', '49138', '49139', '49140', '49141'], from: '49135', to: '49142', micros: 4, since: '2026-12-13T10:50:39.539Z', lastJump: '2026-12-13T13:48:31.368Z', recent: { passed: 2, skipped: 24 } },
        { route: '40GN', directionId: 1, stops: ['39652'], from: '49330', to: '37428', micros: 3, since: '2026-12-13T11:33:07.541Z', lastJump: '2026-12-13T13:11:11.578Z', recent: { passed: 1, skipped: 3 } },
        { route: '41QV', directionId: 1, stops: ['39652', '36683'], from: '49329', to: '37590', micros: 3, since: '2026-12-13T12:07:14.395Z', lastJump: '2026-12-13T13:41:03.672Z', recent: { passed: 0, skipped: 6 } },
        { route: '60YK', directionId: 0, stops: ['39652', '39653', '39654', '49334', '49335', '49336'], from: '49330', to: '49336', micros: 3, since: '2026-12-13T12:37:23.353Z', lastJump: '2026-12-13T13:51:05.703Z', recent: { passed: 0, skipped: 16 } },
        { route: '60YK', directionId: 1, stops: ['49137', '49138', '49139', '49140'], from: '49135', to: '49142', micros: 3, since: '2026-12-13T11:55:29.185Z', lastJump: '2026-12-13T13:41:39.993Z', recent: { passed: 1, skipped: 11 } },
        { route: '02AD', directionId: 0, stops: ['37840', '49140'], from: '37588', to: '49142', micros: 2, since: '2026-12-13T10:56:35.032Z', lastJump: '2026-12-13T12:19:18.208Z', recent: { passed: 0, skipped: 4 } },
        { route: '41QV', directionId: 0, stops: ['37840', '49140'], from: '40714', to: '49142', micros: 2, since: '2026-12-13T11:12:36.200Z', lastJump: '2026-12-13T12:15:55.738Z', recent: { passed: 0, skipped: 4 } },
        { route: '02KP', directionId: 1, stops: ['39652', '36683'], from: '49330', to: '37428', micros: 1, since: '2026-12-13T12:30:21.500Z', lastJump: '2026-12-13T12:31:23.318Z', recent: { passed: 0, skipped: 2 } },
        { route: '60XL', directionId: 1, stops: ['49137', '49138', '49139', '49140'], from: '49135', to: '49142', micros: 1, since: '2026-12-13T13:03:36.255Z', lastJump: '2026-12-13T13:05:15.748Z', recent: { passed: 0, skipped: 4 } },
      ],
      micros: 55,
      since: '2026-12-13T09:35:56.288Z',
      detectedAt: '2026-12-13T10:30:00.000Z',
      endedAt: null,
      recent: { passed: 13, skipped: 242 },
      paths: [
        { lines: [{ route: '81SC', directionId: 1 }, { route: '60YK', directionId: 1 }, { route: '60XL', directionId: 1 }], points: 'p|o_Fpyc}LB?xB?fA?X?J?~A?l@?lCAB?Z?L?L?jA?nA?hAA|@?D?T?fA?N?rDAd@?F@HAFG@I?WA}@?E@E@CBGJMJKf@i@t@u@DGLMDG{@uAc@w@u@kAGOCGCICKAMAO?IAI@C?C?I@K@G@IDQDOFMFIFIEIEG[e@]m@GMAA?A?CAW?yE?}@?m@?Y?]As@kD@?gA?A?a@?yA?Y?_B?W?gB?{BqD@??' },
        { lines: [{ route: '60XL', directionId: 0 }, { route: '81SC', directionId: 0 }], points: 'jsp_Fdsb}LJKBEhAmA\\a@@ABADCD?~BA?B?bAjDA??@r@?v@?l@?|@?xE@V?B?@@@??FLx@rADFDHGH??GHGLIFGHKLIJELC@AB?DAB?D@B@D@@ALBNBPBJDNFLJP@BpCtEEFu@t@g@h@KJKLOJEDCDADAFAX?J?b@AB?Je@?sD@O?gA?U?cA?iA@oA?kA???M?M?_@?mC@mC?K?Y????N?dB?lB@fF?^?fAP??lA?H?V@b@iC?' },
      ],
    },
    {
      id: '42236@2026-12-13T10:10:19.128Z',
      kind: 'calle',
      stops: ['91143', '42237', '42236', '91141', '42272', '91155', '91142'],
      from: '91139',
      to: '34560',
      lines: [
        { route: '10JL', directionId: 0, stops: ['91143', '42237', '42236', '91141', '42272', '91155'], from: '91139', to: '42276', micros: 4, since: '2026-12-13T10:09:29.456Z', lastJump: '2026-12-13T12:51:58.704Z', recent: { passed: 1, skipped: 14 } },
        { route: '10AN', directionId: 1, stops: ['91142', '91143'], from: '42211', to: '91150', micros: 2, since: '2026-12-13T12:31:43.425Z', lastJump: '2026-12-13T13:55:06.610Z', recent: { passed: 0, skipped: 4 } },
        { route: '11EQ', directionId: 0, stops: ['42236', '91141', '42272'], from: '42238', to: '34560', micros: 2, since: '2026-12-13T11:42:33.350Z', lastJump: '2026-12-13T12:13:19.109Z', recent: { passed: 0, skipped: 6 } },
        { route: '10AN', directionId: 0, stops: ['91155'], from: '42272', to: '42274', micros: 1, since: '2026-12-13T13:07:06.639Z', lastJump: '2026-12-13T13:07:06.639Z', recent: { passed: 0, skipped: 1 } },
        { route: '10JL', directionId: 1, stops: ['91142', '91143'], from: '42235', to: '91145', micros: 1, since: '2026-12-13T11:39:25.464Z', lastJump: '2026-12-13T11:40:08.800Z', recent: { passed: 0, skipped: 2 } },
      ],
      micros: 9,
      since: '2026-12-13T11:39:25.464Z',
      detectedAt: '2026-12-13T11:45:00.000Z',
      endedAt: null,
      recent: { passed: 3, skipped: 28 },
      paths: [
        { lines: [{ route: '10JL', directionId: 0 }], points: 'b{o`Fnnt|L??|@|C??ZfADPFLVp@s@\\V`A??Tx@eDbBV|@FRd@|AHPFLDDPZh@`A??r@lAq@t@uC`DT`AsBhBe@`@EMUw@Mc@AGIWI]CGSs@ACEOOg@AGEOW_AW}@CKMc@_@qAs@gC}@cD{AoFCIK_@Qm@Sw@_@sACEm@yBCIy@wC[kAQo@CGW}@CICMEQCGCM??' },
        { lines: [{ route: '10AN', directionId: 1 }], points: 'nmp`Fxns|LxAQvAOlAO@?NCXC`BSj@G^E^ETE^GTGZG\\IVITGd@M\\K\\Kd@OTGZMHCTKvAm@@HBHb@hCRfARjAJh@^hBBNBHLXFNDNRx@@J@B@F@H?H?HAHCLEPENKXIRKNKR}BfC?A' },
        { lines: [{ route: '10AN', directionId: 0 }], points: 'xrp`Fbxt|Lj@hAVf@HRfBqBJM|CoDf@k@pCaDrA{AvCgDn@u@|BgCJSJOFS@?JYDODQBM@I?I?IAICKAKSy@EOGOMYCICO_@iBKi@G]_@uBc@iCACAEAIESCGEGIIc@RSHi@Tu@\\SHYJ[JWH]Je@LUFUFC@UDYFWDYF[Bc@FuC\\E?MBUB}@JoBTcBP' },
      ],
    },
    {
      id: '35776@2026-12-13T09:01:18.399Z',
      kind: 'calle',
      stops: ['35776', '35777', '35778', '35779', '91084'],
      from: '7175655',
      to: '35781',
      lines: [
        { route: '20ZW', directionId: 0, stops: ['35776', '35777', '35778', '35779', '91084'], from: '7175655', to: '35781', micros: 11, since: '2026-12-13T09:47:46.996Z', lastJump: '2026-12-13T13:51:19.474Z', recent: { passed: 0, skipped: 30 } },
        { route: '23NT', directionId: 0, stops: ['35776', '35777', '35778', '35779', '91084'], from: '7175655', to: '35781', micros: 9, since: '2026-12-13T09:01:18.399Z', lastJump: '2026-12-13T13:33:59.421Z', recent: { passed: 0, skipped: 30 } },
        { route: '22JO', directionId: 0, stops: ['35776', '35777', '35778', '35779', '91084'], from: '35484', to: '35782', micros: 5, since: '2026-12-13T10:21:48.206Z', lastJump: '2026-12-13T13:33:40.636Z', recent: { passed: 0, skipped: 25 } },
      ],
      micros: 25,
      since: '2026-12-13T09:47:46.996Z',
      detectedAt: '2026-12-13T10:00:00.000Z',
      endedAt: null,
      recent: { passed: 0, skipped: 85 },
      paths: [
        { lines: [{ route: '20ZW', directionId: 0 }, { route: '23NT', directionId: 0 }], points: '|~|_Fdtl}LBg@@I@[B]HyAJiBDw@Ds@LkBBg@FaAJiBHyA@MDs@@U@GLwB@ODu@Bg@@OHyALmB@SFaABYBQBWDWH_@BKBQ@KBQ@Y@W@UHs@BW@O' },
        { lines: [{ route: '22JO', directionId: 0 }], points: 'v~|_Fjvl}L?G@YFkA@I@[B]HyAJiBDw@Ds@JiB@AJiBJiBJgBDs@@U@GLwB@OH}A@ODm@Bk@LmB@SFaABYBQBWDWH_@BKBQ@G' },
      ],
    },
    {
      id: '91066@2026-12-13T10:10:42.738Z',
      kind: 'calle',
      stops: ['91066', '35644', '35868', '35869'],
      from: '91040',
      to: '91045',
      lines: [
        { route: '23NT', directionId: 1, stops: ['91066', '35644', '35868', '35869'], from: '91040', to: '91045', micros: 8, since: '2026-12-13T10:10:42.738Z', lastJump: '2026-12-13T13:57:41.691Z', recent: { passed: 0, skipped: 24 } },
        { route: '20ZW', directionId: 1, stops: ['91066', '35644', '35868', '35869'], from: '91040', to: '91045', micros: 7, since: '2026-12-13T11:40:29.513Z', lastJump: '2026-12-13T13:49:19.570Z', recent: { passed: 0, skipped: 24 } },
        { route: '22JO', directionId: 1, stops: ['91066', '35644', '35868', '35869'], from: '91040', to: '91089', micros: 2, since: '2026-12-13T11:35:50.447Z', lastJump: '2026-12-13T12:37:59.960Z', recent: { passed: 0, skipped: 8 } },
      ],
      micros: 17,
      since: '2026-12-13T11:35:50.447Z',
      detectedAt: '2026-12-13T11:00:00.000Z',
      endedAt: null,
      recent: { passed: 0, skipped: 56 },
      paths: [
        { lines: [{ route: '23NT', directionId: 1 }, { route: '20ZW', directionId: 1 }], points: 'he}_F|ak}L?BCPCJI^EVCVCPCXG`AARMlB?NIhAANI|AANMvBAFATEr@KfBKhBCXGnAMjBEr@Ev@GfAC`@IxAC\\AZAHGjAAXCj@GfA' },
        { lines: [{ route: '22JO', directionId: 1 }], points: 'pe}_Fh`k}L??AXCPAJCPCJI^EVCVCPCXG`AARMlBIxAANGfAATANMvBAFAL?FEr@KfBKhBKhBMjBEr@APCd@KhBIxAC\\AZAHGjAAXCj@GfA?LC\\KrBEhACZ?@' },
      ],
    },
    {
      id: '50017@2026-12-13T12:37:20.918Z',
      kind: 'linea',
      stops: ['50017', '50208'],
      from: 'R-00001',
      to: '45055',
      lines: [
        { route: '30NC', directionId: 0, stops: ['50017', '50208'], from: 'R-00001', to: '45055', micros: 3, since: '2026-12-13T12:37:20.918Z', lastJump: '2026-12-13T13:10:57.769Z', recent: { passed: 3, skipped: 6 } },
      ],
      micros: 3,
      since: '2026-12-13T12:37:20.918Z',
      detectedAt: '2026-12-13T13:15:00.000Z',
      endedAt: null,
      recent: { passed: 3, skipped: 6 },
      paths: [
        { lines: [{ route: '30NC', directionId: 0 }], points: 'jyf_Fjjo|LDNZrAXhAFVDN@FDNp@jCn@bCvAxFBJtE_BFC~Ag@`A[hCy@HCdA_@FADAD?D@DB??BDBDJVBHDDBDFBDBF?F?z@Kz@Il@El@Ex@E' },
      ],
    },
  ];
  const detours = sections
    .filter((s) => s.endedAt == null)
    .flatMap((s) => s.lines.map(({ route, directionId, stops, micros, since, lastJump }) => ({ route, directionId, stops, micros, since, lastJump })));
  return { network: '1d1a4b379f3d', generatedAt: '2026-12-13T14:00:00.000Z', sections, detours };
}
