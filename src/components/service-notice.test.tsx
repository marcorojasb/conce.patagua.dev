// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { GpsDetourDetails, gpsSummary, RouteDetourNotice, StopDetourNotice } from '@/components/service-notice';
import { resolveGpsDetours } from '@/lib/gps-detours';
import { resetBypassedStops } from '@/realtime/bypassed-stops';
import { bypassedStopsFixture } from '@/realtime/bypassed-stops.fixtures';
import { parseGpsDetours, resetGpsDetours } from '@/realtime/gps-detours';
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

describe('paraderos por donde las micros van por otra calle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetBypassedStops();
    resetGpsDetours();
  });

  const serve = () =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body =
          url === '/api/bypassed-stops'
            ? bypassedStopsFixture(Date.now())
            : { network: 'fixture', generatedAt: new Date().toISOString(), sections: [], detours: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
  const routesAt = (stopId: string) => routes.ROUTES.filter((r) => r.directions?.some((d) => d.stops.some((s) => s.id === stopId)));

  it('la ficha del paradero dice qué líneas no pasan por aquí, con cuántas micros y días', async () => {
    serve();
    const stopId = 'gtfs-stop-42315';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    const title = await screen.findByText('Estas líneas no pasan por aquí: sus micros van por otra calle.');
    const notice = title.closest('[data-stop-bypass]')!;
    expect(notice.getAttribute('data-stop-bypass')).toBe('2');
    expect([...notice.querySelectorAll('[aria-label^="Abrir la línea"]')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Abrir la línea 401',
      'Abrir la línea 411',
    ]);
    expect(notice.textContent).toContain(
      'El GPS vio 43 micros de estas líneas ir por otra calle en 2 días y ninguna pasar por aquí. La fuente en vivo puede anunciarlas igual. El aviso se quita solo cuando vuelvan a pasar.',
    );
    // Tres paraderos seguidos: hay un tramo del recorrido oficial que dibujar.
    expect(notice.querySelector('[data-detour-show]')).not.toBeNull();
  });

  it('un paradero suelto no ofrece «Ver en el mapa»: el mapa ya está en él', async () => {
    serve();
    const stopId = 'gtfs-stop-90003';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    const title = await screen.findByText('Esta línea no pasa por aquí: sus micros van por otra calle.');
    const notice = title.closest('[data-stop-bypass]')!;
    expect(notice.textContent).toContain('El GPS vio 11 micros ir por otra calle en 2 días y ninguna pasar por aquí. La fuente en vivo puede anunciarla igual.');
    expect(notice.querySelector('[data-detour-show]')).toBeNull();
  });

  it('la ficha de la línea dice por qué paraderos de su recorrido oficial no pasa cada sentido', async () => {
    serve();
    const route = routes.ROUTES.find((r) => r.code === '401')!;
    render(<RouteDetourNotice route={route} directionId={1} />);
    const notice = (await screen.findByText(/sus micros van por otra calle y no pasan por 3 paraderos de su recorrido oficial\./)).closest('[data-route-bypass]')!;
    expect(notice.getAttribute('data-route-bypass')).toBe('1');
    expect(notice.textContent).toMatch(/^401 a [^:]+: sus micros van por otra calle/);
    expect(notice.textContent).toContain('San Martín esq. Serrano');
    expect(notice.textContent).toContain('El GPS vio 37 micros ir por otra calle en 2 días y ninguna pasar por esos paraderos.');
  });

  it('una línea que ya tiene desvío del GPS en ese paradero no se repite como «va por otra calle»', async () => {
    const now = Date.now();
    const lientur = gpsDetoursFixture(now);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        // La lista de otra calle con la 14U en el paradero 37496 de Lientur, que también tiene desvío del GPS hoy.
        const body =
          url === '/api/bypassed-stops'
            ? { ...bypassedStopsFixture(now), lines: [{ route: '14ZU', directionId: 1, stops: [{ stop: '37496', days: 2, of: 2, micros: 5, passed: 0, last: '2026-12-09' }] }] }
            : lientur;
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
    const stopId = 'gtfs-stop-37496';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    await screen.findByText(/El GPS ve que estas líneas no pasan por aquí/);
    expect(document.querySelector('[data-stop-bypass]')).toBeNull();
  });
});
