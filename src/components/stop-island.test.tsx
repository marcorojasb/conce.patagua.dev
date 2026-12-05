// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StopIsland } from './stop-island';
import { ROUTES } from '@/data/routes';
import { applySnapshot, INITIAL_LIVE_STATE, parseStopInfo } from '@/realtime/live-arrivals';
import type { StopWithRoutes } from '@/types/transport';

afterEach(cleanup);

// Los recorridos de micro llegan en un chunk aparte: sin la 201, la isla no sabe que «201AUR» es la 201.
beforeAll(async () => {
  await vi.waitFor(() => expect(ROUTES.some((r) => r.code === '201')).toBe(true), { timeout: 5_000 });
});

const STOP = { id: 'gtfs-stop-20150', name: 'Paradero de prueba' } as unknown as StopWithRoutes;

function liveWith(predictions: Array<{ route: string; inSeconds: number; plate: string }>, now: number) {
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
      })),
    },
    now,
  );
  if (!parsed.ok) throw new Error(parsed.error);
  return { stopCode: 'P20150', state: applySnapshot(INITIAL_LIVE_STATE, parsed.snapshot), loading: false };
}

describe('StopIsland', () => {
  it('marca «AU» la pasada de un bus con acceso universal (201AUR) y lo anuncia', () => {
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
    expect(passes.querySelectorAll('[data-universal-access]')).toHaveLength(1);
    // Solo la primera, que es la del servicio 201AUR; la 201 común no lo lleva.
    expect(passes.textContent).toBe('2012 minAU (acceso universal)·20110 min');
    expect(screen.getByRole('status').textContent).toBe('Paradero de prueba: 201 con acceso universal en 2 min');
  });

  it('sin buses con acceso universal no aparece «AU»', () => {
    const live = liveWith([{ route: '201R', inSeconds: 120, plate: 'PRUE58' }], Date.now());
    const { container } = render(<StopIsland stop={STOP} paused={false} live={live} onOpen={() => {}} />);
    expect(container.querySelector('[data-universal-access]')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Paradero de prueba: 201 en 2 min');
  });
});
