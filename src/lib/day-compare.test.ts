import { describe, expect, it } from 'vitest';
import { chileWallTime } from '@/lib/chile-time';
import {
  compareDays,
  dayCarouselTexts,
  DAY_SPEED_END_M,
  shortDayLabel,
  speedByHour,
  type DayComparison,
} from './day-compare';
import { DAY_SERIES_STEP_S, DAY_TRACKS_VERSION, dayPlayer, type DayTrack, type DayTracks, type LatLng } from './day-tracks';
import { ALT_MAX, VISOR_SITE, X_MAX, xLength } from './social-posts';

/** Polilínea codificada (Google, 5 decimales), para armar trazados de prueba. */
function encode(points: ReadonlyArray<LatLng>): string {
  let out = '';
  let prev = [0, 0];
  const put = (value: number) => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const [lat, lng] of points) {
    const e = [Math.round(lat * 1e5), Math.round(lng * 1e5)];
    put(e[0] - prev[0]);
    put(e[1] - prev[1]);
    prev = e;
  }
  return out;
}

// Una calle recta de unos 5 km hacia el este, en Concepción.
const LINE: LatLng[] = [
  [-36.83, -73.1],
  [-36.83, -73.044],
];
const HOUR = 3600;

/** Un rato de 05:30 a 08:00 de un día, con sus recorridos por la calle recta. */
function day(date: string, dayType: 0 | 1 | 2, tracks: DayTrack[], fromMinutes = 5 * 60 + 30): DayTracks {
  const from = chileWallTime(date, fromMinutes).getTime();
  return {
    version: DAY_TRACKS_VERSION,
    day: date,
    dayType,
    from,
    to: from + 2.5 * HOUR * 1000,
    services: { 'S1:I': { route: 'S1', directionId: 0, path: encode(LINE) } },
    tracks,
  };
}

const track = (micro: number, s: number[], m: number[]): DayTrack => ({ micro, service: 'S1:I', s, m });

// El sábado: la hora de las 06:00 empieza a los 1.800 s del rato y la de las 07:00 a los 5.400.
const SATURDAY = day('2026-12-12', 1, [
  track(0, [1800, 1860, 1920, 1980], [1000, 1360, 1720, 2080]), // 6 m/s
  track(1, [5400, 5460], [1000, 1600]), // 10 m/s, a las 07:00
  track(2, [1700, 1760], [1000, 1300]), // antes de la primera hora entera
  track(3, [2000, 2060], [100, 400]), // cerca de la punta donde parte
  track(4, [2100, 2600], [1000, 3000]), // dos posiciones demasiado separadas
  track(5, [2200, 2260], [2000, 1900]), // el GPS retrocede: no resta, pero el rato cuenta
  track(6, [2300, 2360], [4400, 4700]), // cerca de la punta donde termina
]);
const THURSDAY = day('2026-12-10', 0, [
  track(0, [1800, 1860], [1000, 1300]), // 5 m/s
  track(1, [1800, 1860], [2000, 2300]), // 5 m/s
  track(2, [5400, 5460], [1000, 1480]), // 8 m/s
]);

describe('speedByHour', () => {
  it('mide cada hora entera con lo que avanzaron por el recorrido, sin las puntas ni lo que no se ve', () => {
    const player = dayPlayer(SATURDAY);
    expect(player.walkers.get('S1:I')!.length - 4700).toBeLessThan(DAY_SPEED_END_M);
    const hours = speedByHour(player);
    expect(hours.map((h) => h.t)).toEqual([1800, 5400]);
    // 06:00: 1.080 m en 180 s de la micro 0, más los 60 s en que el GPS de la 5 retrocede.
    expect(hours[0].kmh).toBeCloseTo((1080 / 240) * 3.6, 9);
    expect(hours[0].hours).toBeCloseTo(240 / HOUR, 9);
    expect(hours[1].kmh).toBeCloseTo(36, 9);
  });

  it('deja sin velocidad la hora que nadie midió', () => {
    const empty = speedByHour(dayPlayer(day('2026-12-12', 1, [track(0, [5400, 5460], [1000, 1600])])));
    expect(empty.map((h) => h.kmh)).toEqual([null, 36]);
    expect(empty[0].hours).toBe(0);
  });
});

describe('compareDays', () => {
  const cmp = compareDays(dayPlayer(SATURDAY), dayPlayer(THURSDAY));

  it('junta los dos días cada DAY_SERIES_STEP_S y cada hora, a las mismas horas', () => {
    expect(cmp.street).toHaveLength((2.5 * HOUR) / DAY_SERIES_STEP_S + 1);
    expect(cmp.street.every((p, i) => p.t === i * DAY_SERIES_STEP_S)).toBe(true);
    expect(cmp.speed.map((h) => [h.t, Math.round(h.a! * 10) / 10, Math.round(h.b! * 10) / 10])).toEqual([
      [1800, 16.2, 18],
      [5400, 36, 28.8],
    ]);
    expect(cmp.speedWidest).toEqual({ t: 5400, a: cmp.speed[1].a, b: cmp.speed[1].b });
  });

  it('dice cuándo más se apartan (la primera vez) y lo de cada día', () => {
    const gap = Math.max(...cmp.street.map((p) => Math.abs(p.a - p.b)));
    expect(Math.abs(cmp.widest.a - cmp.widest.b)).toBe(gap);
    expect(cmp.street.findIndex((p) => Math.abs(p.a - p.b) === gap)).toBe(cmp.widest.t / DAY_SERIES_STEP_S);
    expect(cmp.a).toMatchObject({ day: '2026-12-12', dayType: 1, distinct: 7 });
    expect(cmp.b).toMatchObject({ day: '2026-12-10', dayType: 0, distinct: 3 });
    expect(cmp.a.peak.micros).toBe(Math.max(...cmp.street.map((p) => p.a)));
    expect(cmp.from).toBe(SATURDAY.from);
  });

  it('no compara un día consigo mismo ni ratos de horas distintas', () => {
    expect(() => compareDays(dayPlayer(SATURDAY), dayPlayer(SATURDAY))).toThrow(/consigo mismo/);
    const later = day('2026-12-10', 0, THURSDAY.tracks, 6 * 60);
    expect(() => compareDays(dayPlayer(SATURDAY), dayPlayer(later))).toThrow(/mismas horas: 05:30–08:00 y 06:00–08:30/);
  });
});

