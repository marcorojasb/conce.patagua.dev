// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { chipLabel, GPS_ID, GPS_TITLE, GpsDetourDetails, gpsSummary, RouteDetourNotice, StopDetourNotice, useStopDetouredDirections } from '@/components/service-notice';
import { anomalyNoticeIds, noPassTitle, OUTAGE_ID, OUTAGE_TITLE, resolveAnomalies, tacosTitle } from '@/lib/anomalies';
import { parseAnomalies } from '@/realtime/anomalies';
import { anomaliesFixture } from '@/realtime/anomalies.fixtures';
import { resolveGpsDetours } from '@/lib/gps-detours';
import { resetBypassedStops } from '@/realtime/bypassed-stops';
import { bypassedStopsFixture } from '@/realtime/bypassed-stops.fixtures';
import { parseGpsDetours, resetGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture, gpsPartialDetoursFixture, withHabit } from '@/realtime/gps-detours.fixtures';
import { FERIA_SUNDAY, FERIAS_FIXTURE, gpsFeriaDetoursFixture } from '@/realtime/gps-detours-feria.fixtures';
import type { Feria } from '@/data/ferias.generated';

// Las ferias que ven las fichas: ninguna, salvo en las pruebas de ferias (así no cambian con el día en que corren).
const ferias = vi.hoisted(() => ({ list: [] as Feria[] }));
vi.mock('@/hooks/use-ferias', () => ({ useFerias: () => ferias.list, loadFerias: async () => ferias.list }));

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
      'Se repite: ayer, a la misma hora, las micros tampoco pasaban por ahí.',
    );
    expect(notes[0].closest('[data-gps-detour]')?.textContent).toContain('Dejan el recorrido después de Serrano esq. Chacabuco');
  });
});

