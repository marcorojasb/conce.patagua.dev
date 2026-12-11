// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RideIsland, rideMeters } from './ride-island';
import * as rideAlert from '@/lib/ride-alert';
import type { RideAlert, RideAlertLeg } from '@/lib/ride-alert';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const LEG = (code: string, board: string, alight: string): RideAlertLeg => ({
  lines: [],
  code,
  color: '#0d7215',
  boardStopId: board,
  boardName: board,
  alightStopId: alight,
  alightName: alight,
});

function alertOf(patch: Partial<RideAlert>): RideAlert {
  return {
    journeyKey: 'viaje',
    legs: [LEG('30Q', 'Vidrios Lirquén', 'Plaza Perú'), LEG('41C', 'Plaza Perú', 'Collao')],
    leg: 0,
    since: 0,
    phase: 'riding',
    stopsLeft: 4,
    metersLeft: 1_234,
    warned: false,
    locationError: null,
    ...patch,
  };
}

describe('RideIsland', () => {
  it('dice dónde bajas, en qué micro y lo que queda', () => {
    const { container } = render(<RideIsland alert={alertOf({})} />);
    const island = container.querySelector('[data-ride-island]')!;
    expect(island.getAttribute('data-ride-island')).toBe('riding');
    expect(island.textContent).toContain('Bajas en Plaza Perú');
    expect(container.querySelector('[data-ride-detail]')!.textContent).toBe('faltan 4 paradas · 1,2\u00a0km');
    expect(screen.getByRole('status').textContent).toBe('Bajas en Plaza Perú: faltan 4 paradas');
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('cerca de la bajada se invierte y avisa una vez; al llegar, la micro que sigue', () => {
    const { container, rerender } = render(<RideIsland alert={alertOf({ phase: 'near', stopsLeft: 1, metersLeft: 180, warned: true })} />);
    expect(container.textContent).toContain('Bájate en la próxima');
    expect(container.querySelector('[data-ride-detail]')!.textContent).toBe('Plaza Perú · 180\u00a0m');
    expect(screen.getByRole('alert').textContent).toBe('Bajas pronto en Plaza Perú');
    // Dos paradas a menos de 300 m: no es «la próxima».
    rerender(<RideIsland alert={alertOf({ phase: 'near', stopsLeft: 2, metersLeft: 250, warned: true })} />);
    expect(container.textContent).toContain('Bajas en 2 paradas');
    expect(screen.getByRole('alert').textContent).toBe('Bajas pronto en Plaza Perú');
    rerender(<RideIsland alert={alertOf({ phase: 'arrived', stopsLeft: 0, metersLeft: 0, warned: true })} />);
    expect(container.textContent).toContain('Llegaste a Plaza Perú');
    expect(container.textContent).toContain('41C');
    expect(container.querySelector('[data-ride-detail]')!.textContent).toBe('Sube en Plaza Perú');
    rerender(<RideIsland alert={alertOf({ leg: 1, phase: 'arrived', stopsLeft: 0, metersLeft: 0, warned: true })} />);
    expect(container.querySelector('[data-ride-detail]')!.textContent).toBe('Fin del viaje');
  });

  it('sin ubicarte en el recorrido lo nombra', () => {
    const detail = (patch: Partial<RideAlert>) => {
      const { container, unmount } = render(<RideIsland alert={alertOf({ stopsLeft: null, metersLeft: null, ...patch })} />);
      const text = container.querySelector('[data-ride-detail]')!.textContent;
      unmount();
      return text;
    };
    expect(detail({ phase: 'locating' })).toBe('Buscando tu ubicación');
    expect(detail({ phase: 'waiting' })).toBe('Sube en Vidrios Lirquén');
    expect(detail({ phase: 'lost' })).toBe('Fuera del recorrido');
    expect(detail({ phase: 'imprecise' })).toBe('Ubicación imprecisa');
    expect(detail({ phase: 'no-location', locationError: 'denied' })).toBe('Sin acceso a tu ubicación');
    expect(detail({ phase: 'no-location', locationError: 'unsupported' })).toBe('Sin ubicación en este navegador');
    expect(detail({ phase: 'no-location' })).toBe('Ubicación apagada');
  });

  it('la × deja de avisar', () => {
    const stop = vi.spyOn(rideAlert, 'stopRideAlert').mockImplementation(() => undefined);
    render(<RideIsland alert={alertOf({})} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de avisar' }));
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('metros a 10 m y kilómetros con coma', () => {
    expect(rideMeters(184)).toBe('180\u00a0m');
    expect(rideMeters(999)).toBe('1,0\u00a0km');
    expect(rideMeters(1_234)).toBe('1,2\u00a0km');
  });
});
