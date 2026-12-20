import { describe, expect, it } from 'vitest';
import { setElectricPlatesForTests } from './gps-fleet';
import {
  INITIAL_LIVE_STATE,
  GPS_ONLY_MAX_AGE_MS,
  appMinutesCorrection,
  applyFailure,
  applyGpsCompletion,
  applySnapshot,
  departureLabel,
  formatAge,
  formatDeparture,
  gpsArrivals,
  gpsMetersNow,
  groupArrivals,
  htmlToText,
  isGone,
  isUnannounced,
  liveView,
  markElectricArrivals,
  minutesCorrection,
  minutesFromLabel,
  minutesUntil,
  nextPollDelay,
  notDepartedYet,
  parseStopInfo,
  visorMinutesCorrection,
  indexLiveLines,
  indexLiveServices,
  isUniversalAccessService,
  isUniversalAccessVehicle,
  liveServiceLabel,
  liveServiceLook,
  liveServiceName,
  liveStopCode,
  onlyUntrackedLines,
  serviceNotes,
  tripDeparture,
  visorServiceName,
  visorServiceNames,
  UNANNOUNCED_HOLD_MS,
  UNLISTED_HORIZON_MS,
  listedIn,
  type AppMinutesCorrection,
  type LiveArrival,
  type LiveServiceMatch,
  type StopInfoSnapshot,
} from '@/realtime/live-arrivals';
import type { AppErrorTable } from '@/realtime/app-error';
import { stopInfoFixtures } from '@/realtime/live-arrivals.fixtures';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { operatorColor } from '@/lib/operator-color';
import type { Route, RouteDirection } from '@/types/transport';

const NOW = Date.UTC(2026, 10, 24, 12, 0, 0);
const NOW_S = NOW / 1000;
const fixtures = stopInfoFixtures(NOW_S);

function snapshotOf(raw: unknown, fetchedAt = NOW): StopInfoSnapshot {
  const parsed = parseStopInfo(raw, fetchedAt);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.snapshot;
}

describe('parseStopInfo', () => {
  it('lee predicciones, routeInfo y alertas, ordenadas por llegada', () => {
    const snap = snapshotOf(fixtures.withBuses);
    // La que espera en la cabecera (PRUE50, sale en 12 min) va por su salida, no por sus 8 min.
    expect(snap.arrivals.map((a) => a.plate)).toEqual(['PRUE20', 'PRUE10', 'PRUE21', 'PRUE50', 'PRUE30', 'PRUE40']);
    expect(snap.arrivals[0]).toMatchObject({
      route: '62H',
      direction: 'I',
      distanceM: 210.7,
      timeLabel: 'Llegando',
      plate: 'PRUE20',
      // 09:00 en Chile; el viaje salió 38 min antes.
      tripId: '62H_I_L_0822',
      // Su viaje salió hace 38 min: ya no espera y sus minutos valen.
      departsAt: null,
      position: { lat: -36.8262, lng: -73.0497 },
      realtime: true,
    });
    // "11R" es una variante urbana: la R no es el sentido.
    expect(snap.routeInfo[0]).toEqual({ route: '11R', direction: null, msg: 'Bus pasa cada 10 minutos aprox.' });
  });

  it('marca con acceso universal el bus que la fuente da con el recurso 31, de cualquier línea', () => {
    const snap = snapshotOf(fixtures.withBuses);
    // PRUE10 (30Q) trae resourceId 31; el resto, -1.
    // PRUE20 (62H) trae isElectric: true; el resto, false. Las eléctricas del Gran Concepción son de acceso universal.
    expect(snap.arrivals.filter((a) => a.electric).map((a) => a.plate)).toEqual(['PRUE20']);
    expect(snap.arrivals.filter((a) => a.universalAccess).map((a) => a.plate)).toEqual(['PRUE20', 'PRUE10']);
    // También es eléctrica la de una patente de la lista del recolector (Registro Nacional, /api/fleet);
    // el acceso universal no se deduce de eso.
    setElectricPlatesForTests(['PRUE10', 'PRUE30']);
    try {
      const withPlates = snapshotOf(fixtures.withBuses);
      expect(withPlates.arrivals.filter((a) => a.electric).map((a) => a.plate)).toEqual(['PRUE20', 'PRUE10', 'PRUE30']);
      expect(withPlates.arrivals.filter((a) => a.universalAccess).map((a) => a.plate)).toEqual(['PRUE20', 'PRUE10']);
      // Si la lista llega después de la consulta, marca las llegadas ya a la vista; sin cambios, el mismo estado.
      setElectricPlatesForTests(null);
      const state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses));
      expect(markElectricArrivals(state)).toBe(state);
      setElectricPlatesForTests(['PRUE30']);
      expect(markElectricArrivals(state).snapshot!.arrivals.filter((a) => a.electric).map((a) => a.plate)).toEqual(['PRUE20', 'PRUE30']);
    } finally {
      setElectricPlatesForTests(null);
    }
    expect(isUniversalAccessVehicle('30Q', 31)).toBe(true);
    expect(isUniversalAccessVehicle('201AUI', -1)).toBe(true);
    expect(isUniversalAccessVehicle('30Q', -1)).toBe(false);
    expect(isUniversalAccessVehicle('30Q', undefined)).toBe(false);
    expect(isUniversalAccessVehicle('10J', -1, true)).toBe(true);
    expect(isUniversalAccessVehicle('10J', -1, false)).toBe(false);
    expect(isUniversalAccessVehicle('10J', -1, 'true')).toBe(false);
    // Solo el número: el texto "31" no cuenta.
    expect(isUniversalAccessVehicle('30Q', '31')).toBe(false);
  });

  it('no inventa posición ni patente con datos fuera de rango', () => {
    const base = { route: '10A', direction: 'I', epochTime: NOW_S + 60, realtime: true };
    const snap = snapshotOf({
      predictions: [
        { ...base, latitude: 0, longitude: 0, licensePlate: '???' },
        { ...base, latitude: -33.45, longitude: -70.66, licensePlate: 'ab-cd-12' },
        { ...base, latitude: '-36.82', longitude: '-73.05', licensePlate: 'AB1234', realtime: false },
      ],
    });
    expect(snap.arrivals.map((a) => [a.position, a.plate, a.realtime])).toEqual([
      [null, null, true],
      [null, 'ABCD12', true],
      [{ lat: -36.82, lng: -73.05 }, 'AB1234', false],
    ]);
  });

  it('solo `realtime: true` cuenta como GPS', () => {
    const snap = snapshotOf({
      predictions: ['false', 0, null, undefined, 'true', 1, true].map((realtime, i) => ({
        route: '10A',
        epochTime: NOW_S + 60 + i,
        ...(realtime === undefined ? {} : { realtime }),
      })),
    });
    expect(snap.arrivals.map((a) => a.realtime)).toEqual([false, false, false, false, false, false, true]);
  });

  it('trata como falla lo que no se entiende, no como "sin micros"', () => {
    expect(parseStopInfo(fixtures.unreadable, NOW).ok).toBe(false);
    expect(parseStopInfo('<html>', NOW).ok).toBe(false);
    expect(parseStopInfo(null, NOW).ok).toBe(false);
    expect(parseStopInfo([], NOW).ok).toBe(false);
    expect(parseStopInfo({ alerts: [] }, NOW).ok).toBe(false);
  });

  it('una respuesta vacía es válida y no trae routeInfo', () => {
    const snap = snapshotOf(fixtures.empty);
    expect(snap.arrivals).toEqual([]);
    expect(snap.routeInfo).toEqual([]);
  });

  it('descarta predicciones sin línea o sin forma de saber cuándo llegan', () => {
    const snap = snapshotOf({
      predictions: [
        { direction: 'I', epochTime: NOW_S + 60 },
        { route: '10A', timeLabel: 'sin info' },
        'basura',
        { route: '10A', timeLabel: '+ de 25 min' },
      ],
    });
    expect(snap.arrivals).toHaveLength(1);
    expect(minutesUntil(snap.arrivals[0], NOW)).toBe(25);
  });

  it('pasa las alertas HTML a texto plano', () => {
    const snap = snapshotOf(fixtures.noLiveData);
    expect(snap.alerts).toEqual([
      '🚨 Alerta GPS: Servicio 201AU (Regreso) no está enviando información en tiempo real.',
    ]);
    expect(htmlToText('<b>a&nbsp;&amp;&#233;</b><script>x</script>')).toBe('a &éx');
  });
});

