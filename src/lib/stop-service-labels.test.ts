import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  afterLastSentence,
  followingDetail,
  hourPresenceLabel,
  isApproxPass,
  lastServiceDetail,
  nextServiceDetail,
  plannerNextLabel,
  scheduledHoursRange,
  SERVICE_DAY_HOURS,
  serviceDayHour,
} from './stop-service-labels';
import { getLastStopServices, getNextStopServices, type NextStopService } from './stop-services';
import * as routesModule from '@/data/routes';
import { STOP_SERVICE_WINDOWS } from '@/data/gtfs-stop-services.generated';
import { STOP_FREQUENCY } from '@/data/gtfs-stop-frequency.generated';
import type { Route, Stop } from '@/types/transport';

const PASSED = 'Por aquí ya pasó la última programada de todas las líneas';

function service(fields: Partial<NextStopService>): NextStopService {
  return { routeId: 'r', destination: 'Centinela', scheduledMin: 1320, minutesUntil: 30, source: 'gtfs-window', ...fields };
}

describe('rótulos de las horas del paradero', () => {
  it('las salidas que siguen a la próxima de una lista: «luego 08:46 y 09:01»', () => {
    expect(followingDetail(service({ source: 'static-trips', following: [526, 541] }))).toBe('luego 08:46 y 09:01');
    expect(followingDetail(service({ source: 'static-trips', following: [1450] }))).toBe('luego 00:10');
    expect(followingDetail(service({ source: 'static-trips' }))).toBe('');
  });

  it('«aprox.» solo en las que calcula el visor', () => {
    expect(isApproxPass(service({ windowEdge: 'last' }))).toBe(false);
    expect(isApproxPass(service({ source: 'static-trips' }))).toBe(false);
    expect(isApproxPass(service({ source: 'static-trips', origin: { name: 'Coronel', departureMin: 355 } }))).toBe(true);
    expect(isApproxPass(service({ source: 'static-frequency' }))).toBe(true);
  });

  it('las de la lista o del itinerario, sin repetir la fuente: fuera de la cabecera, la salida desde ella', () => {
    const fromCoronel = service({ source: 'static-trips', origin: { name: 'Coronel', departureMin: 355 } });
    expect(nextServiceDetail(fromCoronel)).toBe('sale de Coronel 05:55');
    expect(lastServiceDetail(fromCoronel)).toBe('sale de Coronel 05:55');
    const atSantaJuana = service({ source: 'static-trips' });
    expect(nextServiceDetail(atSantaJuana)).toBe('sale de aquí');
    expect(lastServiceDetail(atSantaJuana)).toBe('sale de aquí');
    const estimated = service({ source: 'static-frequency', origin: { name: 'Coronel', departureMin: 355 } });
    expect(lastServiceDetail(estimated)).toBe('sale de Coronel 05:55');
    expect(nextServiceDetail(service({ source: 'static-frequency' }))).toBe('sale de aquí');
  });

  it('las del programa dicen de qué parte de la ventana son', () => {
    expect(nextServiceDetail(service({ windowEdge: 'first', passesInDay: 40 }))).toBe('primera pasada del día');
    expect(nextServiceDetail(service({ windowEdge: 'first', passesInDay: 1 }))).toBe('única pasada del día');
    expect(nextServiceDetail(service({ windowEdge: 'last' }))).toBe('última pasada del día');
    expect(nextServiceDetail(service({ headwayMin: 10 }))).toBe('');
    expect(lastServiceDetail(service({ windowEdge: 'last' }))).toBe('');
    // La primera y la última que midió el GPS: hora típica de varios días, con «aprox.» y la fuente.
    expect(nextServiceDetail(service({ windowEdge: 'first', passesInDay: 40, measured: true }))).toBe('primera pasada del día · con GPS');
    expect(nextServiceDetail(service({ windowEdge: 'last', measured: true }))).toBe('última pasada del día · con GPS');
    expect(lastServiceDetail(service({ windowEdge: 'last', measured: true }))).toBe('con GPS');
    expect(isApproxPass(service({ windowEdge: 'last', measured: true }))).toBe(true);
  });
});

