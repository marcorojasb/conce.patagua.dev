import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { isRouteOperatingAt, serviceSpansFromTrips, setMeasuredServiceSpans } from '@/lib/operating-hours';
import type { ScheduledTrip } from '@/types/transport';

const hhmm = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));

function week(byDay: Partial<Record<number, ScheduledTrip[]>>): ScheduledTrip[][] {
  return Array.from({ length: 7 }, (_, day) => byDay[day] ?? []);
}

// 2026-05-18 es lunes; Chile en CLT (-04).
const monday = (time: string) => new Date(`2026-05-18T${time}:00-04:00`);
const saturday = (time: string) => new Date(`2026-05-23T${time}:00-04:00`);

describe('serviceSpansFromTrips', () => {
  it('merges overlapping trips and short gaps, and splits on long gaps', () => {
    const spans = serviceSpansFromTrips(
      week({
        0: [
          [hhmm('06:20'), 64],
          [hhmm('07:30'), 56], // 6 min después de llegar el anterior: mismo tramo
          [hhmm('12:17'), 56], // 3 h 51 min sin trenes: tramo nuevo
          [hhmm('15:37'), 56], // 2 h 24 min después: otro tramo
        ],
      }),
    );
    expect(spans[0]).toEqual([
      [hhmm('06:20'), hhmm('08:26')],
      [hhmm('12:17'), hhmm('13:13')],
      [hhmm('15:37'), hhmm('16:33')],
    ]);
    expect(spans.slice(1).every((day) => day.length === 0)).toBe(true);
  });

  it('sorts trips before merging', () => {
    const spans = serviceSpansFromTrips(week({ 2: [[600, 30], [480, 30], [540, 30]] }));
    expect(spans[2]).toEqual([[480, 630]]);
  });
});

describe('isRouteOperatingAt', () => {
  const route = {
    serviceSpans: serviceSpansFromTrips(
      week({
        0: [[hhmm('06:00'), 60], [hhmm('16:00'), 60]],
        6: [[hhmm('23:30'), 90]], // domingo: termina el lunes 01:00
      }),
    ),
  };

  it('follows the per-day schedule, including gaps without service', () => {
    expect(isRouteOperatingAt(route, monday('06:30'))).toBe(true);
    expect(isRouteOperatingAt(route, monday('11:00'))).toBe(false);
    expect(isRouteOperatingAt(route, monday('16:59'))).toBe(true);
    expect(isRouteOperatingAt(route, saturday('06:30'))).toBe(false);
  });

  it('keeps last night trips running after midnight', () => {
    expect(isRouteOperatingAt(route, monday('00:45'))).toBe(true);
    expect(isRouteOperatingAt(route, monday('01:30'))).toBe(false);
  });

  it('uses Chile time even when the UTC instant falls on another day', () => {
    // 2026-05-18T10:30Z = lunes 06:30 en Chile.
    expect(isRouteOperatingAt(route, new Date('2026-05-18T10:30:00Z'))).toBe(true);
    // 2026-05-19T00:30Z = lunes 20:30 en Chile: sin servicio.
    expect(isRouteOperatingAt(route, new Date('2026-05-19T00:30:00Z'))).toBe(false);
  });

  it('does not claim service for routes without schedule data', () => {
    expect(isRouteOperatingAt({}, monday('12:00'))).toBe(false);
  });
});

describe('isRouteOperatingAt con las horas que mide el GPS', () => {
  const route = {
    code: '99X',
    serviceSpans: serviceSpansFromTrips(week({ 0: [[hhmm('06:00'), 16 * 60]], 5: [[hhmm('07:00'), 14 * 60]] })),
  };
  afterEach(() => setMeasuredServiceSpans(() => null));

  it('suma las horas en que el GPS ve correr la línea, también de madrugada en el día de servicio anterior', () => {
    // Días hábiles: de 05:40 a 00:20 del día siguiente (1460 min del día de servicio).
    setMeasuredServiceSpans((dayType) => (dayType === 0 ? new Map([['99X', [[hhmm('05:40'), 1460]]]]) : null));
    expect(isRouteOperatingAt(route, monday('05:50'))).toBe(true);
    expect(isRouteOperatingAt(route, monday('23:00'))).toBe(true);
    // El martes 00:10 sigue el día de servicio del lunes.
    expect(isRouteOperatingAt(route, new Date('2026-05-19T00:10:00-04:00'))).toBe(true);
    expect(isRouteOperatingAt(route, new Date('2026-05-19T00:30:00-04:00'))).toBe(false);
    // El sábado no tiene medición: solo el programa.
    expect(isRouteOperatingAt(route, saturday('06:30'))).toBe(false);
    expect(isRouteOperatingAt(route, saturday('08:00'))).toBe(true);
  });

  it('solo suma: sin micros con GPS, el programa sigue mandando', () => {
    setMeasuredServiceSpans(() => new Map([['99X', [[hhmm('08:00'), hhmm('12:00')]]]]));
    expect(isRouteOperatingAt(route, monday('06:30'))).toBe(true);
    expect(isRouteOperatingAt(route, monday('21:00'))).toBe(true);
  });

  it('una línea sin código o sin horario no toma horas medidas', () => {
    setMeasuredServiceSpans(() => new Map([['99X', [[0, 2000]]]]));
    expect(isRouteOperatingAt({ serviceSpans: route.serviceSpans }, monday('03:00'))).toBe(false);
    expect(isRouteOperatingAt({ code: '99X' }, monday('12:00'))).toBe(false);
  });
});