describe('minutos', () => {
  it('desde epochTime: redondeado y nunca negativo', () => {
    const snap = snapshotOf({
      predictions: [
        { route: 'A', epochTime: NOW_S + 89 },
        { route: 'B', epochTime: NOW_S - 60 },
      ],
    });
    expect(snap.arrivals.map((a) => minutesUntil(a, NOW))).toEqual([0, 1]);
  });

  it('sin epochTime usa el primer número de timeLabel ("Llegando" = 0)', () => {
    expect(minutesFromLabel('Llegando')).toBe(0);
    expect(minutesFromLabel('1 a 3 min')).toBe(1);
    expect(minutesFromLabel('+ de 25 min')).toBe(25);
    expect(minutesFromLabel('—')).toBeNull();
  });

  it('descarta la micro que debía pasar hace más de 2 min', () => {
    const state = applySnapshot(
      INITIAL_LIVE_STATE,
      snapshotOf({
        predictions: [
          { route: 'A', epochTime: NOW_S - 90 },
          { route: 'B', epochTime: NOW_S - 150 },
        ],
      }),
    );
    expect(liveView(state, NOW, false).arrivals.map((a) => a.route)).toEqual(['A']);
  });

  it('lo que le falta ahora a una micro con los minutos del GPS: lo de su último GPS menos lo que avanzó a ese ritmo', () => {
    const gps = { alongM: 900, positionAt: NOW - 30_000, bearing: 90, timed: true };
    // 900 m que hace en 90 s: a los 30 s le faltan 600 m.
    expect(gpsMetersNow({ arrivalAt: NOW + 60_000, gps }, NOW)).toBeCloseTo(600);
    expect(gpsMetersNow({ arrivalAt: NOW + 60_000, gps }, NOW + 60_000)).toBe(0);
    // Ya debía haber llegado: 0, nunca negativo.
    expect(gpsMetersNow({ arrivalAt: NOW - 5_000, gps }, NOW)).toBe(0);
    // Sin velocidad medida no se avanza: la de su último GPS.
    expect(gpsMetersNow({ arrivalAt: NOW + 60_000, gps: { ...gps, timed: false } }, NOW)).toBe(900);
    expect(gpsMetersNow({ arrivalAt: NOW + 60_000 }, NOW)).toBeNull();
  });
});

describe('una fila por línea y sentido', () => {
  it('junta las micros de un mismo servicio: la próxima y las que siguen, en el orden de la próxima', () => {
    const snap = snapshotOf(fixtures.withBuses);
    const groups = groupArrivals(snap.arrivals, (a) => `${a.route}|${a.direction}`);
    expect(groups.map((g) => [g.next.plate, g.later.map((a) => a.plate)])).toEqual([
      ['PRUE20', ['PRUE21']],
      ['PRUE10', ['PRUE50', 'PRUE30', 'PRUE40']],
    ]);
  });

  it('la clave decide qué va junto: la 201 y la 201 AU de un sentido en una fila', () => {
    const snap = snapshotOf({
      predictions: [
        { route: '201', direction: 'R', epochTime: NOW_S + 300 },
        { route: '201AU', direction: 'R', epochTime: NOW_S + 600 },
        { route: '201', direction: 'I', epochTime: NOW_S + 900 },
      ],
    });
    const directions = [0, 1].map((directionId) => ({ directionId, headsign: '', path: [], stops: [] }));
    const r201 = { id: 'r-201', code: '201', color: '#123456', directions } as unknown as Route;
    const services = indexLiveServices([r201]);
    const keyOf = (a: (typeof snap.arrivals)[number]) => {
      const match = services.get(a.route);
      return match ? `${match.route.id}#${match.direction.directionId}` : a.route;
    };
    expect(groupArrivals(snap.arrivals, keyOf).map((g) => [g.next.route, g.later.map((a) => a.route)])).toEqual([
      ['201R', ['201AUR']],
      ['201I', []],
    ]);
  });
});

describe('servicio y notas', () => {
  it('nombre canónico: el sentido solo va pegado en interurbanas y Biobús', () => {
    expect(liveServiceName('201AU', 'R')).toBe('201AUR');
    expect(liveServiceName('201 AU', 'I')).toBe('201AUI');
    expect(liveServiceName('401', 'I')).toBe('401I');
    expect(liveServiceName('401I', 'I')).toBe('401I');
    expect(liveServiceName('b02', 'R')).toBe('B02R');
    expect(liveServiceName('401Y', 'I')).toBe('401Y');
    expect(liveServiceName('11R', 'R')).toBe('11R');
    expect(liveServiceName('63I', 'I')).toBe('63I');
    expect(liveServiceName('02C-Y', null)).toBe('02CY');
  });

  it('sin micros + alerta GPS + frecuencia → "sin datos en vivo · pasa cada …"', () => {
    expect(serviceNotes(snapshotOf(fixtures.noLiveData))).toEqual([
      { route: '201AUR', direction: 'R', text: 'sin datos en vivo · pasa cada 1 hora aprox.' },
    ]);
  });

  it('la alerta de otro sentido no marca a esta línea', () => {
    const notes = serviceNotes(
      snapshotOf({
        predictions: [],
        routeInfo: [{ servicio: '201AUI', msg: 'Bus pasa cada 1 hora aprox.' }],
        alerts: fixtures.noLiveData.alerts,
      }),
    );
    expect(notes).toContainEqual({ route: '201AUI', direction: 'I', text: 'pasa cada 1 hora aprox.' });
    expect(notes).toContainEqual({ route: '201AUR', direction: 'R', text: 'sin datos en vivo' });
  });

  it('la alerta urbana da el sentido a la nota de routeInfo', () => {
    const notes = serviceNotes(
      snapshotOf({
        predictions: [],
        routeInfo: [{ servicio: '10K', msg: 'Bus pasa cada 25 minutos aprox.' }],
        alerts: [{ message: 'Alerta GPS: Servicio 10K (Regreso) no está enviando información en tiempo real.' }],
      }),
    );
    expect(notes).toEqual([
      { route: '10K', direction: 'R', text: 'sin datos en vivo · pasa cada 25 minutos aprox.' },
    ]);
  });

  it('la nota se mantiene hasta que vuelven las predicciones de esa línea', () => {
    let state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.noLiveData));
    expect(liveView(state, NOW, false).kind).toBe('no-live-data');
    state = applySnapshot(state, snapshotOf(fixtures.empty, NOW + 30_000));
    expect(state.notes).toHaveLength(1);
    state = applySnapshot(
      state,
      snapshotOf({ predictions: [{ route: '201AU', direction: 'R', epochTime: NOW_S + 600 }] }, NOW + 60_000),
    );
    expect(state.notes).toEqual([]);
  });
});

