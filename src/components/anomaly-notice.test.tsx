// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnomalyRows } from '@/components/anomaly-notice';
import type { Feria } from '@/data/ferias.generated';
import type { ResolvedAnomalies, Taco } from '@/lib/anomalies';
import { FERIA_SUNDAY, FERIAS_FIXTURE } from '@/realtime/gps-detours-feria.fixtures';

// Las ferias que ven las notas: las de ejemplo de ese domingo, sin bajar el chunk.
const ferias = vi.hoisted(() => ({ list: [] as Feria[] }));
vi.mock('@/hooks/use-ferias', () => ({ useFerias: () => ferias.list, loadFerias: async () => ferias.list }));

afterEach(() => {
  cleanup();
  ferias.list = [];
});

const SUNDAY = Date.parse(FERIA_SUNDAY);
const MIN = 60_000;

const taco = (id: string, stops: string[], since: number): Taco => ({
  id,
  stopIds: stops.map((s) => `gtfs-stop-${s}`),
  fromStopId: `gtfs-stop-${stops[0]}`,
  toStopId: `gtfs-stop-${stops[stops.length - 1]}`,
  meters: 420,
  kmh: 7.5,
  typicalKmh: 21,
  micros: 4,
  of: 5,
  since,
  lines: [{ routeId: 'gtfs-44AB', directionId: 1, code: '44B', color: '#1d4ed8' }],
  days: 4,
});

// La Reconquista de Lanco a Badalona, a ~230 m del punto de la Feria Libre Hualpén 3 (los domingos de 09:30 a 16:30), y Paicaví en el centro.
const reconquista = taco('39654>39653', ['39654', '39653'], SUNDAY - 40 * MIN);
const paicavi = taco('39615>39618', ['39615', '39616', '39617', '39618'], SUNDAY - 20 * MIN);
const anomalies = (tacos: Taco[]): ResolvedAnomalies => ({ at: SUNDAY - 2 * MIN, outage: false, tacos, lines: [] });

describe('tacos junto a una feria libre de hoy', () => {
  it('la ficha de avisos lo dice en el taco que está junto a la feria, y en ningún otro', () => {
    ferias.list = FERIAS_FIXTURE;
    render(<AnomalyRows anomalies={anomalies([reconquista, paicavi])} now={SUNDAY} open onSelectRoute={() => {}} />);
    const notes = [...document.querySelectorAll('[data-taco-feria]')];
    expect(notes).toHaveLength(1);
    expect(notes[0].getAttribute('data-taco-feria')).toBe('985');
    expect(notes[0].textContent).toBe('Hoy hay feria libre en Reconquista, Grecia y Suecia, 09:30–16:30.');
    expect(notes[0].closest('[data-taco]')?.getAttribute('data-taco')).toBe('39654>39653');
  });

  it('otro día, o sin ferias, no dice nada', () => {
    ferias.list = FERIAS_FIXTURE;
    const monday = SUNDAY + 1440 * MIN;
    render(<AnomalyRows anomalies={anomalies([{ ...reconquista, since: monday - 40 * MIN }])} now={monday} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco-feria]')).toBeNull();
    cleanup();
    ferias.list = [];
    render(<AnomalyRows anomalies={anomalies([reconquista])} now={SUNDAY} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco-feria]')).toBeNull();
  });
});
