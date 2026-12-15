import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DAY_TYPE_OF_DAY,
  decodePolyline,
  hourlyProgram,
  parseTransappCopy,
  serviceWindows,
  stopFractions,
  stopSourceId,
  synthesizeTrips,
  TRANSAPP_NEW_LINES,
  newLineOfService,
  type HourlyProgram,
} from './transapp-gtfs.ts';
import type { ScheduledTrip } from '../../src/types/transport.ts';

const program = (headway: Record<number, number>, duration: Record<number, number>): HourlyProgram => ({
  headway: new Map(Object.entries(headway).map(([hour, value]) => [Number(hour), value])),
  duration: new Map(Object.entries(duration).map(([hour, value]) => [Number(hour), value])),
});

const every = (from: number, to: number, step: number, duration: number): ScheduledTrip[] => {
  const trips: ScheduledTrip[] = [];
  for (let at = from; at <= to; at += step) trips.push([at, duration]);
  return trips;
};

describe('parseTransappCopy', () => {
  const copy = {
    v: 1,
    fetchedAt: '2026-12-08T13:30:15.909Z',
    calendar: [
      { start_date: '20260901', end_date: '20280101' },
      { start_date: '20261001', end_date: '20271231' },
    ],
    routes: [
      {
        name: ' 02A ',
        direction: 'I',
        dayType: 'L',
        headsign: 'Lomas  de San Sebastián',
        shape: 's1',
        schedule: '06:00:00-21:00:00',
        stops: [' P37520', 'PF40350'],
      },
    ],
    stops: [{ code: 'P37520', name: ' Calle  6 ', lat: -36.8, lon: -73.05 }],
    shapes: { s1: '_p~iF~ps|U' },
  };

  it('valida y limpia la copia, con el calendario de punta a punta', () => {
    const parsed = parseTransappCopy(copy);
    expect(parsed.calendarStart).toBe('2026-09-01');
    expect(parsed.calendarEnd).toBe('2028-01-01');
    expect(parsed.routes[0]).toMatchObject({ name: '02A', headsign: 'Lomas de San Sebastián', stops: ['P37520', 'PF40350'] });
    expect(parsed.stops[0].name).toBe('Calle 6');
  });

  it('corta el sync con una copia sin versión, un recorrido raro o un trazado vacío', () => {
    expect(() => parseTransappCopy({ ...copy, v: 2 })).toThrow(/"v": 1/);
    expect(() => parseTransappCopy({ ...copy, routes: [{ ...copy.routes[0], direction: 'X' }] })).toThrow(/recorrido inválido/);
    expect(() => parseTransappCopy({ ...copy, shapes: { s1: '' } })).toThrow(/trazado vacío/);
    expect(() => parseTransappCopy({ ...copy, calendar: [{ start_date: '2026-09-01', end_date: '20280101' }] })).toThrow(
      /fecha de calendario/,
    );
  });

  it('la copia del repo es válida: cada recorrido con su trazado, sus paraderos y un horario legible', () => {
    const parsed = parseTransappCopy(JSON.parse(readFileSync(new URL('../../data/transapp/gtfs.json', import.meta.url), 'utf8')));
    const stopCodes = new Set(parsed.stops.map((stop) => stop.code));
    for (const route of parsed.routes) {
      const label = `${route.name} ${route.direction} ${route.dayType}`;
      expect(parsed.shapes[route.shape], label).toBeDefined();
      expect(decodePolyline(parsed.shapes[route.shape]).length, label).toBeGreaterThan(1);
      expect(route.stops.filter((code) => !stopCodes.has(code)), label).toEqual([]);
      expect(() => serviceWindows(route.schedule), label).not.toThrow();
    }
  });
});

describe('decodePolyline', () => {
  it('decodifica la polilínea de Google con precisión 1e-5', () => {
    // El ejemplo de la documentación de Google.
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ]);
    expect(decodePolyline('')).toEqual([]);
  });

  it('una polilínea cortada es un error, no un punto inventado', () => {
    expect(() => decodePolyline('_p~iF~ps|U_ulL')).toThrow(/cortada/);
  });
});

describe('serviceWindows', () => {
  it('lee varias ventanas en minutos, ordenadas, y las que pasan la medianoche', () => {
    expect(serviceWindows('16:00:00-18:30:00|06:00:00-09:00:00')).toEqual([
      [360, 540],
      [960, 1110],
    ]);
    expect(serviceWindows('23:00:00-01:00:00')).toEqual([[1380, 1500]]);
    expect(serviceWindows('')).toEqual([]);
  });

  it('una hora mal escrita corta el sync', () => {
    expect(() => serviceWindows('6h-9h')).toThrow(/hora inválida/);
    expect(() => serviceWindows('06:00:00')).toThrow(/ventana inválida/);
  });
});

describe('DAY_TYPE_OF_DAY y stopSourceId', () => {
  it('lunes a viernes L, sábado S y domingo D', () => {
    expect(DAY_TYPE_OF_DAY.join('')).toBe('LLLLLSD');
  });

  it('el código sin la P, o el id de la DTPR si la fuente renombró el paradero', () => {
    expect(stopSourceId('P37520', {})).toBe('37520');
    expect(stopSourceId('PF40350', { '13025566': 'PF40350' })).toBe('13025566');
  });
});