describe('desvíos del GPS que a esta hora son lo de siempre', () => {
  const habitual = (hours: [number, number] | null = [7, 9]) =>
    resolveGpsDetours(parseGpsDetours(withHabit(gpsDetoursFixture(NOW), hours))!, routes.ROUTES, NOW);

  it('el resumen de la ficha de avisos dice desde qué hora hasta qué hora', () => {
    const all = habitual();
    const active = all.filter((s) => s.endedAt == null);
    const usual = active.filter((s) => s.habit?.hours);
    const fresh = active.filter((s) => !s.habit);
    expect(usual).toHaveLength(1);
    expect(gpsSummary(all, NOW).detail).toBe('Uno es lo de siempre a esta hora. Puede no haber aviso oficial.');
    expect(gpsSummary(usual, NOW)).toEqual({ lead: '6 líneas dejan su recorrido.', detail: 'Lo de siempre: los días hábiles de 07:00 a 09:00.' });
    expect(gpsSummary([...usual, { ...usual[0], id: 'otro' }], NOW).detail).toBe('Los 2 son lo de siempre a esta hora.');
    // Si uno solo se repite (lo normal por hora no lo sabe todavía), se dice eso.
    const repeating = { ...usual[0], id: 'otro', habit: null };
    expect(gpsSummary([...usual, repeating], NOW).detail).toBe('Los 2 se repiten: pasó lo mismo otros días a esta hora.');
    expect(gpsSummary([...usual, repeating, ...fresh], NOW).detail).toBe('2 se repiten otros días a esta hora. Puede no haber aviso oficial.');
    // Novedad a esta hora, aunque se repita: no se cuenta como de siempre.
    const novel = habitual(null).filter((s) => s.endedAt == null);
    expect(gpsSummary(novel, NOW).detail).toBe('Puede no haber aviso oficial.');
  });

  it('el detalle lo dice en ese tramo en vez de «se repite»; si a esta hora es novedad, dice que se repite', () => {
    render(<GpsDetourDetails sections={habitual()} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    const notes = [...document.querySelectorAll('[data-gps-habit]')];
    expect(notes).toHaveLength(1);
    expect(notes[0].getAttribute('data-gps-habit')).toBe('7-9');
    expect(notes[0].textContent).toBe('Lo de siempre: los días hábiles de 07:00 a 09:00, las micros no pasan por ahí.');
    expect(document.querySelectorAll('[data-gps-repeats]')).toHaveLength(0);
    cleanup();
    render(<GpsDetourDetails sections={habitual(null)} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    expect(document.querySelectorAll('[data-gps-habit]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-gps-repeats]')).toHaveLength(1);
  });
});

describe('desvíos del GPS junto a una feria libre de hoy', () => {
  // El domingo 13-12-2026 a las 11:00: cuatro de los cinco tramos están junto a la feria de ese día.
  const SUNDAY = Date.parse(FERIA_SUNDAY);
  const feriaSections = () => resolveGpsDetours(parseGpsDetours(gpsFeriaDetoursFixture())!, routes.ROUTES, SUNDAY, [], FERIAS_FIXTURE);

  afterEach(() => {
    ferias.list = [];
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetGpsDetours();
  });

  it('el resumen de la ficha de avisos dice que son por ferias de hoy', () => {
    const all = feriaSections();
    const withFeria = all.filter((s) => s.feria);
    const penco = all.find((s) => !s.feria)!;
    expect(gpsSummary(all, SUNDAY)).toEqual({
      lead: `Micros de ${codes(all)} líneas dejan su recorrido en 5 lugares.`,
      detail: '4 son por ferias libres de hoy. Puede no haber aviso oficial.',
    });
    expect(gpsSummary([withFeria[0]], SUNDAY).detail).toBe('Hoy hay feria libre en Reconquista, Grecia y Suecia, 09:30–16:30.');
    const costa = withFeria.filter((s) => s.feria!.id === 961);
    expect(gpsSummary(costa, SUNDAY).detail).toBe('Los 2 son por la feria libre de hoy en Av. Central, de Las Torres a Lautaro, 07:00–16:00.');
    expect(gpsSummary(withFeria, SUNDAY).detail).toBe('Los 4 son por ferias libres de hoy.');
    // Con otro que se repite: los dos motivos, cada uno con su cuenta.
    const repeating = { ...penco, id: 'otro', repeats: [SUNDAY - 7 * 1440 * 60_000] };
    expect(gpsSummary([...withFeria, repeating], SUNDAY).detail).toBe('4 son por ferias libres de hoy y uno se repite otros días a esta hora.');
    expect(gpsSummary([withFeria[0], repeating, penco], SUNDAY).detail).toBe(
      'Uno es por una feria libre de hoy y uno se repite otros días a esta hora. Puede no haber aviso oficial.',
    );
  });

  it('el detalle de cada tramo dice la feria, y lo de otros días si lo hay', () => {
    const all = feriaSections();
    const [penco, hualpen] = all;
    render(
      <GpsDetourDetails
        sections={[penco, { ...hualpen, habit: { dayType: 2, hours: [7, 17], weekday: 6 } }, ...all.slice(2)]}
        now={SUNDAY}
        onSelectRoute={() => {}}
        onSelectStop={() => {}}
      />,
    );
    const notes = [...document.querySelectorAll('[data-gps-feria]')];
    expect(notes.map((n) => n.getAttribute('data-gps-feria'))).toEqual(['985', '948', '961', '961']);
    expect(notes[0].textContent).toBe('Hoy hay feria libre en Reconquista, Grecia y Suecia, 09:30–16:30.');
    expect(notes[1].textContent).toBe('Hoy hay feria libre en Los Andes y Escocia, 09:00–16:00.');
    // La de Hualpén además es lo de siempre los domingos.
    expect(notes[0].closest('[data-gps-detour]')?.querySelector('[data-gps-habit]')?.textContent).toBe(
      'Lo de siempre: los domingos de 07:00 a 17:00, pasan menos micros por ahí.',
    );
    // La 30N en Penco no tiene feria.
    expect(document.querySelector('[data-gps-detour]')?.querySelector('[data-gps-feria]')).toBeNull();
  });

  it('las fichas del paradero y de la línea dicen la feria y no que puede no haber aviso oficial', async () => {
    ferias.list = FERIAS_FIXTURE;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SUNDAY);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body = url === '/api/detours' ? gpsFeriaDetoursFixture() : { network: 'fixture', generatedAt: null, days: [], lines: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
    const stopId = 'gtfs-stop-91066';
    render(<StopDetourNotice stopId={stopId} routes={routes.ROUTES.filter((r) => r.directions?.some((d) => d.stops.some((x) => x.id === stopId)))} onSelectRoute={() => {}} />);
    const note = await screen.findByText('Hoy hay feria libre en Av. Central, de Las Torres a Lautaro, 07:00–16:00.');
    const block = note.closest('[data-gps-detour]')!;
    expect(block.textContent).toContain('El GPS ve que estas líneas no pasan por aquí desde las 08:35.');
    expect(block.textContent).not.toContain('Puede no haber aviso oficial');
    cleanup();
    const route = routes.ROUTES.find((r) => r.code === '30NC')!;
    render(<RouteDetourNotice route={route} />);
    const penco = (await screen.findByText(/el GPS ve que/)).closest('[data-gps-detour]')!;
    expect(penco.textContent).toContain('Puede no haber aviso oficial.');
    expect(penco.querySelector('[data-gps-feria]')).toBeNull();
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
    const title = await screen.findByText('Estas líneas no pasan por aquí: van por otra calle.');
    const notice = title.closest('[data-stop-bypass]')!;
    expect(notice.getAttribute('data-stop-bypass')).toBe('2');
    expect([...notice.querySelectorAll('[aria-label^="Abrir la línea"]')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Abrir la línea 401',
      'Abrir la línea 411',
    ]);
    expect(notice.textContent).toContain('El GPS vio 43 micros de estas líneas ir por otra calle en 2 días y ninguna pasar por aquí.');
    // Que la fuente la anuncia igual lo dice la fila de la llegada; que se quita sola, Fuentes de datos.
    expect(notice.textContent).not.toMatch(/fuente en vivo|se quita/);
    // Tres paraderos seguidos: hay un tramo del recorrido oficial que dibujar.
    expect(notice.querySelector('[data-detour-show]')).not.toBeNull();
  });

  it('un paradero suelto no ofrece «Ver en el mapa»: el mapa ya está en él', async () => {
    serve();
    const stopId = 'gtfs-stop-90003';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    const title = await screen.findByText('Esta línea no pasa por aquí: va por otra calle.');
    const notice = title.closest('[data-stop-bypass]')!;
    expect(notice.textContent).toContain('El GPS vio 11 micros ir por otra calle en 2 días y ninguna pasar por aquí.');
    expect(notice.querySelector('[data-detour-show]')).toBeNull();
  });

  it('la ficha de la línea dice por qué paraderos de su recorrido oficial no pasa cada sentido', async () => {
    serve();
    const route = routes.ROUTES.find((r) => r.code === '401')!;
    render(<RouteDetourNotice route={route} directionId={1} />);
    const notice = (await screen.findByText(/: va por otra calle y no pasa por 3 paraderos\./)).closest('[data-route-bypass]')!;
    expect(notice.getAttribute('data-route-bypass')).toBe('1');
    expect(notice.textContent).toMatch(/^401 a [^:]+: va por otra calle y no pasa por 3 paraderos\. Portal, /);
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

describe('desvíos del GPS de una parte de las micros', () => {
  // Los dos reales del 11-12-2026: en Juan Antonio Ríos pasan unas 2 de cada 10; en La Reconquista volvieron a pasar.
  const partial = () => resolveGpsDetours(parseGpsDetours(gpsPartialDetoursFixture(NOW))!, routes.ROUTES, NOW);
  const CHANGE = 'dejan el recorrido después de Alto Horno esq. Gran Bretaña Oriente y lo retoman en España esq. Malaquías Concha';

  afterEach(() => {
    vi.unstubAllGlobals();
    resetGpsDetours();
  });
  const serve = (now: number) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body =
          url === '/api/detours' ? gpsPartialDetoursFixture(now) : { network: 'fixture', generatedAt: null, days: [], lines: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
  const routesAt = (stopId: string) => routes.ROUTES.filter((r) => r.directions?.some((d) => d.stops.some((s) => s.id === stopId)));

  it('el resumen dice que dejan su recorrido micros de esas líneas, no las líneas; el que terminó, desde cuándo volvieron', () => {
    const [rios, reconquista] = partial();
    expect(gpsSummary([rios], NOW)).toEqual({ lead: 'Micros de 7 líneas dejan su recorrido.', detail: 'Puede no haber aviso oficial.' });
    // Con uno en que no pasa ninguna, también: lo de «micros de» vale para los dos.
    const none = { ...rios, id: 'otro', recent: { passed: 0, skipped: 20 } };
    expect(gpsSummary([rios, none], NOW).lead).toBe('Micros de 7 líneas dejan su recorrido en 2 lugares.');
    expect(gpsSummary([none], NOW).lead).toBe('7 líneas dejan su recorrido.');
    // Volvieron a pasar a las 10:31, aunque se supo a las 10:55.
    expect(gpsSummary([reconquista], NOW)).toEqual({ lead: 'Terminó el desvío.', detail: 'Las micros volvieron a pasar a las 10:31.' });
  });

  it('la ficha de avisos dice que pasan menos micros y cuántas de cada 10 se van', () => {
    render(<GpsDetourDetails sections={partial()} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    const [rios, reconquista] = [...document.querySelectorAll('[data-gps-detour]')];
    expect(rios.getAttribute('data-gps-passing')).toBe('2');
    expect(rios.querySelector('h3')?.textContent).toBe('Pasan menos micros por estos 6 paraderosdesde las 08:35');
    expect(rios.textContent).toContain(`8 de cada 10 ${CHANGE}; las demás siguen pasando.`);
    expect(rios.textContent).not.toMatch(/No pasan/);
    expect(reconquista.getAttribute('data-gps-detour')).toBe('ended');
    expect(reconquista.hasAttribute('data-gps-passing')).toBe(false);
    expect(reconquista.querySelector('h3')?.textContent).toBe('Volvieron a pasar por este paraderoa las 10:31');
  });

  it('si no pasa ninguna o no se sabe, sigue diciendo que no pasan', () => {
    const [rios] = partial();
    for (const recent of [{ passed: 0, skipped: 20 }, null]) {
      render(<GpsDetourDetails sections={[{ ...rios, recent }]} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
      const section = document.querySelector('[data-gps-detour]')!;
      expect(section.hasAttribute('data-gps-passing')).toBe(false);
      expect(section.querySelector('h3')?.textContent).toBe('No pasan por estos 6 paraderosdesde las 08:35');
      expect(section.textContent).toContain(`${CHANGE[0].toUpperCase()}${CHANGE.slice(1)}.`);
      cleanup();
    }
  });

  it('lo de siempre y lo que se repite dicen que pasan menos micros, no que no pasan', () => {
    const [rios] = partial();
    render(
      <GpsDetourDetails
        sections={[{ ...rios, habit: { dayType: 0, hours: [17, 20] } }, { ...rios, id: 'otro', repeats: [NOW - 1440 * 60_000] }]}
        now={NOW}
        onSelectRoute={() => {}}
        onSelectStop={() => {}}
      />,
    );
    expect(document.querySelector('[data-gps-habit]')?.textContent).toBe('Lo de siempre: los días hábiles de 17:00 a 20:00, pasan menos micros por ahí.');
    expect(document.querySelector('[data-gps-repeats]')?.textContent).toBe('Se repite: ayer, a la misma hora, también pasaban menos micros por ahí.');
  });

  it('la ficha del paradero dice cuántas de cada 10 se van, con las líneas que se lo saltan', async () => {
    serve(Date.now());
    const stopId = 'gtfs-stop-49349';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    const title = await screen.findByText(/El GPS ve que pasan menos micros por aquí desde/);
    const notice = title.closest('[data-gps-detour]')!;
    expect(notice.getAttribute('data-gps-passing')).toBe('2');
    expect(notice.textContent).toContain(`8 de cada 10 ${CHANGE}; las demás siguen pasando.`);
    cleanup();
    resetGpsDetours();
    // En Gran Bretaña 1200 se lo saltan 4 de las 7 líneas: lo de esas 4 (12 de 89 pasaron).
    const edge = 'gtfs-stop-42365';
    render(<StopDetourNotice stopId={edge} routes={routesAt(edge)} onSelectRoute={() => {}} />);
    const edgeTitle = await screen.findByText(/El GPS ve que pasan menos micros por aquí desde/);
    expect(edgeTitle.closest('[data-gps-detour]')!.getAttribute('data-gps-passing')).toBe('1');
    expect(edgeTitle.closest('[data-gps-detour]')!.textContent).toContain(`9 de cada 10 ${CHANGE}; las demás siguen pasando.`);
  });

  it('la lista del paradero sabe que pasan menos: las líneas de ese desvío no van como que no pasan', async () => {
    const now = Date.now();
    serve(now);
    const stopId = 'gtfs-stop-49349';
    const { result } = renderHook(() => useStopDetouredDirections(stopId, routesAt(stopId), now));
    await vi.waitFor(() => expect(result.current.size).toBe(7));
    expect(new Set(result.current.values())).toEqual(new Set(['fewer']));
  });

  it('la ficha del paradero de un desvío que terminó dice desde cuándo volvieron a pasar', async () => {
    const now = Date.now();
    serve(now);
    const stopId = 'gtfs-stop-37840';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    const title = await screen.findByText(/Volvieron a pasar por aquí/);
    const back = new Date(now - 29 * 60_000).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' });
    expect(title.textContent).toMatch(new RegExp(`a las ${back}\\.$`));
  });

  it('la ficha de la línea dice cuántas de cada 10 micros de ese sentido se van', async () => {
    serve(Date.now());
    const route = routes.ROUTES.find((r) => r.code === '62ON')!;
    render(<RouteDetourNotice route={route} />);
    const notice = (await screen.findByText(/el GPS ve que 9 de cada 10 micros dejan el recorrido/)).closest('[data-gps-detour]')!;
    expect(notice.getAttribute('data-gps-passing')).toBe('1');
    expect(notice.textContent).toMatch(new RegExp(`^62N a [^:]+: el GPS ve que 9 de cada 10 micros ${CHANGE} desde las \\d\\d:\\d\\d\\.Se saltan Gran Bretaña 1200 Poniente, `));
    expect(notice.textContent).toContain('; las demás siguen pasando. Lo muestran 7 micros; otras 6 líneas hacen lo mismo. Puede no haber aviso oficial.');
  });

  it('la ficha de la línea de un desvío que terminó dice desde cuándo volvió, con los nombres arreglados', async () => {
    const now = Date.now();
    serve(now);
    const route = routes.ROUTES.find((r) => r.code === '41QV')!;
    render(<RouteDetourNotice route={route} />);
    const notice = (await screen.findByText(/volvió a su recorrido/)).closest('[data-gps-detour]')!;
    const back = new Date(now - 29 * 60_000).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' });
    expect(notice.textContent).toContain(`volvió a su recorrido a las ${back}.`);
    expect(notice.textContent).toContain('Corral 958 esq. 976');
  });
});

describe('lo que dice el chip de avisos del mapa', () => {
  const anomalies = () => resolveAnomalies(parseAnomalies(anomaliesFixture(NOW))!, routes.ROUTES);
  const ids = (prefix: string) => anomalyNoticeIds(anomalies()).filter((id) => id.startsWith(prefix));

  it('con solo tacos dice cuántos, no «desvíos»', () => {
    const tacos = ids('taco:');
    expect(tacos.length).toBeGreaterThan(0);
    expect(chipLabel(tacos, [], anomalies())).toBe(tacosTitle(anomalies().tacos.length));
  });

  it('con solo líneas que no pasan dice cuántas', () => {
    const lines = ids('no-pasa:');
    expect(lines.length).toBeGreaterThan(0);
    expect(chipLabel(lines, [], anomalies())).toBe(noPassTitle(anomalies().lines.filter((l) => l.kind === 'no-pasa')));
  });

  it('sin GPS en la mayoría, eso; con tacos y desvíos, cuántos avisos', () => {
    expect(chipLabel([OUTAGE_ID], [], anomalies())).toBe(OUTAGE_TITLE);
    expect(chipLabel([GPS_ID, ...ids('taco:')], [], anomalies())).toBe('2 avisos');
    expect(chipLabel([GPS_ID], [], anomalies())).toBe(GPS_TITLE);
    expect(chipLabel([], [], anomalies())).toBeNull();
  });
});
