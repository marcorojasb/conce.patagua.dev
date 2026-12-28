import { describe, expect, it } from 'vitest';
import type { BusSpeeds } from '@/lib/bus-speeds';
import { distanceAtTime, timeProfile } from '@/realtime/estimate-advance';
import { computeActiveVehicles, type SimulationRouteInput } from '@/realtime/simulated-vehicles';
import type { LatLngTuple, RouteDirection, RouteSchedule, Stop } from '@/types/transport';

// Un recorrido recto hacia el norte: un vértice cada 50 m y un paradero cada
// 300 m (A en 0 m, …, F en 1500 m), como en gps-ahead.test.ts.
const LAT0 = -36.827;
const LNG0 = -73.05;
const M_PER_DEG_LAT = 111_320;
const latAt = (m: number) => LAT0 + m / M_PER_DEG_LAT;
const PATH: LatLngTuple[] = Array.from({ length: 31 }, (_, i) => [latAt(i * 50), LNG0]);
const STOPS: Stop[] = ['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) => ({ id: `gtfs-stop-${id}`, name: id, lat: latAt(i * 300), lng: LNG0 }));
const direction = (): RouteDirection => ({ directionId: 0, headsign: 'Prueba', path: PATH, stops: STOPS });

function speedsOf(segments: Record<string, number>): BusSpeeds {
  return {
    network: 'abcdef',
    generatedAt: 0,
    windowMinutes: 60,
    segments: new Map(Object.entries(segments).map(([key, kmh]) => [key, [kmh, 3] as const])),
  };
}

describe('el ritmo de una micro estimada', () => {
  it('reparte la duración del viaje entre los tramos según lo medido', () => {
    // A>B a 9 km/h (lento, 120 s) y los otros cuatro a 36 km/h (30 s cada uno): 240 s en total.
    const profile = timeProfile(direction(), speedsOf({ 'A>B': 9, 'B>C': 36, 'C>D': 36, 'D>E': 36, 'E>F': 36 }))!;
    expect(profile).not.toBeNull();
    expect(distanceAtTime(profile, 0)).toBe(0);
    expect(distanceAtTime(profile, 1)).toBeCloseTo(1, 6);
    // A la mitad del tiempo (120 s) recién termina el tramo lento: 300 de 1500 m.
    expect(distanceAtTime(profile, 0.5)).toBeCloseTo(0.2, 2);
    // A los 3/4 (180 s) lleva dos tramos rápidos más: 900 m.
    expect(distanceAtTime(profile, 0.75)).toBeCloseTo(0.6, 2);
    // Nunca vuelve atrás y no se sale del trazado.
    let last = 0;
    for (let t = -0.1; t <= 1.1; t += 0.01) {
      const d = distanceAtTime(profile, t);
      expect(d).toBeGreaterThanOrEqual(last);
      expect(d).toBeLessThanOrEqual(1 + 1e-9);
      last = d;
    }
  });

  it('un tramo sin medir va a la mediana de los medidos del sentido', () => {
    // Medidos A>B lento y C>D, D>E rápidos: la mediana (36) va en B>C y E>F.
    const profile = timeProfile(direction(), speedsOf({ 'A>B': 9, 'C>D': 36, 'D>E': 36 }))!;
    expect(distanceAtTime(profile, 0.5)).toBeCloseTo(0.2, 2);
  });

  it('sin ningún tramo medido del sentido avanza parejo (null)', () => {
    expect(timeProfile(direction(), speedsOf({ 'X>Y': 20 }))).toBeNull();
    expect(timeProfile(direction(), speedsOf({}))).toBeNull();
  });

  it('en el mapa: a la misma hora, la micro va donde dice su ritmo y `progress` es la parte del trazado', () => {
    const dir = direction();
    const route: SimulationRouteInput = { id: 'R#0', routeId: 'R', color: '#000', path: PATH, direction: dir };
    // Un viaje que sale 08:00 y dura 4 min, todos los días; a las 08:02 lleva la mitad del tiempo.
    const trip: [number, number][] = [[480, 4]];
    const schedule = Array.from({ length: 7 }, () => trip) as RouteSchedule;
    const now = new Date('2026-12-16T11:02:00Z'); // 08:02 en Chile (verano, UTC−3).
    const even = computeActiveVehicles(now, [route], { 'R#0': schedule });
    expect(even).toHaveLength(1);
    expect(even[0].progress).toBeCloseTo(0.5, 6);
    const speeds = speedsOf({ 'A>B': 9, 'B>C': 36, 'C>D': 36, 'D>E': 36, 'E>F': 36 });
    const paced = computeActiveVehicles(now, [route], { 'R#0': schedule }, {}, (r) => {
      const profile = r.direction ? timeProfile(r.direction, speeds) : null;
      return profile ? (elapsed) => distanceAtTime(profile, elapsed) : null;
    });
    expect(paced[0].progress).toBeCloseTo(0.2, 2);
    expect(paced[0].lat).toBeCloseTo(latAt(300), 5);
    expect(paced[0].elapsedMin).toBe(even[0].elapsedMin);
  });
});
