import { describe, expect, it } from 'vitest';
import { noticeHours, noticeKind, noticeMeters, noticeStreet, officialNoticesAt } from '@/lib/official-notices';
import { parseOfficialNotices, type OfficialNoticeItem } from '@/realtime/official-notices';
import { officialNoticesFixture, PODA_SATURDAY } from '@/realtime/official-notices.fixtures';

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
});

describe('noticeKind', () => {
  it('obras, un evento u otro corte, como lo clasifica la fuente', () => {
    expect(noticeKind({ kind: 'Trabajos' })).toBe('obra');
    expect(noticeKind({ kind: 'Evento' })).toBe('evento');
    expect(noticeKind({ kind: 'Actividad deportiva' })).toBe('evento');
    expect(noticeKind({ kind: '' })).toBe('otro');
  });
});
