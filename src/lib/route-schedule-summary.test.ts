import { describe, expect, it } from 'vitest';
import { ROUTE_DIRECTION_SCHEDULES } from '@/data/gtfs-schedule.generated';
import { STATIC_SERVICE_PATTERNS } from '@/data/static-service-patterns';
import {
  departuresByHour,
  directionProgram,
  isEvenlySpaced,
  summarizeDay,
  summarizeProgramDay,
  summarizeToday,
} from '@/lib/route-schedule-summary';
import { STATIC_ROUTE_SCHEDULES } from '@/realtime/static-service-schedules';
import type { RouteSchedule, ScheduledTrip } from '@/types/transport';

function every(fromMin: number, toMin: number, stepMin: number, durationMin = 60): ScheduledTrip[] {
  const trips: ScheduledTrip[] = [];
  for (let t = fromMin; t <= toMin; t += stepMin) trips.push([t, durationMin]);
  return trips;
}

function weekdaysOnly(trips: ScheduledTrip[]): RouteSchedule {
  return [trips, trips, trips, trips, trips, [], []];
}

// Lunes a viernes 06:00–22:00: cada 20 min hasta las 09:00 y luego cada 30.
const URBAN = weekdaysOnly([...every(360, 540, 20), ...every(570, 1320, 30)]);

// 2026-05-18 es lunes; en mayo Chile está en CLT (-04).
const MONDAY_0830 = new Date('2026-05-18T08:30:00-04:00');