describe('micros que la fuente deja de anunciar antes de pasar', () => {
  // Como la 24T FXVS87 en Roosevelt (Plaza San Juan Bosco) el 8-12-2026: «Llegando» a 155 m y,
  // 30 s después, fuera de la lista del paradero aunque su GPS seguía antes de llegar.
  const arriving = { route: '24T', direction: 'I', licensePlate: 'FXVS87', tripId: '24T_I_D_0800', timeLabel: 'Llegando', distance: 155, realtime: true, latitude: -36.8215, longitude: -73.0368 };
  const later = { route: '24T', direction: 'I', licensePlate: 'CYSD90', tripId: '24T_I_D_0840', timeLabel: '7 a 9 min' };

  it('sigue en la lista con su último dato hasta que el visor la da por pasada', () => {
    let state = applySnapshot(
      INITIAL_LIVE_STATE,
      snapshotOf({ predictions: [{ ...arriving, epochTime: NOW_S - 1 }, { ...later, epochTime: NOW_S + 500 }] }),
    );
    state = applySnapshot(state, snapshotOf({ predictions: [{ ...later, epochTime: NOW_S + 470 }] }, NOW + 30_000));
    const view = liveView(state, NOW + 30_000, false);
    expect(view.arrivals.map((a) => a.plate)).toEqual(['FXVS87', 'CYSD90']);
    const held = view.arrivals[0];
    expect(held).toMatchObject({ distanceM: 155, seenAt: NOW, position: { lat: -36.8215, lng: -73.0368 } });
    expect(minutesUntil(held, NOW + 30_000)).toBe(0);
    expect(isUnannounced(held, view.fetchedAt!)).toBe(true);
    expect(isUnannounced(view.arrivals[1], view.fetchedAt!)).toBe(false);
    // La regla de siempre: 2 min después de su hora ya pasó, aunque la consulta siguiente no llegue.
    expect(liveView(state, NOW + 2 * 60_000 - 2_000, false).arrivals.map((a) => a.plate)).toContain('FXVS87');
    expect(liveView(state, NOW + 2 * 60_000, false).arrivals.map((a) => a.plate)).toEqual(['CYSD90']);
    // Y la consulta siguiente ya no la trae de vuelta.
    state = applySnapshot(state, snapshotOf({ predictions: [{ ...later, epochTime: NOW_S + 440 }] }, NOW + 2 * 60_000));
    expect(state.snapshot?.arrivals.map((a) => a.plate)).toEqual(['CYSD90']);
  });

  it('si la fuente la vuelve a anunciar, vale el dato nuevo, una sola vez', () => {
    let state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf({ predictions: [{ ...later, epochTime: NOW_S + 187 }] }));
    state = applySnapshot(state, snapshotOf({ predictions: [{ ...arriving, epochTime: NOW_S + 400 }] }, NOW + 30_000));
    state = applySnapshot(state, snapshotOf({ predictions: [{ ...later, epochTime: NOW_S + 170, distance: 900 }] }, NOW + 60_000));
    const cysd = state.snapshot?.arrivals.filter((a) => a.plate === 'CYSD90');
    expect(cysd).toHaveLength(1);
    expect(cysd?.[0]).toMatchObject({ distanceM: 900, seenAt: NOW + 60_000 });
  });

  it('una lejana que la fuente omite en una consulta sigue, a lo más 3 min desde que la anunció', () => {
    const far = { ...later, epochTime: NOW_S + 25 * 60, timeLabel: '+ de 25 min' };
    const other = { route: '22S', direction: 'I', licensePlate: 'LHWX31', timeLabel: '3 a 5 min' };
    let state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf({ predictions: [far, { ...other, epochTime: NOW_S + 240 }] }));
    for (let t = 30_000; t <= UNANNOUNCED_HOLD_MS; t += 30_000) {
      state = applySnapshot(state, snapshotOf({ predictions: [{ ...other, epochTime: NOW_S + 600 }] }, NOW + t));
      expect(state.snapshot?.arrivals.map((a) => a.plate)).toContain('CYSD90');
    }
    state = applySnapshot(state, snapshotOf({ predictions: [{ ...other, epochTime: NOW_S + 600 }] }, NOW + UNANNOUNCED_HOLD_MS + 30_000));
    expect(state.snapshot?.arrivals.map((a) => a.plate)).toEqual(['LHWX31']);
  });

  it('no se conserva si la misma micro aparece con otro servicio, si ya pasó o si no se puede reconocer', () => {
    const turned = { ...arriving, route: '24R', direction: 'R', tripId: '24R_R_D_0850', timeLabel: '+ de 25 min', epochTime: NOW_S + 1800 };
    let state = applySnapshot(
      INITIAL_LIVE_STATE,
      snapshotOf({
        predictions: [
          { ...arriving, epochTime: NOW_S + 20 },
          { route: '90Y', direction: 'I', epochTime: NOW_S + 30 },
          { route: '22J', direction: 'I', licensePlate: 'RWTK95', epochTime: NOW_S - 110 },
        ],
      }),
    );
    state = applySnapshot(state, snapshotOf({ predictions: [turned] }, NOW + 30_000));
    expect(state.snapshot?.arrivals.map((a) => `${a.route} ${a.plate}`)).toEqual(['24R FXVS87']);
  });

  it('sin patente se reconoce por servicio y viaje', () => {
    const noPlate = { route: '72W', direction: 'R', tripId: '72W_R_D_0830', timeLabel: 'Llegando', epochTime: NOW_S + 20 };
    let state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf({ predictions: [noPlate] }));
    state = applySnapshot(state, snapshotOf({ predictions: [{ ...later, epochTime: NOW_S + 400 }] }, NOW + 30_000));
    expect(state.snapshot?.arrivals.map((a) => a.tripId)).toEqual(['72W_R_D_0830', '24T_I_D_0840']);
  });
});

describe('estados', () => {
  it('con datos', () => {
    const state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses));
    const view = liveView(state, NOW + 5_000, false);
    expect(view.kind).toBe('live');
    expect(view.arrivals).toHaveLength(6);
  });

  it('una vacía de golpe no reemplaza a la anterior con micros por llegar', () => {
    let state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses));
    state = applySnapshot(state, snapshotOf(fixtures.empty, NOW + 30_000));
    expect(state.ignoredEmpty).toBe(1);
    expect(state.snapshot?.fetchedAt).toBe(NOW);
    expect(liveView(state, NOW + 30_000, false).kind).toBe('live');
  });

  it('una vacía sí reemplaza cuando las micros anteriores ya pasaron', () => {
    let state = applySnapshot(
      INITIAL_LIVE_STATE,
      snapshotOf({ predictions: [{ route: 'A', epochTime: NOW_S + 30 }] }),
    );
    state = applySnapshot(state, snapshotOf(fixtures.empty, NOW + 4 * 60_000));
    expect(state.ignoredEmpty).toBe(0);
    expect(liveView(state, NOW + 4 * 60_000, false).kind).toBe('empty');
  });

  it('dato viejo pasados 2 min; deja de mostrarse a los 10 min', () => {
    const far = snapshotOf({ predictions: [{ route: 'A', epochTime: NOW_S + 3600 }] });
    const state = applyFailure(applySnapshot(INITIAL_LIVE_STATE, far), 'unavailable');
    expect(liveView(state, NOW + 90_000, false).kind).toBe('live');
    expect(liveView(state, NOW + 3 * 60_000, false)).toMatchObject({ kind: 'stale', lastFailure: 'unavailable' });
    expect(liveView(state, NOW + 11 * 60_000, false).kind).toBe('down');
  });

  it('fuente caída sin dato previo, y fuente sin configurar', () => {
    expect(liveView(applyFailure(INITIAL_LIVE_STATE, 'unavailable'), NOW, false).kind).toBe('down');
    expect(liveView(applyFailure(INITIAL_LIVE_STATE, 'unreadable'), NOW, false).kind).toBe('down');
    expect(liveView(applyFailure(INITIAL_LIVE_STATE, 'unconfigured'), NOW, false).kind).toBe('unconfigured');
    expect(liveView(INITIAL_LIVE_STATE, NOW, true).kind).toBe('loading');
  });

  it('dato vencido sin falla: se espera la consulta, no se dice "sin micros"', () => {
    const state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses));
    // Pestaña oculta o equipo suspendido 11 min: las micros ni siquiera pasaron.
    for (const loading of [false, true]) {
      expect(liveView(state, NOW + 11 * 60_000, loading)).toMatchObject({ kind: 'loading', arrivals: [], ageMs: null });
    }
  });

  it('micros ya pasadas y la consulta siguiente falló: fuente caída, no "sin micros"', () => {
    let state = applySnapshot(
      INITIAL_LIVE_STATE,
      snapshotOf({ predictions: [{ route: 'A', epochTime: NOW_S + 30, realtime: true }] }),
    );
    state = applyFailure(state, 'unavailable');
    expect(liveView(state, NOW + 4 * 60_000, false)).toMatchObject({ kind: 'down', ageMs: null });
    // Si la fuente había dicho que no venía ninguna, eso sigue valiendo mientras no venza.
    const empty = applyFailure(applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.empty)), 'unavailable');
    expect(liveView(empty, NOW + 60_000, false)).toMatchObject({ kind: 'empty', lastFailure: 'unavailable' });
  });

  it('las notas "sin datos en vivo" vencen con su dato', () => {
    const state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.noLiveData));
    expect(liveView(state, NOW + 60_000, false).kind).toBe('no-live-data');
    const expired = liveView(state, NOW + 11 * 60_000, false);
    expect(expired.kind).toBe('loading');
    expect(expired.notes).toEqual([]);
    expect(liveView(applyFailure(state, 'unavailable'), NOW + 11 * 60_000, false)).toMatchObject({
      kind: 'down',
      notes: [],
    });
  });

  it('ritmo: 30 s, tras una falla 60 s, tras varias 5 min', () => {
    expect(nextPollDelay(0)).toBe(30_000);
    expect(nextPollDelay(1)).toBe(60_000);
    expect(nextPollDelay(2)).toBe(60_000);
    expect(nextPollDelay(3)).toBe(300_000);
  });

  it('edad legible', () => {
    expect(formatAge(4_000)).toBe('recién');
    expect(formatAge(43_000)).toBe('hace 40 s');
    expect(formatAge(185_000)).toBe('hace 3 min');
  });
});