describe('«Próxima» del pase del planificador', () => {
  it('del programa: el intervalo dentro de la ventana, y hora solo en la primera y la última', () => {
    expect(plannerNextLabel(service({ headwayMin: 6, passesInDay: 140 }), 'micro')).toBe('cada ~6 min según el programa');
    expect(plannerNextLabel(service({ scheduledMin: 348, windowEdge: 'first' }), 'micro')).toBe(
      '05:48 · primera pasada del día, según el programa',
    );
    expect(plannerNextLabel(service({ scheduledMin: 1428, windowEdge: 'last' }), 'micro')).toBe(
      '23:48 · última pasada del día, según el programa',
    );
    expect(plannerNextLabel(service({ scheduledMin: 1290, windowEdge: 'last', measured: true }), 'micro')).toBe(
      '21:30 · última pasada del día, con GPS',
    );
    expect(plannerNextLabel(service({ scheduledMin: 1440 + 348, minutesUntil: 408, windowEdge: 'first' }), 'micro')).toBe(
      'mañana 05:48 · primera pasada del día, según el programa',
    );
  });

  it('sin cifras de salidas ni minutos de viaje', () => {
    const label = plannerNextLabel(service({ headwayMin: 6, passesInDay: 140 }), 'micro');
    expect(label).not.toMatch(/140|salidas|viaje/);
  });

  it('la lista del operador y el itinerario EFE, con «paso aprox.» fuera de la cabecera', () => {
    expect(plannerNextLabel(service({ scheduledMin: 515, source: 'static-trips' }), 'micro')).toBe('08:35 · lista del operador');
    expect(
      plannerNextLabel(service({ scheduledMin: 521, source: 'static-trips', origin: { name: 'Coronel', departureMin: 475 } }), 'biotren'),
    ).toBe('08:41 · itinerario EFE, paso aprox.');
    expect(plannerNextLabel(service({ scheduledMin: 521, source: 'static-frequency' }), 'biotren')).toBe(
      '08:41 · estimada según frecuencia publicada, paso aprox.',
    );
  });
});

describe('frase cuando ya pasó la última de todas las líneas', () => {
  it('con la próxima del programa, su hora sin la fuente; pasada la medianoche y a más de una hora, «mañana»', () => {
    expect(afterLastSentence(service({ scheduledMin: 348, minutesUntil: 288, windowEdge: 'first' }))).toBe(
      `${PASSED}; la próxima pasa a las 05:48.`,
    );
    expect(afterLastSentence(service({ scheduledMin: 1440 + 348, minutesUntil: 408, windowEdge: 'first' }))).toBe(
      `${PASSED}; la próxima pasa mañana a las 05:48.`,
    );
  });

  it('con alguna última medida por el GPS, no dice «programada»; la próxima medida va con «aprox.»', () => {
    const first = service({ scheduledMin: 1440 + 395, minutesUntil: 455, windowEdge: 'first', measured: true });
    expect(afterLastSentence(first, true)).toBe('Por aquí ya pasó la última de todas las líneas; la próxima pasa mañana aprox. a las 06:35.');
    expect(afterLastSentence(null, true)).toBe('Por aquí ya pasó la última de todas las líneas.');
  });

  it('sin hora si la próxima es una proyección dentro de una ventana, o si no hay', () => {
    expect(afterLastSentence(service({ headwayMin: 10 }))).toBe(`${PASSED}.`);
    expect(afterLastSentence(null)).toBe(`${PASSED}.`);
  });

  it('en una estación del Biotrén a la 01:00: «aprox.», la salida desde Coronel y el itinerario EFE', () => {
    const L2_STOPS: Stop[] = [
      { id: 'coronel', name: 'Coronel', lat: -37.0246351, lng: -73.1508068 },
      { id: 'lomas', name: 'Lomas Coloradas', lat: -36.8825028, lng: -73.1395361 },
      { id: 'concepcion', name: 'Concepción', lat: -36.8301581, lng: -73.0610353 },
    ];
    const L2: Route = {
      id: 'bt-l2',
      code: 'L2',
      name: 'Biotrén L2',
      type: 'biotren',
      color: '#000',
      operator: 'EFE',
      headway: '',
      hours: '',
      stops: L2_STOPS,
      path: [],
    };
    // Martes 01:00: el día de servicio sigue siendo el lunes y su último tren ya pasó.
    const now = new Date('2026-05-19T01:00:00-04:00');
    expect(getLastStopServices({ stopId: 'lomas', routes: [L2], windows: undefined, now })).toMatchObject({
      pending: [],
      show: true,
    });
    // Con solo estas tres estaciones la interpolación da 06:24 (con todas, en la ficha, 06:22).
    const [next] = getNextStopServices({ stopId: 'lomas', routes: [L2], windows: undefined, now }).services;
    expect(afterLastSentence(next)).toBe(
      `${PASSED}; la próxima pasa aprox. a las 06:24 (sale de Coronel 05:55).`,
    );
  });

  describe('en la 201 un día hábil', () => {
    const STOP = 'gtfs-stop-20101';
    let routes201: Route[];

    beforeAll(async () => {
      await vi.waitFor(() => expect(routesModule.microRoutesReady).toBe(true), { timeout: 10_000 });
      routes201 = ['gtfs-route-949'].map((id) => routesModule.ROUTES_BY_ID.get(id)!);
    });

    // 2026-11-24 es martes; en noviembre Chile está en CLST (-03).
    it('el martes a las 23:30 la próxima es de mañana, con la salida desde Santa Juana', () => {
      const input = { stopId: STOP, routes: routes201, windows: STOP_SERVICE_WINDOWS[STOP], now: new Date('2026-11-24T23:30:00-03:00') };
      expect(getLastStopServices(input)).toMatchObject({ pending: [], show: true });
      const [next] = getNextStopServices(input).services;
      expect(afterLastSentence(next)).toBe(
        `${PASSED}; la próxima pasa mañana aprox. a las 06:33 (sale de Santa Juana 06:30).`,
      );
    });
  });
});

