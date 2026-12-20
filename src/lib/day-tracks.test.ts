import { describe, expect, it } from 'vitest';
import { chileWallTime } from '@/lib/chile-time';
import {
  DAY_TRACK_GAP_S,
  DAY_TRACK_HOLD_S,
  DAY_TRACK_TRAIL_S,
  DAY_TRACKS_VERSION,
  dayPlayer,
  distinctMicros,
  microsSeries,
  parseDayTracks,
  pathWalker,
  type DayTracks,
  type LatLng,
} from './day-tracks';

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

/** Metros entre dos puntos por la esfera (haversine): una medida que no es la del recolector. */
function haversine(a: LatLng, b: LatLng): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(h));
}

// Una «L» en el centro de Concepción: unos 890 m al este y 1.110 m al norte.
const CORNER: LatLng[] = [
  [-36.83, -73.06],
  [-36.83, -73.05],
  [-36.82, -73.05],
];
const FROM = chileWallTime('2026-12-12', 5 * 60 + 30).getTime();

function tracks(over: Partial<DayTracks> = {}): DayTracks {
  return {
    version: DAY_TRACKS_VERSION,
    day: '2026-12-12',
    dayType: 1,
    from: FROM,
    to: FROM + 10 * 60_000,
    services: {
      'S1:I': { route: 'S1', directionId: 0, path: encode(CORNER) },
      'S1:R': { route: 'S1', directionId: 1, path: encode([...CORNER].reverse()) },
    },
    tracks: [],
    ...over,
  };
}

describe('parseDayTracks', () => {
  it('lee un archivo bien formado y deja las cifras de los ciclos', () => {
    const raw = tracks({ tracks: [{ micro: 0, service: 'S1:I', s: [-20, 40], m: [0, 400] }], cycles: [{ at: FROM, vehicles: 3 }] });
    const parsed = parseDayTracks(JSON.parse(JSON.stringify(raw)));
    expect(parsed.tracks).toEqual(raw.tracks);
    expect(parsed.cycles).toEqual([{ at: FROM, vehicles: 3 }]);
  });

  it('dice qué no cuadra', () => {
    expect(() => parseDayTracks({ ...tracks(), version: 2 })).toThrow(/versión 2/);
    expect(() => parseDayTracks({ ...tracks(), to: FROM })).toThrow(/desde y hasta/);
    expect(() => parseDayTracks(tracks({ services: { 'S1:I': { route: 'S1', directionId: 0, path: '_p~iF' } } }))).toThrow(/cortado/);
    expect(() => parseDayTracks(tracks({ tracks: [{ micro: 0, service: 'S9:I', s: [0], m: [0] }] }))).toThrow(/S9:I/);
    expect(() => parseDayTracks(tracks({ tracks: [{ micro: 0, service: 'S1:I', s: [0, 30], m: [0] }] }))).toThrow(/parejos/);
    expect(() => parseDayTracks(tracks({ tracks: [{ micro: 0, service: 'S1:I', s: [30, 30], m: [0, 10] }] }))).toThrow(/en orden/);
  });
});

describe('pathWalker', () => {
  const walker = pathWalker(CORNER);
  const legs = [haversine(CORNER[0], CORNER[1]), haversine(CORNER[1], CORNER[2])];

  it('mide el trazado como el recolector, a menos del 0,5 % de la esfera', () => {
    expect(Math.abs(walker.length - (legs[0] + legs[1])) / (legs[0] + legs[1])).toBeLessThan(0.005);
  });

  it('ubica cada distancia sobre el trazado y deja los extremos fuera de él', () => {
    expect(haversine(walker.at(legs[0] / 2), [-36.83, -73.055])).toBeLessThan(5);
    expect(haversine(walker.at(legs[0] + legs[1] / 2), [-36.825, -73.05])).toBeLessThan(5);
    expect(walker.at(-100)).toEqual([...CORNER[0]]);
    const [lat, lng] = walker.at(walker.length + 100);
    expect(lat).toBeCloseTo(CORNER[2][0], 9);
    expect(lng).toBeCloseTo(CORNER[2][1], 9);
  });

  it('corta el trazado entre dos distancias, con la esquina, en el sentido pedido', () => {
    const piece = walker.slice(500, 1500);
    expect(piece).toHaveLength(3);
    expect(piece[1]).toEqual([...CORNER[1]]);
    expect(walker.slice(1500, 500)).toEqual([...piece].reverse());
  });
});