describe('micros en el mapa', () => {
  it('solo las con GPS y posición, y solo mientras el bloque las muestra', () => {
    const state = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses));
    const plates = (now: number, s = state) => gpsArrivals(liveView(s, now, false)).map((a) => a.plate);
    // Sin la estimada (PRUE21, realtime:false) ni la sin señal (PRUE40, 0,0).
    // La que espera en la cabecera (PRUE50) sí: su GPS es real, solo sus minutos no.
    expect(plates(NOW)).toEqual(['PRUE20', 'PRUE10', 'PRUE50', 'PRUE30']);
    // La 62H llegaba en 40 s: a los 3 min ya no se dibuja; el resto, con el dato viejo.
    expect(liveView(state, NOW + 3 * 60_000, false).kind).toBe('stale');
    expect(plates(NOW + 3 * 60_000)).toEqual(['PRUE10', 'PRUE50', 'PRUE30']);
    // Vencido el dato (10 min) no queda ninguna, haya fallado o no la consulta.
    expect(plates(NOW + 11 * 60_000)).toEqual([]);
    expect(plates(NOW + 11 * 60_000, applyFailure(state, 'unavailable'))).toEqual([]);
  });
});

describe('micros que la lista no trae y el GPS ve venir', () => {
  /** Una llegada de stop-gps.ts: su hora la estima el visor. */
  function seen(plate: string | null, route: string, inSeconds: number, fields: Partial<LiveArrival['gps']> = {}): LiveArrival {
    return {
      route,
      direction: 'I',
      arrivalAt: NOW + inSeconds * 1000,
      timeLabel: null,
      distanceM: null,
      plate,
      tripId: null,
      departsAt: null,
      position: { lat: -36.83, lng: -73.05 },
      realtime: true,
      universalAccess: false,
      electric: false,
      seenAt: NOW + 2_000,
      gps: { alongM: 1800, positionAt: NOW - 20_000, bearing: 10, timed: true, ...fields },
    };
  }
  const withGps = (arrivals: LiveArrival[], base = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses)), passed: string[] = []) =>
    applyGpsCompletion(base, { fetchedAt: NOW + 2_000, arrivals, passed });

  it('se suman a la lista en el orden de su llegada, marcadas, sin repetir las que la lista ya trae', () => {
    // PRUE30 ya viene en la lista (en 19 min): no se repite, y va con la hora del GPS (10 min, «Minutos con el GPS»).
    const state = withGps([seen('PRUE90', '201AUI', 3 * 60), seen('PRUE30', '30Q', 10 * 60)]);
    const view = liveView(state, NOW + 5_000, false);
    expect(view.arrivals.map((a) => a.plate)).toEqual(['PRUE20', 'PRUE90', 'PRUE10', 'PRUE21', 'PRUE30', 'PRUE50', 'PRUE40']);
    expect(view.arrivals.filter((a) => a.unlisted).map((a) => a.plate)).toEqual(['PRUE90']);
    // Y van al mapa: tienen GPS y posición.
    expect(gpsArrivals(view).map((a) => a.plate)).toContain('PRUE90');
  });

  it('una sin patente entra solo si la lista no trae ninguna de su servicio', () => {
    expect(listedIn([{ plate: null, route: '30Q' }])({ plate: null, route: '30Q' })).toBe(true);
    const state = withGps([seen(null, '201AUI', 120), seen(null, '30Q', 180)]);
    expect(liveView(state, NOW, false).arrivals.filter((a) => a.unlisted).map((a) => a.route)).toEqual(['201AUI']);
  });

  it('con la lista vacía, hay micros en camino: no se dice «sin micros»', () => {
    const empty = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.noLiveData));
    expect(liveView(empty, NOW, false).kind).toBe('no-live-data');
    const view = liveView(withGps([seen('PRUE91', '201AUR', 240)], empty), NOW, false);
    expect(view.kind).toBe('live');
    expect(view.arrivals.map((a) => a.plate)).toEqual(['PRUE91']);
    // La nota «sin datos en vivo · pasa cada 1 hora» de esa línea sobra.
    expect(view.notes).toEqual([]);
  });

  it(`se van al pasar, al vencer su GPS (${GPS_ONLY_MAX_AGE_MS / 60_000} min) o cuando la lista las trae`, () => {
    const state = withGps([seen('PRUE92', '201AUI', 60)]);
    const has = (s: typeof state, now: number) => liveView(s, now, false).arrivals.some((a) => a.plate === 'PRUE92');
    expect(has(state, NOW + 2 * 60_000)).toBe(true);
    expect(has(state, NOW + 3 * 60_000 + 1_000)).toBe(false);
    const stuck = withGps([seen('PRUE92', '201AUI', 20 * 60)]);
    expect(has(stuck, NOW + GPS_ONLY_MAX_AGE_MS - 30_000)).toBe(true);
    expect(has(stuck, NOW + GPS_ONLY_MAX_AGE_MS)).toBe(false);
    // La consulta siguiente la trae en la lista: queda una, la de la lista, con la hora del GPS.
    const listed = applySnapshot(
      stuck,
      snapshotOf({ predictions: [{ route: '201AU', direction: 'I', epochTime: NOW_S + 600, licensePlate: 'PRUE92' }] }, NOW + 30_000),
    );
    const view = liveView(listed, NOW + 30_000, false);
    expect(view.arrivals.filter((a) => a.plate === 'PRUE92').map((a) => [a.unlisted ?? false, a.arrivalAt])).toEqual([[false, NOW + 20 * 60_000]]);
  });

  it('una lista nueva no borra lo que vio el GPS hasta su próxima consulta; una falla tampoco', () => {
    const state = withGps([seen('PRUE93', '201AUI', 300)]);
    expect(applySnapshot(state, snapshotOf(fixtures.withBuses, NOW + 30_000)).gps?.arrivals).toHaveLength(1);
    expect(applyFailure(state, 'unavailable').gps?.arrivals).toHaveLength(1);
    expect(applyGpsCompletion(state, null).gps).toBeNull();
  });
});

