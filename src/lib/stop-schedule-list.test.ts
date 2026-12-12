import { describe, expect, it } from 'vitest';
import { lastsNotBeforeLive, SOON_MINUTES, stopScheduleList } from '@/lib/stop-schedule-list';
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
  });

  it('un sentido que ya va en las llegadas en vivo no repite su hora: va plegado, «en vivo», sin pasada ni desvío', () => {
    const services = [pass('r2', '20A', 'Centro', 4), pass('r1', '10A', 'Centro', 12)];
    const list = stopScheduleList('aqui', [r1, r2], services, new Map([['r2#0', 'gps' as const]]), new Map([['r2#0', 0], ['r1#0', 0]]));
    expect(list.soon).toEqual([]);
    expect(list.detoured).toEqual([]);
    // Detrás de lo que no tiene pasada (la 10B termina aquí).
    expect(list.later.map((e) => [e.key, e.live ?? false, e.service, e.detour])).toEqual([
      ['r1#1', false, null, null],
      ['r1#0', true, null, null],
      ['r2#0', true, null, null],
    ]);
  });

  it('«Últimas de hoy»: la que una micro en vivo de su sentido desmiente se va; la que llega a la par o después se queda', () => {
    const now = Date.UTC(2026, 11, 12, 1, 0);
    const lasts = [pass('r1', '10A', 'Centro', 5), pass('r2', '20A', 'Centro', 20)];
    // La 10A en vivo llega en 12 min (después de su «última» en 5); la 20A en 19 (antes de la suya en 20).
    const live = new Map([['r1#0', now + 12 * 60_000], ['r2#0', now + 19 * 60_000]]);
    expect(lastsNotBeforeLive('aqui', [r1, r2], lasts, live, now).map((s) => s.routeId)).toEqual(['r2']);
    expect(lastsNotBeforeLive('aqui', [r1, r2], lasts, new Map(), now)).toHaveLength(2);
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
