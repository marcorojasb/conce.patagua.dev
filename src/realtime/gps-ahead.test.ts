import { describe, expect, it } from 'vitest';
import type { BusSpeeds } from '@/lib/bus-speeds';
import { AHEAD, DirectionTrack, advanceAlong, estimateAhead, secondsAlong, usableSpeeds } from '@/realtime/gps-ahead';
import type { LatLngTuple, RouteDirection, Stop } from '@/types/transport';

// Un recorrido sintético recto hacia el norte desde Plaza Independencia: un
// vértice cada 50 m y un paradero cada 300 m (A en 0 m, B en 300 m, …, F en 1500 m).
const LAT0 = -36.827;
const LNG0 = -73.05;
const M_PER_DEG_LAT = 111_320;
const latAt = (m: number) => LAT0 + m / M_PER_DEG_LAT;
const PATH: LatLngTuple[] = Array.from({ length: 31 }, (_, i) => [latAt(i * 50), LNG0]);
const STOP_IDS = ['A', 'B', 'C', 'D', 'E', 'F'];
const STOPS: Stop[] = STOP_IDS.map((id, i) => ({ id: `gtfs-stop-${id}`, name: id, lat: latAt(i * 300), lng: LNG0 }));
const DIRECTION: RouteDirection = { directionId: 0, headsign: 'Prueba', path: PATH, stops: STOPS };

function speedsOf(segments: Record<string, number>, generatedAt: number | null = 0): BusSpeeds {
  return {
    network: 'abcdef',
    generatedAt,
    windowMinutes: 60,
    segments: new Map(Object.entries(segments).map(([key, kmh]) => [key, [kmh, 3] as const])),
  };
}

/** Fix a `m` metros del inicio (y `east` metros al este del trazado). */
const fixAt = (m: number, east = 0, bearing: number | null = 0) => ({
  lat: latAt(m),
  lng: LNG0 + east / (M_PER_DEG_LAT * Math.cos(LAT0 * (Math.PI / 180))),
  bearing,
});

describe('DirectionTrack', () => {
  const track = new DirectionTrack(PATH, STOPS);

  it('mide el trazado y ubica los paraderos en orden, con las claves de /api/speeds', () => {
    expect(track.length).toBeCloseTo(1500, 0);
    expect(track.stopAlong.map((m) => Math.round(m))).toEqual([0, 300, 600, 900, 1200, 1500]);
    expect(track.keys).toEqual(['A>B', 'B>C', 'C>D', 'D>E', 'E>F']);
    expect(track.stopIds).toEqual(STOPS.map((s) => s.id));
    expect(track.end).toBeCloseTo(1500, 0);
  });

  it('proyecta un punto sobre el trazado: metros desde el inicio y distancia', () => {
    const p = track.project(latAt(420), LNG0 + 30 / (M_PER_DEG_LAT * Math.cos(LAT0 * (Math.PI / 180))));
    expect(p!.along).toBeCloseTo(420, 0);
    expect(p!.offset).toBeCloseTo(30, 0);
  });

  it('pointAt devuelve el punto y el rumbo del trazado', () => {
    const p = track.pointAt(750);
    expect(p.lat).toBeCloseTo(latAt(750), 6);
    expect(p.lng).toBeCloseTo(LNG0, 6);
    expect(p.bearing).toBeCloseTo(0, 3);
  });

  it('segmentAt: -1 antes del primer paradero, el tramo i entre i e i + 1', () => {
    const shifted = new DirectionTrack(PATH, STOPS.slice(1));
    expect(shifted.segmentAt(100)).toBe(-1);
    expect(track.segmentAt(0)).toBe(0);
    expect(track.segmentAt(299)).toBe(0);
    expect(track.segmentAt(300.5)).toBe(1);
    expect(track.segmentAt(1400)).toBe(4);
  });

  it('slice va del primer punto al último con los vértices del medio, raleados si son muchos', () => {
    const trail = track.slice(120, 330);
    expect(trail[0][0]).toBeCloseTo(latAt(120), 6);
    expect(trail.at(-1)![0]).toBeCloseTo(latAt(330), 6);
    expect(trail.length).toBe(2 + 4); // 150, 200, 250, 300
    const long = track.slice(0, 1500, 6);
    expect(long.length).toBe(6);
    expect(long[0][0]).toBeCloseTo(latAt(0), 6);
    expect(long.at(-1)![0]).toBeCloseTo(latAt(1500), 6);
  });

  it('con rumbo, prefiere el pedazo del recorrido que va en ese sentido', () => {
    // Ida al norte 600 m y vuelta por la misma calle: el punto en 200 m queda en los dos pedazos.
    const there: LatLngTuple[] = Array.from({ length: 13 }, (_, i) => [latAt(i * 50), LNG0]);
    const back: LatLngTuple[] = Array.from({ length: 12 }, (_, i) => [latAt(550 - i * 50), LNG0]);
    const loop = new DirectionTrack([...there, ...back], [STOPS[0], STOPS[2]]);
    expect(loop.project(latAt(200), LNG0, 0)!.along).toBeCloseTo(200, 0);
    expect(loop.project(latAt(200), LNG0, 180)!.along).toBeCloseTo(1000, 0);
  });

  it('passesTwice: sin rumbo, dónde no se sabe en cuál de dos pasadas va una micro', () => {
    // Ida al norte 600 m y vuelta 30 m al este, hasta los 300 m.
    const east = (m: number) => LNG0 + m / (M_PER_DEG_LAT * Math.cos(LAT0 * (Math.PI / 180)));
    const there: LatLngTuple[] = Array.from({ length: 13 }, (_, i) => [latAt(i * 50), LNG0]);
    const back: LatLngTuple[] = Array.from({ length: 7 }, (_, i) => [latAt(600 - i * 50), east(30)]);
    const loop = new DirectionTrack([...there, ...back], [STOPS[0], STOPS[1]]);
    expect(loop.passesTwice(latAt(450), east(15), AHEAD.maxOffsetM)).toBe(true);
    // Junto a una sola pasada, o en la vuelta de arriba (una sola pasada que dobla), no.
    expect(loop.passesTwice(latAt(150), LNG0, AHEAD.maxOffsetM)).toBe(false);
    expect(loop.passesTwice(latAt(600), east(15), AHEAD.maxOffsetM)).toBe(false);
    expect(track.passesTwice(latAt(700), LNG0, AHEAD.maxOffsetM)).toBe(false);
  });
});