describe('minutos con el GPS: las micros que la lista trae', () => {
  function bus(plate: string, route: string, inSeconds: number, fields: Partial<LiveArrival['gps']> = {}): LiveArrival {
    return {
      route,
      direction: 'I',
      arrivalAt: NOW + inSeconds * 1000,
      timeLabel: null,
      distanceM: null,
      plate,
      tripId: null,
      departsAt: null,
      position: { lat: -36.831, lng: -73.051 },
      realtime: true,
      universalAccess: false,
      electric: false,
      seenAt: NOW + 2_000,
      gps: { alongM: 900, positionAt: NOW - 30_000, bearing: 90, timed: true, ...fields },
    };
  }
  const listed = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses));
  const withGps = (arrivals: LiveArrival[], passed: string[] = [], base = listed) =>
    applyGpsCompletion(base, { fetchedAt: NOW + 2_000, arrivals, passed });
  const shown = (state: ReturnType<typeof withGps>, now = NOW + 5_000) => liveView(state, now, false).arrivals;

  it('una que el GPS ve venir va con la hora que estima el visor; lo que decía la fuente queda aparte', () => {
    // La fuente dice «Llegando» (40 s) a la 62H PRUE20; su GPS, a 900 m, dice 4 min.
    const arrivals = shown(withGps([bus('PRUE20', '62H', 4 * 60)]));
    const prue20 = arrivals.find((a) => a.plate === 'PRUE20')!;
    expect(prue20).toMatchObject({ arrivalAt: NOW + 4 * 60_000, announcedAt: NOW + 40_000, realtime: true });
    expect(prue20.unlisted).toBeUndefined();
    expect(prue20.gps).toMatchObject({ alongM: 900, timed: true });
    expect(prue20.position).toEqual({ lat: -36.831, lng: -73.051 });
    // Y va en el orden de esa hora: en 4 min, antes de la 30Q de 4 min 10 s; en 5, después.
    expect(arrivals.map((a) => a.plate)).toEqual(['PRUE20', 'PRUE10', 'PRUE21', 'PRUE50', 'PRUE30', 'PRUE40']);
    const later = shown(withGps([bus('PRUE20', '62H', 5 * 60)]));
    expect(later.map((a) => a.plate)).toEqual(['PRUE10', 'PRUE20', 'PRUE21', 'PRUE50', 'PRUE30', 'PRUE40']);
  });

  it('sin velocidad medida en la mayor parte del camino queda la hora de la fuente, con la distancia del GPS', () => {
    const prue20 = shown(withGps([bus('PRUE20', '62H', 9 * 60, { timed: false })])).find((a) => a.plate === 'PRUE20')!;
    expect(prue20.arrivalAt).toBe(NOW + 40_000);
    expect(prue20.announcedAt).toBeUndefined();
    expect(prue20.gps).toMatchObject({ alongM: 900, timed: false });
  });

  it(`con su GPS a más de ${UNLISTED_HORIZON_MS / 60_000} min: la de la lista va con esa hora; una que la lista no trae no se suma`, () => {
    const arrivals = shown(withGps([bus('PRUE20', '62H', 40 * 60), bus('PRUE99', '62H', 40 * 60)]));
    expect(arrivals.find((a) => a.plate === 'PRUE20')).toMatchObject({ arrivalAt: NOW + 40 * 60_000, announcedAt: NOW + 40_000 });
    expect(arrivals.some((a) => a.plate === 'PRUE99')).toBe(false);
    // A 29 min sí se suma.
    expect(shown(withGps([bus('PRUE99', '62H', 29 * 60)])).find((a) => a.plate === 'PRUE99')).toMatchObject({ unlisted: true });
  });

  it('una que el GPS ve pasada sale de la lista aunque la fuente la siga anunciando', () => {
    expect(shown(withGps([], ['PRUE20'])).map((a) => a.plate)).toEqual(['PRUE10', 'PRUE21', 'PRUE50', 'PRUE30', 'PRUE40']);
  });

  it('una que según su GPS ya llegó sale al pasar lo que duran las paradas en el paradero (gps.holdMs), aunque la fuente la siga anunciando', () => {
    // La fuente dice «Llegando» (40 s) a la 62H PRUE20; según su GPS llegó hace 30 s.
    const arrived = (holdMs?: number) => withGps([bus('PRUE20', '62H', -30, { alongM: 0, ...(holdMs != null ? { holdMs } : {}) })]);
    const has = (state: ReturnType<typeof withGps>, now: number) => shown(state, now).some((a) => a.plate === 'PRUE20');
    // Paradas de 10 s (20 s con el margen): ya se fue, y no vuelve con los minutos de la fuente.
    expect(has(arrived(20_000), NOW)).toBe(false);
    // Donde las paradas duran 46 s (56 s): sigue hasta 26 s después.
    expect(shown(arrived(56_000), NOW).find((a) => a.plate === 'PRUE20')).toMatchObject({ arrivalAt: NOW - 30_000 });
    expect(has(arrived(56_000), NOW + 25_000)).toBe(true);
    expect(has(arrived(56_000), NOW + 27_000)).toBe(false);
    // Sin esa medida, como antes: hasta 2 min después de su hora.
    expect(has(arrived(), NOW + 85_000)).toBe(true);
    expect(has(arrived(), NOW + 91_000)).toBe(false);
  });

  it('una que espera en la cabecera según la fuente y el GPS ve en camino ya salió: vale la hora del GPS', () => {
    // PRUE50 sale en 12 min según su viaje; su GPS la ve a 900 m del paradero.
    const prue50 = shown(withGps([bus('PRUE50', '30Q', 3 * 60)])).find((a) => a.plate === 'PRUE50')!;
    expect(prue50).toMatchObject({ departsAt: null, arrivalAt: NOW + 3 * 60_000 });
  });

  it('una que la fuente dejó de anunciar y el GPS ve venir sigue con la hora del GPS, como una que la app no anuncia', () => {
    // La fuente anunció la 62H PRUE20 en 40 s y en la consulta siguiente ya no la trae.
    const next = applySnapshot(listed, snapshotOf({ ...fixtures.withBuses, predictions: fixtures.withBuses.predictions.filter((p) => p.licensePlate !== 'PRUE20') }, NOW + 30_000));
    const gps = (now: number) => applyGpsCompletion(next, { fetchedAt: now, arrivals: [bus('PRUE20', '62H', 4 * 60, { positionAt: now - 30_000 })], passed: [] });
    const prue20 = liveView(gps(NOW + 32_000), NOW + 35_000, false).arrivals.find((a) => a.plate === 'PRUE20')!;
    expect(prue20).toMatchObject({ unlisted: true, arrivalAt: NOW + 4 * 60_000 });
    // A los 3 min, con lo de la fuente ya vencido (40 s + 2 min), el GPS la sigue viendo venir: sigue.
    const later = liveView(gps(NOW + 3 * 60_000), NOW + 3 * 60_000 + 3_000, false).arrivals.find((a) => a.plate === 'PRUE20');
    expect(later?.arrivalAt).toBe(NOW + 4 * 60_000);
    // Sin GPS, la retenida se va como antes: a los 2 min de la hora de la fuente.
    expect(liveView(next, NOW + 3 * 60_000, false).arrivals.some((a) => a.plate === 'PRUE20')).toBe(false);
  });
});