describe('isRouteOperatingAt en feriado', () => {
  // Lista del operador de lunes a viernes de 07:00 a 08:00; el programa del GTFS, de 05:00 a 23:30.
  const program = serviceSpansFromTrips(week(Object.fromEntries([0, 1, 2, 3, 4].map((d) => [d, [[hhmm('05:00'), 1110]]]))));
  const route = {
    serviceSpans: program.map((spans, day) => (day < 5 ? [[hhmm('07:00'), hhmm('08:00')] as [number, number]] : spans)),
    holidaySpans: program,
  };
  // Martes 8-12-2026 es feriado; el 15-12 no. Chile en CLST (-03).
  const holiday = (time: string) => new Date(`2026-12-08T${time}:00-03:00`);
  const tuesday = (time: string) => new Date(`2026-12-15T${time}:00-03:00`);

  it('los recorridos con lista del operador van con el programa del GTFS', () => {
    expect(isRouteOperatingAt(route, tuesday('06:00'))).toBe(false);
    expect(isRouteOperatingAt(route, holiday('06:00'))).toBe(true);
    expect(isRouteOperatingAt(route, holiday('22:00'))).toBe(true);
    expect(isRouteOperatingAt(route, tuesday('22:00'))).toBe(false);
  });

  it('sin holidaySpans nada cambia', () => {
    expect(isRouteOperatingAt({ serviceSpans: route.serviceSpans }, holiday('06:00'))).toBe(false);
  });
});

describe('la 201 en feriado', () => {
  beforeAll(async () => {
    await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
  });

  it('va con la lista del domingo: un martes festivo parte a las 06:30, no a las 06:15', () => {
    const route = routes.findRoute('201')!.route;
    expect(route.holidaySpans).toBeDefined();
    // Un martes cualquiera la lista parte a las 06:15 desde Concepción.
    expect(isRouteOperatingAt(route, new Date('2026-12-15T06:20:00-03:00'))).toBe(true);
    // El martes festivo, con la del domingo: la primera, 06:30 desde Santa Juana.
    expect(isRouteOperatingAt(route, new Date('2026-12-08T06:20:00-03:00'))).toBe(false);
    expect(isRouteOperatingAt(route, new Date('2026-12-08T06:40:00-03:00'))).toBe(true);
    // La última del festivo (22:30 desde Concepción) llega a las 00:27 del miércoles.
    expect(isRouteOperatingAt(route, new Date('2026-12-09T00:20:00-03:00'))).toBe(true);
    expect(isRouteOperatingAt(route, new Date('2026-12-09T00:40:00-03:00'))).toBe(false);
  });
});

describe('las líneas de Transapp en feriado van como el domingo', () => {
  beforeAll(async () => {
    await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
  });

  it('todos los días de la semana, los tramos del domingo', () => {
    const route = routes.findRoute('30QE')!.route;
    expect(route.holidaySpans).toEqual(route.serviceSpans!.map(() => route.serviceSpans![6]));
  });

  it('la 20N/F no sale los domingos: un martes festivo a las 16:30 no opera, un martes cualquiera sí', () => {
    const route = routes.findRoute('20NF')!.route;
    expect(route.serviceSpans![6]).toEqual([]);
    expect(isRouteOperatingAt(route, new Date('2026-12-15T16:30:00-03:00'))).toBe(true);
    expect(isRouteOperatingAt(route, new Date('2026-12-08T16:30:00-03:00'))).toBe(false);
  });

  it('la 302 y la 304 (DTPR, sin festivos en su calendario) siguen con su día', () => {
    for (const code of ['302', '304']) expect(routes.findRoute(code)!.route.holidaySpans).toBeUndefined();
    // El 302 parte a las 07:01 de lunes a viernes y a las 08:01 el domingo.
    expect(isRouteOperatingAt(routes.findRoute('302')!.route, new Date('2026-12-08T07:30:00-03:00'))).toBe(true);
  });
});

describe('el Biotrén en feriado (EFE Sur)', () => {
  const route = (id: string) => routes.ROUTES.find((r) => r.id === id)!;

  it('la L2 no opera en todo el día festivo; un martes cualquiera, sí', () => {
    const l2 = route('bt-l2');
    expect(l2.holidaySpans).toEqual([[], [], [], [], [], [], []]);
    expect(isRouteOperatingAt(l2, new Date('2026-12-15T12:00:00-03:00'))).toBe(true);
    for (const time of ['07:00', '12:00', '18:00']) {
      expect(isRouteOperatingAt(l2, new Date(`2026-12-08T${time}:00-03:00`))).toBe(false);
    }
  });

  it('la L1 opera con los tramos del domingo: a las 14:00 de un martes no hay trenes, el festivo sí', () => {
    const l1 = route('bt-l1');
    expect(l1.holidaySpans).toEqual(l1.serviceSpans!.map(() => l1.serviceSpans![6]));
    // Lunes a viernes no hay trenes entre 13:15 y 15:00; el domingo, el de las 12:30 desde el Mercado llega a las 13:26.
    expect(isRouteOperatingAt(l1, new Date('2026-12-15T13:20:00-03:00'))).toBe(false);
    expect(isRouteOperatingAt(l1, new Date('2026-12-08T13:20:00-03:00'))).toBe(true);
  });
});
