// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StopIsland } from './stop-island';
import { ROUTES } from '@/data/routes';
import { applyGpsCompletion, applySnapshot, INITIAL_LIVE_STATE, parseStopInfo, type LiveArrival } from '@/realtime/live-arrivals';
import type { StopWithRoutes } from '@/types/transport';

afterEach(cleanup);

// Los recorridos de micro llegan en un chunk aparte: sin la 201, la isla no sabe que «201AUR» es la 201.
beforeAll(async () => {
  await vi.waitFor(() => expect(ROUTES.some((r) => r.code === '201')).toBe(true), { timeout: 5_000 });
});

const STOP = { id: 'gtfs-stop-20150', name: 'Paradero de prueba' } as unknown as StopWithRoutes;

function liveWith(predictions: Array<{ route: string; inSeconds: number; plate: string; resourceId?: number }>, now: number) {
  const parsed = parseStopInfo(
    {
      events: [],
      alerts: [],
      routeInfo: [],
      predictions: predictions.map((p) => ({
        route: p.route,
        direction: 'R',
        epochTime: Math.round(now / 1000) + p.inSeconds,
        timeLabel: `${Math.round(p.inSeconds / 60)} min`,
        realtime: true,
        distance: 1200,
        latitude: -36.9,
        longitude: -73.0,
        licensePlate: p.plate,
        resourceId: p.resourceId ?? -1,
      })),
    },
    now,
  );
  if (!parsed.ok) throw new Error(parsed.error);
  return { stopId: 'gtfs-stop-20150', stopCode: 'P20150', state: applySnapshot(INITIAL_LIVE_STATE, parsed.snapshot), loading: false };
}

describe('StopIsland', () => {
  it('pone el símbolo de accesibilidad en la pasada de un bus con acceso universal (201AUR) y lo anuncia', () => {
    const now = Date.now();
    const live = liveWith(
      [
        { route: '201AUR', inSeconds: 120, plate: 'PRUE57' },
        { route: '201R', inSeconds: 600, plate: 'PRUE58' },
      ],
      now,
    );
    const { container } = render(<StopIsland stop={STOP} paused={false} live={live} onOpen={() => {}} />);
    const passes = container.querySelector('[data-island-passes]')!;
    expect(passes.querySelectorAll('[data-access-symbol]')).toHaveLength(1);
    // Solo la primera, que es la del servicio 201AUR; la 201 común no lo lleva.
    expect(passes.textContent).toBe('2012 minAcceso universal·20110 min');
    expect(screen.getByRole('status').textContent).toBe('Paradero de prueba: 201 con acceso universal en 2 min');
  });

  it('también lo pone en un bus de otro servicio que la fuente marca con el recurso 31', () => {
    const live = liveWith([{ route: '201R', inSeconds: 120, plate: 'PRUE58', resourceId: 31 }], Date.now());
    const { container } = render(<StopIsland stop={STOP} paused={false} live={live} onOpen={() => {}} />);
    expect(container.querySelectorAll('[data-access-symbol]')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Paradero de prueba: 201 con acceso universal en 2 min');
  });

  it('sin buses con acceso universal no aparece el símbolo', () => {
    const live = liveWith([{ route: '201R', inSeconds: 120, plate: 'PRUE58' }], Date.now());
    const { container } = render(<StopIsland stop={STOP} paused={false} live={live} onOpen={() => {}} />);
    expect(container.querySelector('[data-access-symbol]')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Paradero de prueba: 201 en 2 min');
  });

  it('una que la lista no trae y el GPS ve venir va con los minutos del GPS en verde (o su distancia)', () => {
    const now = Date.now();
    const base = liveWith([{ route: '201R', inSeconds: 900, plate: 'PRUE58' }], now);
    const seen = (timed: boolean): LiveArrival => ({
      route: '201AUR',
      direction: 'R',
      arrivalAt: now + 180_000,
      timeLabel: null,
      distanceM: null,
      plate: 'PRUE59',
      tripId: null,
      departsAt: null,
      position: { lat: -36.9, lng: -73.0 },
      realtime: true,
      universalAccess: true,
      electric: false,
      seenAt: now,
      gps: { alongM: 2600, positionAt: now - 15_000, bearing: 200, timed },
    });
    const withSeen = (timed: boolean) => ({
      ...base,
      state: applyGpsCompletion(base.state, { fetchedAt: now, arrivals: [seen(timed)], passed: [] }),
    });
    const { container, unmount } = render(<StopIsland stop={STOP} paused={false} live={withSeen(true)} onOpen={() => {}} />);
    const pass = container.querySelector('[data-by-gps="timed"]')!;
    expect(pass.getAttribute('data-realtime')).toBe('gps');
    expect(pass.textContent).toBe('3 min');
    expect(pass.className).toContain('text-live');
    expect(container.querySelector('[data-island-passes]')!.textContent).toContain('la app no la anuncia');
    expect(screen.getByRole('status').textContent).toBe('Paradero de prueba: 201 con acceso universal en 3 min');
    unmount();
    const untimed = render(<StopIsland stop={STOP} paused={false} live={withSeen(false)} onOpen={() => {}} />);
    const distance = untimed.container.querySelector('[data-realtime="gps-distance"]')!;
    expect(distance.textContent).toBe('2,6 km');
    expect(distance.getAttribute('data-by-gps')).toBe('distance');
    expect(screen.getByRole('status').textContent).toBe('Paradero de prueba: próxima 201 con acceso universal');
  });
});
