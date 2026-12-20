// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guideFigures, guideMeters, guideTitle, TripGuideIsland } from './trip-guide-island';
import * as tripGuide from '@/lib/trip-guide';
import { guideStages, type GuideLeg, type TripGuide } from '@/lib/trip-guide';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import { INITIAL_LIVE_STATE } from '@/realtime/live-arrivals';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const stop = (name: string) => ({ id: name, name, lat: -36.8, lng: -73.05 });

const LEG = (code: string, board: string, alight: string, patch: Partial<GuideLeg> = {}): GuideLeg => ({
  lines: [],
  code,
  color: '#0d7215',
  mode: 'micro',
  destination: 'Higueras',
  routeIds: [`r-${code}`],
  others: [],
  board: stop(board),
  alight: stop(alight),
  stops: 11,
  km: 6.5,
  departure: null,
  headwayMin: 9.6,
  ...patch,
});

const TRIP = {
  key: 'viaje',
  a: { lat: -36.8, lng: -73.05 },
  b: { lat: -36.81, lng: -73.04 },
  legs: [LEG('30Q', 'Vidrios Lirquén', 'Plaza Perú'), LEG('41C', 'Plaza Perú', 'Collao')],
  walks: [320, 0, 150],
  minutes: null,
};
// Camina a Vidrios Lirquén, espera, 30Q, espera, 41C, camina a B.
const STAGES = guideStages(TRIP);

function guideAt(stage: number, patch: Partial<TripGuide> = {}): TripGuide {
  return {
    trip: TRIP,
    stages: STAGES,
    stage,
    since: 0,
    phase: 'going',
    metersLeft: null,
    stopsLeft: null,
    warned: false,
    manual: false,
    locationError: null,
    ...patch,
  };
}

const NO_LIVE: LiveArrivalsSnapshot = { stopId: null, stopCode: null, state: INITIAL_LIVE_STATE, loading: false };

describe('lo que dice «Ir» en cada etapa', () => {
  it('a pie, esperando, arriba, cerca, al llegar y en B', () => {
    expect(STAGES.map((stage) => `${stage.kind}${stage.leg}`)).toEqual(['walk0', 'wait0', 'ride0', 'wait1', 'ride1', 'walk2']);
    expect(guideTitle(guideAt(0, { metersLeft: 184 }))).toBe('Camina a Vidrios Lirquén');
    expect(guideFigures(guideAt(0, { metersLeft: 184 }))).toBe('180 m · 3 min');
    // Sin ubicación, lo que dice el pase.
    expect(guideFigures(guideAt(0, { phase: 'locating' }))).toBe('320 m · 5 min');
    expect(guideTitle(guideAt(1))).toBe('Espera en Vidrios Lirquén');
    expect(guideFigures(guideAt(1))).toBeNull();
    expect(guideTitle(guideAt(2, { stopsLeft: 4, metersLeft: 1_234 }))).toBe('Bajas en Plaza Perú');
    expect(guideFigures(guideAt(2, { stopsLeft: 4, metersLeft: 1_234 }))).toBe('faltan 4 paradas · 1,2 km');
    expect(guideFigures(guideAt(2, { phase: 'off-route' }))).toBe('11 paradas · 6,5 km');
    expect(guideTitle(guideAt(2, { phase: 'near', stopsLeft: 1, metersLeft: 180 }))).toBe('Bájate en la próxima');
    expect(guideFigures(guideAt(2, { phase: 'near', stopsLeft: 1, metersLeft: 180 }))).toBe('Plaza Perú · 180 m');
    // Dos paradas a menos de 300 m: no es «la próxima».
    expect(guideTitle(guideAt(2, { phase: 'near', stopsLeft: 2, metersLeft: 250 }))).toBe('Bajas en 2 paradas');
    // Al llegar, lo que sigue: subir ahí mismo a la otra micro.
    expect(guideTitle(guideAt(2, { phase: 'arrived' }))).toBe('Llegaste a Plaza Perú');
    expect(guideFigures(guideAt(2, { phase: 'arrived' }))).toBe('Sube en Plaza Perú');
    expect(guideFigures(guideAt(4, { phase: 'arrived' }))).toBe('Camina a B');
    expect(guideTitle(guideAt(5, { metersLeft: 90 }))).toBe('Camina a B');
    expect(guideTitle(guideAt(5, { phase: 'done' }))).toBe('Llegaste a B');
    expect(guideFigures(guideAt(5, { phase: 'done' }))).toBeNull();
  });

  it('en el Biotrén, la estación', () => {
    const trip = { ...TRIP, legs: [LEG('L1', 'Concepción', 'Lomas Coloradas', { mode: 'biotren' })], walks: [200, 0] };
    const guide = { ...guideAt(0), trip, stages: guideStages(trip) };
    expect(guideTitle(guide)).toBe('Camina a la estación Concepción');
    expect(guideTitle({ ...guide, stage: 2, phase: 'near', stopsLeft: 1 })).toBe('Bájate en la próxima');
  });

  it('metros a 10 m y kilómetros con coma', () => {
    expect(guideMeters(184)).toBe('180 m');
    expect(guideMeters(999)).toBe('1,0 km');
    expect(guideMeters(1_234)).toBe('1,2 km');
  });
});

