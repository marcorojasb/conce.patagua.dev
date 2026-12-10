// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { GpsDetourDetails, gpsSummary } from '@/components/service-notice';
import { resolveGpsDetours } from '@/lib/gps-detours';
import { parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture } from '@/realtime/gps-detours.fixtures';

afterEach(cleanup);

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

// Un día sin avisos curados vigentes: salen todos los tramos de ejemplo.
const NOW = Date.parse('2026-05-12T11:00:00-04:00');
const sections = () => resolveGpsDetours(parseGpsDetours(gpsDetoursFixture(NOW))!, routes.ROUTES, NOW);
const codes = (list: ReturnType<typeof sections>) => new Set(list.flatMap((s) => s.lines.map((l) => l.code))).size;

describe('desvíos del GPS que se repiten otros días a la misma hora', () => {
  it('el resumen de la ficha de avisos los cuenta aparte', () => {
    const all = sections();
    const active = all.filter((s) => s.endedAt == null);
    const repeating = active.filter((s) => s.repeats.length > 0);
    const fresh = active.filter((s) => s.repeats.length === 0);
    expect(repeating).toHaveLength(1);
    expect(gpsSummary(all, NOW)).toEqual({
      lead: `${codes(active)} líneas dejan su recorrido en 4 lugares.`,
      detail: 'Uno se repite otros días a esta hora. Puede no haber aviso oficial.',
    });
    expect(gpsSummary(fresh, NOW).detail).toBe('Puede no haber aviso oficial.');
    expect(gpsSummary(repeating, NOW)).toEqual({ lead: '6 líneas dejan su recorrido.', detail: 'Se repite: ayer pasó lo mismo a esta hora.' });
    expect(gpsSummary([...repeating, { ...repeating[0], id: 'otro' }], NOW).detail).toBe('Los 2 se repiten: pasó lo mismo otros días a esta hora.');
    expect(gpsSummary([...repeating, { ...repeating[0], id: 'otro' }, ...fresh], NOW).detail).toBe(
      '2 se repiten otros días a esta hora. Puede no haber aviso oficial.',
    );
  });

  it('el detalle lo dice solo en el tramo que se repite', () => {
    render(<GpsDetourDetails sections={sections()} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    const notes = [...document.querySelectorAll('[data-gps-repeats]')];
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toBe(
      'Se repite: ayer, a la misma hora, las micros tampoco pasaban por ahí. Puede que a esta hora siempre vayan por otro lado.',
    );
    expect(notes[0].closest('[data-gps-detour]')?.textContent).toContain('Dejan el recorrido después de Serrano esq. Chacabuco');
  });
});
