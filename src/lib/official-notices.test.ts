import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  cortesOfDay,
  corteSoon,
  noticeDirections,
  noticeHours,
  noticeKind,
  noticeMeters,
  noticeStreet,
  officialNoticesAt,
} from '@/lib/official-notices';
import { parseOfficialNotices, type OfficialNoticeItem } from '@/realtime/official-notices';
import { INCENDIO_MONDAY, INCENDIO_X_NOTICE, officialNoticesFixture, PODA_SATURDAY, xNoticesFixture } from '@/realtime/official-notices.fixtures';
import type { Route } from '@/types/transport';

const MIN = 60_000;
const SATURDAY = Date.parse(PODA_SATURDAY);
const [PODA] = parseOfficialNotices(officialNoticesFixture())!;

// Los paraderos del sábado 12-12-2026: el saltado de Abdón Cifuentes esq. Sady Zañartu, a 4 m de un punto
// del aviso; el de la 60XL en Benjamín Subercasseaux, a 81 m, y Paicaví esq. Freire, en el centro.
const SADY_ZANARTU: [number, number] = [-36.7902722, -73.0452599];
const SUBERCASSEAUX: [number, number] = [-36.7898012, -73.0446277];
const CENTRO: [number, number] = [-36.8268, -73.0497];

const notice = (over: Partial<OfficialNoticeItem>): OfficialNoticeItem => ({ ...PODA, ...over });

describe('officialNoticesAt', () => {
  it('el desvío de la poda de Abdón Cifuentes es por el aviso: cerca de sus puntos y en su horario', () => {
    expect(Math.round(noticeMeters(SADY_ZANARTU, PODA))).toBe(4);
    expect(Math.round(noticeMeters(SUBERCASSEAUX, PODA))).toBe(81);
    // El GPS vio el desvío de 10:20 a 15:26 y el de la 60XL de 10:39 a 13:19 (el aviso, de 09:00 a 16:00).
    const at = (clock: string) => Date.parse(`2026-12-12T${clock}:00-03:00`);
    expect(officialNoticesAt([SADY_ZANARTU], at('10:20'), at('15:26'), [PODA])).toEqual([PODA]);
    expect(officialNoticesAt([SUBERCASSEAUX], at('10:39'), at('13:19'), [PODA])).toEqual([PODA]);
    // Mientras sigue, hasta ahora.
    expect(officialNoticesAt([SADY_ZANARTU], at('10:20'), SATURDAY, [PODA])).toEqual([PODA]);
    expect(officialNoticesAt([CENTRO], at('10:20'), SATURDAY, [PODA])).toEqual([]);
    expect(officialNoticesAt([], at('10:20'), SATURDAY, [PODA])).toEqual([]);
  });

  it('las calles se cortan antes: vale desde dos horas antes y hasta dos horas después del fin', () => {
    const from = Date.parse(PODA.from!);
    const to = Date.parse(PODA.to!);
    expect(officialNoticesAt([SADY_ZANARTU], from - 120 * MIN, from, [PODA])).toEqual([PODA]);
    expect(officialNoticesAt([SADY_ZANARTU], from - 121 * MIN, from, [PODA])).toEqual([]);
    // Lo que empieza después del fin es otra cosa; lo que sigue más de dos horas después, también.
    expect(officialNoticesAt([SADY_ZANARTU], to + MIN, to + 30 * MIN, [PODA])).toEqual([]);
    expect(officialNoticesAt([SADY_ZANARTU], to - 60 * MIN, to + 120 * MIN, [PODA])).toEqual([PODA]);
    expect(officialNoticesAt([SADY_ZANARTU], to - 60 * MIN, to + 121 * MIN, [PODA])).toEqual([]);
  });

  it('un aviso sin hora o que avisa que vuelve el tránsito no explica nada', () => {
    const since = SATURDAY - 60 * MIN;
    expect(officialNoticesAt([SADY_ZANARTU], since, SATURDAY, [notice({ from: null, to: null })])).toEqual([]);
    expect(officialNoticesAt([SADY_ZANARTU], since, SATURDAY, [notice({ closes: false })])).toEqual([]);
  });

  it('cuenta la distancia a las líneas del aviso, y el más cercano va primero', () => {
    // Una línea por Abdón Cifuentes que pasa a ~20 m de Benjamín Subercasseaux, y otra a ~200 m.
    const street = notice({ id: 'calle', points: [], lines: [[[-36.7897, -73.0449], [-36.7911, -73.0459]]] });
    const far = notice({ id: 'lejos', points: [[-36.7880, -73.0447]], lines: [] });
    expect(noticeMeters(SUBERCASSEAUX, street)).toBeLessThan(30);
    expect(officialNoticesAt([SUBERCASSEAUX], SATURDAY - 60 * MIN, SATURDAY, [far, PODA, street]).map((n) => n.id)).toEqual(['calle', PODA.id, 'lejos']);
  });
});