describe('advanceAlong', () => {
  const track = new DirectionTrack(PATH, STOPS);

  it('avanza tramo a tramo con la velocidad de cada uno', () => {
    // 10 m/s en el tramo 0 y 5 m/s en el 1: de 200 m, 10 s llegan a 300 m y 10 s más a 350 m.
    const speedOf = (i: number) => (i === 0 ? 10 : 5);
    expect(advanceAlong(track, 200, 20, speedOf)).toBeCloseTo(350, 6);
  });

  it('se detiene en el último paradero', () => {
    expect(advanceAlong(track, 1400, 600, () => 10)).toBeCloseTo(1500, 0);
  });

  it('sin velocidad para un tramo, se queda donde llegó', () => {
    const speedOf = (i: number) => (i === 0 ? 10 : null);
    expect(advanceAlong(track, 200, 60, speedOf)).toBeCloseTo(300, 6);
  });
});

describe('secondsAlong', () => {
  const track = new DirectionTrack(PATH, STOPS);

  it('lo contrario de advanceAlong: suma cada pedazo a la velocidad de su tramo', () => {
    // De 200 a 350 m: 100 m a 10 m/s y 50 m a 5 m/s.
    const measured = (i: number) => (i === 0 ? 10 : 5);
    expect(secondsAlong(track, 200, 350, measured, null)).toEqual({ seconds: expect.closeTo(20, 6), measuredM: expect.closeTo(150, 6) });
    expect(advanceAlong(track, 200, 20, measured)).toBeCloseTo(350, 6);
  });

  it('un tramo sin medir va con la de respaldo y no cuenta como medido', () => {
    const measured = (i: number) => (i === 0 ? 10 : null);
    const out = secondsAlong(track, 200, 400, measured, 4);
    expect(out!.seconds).toBeCloseTo(10 + 25, 6);
    expect(out!.measuredM).toBeCloseTo(100, 6);
  });

  it('sin ninguna velocidad para un pedazo no hay tiempo; de un punto a sí mismo, cero', () => {
    expect(secondsAlong(track, 200, 400, (i) => (i === 0 ? 10 : null), null)).toBeNull();
    expect(secondsAlong(track, 600, 600, () => null, null)).toEqual({ seconds: 0, measuredM: 0 });
  });
});