describe('dayCarouselTexts', () => {
  const cmp = compareDays(dayPlayer(SATURDAY), dayPlayer(THURSDAY));
  const texts = dayCarouselTexts(cmp);
  const all = (t: typeof texts) => [
    t.cover.kicker,
    t.cover.title,
    t.cover.caption,
    t.cover.alt,
    t.maps.kicker,
    t.maps.title,
    t.maps.alt,
    t.street.kicker,
    t.street.phrase,
    t.street.alt,
    t.speed.kicker,
    t.speed.phrase,
    t.speed.alt,
    t.x,
    t.instagram,
  ];

  it('nombra el día, las horas y el otro día sin el año', () => {
    expect(shortDayLabel('2026-12-10')).toBe('Jueves 10 dic');
    expect(texts.title).toBe('Un sábado por la mañana');
    expect(texts.cover.kicker).toBe('Sábado 12 dic 2026 · de 05:30 a 08:00');
    expect(texts.cover.caption).toBe(`micros en la calle a las ${clock(cmp, cmp.a.peak.t)}`);
    expect(texts.maps.title).toBe(`A las ${clock(cmp, cmp.widest.t)}`);
    expect(texts.street.legend).toEqual(['Sábado 12 dic', 'Jueves 10 dic']);
    expect(texts.street.kicker).toBe('De 05:30 a 08:00, cada 5 minutos');
    expect(texts.street.phrase).toBe('En todo el rato anduvieron 7 micros distintas; el jueves 10 dic, 3.');
    expect(texts.speed.phrase).toBe('De 07:00 a 08:00 anduvieron a 36 km/h; el jueves 10 dic, a 29 km/h.');
  });

  it('cabe en X con el enlace al final y nada se corta con «…»', () => {
    expect(xLength(texts.x)).toBeLessThanOrEqual(X_MAX);
    expect(texts.x.endsWith(VISOR_SITE)).toBe(true);
    expect(texts.x).toContain('anduvieron a 36 km/h');
    expect(texts.instagram).not.toContain(VISOR_SITE);
    for (const text of all(texts)) expect(text).not.toContain('…');
    for (const alt of [texts.cover.alt, texts.maps.alt, texts.street.alt, texts.speed.alt]) expect(alt.length).toBeLessThanOrEqual(ALT_MAX);
  });

  it('en X deja fuera la velocidad y después lo más que hubo antes que pasarse', () => {
    // Un título que se pasa por una letra con todo, y otro que se pasa también sin la velocidad.
    const full = xLength(texts.x);
    const speed = texts.speed.phrase.length + 1;
    const titled = (extra: number) => `${texts.title} ${'a'.repeat(extra)}`;
    const shorter = dayCarouselTexts(cmp, titled(X_MAX - full));
    expect(xLength(shorter.x)).toBeLessThanOrEqual(X_MAX);
    expect(shorter.x).not.toContain('km/h');
    expect(shorter.x).toContain('Lo más:');
    const shortest = dayCarouselTexts(cmp, titled(X_MAX - full + speed));
    expect(xLength(shortest.x)).toBeLessThanOrEqual(X_MAX);
    expect(shortest.x).not.toContain('Lo más:');
    expect(shortest.x).toContain(`A las ${clock(cmp, cmp.widest.t)}`);
  });

  it('dice si cada hora anduvieron igual y no inventa velocidad donde no la hay', () => {
    const same: DayComparison = { ...cmp, speed: [{ t: 1800, a: 21.2, b: 20.8 }], speedWidest: { t: 1800, a: 21.2, b: 20.8 } };
    expect(dayCarouselTexts(same).speed.phrase).toBe('Cada hora anduvieron a la misma velocidad que el jueves 10 dic.');
    const none: DayComparison = { ...cmp, speed: [{ t: 1800, a: null, b: 20 }], speedWidest: null };
    const t = dayCarouselTexts(none);
    expect(t.speed.phrase).toBe('Sin velocidad medida de 05:30 a 08:00.');
    expect(t.x).not.toContain('km/h');
    expect(t.speed.alt).toContain('06:00, sin dato y 20 km/h');
  });

  it('si la lista de cada hora no cabe en el texto alternativo, va sin ella', () => {
    const speed = Array.from({ length: 48 }, (_, i) => ({ t: 1800 + i * HOUR, a: 20 + (i % 7), b: 18 + (i % 5) }));
    const many: DayComparison = { ...cmp, speed, speedWidest: speed[0] };
    const alt = dayCarouselTexts(many).speed.alt;
    expect(alt.length).toBeLessThanOrEqual(ALT_MAX);
    expect(alt).toContain('Gráfico de barras');
    expect(alt).not.toMatch(/\d\d:\d\d, \d+ y \d+ km\/h/);
    expect(alt).toContain('anduvieron a 20 km/h');
  });
});

/** La hora de Chile a los `t` segundos del rato, como la escriben los textos. */
function clock(cmp: DayComparison, t: number): string {
  return new Date(cmp.from + t * 1000).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' });
}