describe('summarizeToday', () => {
  it('resume hoy con primera y última salida, total, intervalo y próxima', () => {
    const summary = summarizeToday([URBAN], MONDAY_0830);
    expect(summary.day).toBe(0);
    expect(summary.first).toBe(360);
    expect(summary.last).toBe(1320);
    expect(summary.departures).toBe(10 + 26);
    expect(summary.operatingNow).toBe(true);
    // Ventana 07:30–09:30: salidas 07:40…09:00 cada 20 y 09:30 (30 después).
    expect(summary.headwayNow).toBe(20);
    expect(summary.nextDeparture).toEqual({ minutes: 520, dayOffset: 0 });
  });

  it('cuenta una salida exacta a la hora actual como próxima', () => {
    const summary = summarizeToday([URBAN], new Date('2026-05-18T08:40:00-04:00'));
    expect(summary.nextDeparture).toEqual({ minutes: 520, dayOffset: 0 });
  });

  it('usa hora de Chile aunque el instante UTC ya sea otro día', () => {
    // 01:35Z del martes = 21:35 del lunes en Chile (CLT).
    const summary = summarizeToday([URBAN], new Date('2026-05-19T01:35:00Z'));
    expect(summary.day).toBe(0);
    expect(summary.nextDeparture).toEqual({ minutes: 1320, dayOffset: 0 });
    expect(summary.headwayNow).toBe(30);
  });

  it('sin servicio de madrugada: no opera, sin intervalo y próxima a las 06:00', () => {
    const summary = summarizeToday([URBAN], new Date('2026-05-18T03:00:00-04:00'));
    expect(summary.operatingNow).toBe(false);
    expect(summary.headwayNow).toBeNull();
    expect(summary.nextDeparture).toEqual({ minutes: 360, dayOffset: 0 });
  });

  it('sin salidas en la próxima hora no informa un intervalo "ahora"', () => {
    // Recorrido con salidas solo de mañana: a las 13:00 la próxima es mañana.
    const morningOnly = weekdaysOnly(every(360, 720, 15));
    const summary = summarizeToday([morningOnly], new Date('2026-05-18T13:00:00-04:00'));
    expect(summary.headwayNow).toBeNull();
    expect(summary.nextDeparture).toEqual({ minutes: 360, dayOffset: 1 });
  });

  it('pasada la última salida, la próxima es mañana', () => {
    const summary = summarizeToday([URBAN], new Date('2026-05-18T23:30:00-04:00'));
    expect(summary.operatingNow).toBe(false);
    expect(summary.nextDeparture).toEqual({ minutes: 360, dayOffset: 1 });
  });

  it('el viernes de noche salta el fin de semana hasta el lunes', () => {
    const summary = summarizeToday([URBAN], new Date('2026-05-22T23:00:00-04:00'));
    expect(summary.day).toBe(4);
    expect(summary.nextDeparture).toEqual({ minutes: 360, dayOffset: 3 });
  });

  it('un día sin viajes resume cero salidas', () => {
    const summary = summarizeToday([URBAN], new Date('2026-05-23T12:00:00-04:00'));
    expect(summary.day).toBe(5);
    expect(summary).toMatchObject({
      first: null,
      last: null,
      departures: 0,
      medianHeadway: null,
      operatingNow: false,
      headwayNow: null,
    });
  });

  it('un viaje nocturno de ayer (> 24:00) sigue operando de madrugada', () => {
    const night: RouteSchedule = [[[1470, 40]], [], [], [], [], [], []];
    // Martes 00:45 en Chile: el viaje del lunes salió a las 24:30.
    const summary = summarizeToday([night], new Date('2026-05-19T00:45:00-04:00'));
    expect(summary.day).toBe(1);
    expect(summary.operatingNow).toBe(true);
    expect(summary.departures).toBe(0);
    expect(summary.nextDeparture).toEqual({ minutes: 30, dayOffset: 7 });
  });

  it('una salida nocturna del día de hoy cuenta como próxima de madrugada de mañana', () => {
    const night: RouteSchedule = [[[1380, 30], [1470, 30]], [], [], [], [], [], []];
    const summary = summarizeToday([night], new Date('2026-05-18T23:30:00-04:00'));
    expect(summary.last).toBe(1470);
    expect(summary.nextDeparture).toEqual({ minutes: 30, dayOffset: 1 });
  });

  it('mide el intervalo dentro de cada sentido y suma salidas de ambos', () => {
    const forward = weekdaysOnly(every(360, 1320, 48, 54));
    const reverse = weekdaysOnly(every(360, 1320, 48, 54));
    const summary = summarizeToday([forward, reverse], MONDAY_0830);
    expect(summary.departures).toBe(2 * 21);
    expect(summary.headwayNow).toBe(48);
    expect(summary.medianHeadway).toBe(48);
  });

  it('funciona en horario de verano (CLST, -03)', () => {
    const summary = summarizeToday([URBAN], new Date('2026-11-24T08:30:00-03:00'));
    expect(summary.day).toBe(1);
    expect(summary.nextDeparture).toEqual({ minutes: 520, dayOffset: 0 });
  });
});

describe('summarizeDay', () => {
  it('usa la mediana de intervalos del día', () => {
    expect(summarizeDay([URBAN], 0).medianHeadway).toBe(30);
  });
});

describe('departuresByHour', () => {
  it('cuenta salidas por hora de reloj', () => {
    const hours = departuresByHour([URBAN], 0);
    expect(hours).toHaveLength(24);
    expect(hours[5]).toBe(0);
    expect(hours[6]).toBe(3);
    expect(hours[9]).toBe(2); // 09:00 y 09:30
    expect(hours[22]).toBe(1);
    expect(hours.reduce((a, b) => a + b, 0)).toBe(36);
  });

  it('suma sentidos y lleva las nocturnas a su hora de madrugada', () => {
    const a: RouteSchedule = [[[480, 30], [1470, 30]], [], [], [], [], [], []];
    const b: RouteSchedule = [[[490, 30]], [], [], [], [], [], []];
    const hours = departuresByHour([a, b], 0);
    expect(hours[8]).toBe(2);
    expect(hours[0]).toBe(1);
  });
});