describe('hourlyProgram', () => {
  it('cuenta las salidas de cada hora entera del programa, y la duración mediana por hora', () => {
    const result = hourlyProgram(every(360, 480, 10, 50))!;
    // De 06:00 a 08:00: las horas 6 y 7 están enteras; la 8 trae una sola salida.
    expect([...result.headway]).toEqual([
      [6, 10],
      [7, 10],
    ]);
    expect([...result.duration]).toEqual([
      [6, 50],
      [7, 50],
      [8, 50],
    ]);
  });

  it('junta las salidas intercaladas (la 201 con la 201-AU) en vez de tomar el intervalo más común', () => {
    const trips = [...every(360, 479, 5, 160), [370, 170], [400, 170], [430, 170], [460, 170]] as ScheduledTrip[];
    expect(hourlyProgram(trips)!.headway.get(6)).toBeCloseTo(60 / 14);
  });

  it('sin una hora entera, el intervalo promedio del día; un solo viaje no tiene intervalo', () => {
    expect([...hourlyProgram(every(360, 400, 20, 30))!.headway]).toEqual([[6, 20]]);
    expect(hourlyProgram([[420, 30]])!.headway.size).toBe(0);
    expect(hourlyProgram([])).toBeNull();
  });
});

describe('synthesizeTrips', () => {
  it('recorre la ventana con el intervalo del programa y deja la última salida en el fin', () => {
    expect(synthesizeTrips([[360, 420]], program({ 6: 15 }, { 6: 40 }), 1.5)).toEqual([
      [360, 60],
      [375, 60],
      [390, 60],
      [405, 60],
      [420, 60],
    ]);
  });

  it('no agrega una salida en el fin si queda casi junto a la anterior', () => {
    const trips = synthesizeTrips([[360, 412]], program({ 6: 10 }, { 6: 40 }), 1);
    expect(trips.map(([start]) => start)).toEqual([360, 370, 380, 390, 400, 410]);
  });

  it('un intervalo no entero se acumula sin redondear: 14 por hora son 14 salidas', () => {
    const trips = synthesizeTrips([[360, 420]], program({ 6: 60 / 14 }, { 6: 160 }), 1);
    expect(trips.filter(([start]) => start < 420)).toHaveLength(14);
    expect(new Set(trips.slice(1).map(([start], i) => start - trips[i][0]))).toEqual(new Set([4, 5]));
  });

  it('las horas sin programa toman la hora más cercana con dato', () => {
    const trips = synthesizeTrips([[360, 480]], program({ 6: 10 }, { 6: 40, 7: 60 }), 1);
    expect(trips).toHaveLength(13);
    expect(trips.at(-1)).toEqual([480, 60]);
  });

  it('con un programa de un solo viaje, una salida al inicio de cada ventana', () => {
    const trips = synthesizeTrips(
      [
        [960, 1080],
        [360, 480],
      ],
      program({}, { 6: 45 }),
      1,
    );
    expect(trips).toEqual([
      [360, 45],
      [960, 45],
    ]);
  });
});

describe('stopFractions', () => {
  it('reparte los paraderos a lo largo del trazado', () => {
    const fractions = stopFractions(
      [
        [0, 0],
        [0.01, 0],
      ],
      [
        [0, 0],
        [0.005, 0.00005],
        [0.01, 0],
      ],
    );
    expect(fractions.map((f) => Math.round(f * 100) / 100)).toEqual([0, 0.5, 1]);
  });

  it('en un trazado de ida y vuelta por la misma calle, el paradero de la vuelta queda en la vuelta', () => {
    const fractions = stopFractions(
      [
        [0, 0],
        [0.01, 0],
        [0, 0],
      ],
      [
        [0.002, 0],
        [0.01, 0],
        [0.002, 0],
      ],
    );
    expect(fractions.map((f) => Math.round(f * 100) / 100)).toEqual([0.1, 0.5, 0.9]);
  });

  it('un trazado sin largo deja todo en 0', () => {
    expect(stopFractions([[0, 0]], [[0, 0]])).toEqual([0]);
  });
});

describe('TRANSAPP_NEW_LINES', () => {
  it('cada línea nueva una vez, y su programa prestado en un sentido que existe', () => {
    const refs = TRANSAPP_NEW_LINES.map((line) => line.ref);
    expect(new Set(refs).size).toBe(refs.length);
    for (const line of TRANSAPP_NEW_LINES) {
      for (const direction of Object.keys(line.programs ?? {}).map(Number)) {
        expect(line.directions, line.ref).toContain(direction);
      }
      for (const direction of Object.keys(line.destinations ?? {}).map(Number)) {
        expect(line.directions, line.ref).toContain(direction);
      }
    }
  });
});

describe('newLineOfService', () => {
  it('da el recorrido del visor de un servicio nuevo de la app, el inverso del nombre en vivo', () => {
    expect(newLineOfService('80T', 'I')).toEqual({ ref: '80T', directionId: 0 });
    expect(newLineOfService('80C', 'R')).toEqual({ ref: '80C', directionId: 1 });
    expect(newLineOfService('305I', 'I')).toEqual({ ref: '305', directionId: 0 });
    expect(newLineOfService('305R', 'R')).toEqual({ ref: '305', directionId: 1 });
    expect(newLineOfService('B03R', 'R')).toEqual({ ref: 'B03', directionId: 1 });
    expect(newLineOfService('02CY', 'I')).toEqual({ ref: '02C-Y', directionId: 0 });
    expect(newLineOfService('401Y', 'R')).toEqual({ ref: '401Y', directionId: 1 });
  });

  it('null si el nombre no tiene la forma de uno en vivo', () => {
    expect(newLineOfService('80TC', 'I')).toBeNull();
    expect(newLineOfService('302', 'I')).toBeNull();
    expect(newLineOfService('L1', 'I')).toBeNull();
    expect(newLineOfService('', 'R')).toBeNull();
  });
});