describe('noticeStreet', () => {
  it('la primera calle como la escriben los paraderos', () => {
    expect(noticeStreet(PODA)).toBe('Abdón Cifuentes');
    expect(noticeStreet({ streets: ['Avenida O´higgins', 'Castellón'], comuna: 'Concepción' })).toBe("Av. O'Higgins");
    expect(noticeStreet({ streets: ['Avenida Pedro De Valdivia'], comuna: 'Concepción' })).toBe('Av. Pedro de Valdivia');
    expect(noticeStreet({ streets: ['Jerónimo De Quiroga'], comuna: 'Concepción' })).toBe('Jerónimo de Quiroga');
    // «Las» y «Los» se quedan como están: «Av. Las Torres».
    expect(noticeStreet({ streets: ['Avenida Las Torres'], comuna: 'San Pedro de la Paz' })).toBe('Av. Las Torres');
    expect(noticeStreet({ streets: [], comuna: 'Hualpén' })).toBe('Hualpén');
  });
});

describe('noticeHours', () => {
  const day = (from: string, to: string) => ({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });

  it('el horario de un día; si no es hoy, con el día', () => {
    expect(noticeHours(PODA, SATURDAY)).toBe('09:00–16:00');
    expect(noticeHours(PODA, SATURDAY - 1440 * MIN)).toMatch(/^.+ · 09:00–16:00$/);
    expect(noticeHours(PODA, SATURDAY - 1440 * MIN)).not.toMatch(/^hoy/);
    // Lo que termina a medianoche es de ese día.
    expect(noticeHours(day('2026-12-12T18:00:00-03:00', '2026-12-13T00:00:00-03:00'), SATURDAY)).toBe('18:00–24:00');
  });

  it('una noche, hasta la hora de la mañana; más largo, hasta el día', () => {
    const night = day('2026-12-12T22:00:00-03:00', '2026-12-13T06:00:00-03:00');
    expect(noticeHours(night, SATURDAY)).toMatch(/^hasta .+ a las 06:00$/);
    expect(noticeHours(night, Date.parse('2026-12-13T02:00:00-03:00'))).toBe('hasta las 06:00');
    expect(noticeHours(day('2026-12-01T08:00:00-03:00', '2026-12-20T18:00:00-03:00'), SATURDAY)).toMatch(/^hasta .*20/);
    expect(noticeHours({ from: null, to: null }, SATURDAY)).toBe('');
  });

  it('de 00:00 a 24:00, todo el día; sin fin dicho (un choque en X), desde cuándo', () => {
    expect(noticeHours(day('2026-12-12T00:00:00-03:00', '2026-12-13T00:00:00-03:00'), SATURDAY)).toBe('todo el día');
    expect(noticeHours(day('2026-12-13T00:00:00-03:00', '2026-12-14T00:00:00-03:00'), SATURDAY)).toBe('mañana · todo el día');
    // El incendio de Chiguayante del lunes 21-12-2026: a las 11:30 nadie había dicho hasta cuándo.
    const [incendio] = parseOfficialNotices({ notices: [INCENDIO_X_NOTICE] })!;
    expect(noticeHours(incendio, Date.parse(INCENDIO_MONDAY))).toBe('desde las 10:58');
    expect(noticeHours(incendio, Date.parse(INCENDIO_MONDAY) + 1440 * MIN)).toBe('desde ayer a las 10:58');
    expect(noticeHours({ ...incendio, estimatedEnd: false }, Date.parse(INCENDIO_MONDAY))).toBe('10:58–13:58');
  });
});

describe('noticeKind', () => {
  it('obras, un evento u otro corte, como lo clasifica la fuente', () => {
    expect(noticeKind({ kind: 'Trabajos' })).toBe('obra');
    expect(noticeKind({ kind: 'Evento' })).toBe('evento');
    expect(noticeKind({ kind: 'Actividad deportiva' })).toBe('evento');
    expect(noticeKind({ kind: '' })).toBe('otro');
  });
});