describe('minutos de la app corregidos con lo medido', () => {
  const route = (code: string) => ({ id: `r-${code}`, code }) as unknown as Route;
  const ida = { directionId: 0 } as RouteDirection;
  const services = new Map<string, LiveServiceMatch>([
    ['30Q', { route: route('30Q'), direction: ida }],
    ['62H', { route: route('62H'), direction: ida }],
    ['201I', { route: route('201'), direction: ida }],
    ['201AUI', { route: route('201'), direction: ida }],
  ]);
  /** Todas las horas y plazos con `bias` min de atraso de la app y `n` anuncios; los desvíos de líneas y paraderos, aparte. */
  function measured(bias: number, { lines = [], stops = [], n = 100 }: { lines?: [string, number[]][]; stops?: [string, number[]][]; n?: number } = {}): AppErrorTable {
    const cell = { biasMin: bias, typicalMin: 1, p90Min: 3, n };
    return {
      at: NOW - 3_600_000,
      days: ['2026-11-23'],
      bands: [2, 5, 10, 20],
      hours: [6, 9, 12, 15, 17, 20],
      cells: Array.from({ length: 3 }, () => Array.from({ length: 7 }, () => Array.from({ length: 5 }, () => cell))),
      lines: new Map(lines),
      stops: new Map(stops),
      visor: null,
    };
  }
  const STOP = 'gtfs-stop-20318';
  const correction = (table: AppErrorTable | null) => appMinutesCorrection(table, STOP, services);
  const listed = applySnapshot(INITIAL_LIVE_STATE, snapshotOf(fixtures.withBuses));
  const shown = (correct: AppMinutesCorrection | null, now = NOW + 5_000, state = listed) => liveView(state, now, false, correct).arrivals;
  const plate = (arrivals: LiveArrival[], p: string) => arrivals.find((a) => a.plate === p);

  it('la hora de la fuente de una micro con GPS va corregida: el atraso de su hora y plazo, más lo de su línea y su paradero', () => {
    // 30Q ida a 19 min (plazo de 10 a 20, el cuarto): la app se atrasa 1 min, la línea 2 más y el paradero medio.
    const correct = correction(measured(1, { lines: [['30Q#0', [0, 0, 0, 2, 0]]], stops: [['20318', [0, 0, 0, 0.5, 0]]] }));
    expect(plate(shown(correct), 'PRUE30')).toMatchObject({ arrivalAt: NOW + 22.5 * 60_000, announcedAt: NOW + 19 * 60_000, corrected: true, realtime: true });
    // Sin la corrección, la de la fuente.
    expect(plate(shown(null), 'PRUE30')).toMatchObject({ arrivalAt: NOW + 19 * 60_000 });
    expect(plate(shown(null), 'PRUE30')?.corrected).toBeUndefined();
  });

  it('no corrige las sin GPS, las que esperan en la cabecera ni las que el GPS del visor cronometra', () => {
    const correct = correction(measured(3));
    const arrivals = shown(correct);
    // PRUE21 viene sin GPS: sigue «~6 min»; PRUE50 espera en la cabecera: sigue con su salida.
    expect(plate(arrivals, 'PRUE21')).toMatchObject({ arrivalAt: NOW + 6 * 60_000, realtime: false });
    expect(plate(arrivals, 'PRUE21')?.corrected).toBeUndefined();
    expect(plate(arrivals, 'PRUE50')?.corrected).toBeUndefined();
    expect(plate(arrivals, 'PRUE50')?.departsAt).not.toBeNull();
    // PRUE10 con su GPS cronometrado: la hora del GPS. Sin velocidad medida, la de la fuente corregida.
    const gpsBus = (timed: boolean): LiveArrival => ({
      ...plate(listed.snapshot!.arrivals, 'PRUE10')!,
      arrivalAt: NOW + 7 * 60_000,
      seenAt: NOW + 2_000,
      gps: { alongM: 1500, positionAt: NOW - 20_000, bearing: null, timed },
    });
    const withGps = (timed: boolean) => applyGpsCompletion(listed, { fetchedAt: NOW + 2_000, arrivals: [gpsBus(timed)], passed: [] });
    expect(plate(shown(correct, NOW + 5_000, withGps(true)), 'PRUE10')).toMatchObject({ arrivalAt: NOW + 7 * 60_000, announcedAt: NOW + 250_000 });
    expect(plate(shown(correct, NOW + 5_000, withGps(true)), 'PRUE10')?.corrected).toBeUndefined();
    expect(plate(shown(correct, NOW + 5_000, withGps(false)), 'PRUE10')).toMatchObject({
      arrivalAt: NOW + 250_000 + 3 * 60_000,
      announcedAt: NOW + 250_000,
      corrected: true,
      gps: { timed: false },
    });
  });

  it('sin medición, o con pocos anuncios a esa hora y plazo, queda la hora de la fuente', () => {
    expect(correction(null)).toBeNull();
    expect(correction({ ...measured(3), at: 0 })).toBeNull();
    const few = shown(correction(measured(3, { n: 29 })));
    expect(plate(few, 'PRUE30')).toMatchObject({ arrivalAt: NOW + 19 * 60_000 });
    expect(plate(few, 'PRUE30')?.corrected).toBeUndefined();
  });

  it('una corrección hacia antes no la deja a menos de 1 min de cuando la fuente la anunció, ni antes de la hora de la fuente', () => {
    const arrivals = shown(correction(measured(-10)));
    // PRUE10 a 4 min 10 s: 10 min antes la dejaría en el pasado; queda a 1 min. No es «llegando» solo por la corrección.
    expect(plate(arrivals, 'PRUE10')).toMatchObject({ arrivalAt: NOW + 60_000, corrected: true });
    // PRUE20 «Llegando» (40 s): queda como la anunció la fuente.
    expect(plate(arrivals, 'PRUE20')).toMatchObject({ arrivalAt: NOW + 40_000, announcedAt: NOW + 40_000 });
  });

  it('se da por pasada 2 min después de la hora corregida, y va en el orden de esa hora', () => {
    // La 62H PRUE20 «Llegando» (40 s) se atrasa 3 min: sigue hasta 2 min después de los 3 min 40 s.
    const correct = correction(measured(3));
    expect(plate(shown(correct, NOW + 5 * 60_000 + 30_000), 'PRUE20')).toBeDefined();
    expect(plate(shown(correct, NOW + 5 * 60_000 + 50_000), 'PRUE20')).toBeUndefined();
    expect(plate(shown(null, NOW + 2 * 60_000 + 50_000), 'PRUE20')).toBeUndefined();
    // La 30Q de 4 min 10 s, con su línea 20 min más tarde a ese plazo, pasa detrás de la de 19 min.
    const late = shown(correction(measured(0, { lines: [['30Q#0', [0, 20, 0, 0, 0]]] })));
    expect(late.map((a) => a.plate)).toEqual(['PRUE20', 'PRUE21', 'PRUE50', 'PRUE30', 'PRUE10', 'PRUE40']);
  });

  it('la 201 AU va aparte de la 201: la app se equivoca distinto con ellas', () => {
    const correct = correction(measured(0, { lines: [['201#0', [0, 0, 0, -4, 0]], ['201#0#AU', [0, 0, 0, 2, 0]]] }))!;
    const bus = (service: string): LiveArrival => ({
      ...plate(listed.snapshot!.arrivals, 'PRUE30')!,
      route: service,
      plate: `${service}X`,
    });
    expect(correct(bus('201I')).arrivalAt).toBe(NOW + 15 * 60_000);
    expect(correct(bus('201AUI')).arrivalAt).toBe(NOW + 21 * 60_000);
    // Una línea que el visor no conoce queda como la anunció la fuente.
    expect(correct(bus('99Z')).arrivalAt).toBe(NOW + 19 * 60_000);
  });

  describe('minutos del visor corridos con lo medido', () => {
    /** `table` con los minutos del visor medidos: `bias` min por plazo a toda hora, con `n` micros. */
    const withVisor = (table: AppErrorTable, bias: number[], n = 100): AppErrorTable => ({
      ...table,
      visor: Array.from({ length: 3 }, () => Array.from({ length: 7 }, () => bias.map((b) => ({ biasMin: b, typicalMin: 1, p90Min: 3, n, days: 2 })))),
    });
    // Como la tarde del 11-12-2026: 0 / 0,1 / 0,2 / 0,4 / 0,8 min antes por plazo (medios: 1, 3,5, 7,5, 15 y 25 min).
    const EVENING = [0, -0.1, -0.2, -0.4, -0.8];
    /** Una micro que el GPS ve venir: llega `arrivalMs` después de NOW según el visor, con su GPS de `positionAgoMs` antes. */
    const gpsBus = (p: string, arrivalMs: number, positionAgoMs: number, timed = true): LiveArrival => ({
      ...plate(listed.snapshot!.arrivals, 'PRUE10')!,
      plate: p,
      arrivalAt: NOW + arrivalMs,
      seenAt: NOW + 2_000,
      gps: { alongM: 1500, positionAt: NOW - positionAgoMs, bearing: null, timed },
    });
    const withGps = (...buses: LiveArrival[]) => applyGpsCompletion(listed, { fetchedAt: NOW + 2_000, arrivals: buses, passed: [] });

    it('la hora que estima el visor con el GPS va corrida con lo medido a ese plazo; lo que decía la fuente queda igual', () => {
      // PRUE10 a 7 min, con su GPS de hace 30 s: lo estimó a 7,5 min, donde llegan 0,2 min antes.
      const correct = minutesCorrection(withVisor(measured(3), EVENING), STOP, services);
      const row = plate(shown(correct, NOW + 5_000, withGps(gpsBus('PRUE10', 7 * 60_000, 30_000))), 'PRUE10');
      expect(row).toMatchObject({ arrivalAt: NOW + 7 * 60_000 - 12_000, announcedAt: NOW + 250_000, gps: { timed: true, shiftMs: -12_000 } });
      expect(row?.corrected).toBeUndefined();
      // Las demás de la fuente, con la corrección de la app, como antes.
      expect(plate(shown(correct, NOW + 5_000, withGps(gpsBus('PRUE10', 7 * 60_000, 30_000))), 'PRUE30')).toMatchObject({ arrivalAt: NOW + 22 * 60_000, corrected: true });
      // Sin velocidad medida (no la cronometra el GPS): la de la fuente corregida, sin correr.
      const untimed = plate(shown(correct, NOW + 5_000, withGps(gpsBus('PRUE10', 7 * 60_000, 30_000, false))), 'PRUE10');
      expect(untimed).toMatchObject({ arrivalAt: NOW + 250_000 + 3 * 60_000, corrected: true });
      expect(untimed?.gps?.shiftMs).toBeUndefined();
    });

    it('una que la lista no trae entra con su hora corrida: el horizonte se mira después', () => {
      // A 30 min 20 s según el visor, con su GPS de hace 10 s (30,5 min: más allá del último plazo, 0,8 min antes).
      const far = { ...gpsBus('GPS99', 30 * 60_000 + 20_000, 10_000), route: '30Q' };
      const state = withGps(far);
      expect(plate(shown(null, NOW + 5_000, state), 'GPS99')).toBeUndefined();
      const row = plate(shown(visorMinutesCorrection(withVisor(measured(0), EVENING)), NOW + 5_000, state), 'GPS99');
      expect(row).toMatchObject({ unlisted: true, arrivalAt: NOW + 30 * 60_000 + 20_000 - 48_000, gps: { shiftMs: -48_000 } });
    });

    it('cerca del paradero casi no se corre, y nunca dos veces', () => {
      const correct = visorMinutesCorrection(withVisor(measured(0), EVENING))!;
      // A 40 s del paradero (con su GPS de hace 20 s): bajo 2 min llegan cuando dice el visor.
      const near = correct(gpsBus('PRUE20', 40_000, 20_000));
      expect(near.arrivalAt).toBe(NOW + 40_000);
      expect(near.gps?.shiftMs).toBe(0);
      const once = correct(gpsBus('PRUE10', 7 * 60_000, 30_000));
      expect(correct(once)).toBe(once);
    });

    it('sin minutos del visor medidos, o con pocas micros a esa hora, la hora del visor tal cual', () => {
      expect(visorMinutesCorrection(null)).toBeNull();
      expect(visorMinutesCorrection(measured(3))).toBeNull();
      // Sin los del visor, la de la app sola, que no toca las que cronometra el GPS.
      const appOnly = minutesCorrection(measured(3), STOP, services)!;
      expect(appOnly(gpsBus('PRUE10', 7 * 60_000, 30_000)).arrivalAt).toBe(NOW + 7 * 60_000);
      const few = visorMinutesCorrection(withVisor(measured(0), EVENING, 29))!;
      const bus = gpsBus('PRUE10', 7 * 60_000, 30_000);
      expect(few(bus)).toBe(bus);
      // Con la de la app sin anuncios medidos a esa hora, la del visor igual.
      expect(minutesCorrection({ ...withVisor(measured(3, { n: 0 }), EVENING) }, STOP, services)!(bus).arrivalAt).toBe(NOW + 7 * 60_000 - 12_000);
    });
  });
});