describe('«Programa por hora»: a qué horas hay servicio, sin contar pasadas', () => {
  const day = (stopId: string, index: number) => {
    const hourly = STOP_FREQUENCY[stopId];
    return Array.from({ length: 24 }, (_, hour) => hourly[index * 24 + hour] ?? 0);
  };

  it('el día de servicio va de las 04 a las 03', () => {
    expect(SERVICE_DAY_HOURS[0]).toBe(4);
    expect(SERVICE_DAY_HOURS.slice(-4)).toEqual([0, 1, 2, 3]);
    // 02:30 del martes sigue siendo el lunes; 04:00 ya es martes.
    expect(serviceDayHour(new Date('2026-05-19T02:30:00-04:00'))).toEqual({ day: 0, holiday: false, hour: 2 });
    expect(serviceDayHour(new Date('2026-05-19T04:00:00-04:00'))).toEqual({ day: 1, holiday: false, hour: 4 });
    // La madrugada del 9-12 sigue el 8-12, festivo.
    expect(serviceDayHour(new Date('2026-12-09T02:30:00-03:00'))).toEqual({ day: 1, holiday: true, hour: 2 });
    expect(serviceDayHour(new Date('2026-12-09T04:00:00-03:00'))).toEqual({ day: 2, holiday: false, hour: 4 });
  });

  it('las pasadas de 00 h son el final del día que cruza la medianoche, no su comienzo', () => {
    const monday = day('gtfs-stop-37477', 0);
    // El programa trae pasadas a las 00 h y desde las 05 h.
    expect(monday[0]).toBeGreaterThan(0);
    expect(monday.slice(1, 5).every((n) => n === 0)).toBe(true);
    expect(scheduledHoursRange(monday)).toBe('05:00–00:59');
    expect(scheduledHoursRange(day('gtfs-stop-20101', 0))).toBe('05:00–01:59');
    expect(scheduledHoursRange(day('gtfs-stop-13025566', 0))).toBe('05:00–23:59');
    expect(scheduledHoursRange(new Array(24).fill(0))).toBeNull();
  });

  it('las horas de la sección son solo un rango, sin cifra de pasadas', () => {
    for (const [stopId, hourly] of Object.entries(STOP_FREQUENCY).slice(0, 200)) {
      for (let d = 0; d < 7; d++) {
        const slice = Array.from({ length: 24 }, (_, hour) => hourly[d * 24 + hour] ?? 0);
        expect(scheduledHoursRange(slice) ?? '', stopId).toMatch(/^(\d\d:00–\d\d:59)?$/);
      }
    }
    expect(hourPresenceLabel(8, true, true)).toBe('08 h, ahora: hay servicio');
    expect(hourPresenceLabel(3, false, false)).toBe('03 h: sin servicio');
  });
});