describe('cortes avisados de hoy', () => {
  const at = (day: string, clock: string) => Date.parse(`2026-12-${day}T${clock}:00-03:00`);

  it('los de hoy que no terminaron, desde la medianoche; el que empieza antes, primero', () => {
    // La poda: el sábado 12 de 09:00 a 16:00.
    expect(cortesOfDay([PODA], at('12', '00:00'))).toEqual([PODA]);
    expect(cortesOfDay([PODA], at('12', '15:59'))).toEqual([PODA]);
    expect(cortesOfDay([PODA], at('12', '16:00'))).toEqual([]);
    // La noche antes es de mañana.
    expect(cortesOfDay([PODA], at('11', '23:00'))).toEqual([]);
    // Uno de varios días sale mientras dura.
    const obra = notice({ id: 'obra', from: '2026-12-10T12:00:00.000Z', to: '2026-12-20T23:00:00.000Z' });
    expect(cortesOfDay([PODA, obra], at('12', '10:00')).map((n) => n.id)).toEqual(['obra', PODA.id]);
    expect(cortesOfDay([PODA, obra], at('19', '10:00')).map((n) => n.id)).toEqual(['obra']);
    // Sin hora, o si avisa que vuelve el tránsito, no.
    expect(cortesOfDay([notice({ from: null, to: null })], at('12', '10:00'))).toEqual([]);
    expect(cortesOfDay([notice({ closes: false })], at('12', '10:00'))).toEqual([]);
  });

  it('de X, solo lo que corta una calle: el incendio de Chiguayante sí, un choque no (sale junto a lo que ve el GPS)', () => {
    const now = Date.parse(INCENDIO_MONDAY);
    const [incendio, choque] = parseOfficialNotices(xNoticesFixture(now))!;
    expect(cortesOfDay([incendio, choque], now)).toEqual([incendio]);
    expect(corteSoon(incendio, now)).toBe(true);
    // El choque explica el taco de 21 de Mayo (desde Argomedo) que empezó 11 min antes de ahora.
    const argomedo: [number, number] = [-36.8152523, -73.0672585];
    expect(officialNoticesAt([argomedo], now - 11 * MIN, now, [incendio, choque])).toEqual([choque]);
  });

  it('el chip lo cuenta desde dos horas antes de que empiece hasta que termina', () => {
    expect(corteSoon(PODA, at('12', '06:59'))).toBe(false);
    expect(corteSoon(PODA, at('12', '07:00'))).toBe(true);
    expect(corteSoon(PODA, at('12', '15:59'))).toBe(true);
    expect(corteSoon(PODA, at('12', '16:00'))).toBe(false);
    expect(corteSoon(notice({ from: null, to: null }), at('12', '10:00'))).toBe(false);
  });
});

describe('las líneas que pasan por un corte', () => {
  // Una calle de este a oeste de unos 180 m y trazados de prueba alrededor.
  const LAT = -36.8;
  const STREET: [number, number][] = [
    [LAT, -73.05],
    [LAT, -73.048],
  ];
  const route = (id: string, path: [number, number][], type = 'micro'): Route =>
    ({ id, code: id, type, color: '#000000', directions: [{ directionId: 0, path, stops: [] }] }) as unknown as Route;
  const ROUTES = [
    // Por la calle, 6 m corrida.
    route('por-la-calle', [
      [LAT - 0.00005, -73.055],
      [LAT - 0.00005, -73.04],
    ]),
    // La cruza en una esquina y en medio.
    route('cruza-esquina', [
      [LAT - 0.01, -73.05],
      [LAT + 0.01, -73.05],
    ]),
    route('cruza-medio', [
      [LAT - 0.01, -73.049],
      [LAT + 0.01, -73.049],
    ]),
    // Por la paralela, a 100 m.
    route('paralela', [
      [LAT + 0.0009, -73.055],
      [LAT + 0.0009, -73.04],
    ]),
    // El Biotrén no va por las calles.
    route(
      'tren',
      [
        [LAT, -73.055],
        [LAT, -73.04],
      ],
      'biotren',
    ),
  ];
  const ids = (n: Pick<OfficialNoticeItem, 'points' | 'lines'>) => noticeDirections(n, ROUTES).map((d) => d.routeId);

  it('con la calle cortada, las que la recorren, no las que la cruzan', () => {
    expect(ids({ points: [], lines: [STREET] })).toEqual(['por-la-calle']);
    // Sus esquinas son sus puntas, no lugares sueltos.
    expect(ids({ points: [STREET[0], STREET[1]], lines: [STREET] })).toEqual(['por-la-calle']);
  });

  it('con solo lugares, las que pasan cerca de alguno', () => {
    expect(ids({ points: [[LAT, -73.049]], lines: [] })).toEqual(['por-la-calle', 'cruza-medio']);
    // Uno suelto aparte de la calle también cuenta.
    expect(ids({ points: [[LAT + 0.0009, -73.052]], lines: [STREET] })).toEqual(['por-la-calle', 'paralela']);
    expect(ids({ points: [], lines: [] })).toEqual([]);
  });

  describe('con las líneas del visor', () => {
    beforeAll(async () => {
      await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
    });

    it('la poda de Abdón Cifuentes: entre sus sentidos, los siete que el GPS vio desviarse ese sábado', () => {
      const codes = noticeDirections(PODA, routes.ROUTES).map((d) => `${routes.ROUTES.find((r) => r.id === d.routeId)!.code}#${d.directionId}`);
      for (const seen of ['43JT#1', '60YK#0', '60XL#0', '60XL#1', '65DQ#1', '65ER#1', '65FS#1']) expect(codes).toContain(seen);
      expect(new Set(codes.map((c) => c.split('#')[0])).size).toBe(7);
    });
  });
});