describe('calce con el visor', () => {
  const dir = (directionId: 0 | 1, variant?: string, destination?: string): RouteDirection =>
    ({ directionId, variant, destination, headsign: '', path: [], stops: [] }) as RouteDirection;
  const route = (code: string, directions: RouteDirection[]): Route =>
    ({ id: `r-${code}`, code, color: '#123456', directions }) as unknown as Route;

  it('paradero con solo líneas que la fuente no sigue', () => {
    expect(onlyUntrackedLines([route('302', [dir(0), dir(1)]), route('304', [dir(0), dir(1)])])).toBe(true);
    expect(onlyUntrackedLines([route('302', [dir(0), dir(1)]), route('62HM', [dir(0, '62H'), dir(1, '62M')])])).toBe(false);
    // Sin recorridos conocidos (o solo Biotrén, sin sentidos) no se sabe: se consulta.
    expect(onlyUntrackedLines([])).toBe(false);
    expect(onlyUntrackedLines([route('L1', [])])).toBe(false);
  });

  it('stopCode de la fuente = "P" + stop_id del GTFS', () => {
    expect(liveStopCode('gtfs-stop-37520')).toBe('P37520');
    expect(liveStopCode('gtfs-stop-PV42001')).toBe('PPV42001');
    expect(liveStopCode('gtfs-stop-39592')).toBe('PF-00004');
    expect(liveStopCode('osm-node-123')).toBeNull();
  });

  it('nombre de la fuente para cada sentido del visor', () => {
    expect(visorServiceName('20VA', dir(1, '20A'))).toBe('20A');
    // En 23BS el letrero del GTFS dice 23S en el sentido 0: manda el orden del código.
    expect(visorServiceName('23BS', dir(0, '23S'))).toBe('23B');
    expect(visorServiceName('80J-Y', dir(0, '80J'))).toBe('80JY');
    expect(visorServiceName('201-AU', dir(1))).toBe('201AUR');
    expect(visorServiceName('B02', dir(0))).toBe('B02I');
    expect(visorServiceName('401Y', dir(0))).toBe('401Y');
    expect(visorServiceName('02C-Y', dir(1, '02C'))).toBe('02CY');
    expect(visorServiceName('302', dir(0))).toBeNull();
    expect(visorServiceName('L1', dir(0))).toBeNull();
  });

  it('etiqueta: variante del letrero o código de la línea', () => {
    const index = indexLiveServices([
      route('20VA', [dir(0, '20V'), dir(1, '20A', 'Lomas')]),
      route('401', [dir(0), dir(1)]),
      route('02C-Y', [dir(1, '02C')]),
      route('18PY', [dir(0, '18P'), dir(1, '18Y')]),
    ]);
    expect(index.get('20A')?.direction.destination).toBe('Lomas');
    expect(liveServiceLabel('20A', index.get('20A'))).toBe('20A');
    expect(liveServiceLabel('401I', index.get('401I'))).toBe('401');
    expect(liveServiceLabel('02CY', index.get('02CY'))).toBe('02C-Y');
    expect(liveServiceLabel('18Y', index.get('18Y'))).toBe('18Y');
    expect(liveServiceLabel('421R', undefined)).toBe('421');
    expect(liveServiceLabel('20F', undefined)).toBe('20F');
  });

  // Servicios que publica la fuente (tabla de recorridos de Transapp del
  // 21-nov-2026, leída el 24-nov-2026). Los que no calzan son servicios que
  // el GTFS de DTPR (feb-2025) no tiene con ese nombre.
  const SOURCE_SERVICES = `02A 02CY 02D 02H 02K 02L 02P 10A 10B 10C 10D 10J 10K 10L 10M 10N 10O 10P 10T
    11C 11E 11F 11M 11Q 11R 12A 12B 12Q 12R 13G 13S 14H 14T 14U 14Z 16H 16I 16K 16V 17A 17C 17M 17O 17W
    17X 18P 18Y 201AUI 201AUR 201I 201R 20A 20F 20J 20L 20M 20N 20T 20V 20W 20Z 21B 21Q 22C 22D 22E 22J
    22K 22N 22O 22R 22S 22X 23A 23B 23C 23E 23H 23L 23N 23P 23Q 23S 23T 23V 24F 24M 24R 24T 30B 30C 30D
    30E 30H 30M 30N 30Q 30R 30Z 31D 31F 32E 32G 32J 32K 401I 401R 401Y 40B 40G 40N 40P 411I 411R 41C 41Q
    41R 41V 421I 421R 42F 42H 42U 42W 43J 43T 44A 44B 44E 44U 50P 50S 50SY 50U 50Y 52A 52D 56O 56V 60K
    60L 60M 60X 60Y 60Z 62H 62M 62N 62O 63B 63F 63G 63H 63I 63K 63L 63P 65D 65E 65F 65Q 65R 65S 70F 70FY
    70G 70H 70HY 70I 70J 70K 71I 71Z 72J 72K 72W 72Z 80B 80H 80J 80JY 80K 80L 80Q 80V 80Z 81C 81S 90E
    90J 90X 90Y B02I B02R`.split(/\s+/);

  it('la 201 junta los servicios de sus buses con acceso universal (201AUI, 201AUR)', () => {
    const r201 = route('201', [dir(0, '201', 'Concepción'), dir(1, '201', 'Santa Juana')]);
    expect(visorServiceNames('201', dir(0))).toEqual(['201I', '201AUI']);
    expect(visorServiceNames('401', dir(1))).toEqual(['401R']);
    expect(visorServiceNames('302', dir(0))).toEqual([]);
    const index = indexLiveServices([r201]);
    expect(index.get('201AUR')).toEqual({ route: r201, direction: r201.directions![1] });
    expect(liveServiceLabel('201AUR', index.get('201AUR'))).toBe('201');
    expect(isUniversalAccessService('201AUR')).toBe(true);
    expect(isUniversalAccessService('201AU')).toBe(true);
    expect(isUniversalAccessService('201R')).toBe(false);
    expect(isUniversalAccessService('20A')).toBe(false);
  });

  it('cada servicio de la fuente calza con un sentido del visor (la red sale del GTFS de Transapp)', () => {
    const routes = GTFS_BUS_ROUTES.map((r) => route(r.ref, (r.directions ?? []) as unknown as RouteDirection[]));
    const index = indexLiveServices(routes);
    expect(SOURCE_SERVICES).toHaveLength(194);
    const unmatched = SOURCE_SERVICES.filter((name) => !index.has(name));
    expect(unmatched).toEqual([]);
    // Y ningún sentido del visor queda con dos nombres de la fuente.
    const names = routes.flatMap((r) => (r.directions ?? []).map((d) => visorServiceName(r.code, d)));
    const used = names.filter((n): n is string => n != null);
    expect(new Set(used).size).toBe(used.length);
  });
});