describe('estimateAhead', () => {
  // 36 km/h = 10 m/s en todos los tramos.
  const flat = speedsOf({ 'A>B': 36, 'B>C': 36, 'C>D': 36, 'D>E': 36, 'E>F': 36 });

  it('mueve la micro por su trazado a la velocidad del tramo y deja la estela desde el reporte', () => {
    const ahead = estimateAhead(DIRECTION, fixAt(400, 10), 30_000, flat)!;
    expect(ahead.aheadM).toBeCloseTo(300, 0);
    expect(ahead.lat).toBeCloseTo(latAt(700), 6);
    expect(ahead.lng).toBeCloseTo(LNG0, 6);
    expect(ahead.bearing).toBeCloseTo(0, 3);
    expect(ahead.trail[0][0]).toBeCloseTo(latAt(400), 6);
    expect(ahead.trail.at(-1)![0]).toBeCloseTo(latAt(700), 6);
  });

  it('usa la velocidad de cada tramo', () => {
    // C>D a 18 km/h (5 m/s): de 500 m, 10 s a 10 m/s hasta 600 y 20 s a 5 m/s hasta 700.
    const slow = speedsOf({ 'A>B': 36, 'B>C': 36, 'C>D': 18, 'D>E': 36, 'E>F': 36 });
    expect(estimateAhead(DIRECTION, fixAt(500), 30_000, slow)!.aheadM).toBeCloseTo(200, 0);
  });

  it('un tramo sin medir usa la mediana del sentido, y sin ninguno la de la red', () => {
    const partial = speedsOf({ 'A>B': 18, 'B>C': 18 });
    // En C>D (sin medir) va a 5 m/s, la mediana de los medidos del sentido.
    expect(estimateAhead(DIRECTION, fixAt(650), 20_000, partial)!.aheadM).toBeCloseTo(100, 0);
    const elsewhere = speedsOf({ 'X>Y': 36, 'Y>Z': 36, 'Z>W': 72 });
    expect(estimateAhead(DIRECTION, fixAt(650), 20_000, elsewhere)!.aheadM).toBeCloseTo(200, 0);
  });

  it('proyecta a lo más AHEAD.maxMs y nunca pasa del último paradero', () => {
    expect(estimateAhead(DIRECTION, fixAt(300), 10 * 60_000, flat)!.aheadM).toBeCloseTo((AHEAD.maxMs / 1000) * 10, 0);
    const atEnd = estimateAhead(DIRECTION, fixAt(1400), 60_000, flat)!;
    expect(atEnd.aheadM).toBeCloseTo(100, 0);
    expect(atEnd.lat).toBeCloseTo(latAt(1500), 6);
    expect(estimateAhead(DIRECTION, fixAt(1500), 60_000, flat)).toBeNull();
  });

  it('no mueve una micro con un reporte recién llegado, en la cabecera o lejos de su trazado', () => {
    expect(estimateAhead(DIRECTION, fixAt(400), AHEAD.minMs - 1, flat)).toBeNull();
    expect(estimateAhead(DIRECTION, fixAt(AHEAD.headM - 50), 30_000, flat)).toBeNull();
    expect(estimateAhead(DIRECTION, fixAt(400, AHEAD.maxOffsetM + 20), 30_000, flat)).toBeNull();
  });

  it('un avance de pocos metros no se marca', () => {
    // 1 km/h ≈ 0,28 m/s: en 10 s son menos de AHEAD.minAheadM.
    const crawl = speedsOf({ 'A>B': 1, 'B>C': 1, 'C>D': 1, 'D>E': 1, 'E>F': 1 });
    expect(estimateAhead(DIRECTION, fixAt(400), 10_000, crawl)).toBeNull();
  });

  it('no mueve una micro que va al revés de su sentido; sin rumbo, sí', () => {
    expect(estimateAhead(DIRECTION, fixAt(400, 0, 180), 30_000, flat)).toBeNull();
    expect(estimateAhead(DIRECTION, fixAt(400, 0, 60), 30_000, flat)).not.toBeNull();
    expect(estimateAhead(DIRECTION, fixAt(400, 0, null), 30_000, flat)).not.toBeNull();
  });
});

describe('usableSpeeds', () => {
  const now = Date.UTC(2026, 11, 6, 15, 0, 0);

  it('descarta velocidades vacías o de un recolector detenido', () => {
    expect(usableSpeeds(null, now)).toBeNull();
    expect(usableSpeeds(speedsOf({}, now), now)).toBeNull();
    expect(usableSpeeds(speedsOf({ 'A>B': 20 }, now - AHEAD.speedsMaxAgeMs - 1), now)).toBeNull();
    const fresh = speedsOf({ 'A>B': 20 }, now - 10 * 60_000);
    expect(usableSpeeds(fresh, now)).toBe(fresh);
    const undated = speedsOf({ 'A>B': 20 }, null);
    expect(usableSpeeds(undated, now)).toBe(undated);
  });
});
