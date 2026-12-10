import { describe, expect, it } from 'vitest';
import { detouredHeading, SOON_MINUTES, stopScheduleList } from '@/lib/stop-schedule-list';
import type { NextStopService } from '@/lib/stop-services';
import type { Route, Stop } from '@/types/transport';

const HERE: Stop = { id: 'aqui', name: 'Aquí', lat: 0, lng: 0 };
const OTHER: Stop = { id: 'otro', name: 'Otro', lat: 0, lng: 0.01 };

function route(id: string, code: string, stopsOf: [Stop[], Stop[]]): Route {
  return {
    id,
    code,
    name: code,
    type: 'micro',
    color: '#000',
    operator: '',
    headway: '',
    hours: '',
    frequencyByDay: {},
    stops: [],
    path: [],
    directions: stopsOf.map((stops, directionId) => ({
      directionId: directionId as 0 | 1,
      headsign: `${code}-${directionId}`,
      variant: `${code}${directionId === 0 ? 'A' : 'B'}`,
      destination: directionId === 0 ? 'Centro' : 'Barrio',
      path: [],
      stops,
    })),
  };
}

const pass = (routeId: string, variant: string, destination: string, minutesUntil: number): NextStopService => ({
  routeId,
  variant,
  destination,
  scheduledMin: 600 + minutesUntil,
  minutesUntil,
  source: 'gtfs-window',
  headwayMin: 10,
});

describe('la vista Horario del paradero en una sola lista', () => {
  const r1 = route('r1', '10', [[HERE, OTHER], [OTHER, HERE]]);
  const r2 = route('r2', '20', [[HERE, OTHER], [OTHER]]);
  const r3 = route('r3', '30', [[HERE, OTHER], [OTHER]]);

  it('arriba lo de los próximos 30 min por hora; plegado lo de más tarde, sin horario o que termina aquí', () => {
    const services = [pass('r2', '20A', 'Centro', 4), pass('r1', '10A', 'Centro', 12), pass('r3', '30A', 'Centro', SOON_MINUTES + 25)];
    const list = stopScheduleList('aqui', [r1, r2, r3], services, new Map());
    expect(list.soon.map((e) => e.key)).toEqual(['r2#0', 'r1#0']);
    expect(list.detoured).toEqual([]);
    // La 10B termina aquí: va plegada, al final, sin pasada.
    expect(list.later.map((e) => [e.key, e.ends, e.service?.minutesUntil ?? null])).toEqual([
      ['r3#0', false, SOON_MINUTES + 25],
      ['r1#1', true, null],
    ]);
  });

  it('la línea que un aviso o el GPS dicen que hoy no pasa no se promete: va aparte, marcada', () => {
    const services = [pass('r2', '20A', 'Centro', 4), pass('r1', '10A', 'Centro', 12)];
    const list = stopScheduleList('aqui', [r1, r2], services, new Map([['r1#0', 'notice' as const]]));
    expect(list.soon.map((e) => e.key)).toEqual(['r2#0']);
    expect(list.detoured.map((e) => [e.key, e.detour])).toEqual([['r1#0', 'notice']]);
  });

  it('la que va por otra calle desde hace días tampoco: va con las que no pasan, con su motivo', () => {
    const services = [pass('r2', '20A', 'Centro', 4), pass('r1', '10A', 'Centro', 12)];
    const list = stopScheduleList('aqui', [r1, r2], services, new Map([['r2#0', 'bypass' as const]]));
    expect(list.soon.map((e) => e.key)).toEqual(['r1#0']);
    expect(list.detoured.map((e) => [e.key, e.detour])).toEqual([['r2#0', 'bypass']]);
    // El encabezado lo dice una vez; con más de un motivo, cada fila dice el suyo.
    expect(detouredHeading(list.detoured)).toBe('1 línea no pasa por aquí: va por otra calle (lo ve el GPS).');
    expect(detouredHeading([{ detour: 'bypass' }, { detour: 'bypass' }])).toBe('2 líneas no pasan por aquí: van por otra calle (lo ve el GPS).');
    expect(detouredHeading([{ detour: 'bypass' }, { detour: 'gps' }])).toBe('2 líneas no pasan por aquí.');
    expect(detouredHeading([{ detour: 'notice' }, { detour: 'gps' }])).toBe('2 líneas desviadas hoy: no pasan por aquí.');
    expect(detouredHeading([{ detour: 'gps' }])).toBe('1 línea desviada hoy: no pasa por aquí (lo ve el GPS).');
  });

  it('el Biotrén (sin sentidos): una fila por sentido con pasada, y una pasada que no calza no se pierde', () => {
    const train: Route = { ...route('bt-l2', 'L2', [[], []]), type: 'biotren', directions: undefined };
    const services = [
      { ...pass('bt-l2', 'L2', 'Concepción', 8), variant: undefined, source: 'static-trips' as const },
      { ...pass('bt-l2', 'L2', 'Coronel', 50), variant: undefined, source: 'static-trips' as const },
    ];
    const list = stopScheduleList('aqui', [train], services, new Map());
    expect(list.soon.map((e) => e.destination)).toEqual(['Concepción']);
    expect(list.later.map((e) => e.destination)).toEqual(['Coronel']);
  });
});