describe('dayPlayer', () => {
  it('avanza entre dos posiciones seguidas y deja quieta la última hasta DAY_TRACK_HOLD_S', () => {
    const player = dayPlayer(tracks({ tracks: [{ micro: 0, service: 'S1:I', s: [0, 60, 120], m: [0, 600, 1200] }] }));
    const [track] = player.data.tracks;
    expect(player.metersAt(track, -1)).toBeNull();
    expect(player.metersAt(track, 30)).toEqual({ meters: 300, moving: true });
    expect(player.metersAt(track, 120 + DAY_TRACK_HOLD_S)).toEqual({ meters: 1200, moving: false });
    expect(player.metersAt(track, 121 + DAY_TRACK_HOLD_S)).toBeNull();
  });

  it('no inventa el camino entre dos posiciones más separadas que DAY_TRACK_GAP_S', () => {
    const player = dayPlayer(tracks({ tracks: [{ micro: 0, service: 'S1:I', s: [0, DAY_TRACK_GAP_S + 60], m: [0, 1500] }] }));
    const [track] = player.data.tracks;
    expect(player.metersAt(track, 60)).toEqual({ meters: 0, moving: false });
    expect(player.metersAt(track, DAY_TRACK_HOLD_S + 30)).toBeNull();
    expect(player.metersAt(track, DAY_TRACK_GAP_S + 60)).toEqual({ meters: 1500, moving: false });
  });

  it('cuenta una vez cada micro: en el cambio de sentido vale el recorrido que avanza y, si no, el más nuevo', () => {
    const player = dayPlayer(
      tracks({
        tracks: [
          { micro: 0, service: 'S1:I', s: [0, 60], m: [0, 600] },
          { micro: 0, service: 'S1:R', s: [50, 110], m: [0, 600] },
          { micro: 1, service: 'S1:I', s: [400, 460], m: [0, 600] },
        ],
      }),
    );
    expect(player.at(30).map((m) => [m.micro, m.service])).toEqual([[0, 'S1:I']]);
    // Las dos avanzan: la que empezó después.
    expect(player.at(55).find((m) => m.micro === 0)?.service).toBe('S1:R');
    // La de ida ya llegó y quedó quieta; la de vuelta avanza.
    expect(player.at(70).find((m) => m.micro === 0)?.service).toBe('S1:R');
    expect(player.at(70)).toHaveLength(1);
  });

  it('dibuja el rastro por la calle hasta DAY_TRACK_TRAIL_S atrás, y ninguno a la micro que recién aparece', () => {
    const s = Array.from({ length: 11 }, (_, i) => i * 30);
    const player = dayPlayer(tracks({ tracks: [{ micro: 0, service: 'S1:I', s, m: s.map((t) => t * 6) }] }));
    const now = player.at(300)[0];
    const trail = player.trail(now, 300);
    expect(trail.at(-1)).toEqual(player.position(now));
    expect(haversine(trail[0], pathWalker(CORNER).at((300 - DAY_TRACK_TRAIL_S) * 6))).toBeLessThan(1);
    expect(player.trail(player.at(0)[0], 0)).toEqual([]);
  });

  it('cuenta las micros en la calle a cada paso y las distintas que anduvieron en el rato', () => {
    const player = dayPlayer(
      tracks({
        tracks: [
          { micro: 0, service: 'S1:I', s: [-60, 0, 60], m: [0, 100, 200] },
          { micro: 1, service: 'S1:I', s: [240, 300], m: [0, 600] },
          // Antes del rato y ya fuera de la calle a su comienzo.
          { micro: 2, service: 'S1:R', s: [-400, -300], m: [0, 300] },
        ],
      }),
    );
    expect(microsSeries(player, 120)).toEqual([
      { t: 0, micros: 1 },
      { t: 120, micros: 1 },
      { t: 240, micros: 1 },
      { t: 360, micros: 1 },
      { t: 480, micros: 0 },
      { t: 600, micros: 0 },
    ]);
    expect(distinctMicros(player.data)).toBe(2);
  });
});