describe('micros que todavía no salen de la cabecera', () => {
  // 25-nov-2026, 18:16:48 en Chile (CLST, -03): lo que se vio en el paradero
  // P20318 (Camino El Patagual, hacia Concepción). Patentes y posiciones no.
  const AT = Date.UTC(2026, 10, 25, 21, 16, 48);
  const at = (hhmm: string) => Date.UTC(2026, 10, 25, 21 + Number(hhmm.slice(0, 2)) - 18, Number(hhmm.slice(2)), 0);

  it('lee la salida programada del tripId, en hora de Chile', () => {
    expect(tripDeparture('201I_I_L_1900', AT)).toBe(at('1900'));
    expect(tripDeparture('201I_I_L_1740', AT)).toBe(at('1740'));
    expect(formatDeparture(at('1900'))).toBe('19:00');
    // La salida más cercana a la consulta: cerca de medianoche cruza el día.
    const lateNight = Date.UTC(2026, 10, 26, 3, 10, 0); // 00:10 del 26 en Chile
    expect(tripDeparture('24F_R_L_2350', lateNight)).toBe(lateNight - 20 * 60_000);
    const beforeMidnight = Date.UTC(2026, 10, 26, 2, 55, 0); // 23:55 del 25
    expect(tripDeparture('24F_R_L_0005', beforeMidnight)).toBe(beforeMidnight + 10 * 60_000);
    // Sin esa forma no se inventa una salida.
    for (const id of [null, '', 'POT-1234', '201I_I_L_2460', '201I_I_L_190', '201I_X_L_1900']) {
      expect(tripDeparture(id, AT)).toBeNull();
    }
  });

  it('con cambio de hora entre la consulta y la salida, la salida es la hora del tripId', () => {
    // 6-sep-2026: a las 00:00 (UTC-4) los relojes pasan a 01:00 (UTC-3).
    const beforeSpring = Date.UTC(2026, 8, 6, 3, 30, 0); // 23:30 del 5, UTC-4
    expect(tripDeparture('24F_R_L_0130', beforeSpring)).toBe(Date.UTC(2026, 8, 6, 4, 30, 0));
    expect(formatDeparture(tripDeparture('24F_R_L_0130', beforeSpring)!)).toBe('01:30');
    // 5-abr-2026: a las 00:00 (UTC-3) vuelven a las 23:00 del 4 (UTC-4).
    const beforeFall = Date.UTC(2026, 3, 5, 2, 30, 0); // 23:30 del 4, UTC-3
    expect(tripDeparture('24F_R_L_0030', beforeFall)).toBe(Date.UTC(2026, 3, 5, 4, 30, 0));
    expect(formatDeparture(tripDeparture('24F_R_L_0030', beforeFall)!)).toBe('00:30');
    // 00:30 del 6-sep no existe: queda el mismo instante antes y después del salto (01:30 nueva).
    expect(tripDeparture('24F_R_S_0030', Date.UTC(2026, 8, 6, 3, 0, 0))).toBe(Date.UTC(2026, 8, 6, 4, 30, 0));
    expect(tripDeparture('24F_R_S_0030', Date.UTC(2026, 8, 6, 4, 10, 0))).toBe(Date.UTC(2026, 8, 6, 4, 30, 0));
  });

  it('no da minutos de llegada a las que esperan en Santa Juana y las ordena por su salida', () => {
    const snap = snapshotOf(
      {
        predictions: [
          { route: '201I', direction: 'I', epochTime: AT / 1000 + 32 * 60, tripId: '201I_I_L_1900', realtime: true },
          { route: '201I', direction: 'I', epochTime: AT / 1000 + 27 * 60, tripId: '201I_I_L_1830', realtime: true },
          { route: '201I', direction: 'I', epochTime: AT / 1000 + 7 * 60, tripId: '201I_I_L_1740', realtime: true },
        ],
      },
      AT,
    );
    expect(snap.arrivals.map((a) => a.tripId)).toEqual(['201I_I_L_1740', '201I_I_L_1830', '201I_I_L_1900']);
    expect(snap.arrivals.map((a) => notDepartedYet(a, AT))).toEqual([false, true, true]);
    // La de 19:00 "llegaba" a las 18:48, antes de salir: pasadas las 18:50 no se da por pasada.
    const nineteen = snap.arrivals[2];
    expect(isGone(nineteen, at('1852'))).toBe(false);
    // Recién salida sigue con su hora de salida hasta la consulta siguiente:
    // la fila no desaparece y vuelve.
    expect(isGone(nineteen, at('1901'))).toBe(false);
    expect(notDepartedYet(nineteen, at('1901'))).toBe(true);
    // Pasada la tolerancia, su dato viejo ya no vale y sí se da por pasada.
    expect(isGone(nineteen, at('1903'))).toBe(true);
    expect(notDepartedYet(nineteen, at('1903'))).toBe(false);
  });

  it('dice "sale 19:00" hasta la hora de salida y "saliendo" hasta darla por pasada', () => {
    const snap = snapshotOf(
      { predictions: [{ route: '201I', direction: 'I', epochTime: AT / 1000 + 32 * 60, tripId: '201I_I_L_1900', realtime: true }] },
      AT,
    );
    const waiting = snap.arrivals[0];
    expect(departureLabel(waiting, AT)).toBe('sale 19:00');
    expect(departureLabel(waiting, at('1900') - 1_000)).toBe('sale 19:00');
    expect(departureLabel(waiting, at('1900'))).toBe('saliendo');
    expect(departureLabel(waiting, at('1901'))).toBe('saliendo');
    expect(departureLabel(waiting, at('1903'))).toBeNull();
    expect(departureLabel({ departsAt: null }, AT)).toBeNull();
  });

  it('una consulta posterior a la salida trae minutos válidos: no se marca "aún no sale"', () => {
    const after = at('1900') + 40_000;
    const snap = snapshotOf(
      { predictions: [{ route: '30Q', direction: 'I', epochTime: after / 1000 + 120, tripId: '30Q_I_L_1900', realtime: true }] },
      after,
    );
    const arrival = snap.arrivals[0];
    expect(arrival.departsAt).toBeNull();
    expect(notDepartedYet(arrival, after)).toBe(false);
    expect(minutesUntil(arrival, after)).toBe(2);
  });

  it('el dato de una que esperaba no revive con sus minutos cuando vence su salida', () => {
    // La fuente la ponía en el paradero a las 19:20, después de su salida de las 19:00.
    const snap = snapshotOf(
      { predictions: [{ route: '201I', direction: 'I', epochTime: at('1920') / 1000, tripId: '201I_I_L_1900', realtime: true }] },
      AT,
    );
    const waiting = snap.arrivals[0];
    expect(notDepartedYet(waiting, at('1901'))).toBe(true);
    expect(isGone(waiting, at('1901'))).toBe(false);
    // Sin un dato nuevo, pasada la tolerancia no se sabe dónde va: no muestra "17 min".
    expect(isGone(waiting, at('1903'))).toBe(true);
  });

  it('cuando sale una que esperaba, una respuesta vacía no la borra ni se dice "sin micros"', () => {
    const before = at('1829') + 50_000;
    let state = applySnapshot(
      INITIAL_LIVE_STATE,
      snapshotOf(
        { predictions: [{ route: '201I', direction: 'I', epochTime: at('1843') / 1000, tripId: '201I_I_L_1830', realtime: true }] },
        before,
      ),
    );
    // Salió a las 18:30 y viene en camino: a las 18:33 no se sabe cuándo llega, pero no es "sin micros".
    expect(liveView(state, at('1833'), false).kind).toBe('loading');
    // Una vacía en ese momento es dudosa: no reemplaza al dato anterior.
    state = applySnapshot(state, snapshotOf({ predictions: [] }, at('1833')));
    expect(state.ignoredEmpty).toBe(1);
    expect(state.snapshot?.fetchedAt).toBe(before);
  });
});

describe('servicio en vivo que el visor no tiene', () => {
  const bus = (code: string, color: string, operator: string, network?: string): Route =>
    ({ id: `r-${code}`, code, type: 'bus', color, operator, ...(network ? { network } : {}) }) as unknown as Route;
  const routes = [
    bus('80JQ', '#1e3a8a', 'Las Galaxias'),
    bus('80KH', '#0071ca', 'Las Galaxias'),
    bus('80LZ', '#0d7215', 'Las Galaxias'),
    bus('22KN', '#7a1f5c', 'San Pedro'),
    bus('22XC', '#7A1F5C', 'San Pedro'),
    bus('50SU', '#b91c1c', 'Buses Campanil'),
    bus('50DS', '#b91c1c', 'Denavi Sur'),
    bus('401', '#7c3aed', 'Transportes Tomé', 'Interurbano Tomé'),
  ];
  const lines = indexLiveLines(routes);

  it('va con el nombre de su línea y el color que tendrá al entrar', () => {
    // Recorridos de un solo color: ese color.
    expect(liveServiceLook('22Z', undefined, lines)).toEqual({ color: '#7a1f5c', livery: ['San', 'Pedro'] });
    // De varios colores: el de las líneas sin color oficial de su empresa.
    expect(liveServiceLook('80T', undefined, lines)).toEqual({ color: operatorColor('Las Galaxias', '80'), livery: ['Las', 'Galaxias'] });
    expect(liveServiceLook('80C', undefined, lines)).toEqual(liveServiceLook('80T', undefined, lines));
    expect(liveServiceLabel('80T', undefined)).toBe('80T');
  });

  it('queda en gris si la línea tiene más de una empresa, o no es urbana, o no existe', () => {
    expect(liveServiceLook('50X', undefined, lines)).toBeUndefined();
    expect(liveServiceLook('401X', undefined, lines)).toBeUndefined();
    expect(liveServiceLook('99A', undefined, lines)).toBeUndefined();
  });

  it('un servicio que el visor tiene va como su propio recorrido', () => {
    const own = bus('80BV', '#ffffff', 'Las Galaxias');
    const match = { route: own, direction: { directionId: 0 } as RouteDirection };
    expect(liveServiceLook('80B', match, lines)).toEqual({ color: '#ffffff', livery: ['Las', 'Galaxias'] });
  });
});