describe('isEvenlySpaced', () => {
  it('reconoce un día a intervalo fijo en cada sentido aunque los sentidos difieran', () => {
    const forward = weekdaysOnly(every(360, 1320, 15));
    const reverse = weekdaysOnly(every(370, 1300, 20));
    expect(isEvenlySpaced([forward, reverse], 0)).toBe(true);
  });

  it('tolera 1 min de redondeo entre salidas', () => {
    const rounded: RouteSchedule = [[[360, 60], [367, 60], [375, 60], [382, 60]], [], [], [], [], [], []];
    expect(isEvenlySpaced([rounded], 0)).toBe(true);
  });

  it('no es parejo si la frecuencia cambia en el día', () => {
    expect(isEvenlySpaced([URBAN], 0)).toBe(false);
  });

  it('un día con una sola salida o sin salidas cuenta como parejo', () => {
    const single: RouteSchedule = [[[480, 30]], [], [], [], [], [], []];
    expect(isEvenlySpaced([single], 0)).toBe(true);
    expect(isEvenlySpaced([single], 6)).toBe(true);
  });
});

describe('directionProgram y summarizeProgramDay', () => {
  // La 201 en el GTFS, con los viajes de la 201-AU juntos: en día hábil, ~14
  // salidas por hora (cada 4 o 5 min); el domingo, cada 10 en los dos sentidos.
  const toConcepcion = [ROUTE_DIRECTION_SCHEDULES['gtfs-route-949#0']];
  const toSantaJuana = [ROUTE_DIRECTION_SCHEDULES['gtfs-route-949#1']];

  it('la 201 del GTFS es un programa cada 4 min en día hábil y cada 10 el domingo', () => {
    expect(directionProgram(toSantaJuana, 0)).toMatchObject({ headwayMin: 4, trips: 236, first: 360, last: 1380 });
    expect(summarizeProgramDay([toConcepcion, toSantaJuana], 6)).toEqual({
      headwayMin: 10,
      headwayMax: 10,
      first: 300,
      last: 1320,
    });
    // El sábado, las dos de la 201-AU por hora en algunas horas dejan salidas
    // cada 7 u 8 min entre las de cada 10: ya no es un intervalo fijo.
    expect(summarizeProgramDay([toConcepcion, toSantaJuana], 5)).toBeNull();
  });

  it('el Biotrén (itinerario de EFE tren por tren) no es programa ningún día', () => {
    for (const routeId of new Set(STATIC_SERVICE_PATTERNS.map((p) => p.routeId))) {
      const patterns = STATIC_SERVICE_PATTERNS.filter((p) => p.routeId === routeId);
      const directions = (['forward', 'reverse'] as const).map((direction) =>
        patterns.filter((p) => p.direction === direction).map((p) => STATIC_ROUTE_SCHEDULES[p.id]),
      );
      for (let day = 0; day < 7; day++) {
        expect(summarizeProgramDay(directions, day), `${routeId} día ${day}`).toBeNull();
      }
    }
  });

  it('con un sentido programa y otro no: intervalo del programa, ventana de ambos', () => {
    const program = weekdaysOnly(every(420, 1200, 15));
    const irregular = weekdaysOnly([[300, 60], [410, 60], [700, 60], [1290, 60]]);
    expect(directionProgram([irregular], 0)).toBeNull();
    expect(summarizeProgramDay([[program], [irregular]], 0)).toEqual({
      headwayMin: 15,
      headwayMax: 15,
      first: 300,
      last: 1290,
    });
    expect(summarizeProgramDay([[program], [irregular]], 5)).toBeNull();
  });

  it('con sentidos a distinto intervalo da el menor y el mayor', () => {
    const every15 = weekdaysOnly(every(400, 1200, 15));
    const every30 = weekdaysOnly(every(420, 1260, 30));
    expect(summarizeProgramDay([[every15], [every30]], 0)).toMatchObject({ headwayMin: 15, headwayMax: 30 });
  });
});