describe('TripGuideIsland', () => {
  it('a pie: la instrucción, lo que falta y cada cuánto pasa la micro sin datos en vivo', () => {
    const { container } = render(<TripGuideIsland guide={guideAt(0, { metersLeft: 184 })} live={NO_LIVE} />);
    const island = container.querySelector('[data-guide-island]')!;
    expect(island.getAttribute('data-guide-island')).toBe('going');
    expect(island.getAttribute('data-guide-stage')).toBe('walk');
    expect(container.querySelector('[data-guide-title]')!.textContent).toBe('Camina a Vidrios Lirquén');
    expect(container.querySelector('[data-guide-figures]')!.textContent).toBe('180 m · 3 min');
    expect(container.querySelector('[data-guide-live]')!.getAttribute('data-guide-live')).toBe('plan');
    expect(container.querySelector('[data-guide-live]')!.textContent).toContain('cada ~10 min');
    expect(screen.getByRole('status').textContent).toBe('Camina a Vidrios Lirquén: 3 min');
    expect(screen.getByRole('alert').textContent).toBe('');
    expect(container.querySelectorAll('[data-strip-piece]')).toHaveLength(STAGES.length);
  });

  it('con la bajada cerca se invierte y avisa una vez', () => {
    const { container } = render(<TripGuideIsland guide={guideAt(2, { phase: 'near', stopsLeft: 1, metersLeft: 180, warned: true })} live={NO_LIVE} />);
    expect(container.querySelector('[data-guide-island]')!.className).toContain('bg-foreground');
    expect(screen.getByRole('alert').textContent).toBe('Bajas pronto en Plaza Perú');
    expect(container.querySelector('[data-guide-live]')).toBeNull();
  });

  it('dice cuando la ubicación no sirve para contar', () => {
    const location = (patch: Partial<TripGuide>) => {
      const { container, unmount } = render(<TripGuideIsland guide={guideAt(2, patch)} live={NO_LIVE} />);
      const text = container.querySelector('[data-guide-location]')?.textContent ?? null;
      unmount();
      return text;
    };
    expect(location({ phase: 'locating' })).toBe('Buscando tu ubicación');
    expect(location({ phase: 'lost' })).toBe('Fuera del recorrido');
    expect(location({ phase: 'imprecise' })).toBe('Ubicación imprecisa');
    expect(location({ phase: 'no-location', locationError: 'denied' })).toBe('Sin acceso a tu ubicación');
    expect(location({ phase: 'no-location', locationError: 'unsupported' })).toBe('Sin ubicación en este navegador');
    expect(location({ phase: 'no-location' })).toBe('Ubicación apagada');
    expect(location({ stopsLeft: 3, metersLeft: 900 })).toBeNull();
  });

  it('× termina y ‹ › cambian de etapa', () => {
    const stopGuide = vi.spyOn(tripGuide, 'stopTripGuide').mockImplementation(() => undefined);
    const step = vi.spyOn(tripGuide, 'stepTripGuide').mockImplementation(() => undefined);
    render(<TripGuideIsland guide={guideAt(0)} live={NO_LIVE} />);
    expect((screen.getByRole('button', { name: 'Etapa anterior' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Etapa siguiente' }));
    expect(step).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: 'Terminar' }));
    expect(stopGuide).toHaveBeenCalledTimes(1);
  });
});
