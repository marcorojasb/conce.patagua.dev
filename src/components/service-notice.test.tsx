// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import {
  chipLabel,
  cortesLead,
  GPS_ID,
  GPS_TITLE,
  GpsDetourDetails,
  gpsSummary,
  GpsSummaryCauses,
  OFFICIAL_ID,
  RouteDetourNotice,
  StopDetourNotice,
  useStopDetouredDirections,
} from '@/components/service-notice';
import { anomalyNoticeIds, noPassTitle, OUTAGE_ID, OUTAGE_TITLE, resolveAnomalies, tacosTitle } from '@/lib/anomalies';
import { parseAnomalies } from '@/realtime/anomalies';
import { anomaliesFixture } from '@/realtime/anomalies.fixtures';
import { resolveGpsDetours } from '@/lib/gps-detours';
import { resetBypassedStops } from '@/realtime/bypassed-stops';
import { bypassedStopsFixture } from '@/realtime/bypassed-stops.fixtures';
import { parseGpsDetours, resetGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture, gpsPartialDetoursFixture, withHabit } from '@/realtime/gps-detours.fixtures';
import { FERIA_SUNDAY, FERIAS_FIXTURE, gpsFeriaDetoursFixture } from '@/realtime/gps-detours-feria.fixtures';
import { parseOfficialNotices, resetOfficialNotices } from '@/realtime/official-notices';
import { gpsPodaDetoursFixture, officialNoticesFixture, PODA_NOTICE, PODA_SATURDAY } from '@/realtime/official-notices.fixtures';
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
/** Las etiquetas del resumen de la ficha de avisos, como «feria:4 nuevo:1». */
const causesOf = (summary: ReturnType<typeof gpsSummary>) => summary.causes.map((c) => `${c.kind}:${c.count}`).join(' ');


/** Las cifras de la evidencia, «43 micros por otra calle», en el orden en que se ven. */
const figures = (notice: Element) =>
  [...notice.querySelectorAll('[data-bypass-evidence] [data-figure]')].map((f) => `${f.querySelector('dd')?.textContent} ${f.querySelector('dt')?.textContent}`);

describe('desvíos del GPS que se repiten otros días a la misma hora', () => {
  it('el resumen de la ficha de avisos los cuenta aparte', () => {
    const all = sections();
    const active = all.filter((s) => s.endedAt == null);
    const repeating = active.filter((s) => s.repeats.length > 0);
    const fresh = active.filter((s) => s.repeats.length === 0);
    expect(repeating).toHaveLength(1);
    expect(gpsSummary(all, NOW)).toMatchObject({ lead: `${codes(active)} líneas dejan su recorrido en 4 lugares.`, detail: null });
    expect(causesOf(gpsSummary(all, NOW))).toBe('repite:1 nuevo:3');
    // Todos nuevos: cuántos; que puede no haber aviso oficial lo dice cada tramo.
    expect(gpsSummary(fresh, NOW)).toMatchObject({ detail: null, causes: [{ kind: 'nuevo', count: 3 }] });
    // Uno solo: la etiqueta de ese tramo.
    expect(gpsSummary([fresh[0]], NOW)).toMatchObject({ detail: null, causes: [{ kind: 'nuevo', count: 1, section: fresh[0] }] });
    expect(gpsSummary(repeating, NOW)).toEqual({ lead: '6 líneas dejan su recorrido.', detail: null, causes: [{ kind: 'repite', count: 1, section: repeating[0] }] });
    expect(causesOf(gpsSummary([...repeating, { ...repeating[0], id: 'otro' }], NOW))).toBe('repite:2');
    const mixed = gpsSummary([...repeating, { ...repeating[0], id: 'otro' }, ...fresh], NOW);
    expect(causesOf(mixed)).toBe('repite:2 nuevo:3');
    render(<GpsSummaryCauses causes={mixed.causes} now={NOW} />);
    expect([...document.querySelectorAll('[data-gps-cause]')].map((c) => c.textContent)).toEqual(['2 se repiten', '3 nuevos']);
  });

  it('el detalle lo dice solo en el tramo que se repite', () => {
    render(<GpsDetourDetails sections={sections()} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    const notes = [...document.querySelectorAll('[data-gps-repeats]')];
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toBe('Se repite · ayer');
    // El tramo, dibujado como en el mapa: donde lo dejan, cuántos paraderos (la lista va debajo) y donde lo retoman.
    const strip = notes[0].closest('[data-gps-detour]')?.querySelector('[data-detour-strip]');
    expect(strip?.textContent).toContain('Dejan el recorrido después de Serrano esq. Chacabuco');
    expect([...(strip?.querySelectorAll('[data-strip-row]') ?? [])].map((r) => r.getAttribute('data-strip-row'))).toEqual(['end', 'skipped', 'end']);
    // Que puede no haber aviso oficial va una vez arriba; cada tramo nuevo lleva su etiqueta corta, y el que se repite, no.
    expect(document.querySelector('[data-service-notice-details] > p')?.textContent).toBe('Un desvío nuevo puede no tener aviso oficial.');
    const fresh = [...document.querySelectorAll('[data-gps-detour="active"]')].filter((s) => s.querySelector('[data-gps-new]'));
    expect(fresh).toHaveLength(3);
    expect(fresh[0].querySelector('[data-gps-new]')?.textContent).toBe('Nuevo');
    expect(notes[0].closest('[data-gps-detour]')?.querySelector('[data-gps-new]')).toBeNull();
  });

  it('con un solo tramo, el detalle lleva su etiqueta: el resumen abierto no la muestra', () => {
    const active = sections().filter((s) => s.endedAt == null);
    const only = (section: (typeof active)[number]) => {
      cleanup();
      render(<GpsDetourDetails sections={[section]} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
      return document.querySelector('[data-gps-detour="active"]')!;
    };
    expect(only(active.find((s) => s.repeats.length > 0)!).querySelector('[data-gps-repeats]')?.textContent).toBe('Se repite · ayer');
    // Uno nuevo dice ahí mismo que puede no haber aviso oficial, no en una línea aparte.
    expect(only(active.find((s) => s.repeats.length === 0)!).querySelector('[data-gps-new]')?.textContent).toMatch(/aviso oficial/);
    expect(document.querySelector('[data-service-notice-details] > p')).toBeNull();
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
    expect(causesOf(gpsSummary(all, NOW))).toBe('habitual:1 nuevo:3');
    expect(gpsSummary(usual, NOW)).toEqual({ lead: '6 líneas dejan su recorrido.', detail: null, causes: [{ kind: 'habitual', count: 1, section: usual[0] }] });
    expect(causesOf(gpsSummary([...usual, { ...usual[0], id: 'otro' }], NOW))).toBe('habitual:2');
    // Uno que solo se repite (lo normal por hora no lo sabe todavía) va aparte.
    const repeating = { ...usual[0], id: 'otro', habit: null };
    expect(causesOf(gpsSummary([...usual, repeating], NOW))).toBe('habitual:1 repite:1');
    expect(causesOf(gpsSummary([...usual, repeating, ...fresh], NOW))).toBe('habitual:1 repite:1 nuevo:3');
    // Novedad a esta hora, aunque se repita: no se cuenta como de siempre.
    const novel = habitual(null).filter((s) => s.endedAt == null);
    expect(gpsSummary(novel, NOW)).toMatchObject({ detail: null, causes: [{ kind: 'nuevo', count: 4 }] });
  });

  it('el detalle lo dice en ese tramo en vez de «se repite»; si a esta hora es novedad, dice que se repite', () => {
    render(<GpsDetourDetails sections={habitual()} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    const notes = [...document.querySelectorAll('[data-gps-habit]')];
    expect(notes).toHaveLength(1);
    expect(notes[0].getAttribute('data-gps-habit')).toBe('7-9');
    expect(notes[0].textContent).toBe('Lo de siempre · días hábiles · 07:00–09:00');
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
    const summary = gpsSummary(all, SUNDAY);
    expect(summary).toMatchObject({ lead: `Micros de ${codes(all)} líneas dejan su recorrido en 5 lugares.`, detail: null });
    expect(causesOf(summary)).toBe('feria:4 nuevo:1');
    render(<GpsSummaryCauses causes={summary.causes} now={SUNDAY} />);
    expect([...document.querySelectorAll('[data-gps-cause]')].map((c) => c.textContent)).toEqual(['4 por ferias libres', '1 nuevo']);
    cleanup();
    // Uno solo, o todos por la misma feria: la etiqueta de la feria, con su calle y su horario.
    expect(gpsSummary([withFeria[0]], SUNDAY).causes).toEqual([{ kind: 'feria', count: 1, section: withFeria[0] }]);
    const costa = withFeria.filter((s) => s.feria!.id === 961);
    const one = gpsSummary(costa, SUNDAY);
    expect(one.causes).toEqual([{ kind: 'feria', count: 2, section: costa[0] }]);
    render(<GpsSummaryCauses causes={one.causes} now={SUNDAY} />);
    expect(document.querySelector('[data-gps-feria="961"]')?.textContent).toBe('Feria libre · Av. Central · 07:00–16:00');
    cleanup();
    expect(causesOf(gpsSummary(withFeria, SUNDAY))).toBe('feria:4');
    // Con otro que se repite: los dos motivos, cada uno con su cuenta.
    const repeating = { ...penco, id: 'otro', repeats: [SUNDAY - 7 * 1440 * 60_000] };
    expect(causesOf(gpsSummary([...withFeria, repeating], SUNDAY))).toBe('feria:4 repite:1');
    expect(causesOf(gpsSummary([withFeria[0], repeating, penco], SUNDAY))).toBe('feria:1 repite:1 nuevo:1');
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
    expect(notes[0].textContent).toBe('Feria libre · Reconquista, Grecia y Suecia · 09:30–16:30');
    expect(notes[1].textContent).toBe('Feria libre · Los Andes y Escocia · 09:00–16:00');
    // La de Hualpén además es lo de siempre los domingos.
    expect(notes[0].closest('[data-gps-detour]')?.querySelector('[data-gps-habit]')?.textContent).toBe('Lo de siempre · domingos · 07:00–17:00');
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
    const note = await vi.waitFor(() => {
      const el = document.querySelector('[data-gps-feria="961"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(note.textContent).toBe('Feria libre · Av. Central · 07:00–16:00');
    const block = note.closest('[data-gps-detour]')!;
    expect(block.textContent).toMatch(/^No pasan por aquídesde las 08:35/);
    expect(block.textContent).toContain('al menos 8 micros con GPS siguieron de largo');
    expect(block.textContent).not.toMatch(/puede no haber aviso oficial/i);
    // El tramo, con este paradero entre los que se saltan: son más de 3, los demás van contados y este con su nombre.
    const strip = block.querySelector('[data-detour-strip]')!;
    expect(strip.textContent).toContain('Dejan el recorrido después de Calle Nueva 1 esq. Tucapel');
    const spoken = [...strip.querySelectorAll('[data-strip-row]')].map((r) => r.querySelector('.sr-only')?.textContent ?? '');
    expect(spoken.filter((r) => r.endsWith(', aquí'))).toHaveLength(1);
    expect(spoken.filter((r) => /^No pasan por (un paradero|\d paraderos)$/.test(r)).length).toBeGreaterThan(0);
    cleanup();
    const route = routes.ROUTES.find((r) => r.code === '30NC')!;
    render(<RouteDetourNotice route={route} />);
    const penco = (await screen.findByText(/: pasan menos micros por 2 paraderos$/)).closest('[data-gps-detour]')!;
    expect(penco.querySelector('[data-gps-new]')?.textContent).toBe('Puede no haber aviso oficial');
    expect(penco.querySelector('[data-gps-feria]')).toBeNull();
    // Dos paraderos: van con su nombre, entre las puntas.
    expect([...penco.querySelectorAll('[data-strip-row]')].map((r) => r.getAttribute('data-strip-row'))).toEqual(['end', 'skipped', 'skipped', 'end']);
  });
});

describe('desvíos del GPS con aviso oficial de un corte', () => {
  // El sábado 12-12-2026 a las 12:00: dos de los cuatro tramos que siguen son por la poda de Abdón Cifuentes.
  const SATURDAY = Date.parse(PODA_SATURDAY);
  const podaSections = () =>
    resolveGpsDetours(parseGpsDetours(gpsPodaDetoursFixture())!, routes.ROUTES, SATURDAY, [], [], parseOfficialNotices(officialNoticesFixture())!);
  const CHIP = 'Aviso oficial · Abdón Cifuentes · 09:00–16:00';

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetGpsDetours();
    resetOfficialNotices();
  });

  it('el resumen de la ficha de avisos cuenta los que tienen aviso oficial; con uno solo, su etiqueta sin enlace', () => {
    const all = podaSections();
    const withNotice = all.filter((s) => s.notice);
    expect(withNotice).toHaveLength(2);
    expect(causesOf(gpsSummary(all, SATURDAY))).toBe('aviso:2 nuevo:2');
    render(<GpsSummaryCauses causes={gpsSummary(all, SATURDAY).causes} now={SATURDAY} />);
    expect([...document.querySelectorAll('[data-gps-cause]')].map((c) => c.textContent)).toEqual(['2 con aviso oficial', '2 nuevos']);
    cleanup();
    // Todos por el mismo aviso: su etiqueta, con su calle y su horario. En el resumen plegable (un botón) no va un enlace.
    const one = gpsSummary(withNotice, SATURDAY);
    expect(one.causes).toEqual([{ kind: 'aviso', count: 2, section: withNotice[0] }]);
    render(<GpsSummaryCauses causes={one.causes} now={SATURDAY} />);
    const chip = document.querySelector('[data-gps-notice]')!;
    expect(chip.textContent).toBe(CHIP);
    expect(chip.closest('a')).toBeNull();
    expect(document.querySelector('[data-gps-new]')).toBeNull();
    cleanup();
    // El aviso manda sobre la feria en el resumen: es lo que dice por qué.
    const feria = { ...FERIAS_FIXTURE[0], days: [5] };
    expect(causesOf(gpsSummary([{ ...withNotice[0], feria }, all[1]], SATURDAY))).toBe('aviso:1 nuevo:1');
  });

  it('el detalle nombra el aviso en un enlace a su ficha, y no dice que puede no haberlo', () => {
    render(<GpsDetourDetails sections={podaSections()} now={SATURDAY} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[data-gps-notice]')];
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(PODA_NOTICE.url);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.textContent).toBe(`${CHIP} (abre en otra pestaña)`);
      expect(link.closest('[data-gps-detour]')?.querySelector('[data-gps-new]')).toBeNull();
    }
    // Los otros dos que siguen sí pueden no tenerlo; el que terminó no dice nada.
    expect(document.querySelectorAll('[data-gps-new]')).toHaveLength(2);
  });

  it('las fichas del paradero y de la línea nombran el aviso', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SATURDAY);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body =
          url === '/api/detours'
            ? gpsPodaDetoursFixture()
            : url === '/api/official-notices'
              ? officialNoticesFixture()
              : { network: 'fixture', generatedAt: null, days: [], lines: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
    const stopId = 'gtfs-stop-39537';
    render(<StopDetourNotice stopId={stopId} routes={routes.ROUTES.filter((r) => r.directions?.some((d) => d.stops.some((x) => x.id === stopId)))} onSelectRoute={() => {}} />);
    const link = await vi.waitFor(() => {
      const el = document.querySelector('[data-stop-detour] a[data-gps-notice]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(link.textContent).toBe(`${CHIP} (abre en otra pestaña)`);
    expect(link.closest('[data-gps-detour]')?.textContent).not.toMatch(/puede no haber aviso oficial/i);
    cleanup();
    const route = routes.ROUTES.find((r) => r.code === '60XL')!;
    render(<RouteDetourNotice route={route} />);
    await vi.waitFor(() => expect(document.querySelectorAll('[data-route-detour] a[data-gps-notice]')).toHaveLength(2));
    expect(document.querySelector('[data-route-detour] [data-gps-new]')).toBeNull();
  });
});

describe('cortes avisados de hoy, vea o no el GPS un desvío', () => {
  // El sábado 12-12-2026 a las 12:00, con la poda de Abdón Cifuentes (de 09:00 a 16:00).
  const SATURDAY = Date.parse(PODA_SATURDAY);
  const CHIP = 'Aviso oficial · Abdón Cifuentes · 09:00–16:00';
  const NO_DETOURS = { ...gpsPodaDetoursFixture(), sections: [], detours: [] };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetGpsDetours();
    resetOfficialNotices();
  });

  const serve = (detours: unknown) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SATURDAY);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body =
          url === '/api/detours'
            ? detours
            : url === '/api/official-notices'
              ? officialNoticesFixture()
              : { network: 'fixture', generatedAt: null, days: [], lines: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
  };
  const routesAt = (stopId: string) => routes.ROUTES.filter((r) => r.directions?.some((d) => d.stops.some((s) => s.id === stopId)));
  const badges = (el: Element) => [...el.querySelectorAll('[aria-label^="Abrir la línea "]')].map((b) => b.getAttribute('aria-label')!.slice('Abrir la línea '.length));

  it('la ficha de una línea que pasa por el corte lo dice, con la etiqueta que lleva a su ficha', async () => {
    serve(NO_DETOURS);
    render(<RouteDetourNotice route={routes.ROUTES.find((r) => r.code === '43JT')!} />);
    const note = await vi.waitFor(() => {
      const el = document.querySelector('[data-route-detour] [data-official-corte]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(note.getAttribute('data-official-corte')).toBe('soon');
    expect(note.querySelector('strong')?.textContent).toBe('Corte avisado en su recorrido');
    const link = note.querySelector('a')!;
    expect(link.getAttribute('href')).toBe(PODA_NOTICE.url);
    expect(link.textContent).toBe(`${CHIP} (abre en otra pestaña)`);
    expect(note.querySelector('[data-detour-show]')).not.toBeNull();
  });

  it('la ficha de un paradero cerca dice qué líneas de aquí pasan por el corte; uno lejos, nada', async () => {
    serve(NO_DETOURS);
    const stopId = 'gtfs-stop-39537';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    const note = await vi.waitFor(() => {
      const el = document.querySelector('[data-stop-detour] [data-official-corte]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(note.querySelector('strong')?.textContent).toBe('Corte avisado cerca');
    // Las seis que el GPS vio saltarse este paradero ese sábado, en el sentido que para aquí.
    expect(badges(note)).toEqual(['43T', '60X', '60Y', '65Q', '65R', '65S']);
    expect(note.querySelector('a')?.textContent).toBe(`${CHIP} (abre en otra pestaña)`);
    cleanup();
    const far = 'gtfs-stop-91066';
    render(<StopDetourNotice stopId={far} routes={routesAt(far)} onSelectRoute={() => {}} />);
    await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => url === '/api/official-notices')).toBe(true));
    expect(document.querySelector('[data-official-corte]')).toBeNull();
  });

  it('donde un desvío del GPS ya lleva la etiqueta del aviso, la nota del corte no se repite', async () => {
    serve(gpsPodaDetoursFixture());
    const stopId = 'gtfs-stop-39537';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    await vi.waitFor(() => expect(document.querySelector('[data-stop-detour] a[data-gps-notice]')).not.toBeNull());
    expect(document.querySelector('[data-official-corte]')).toBeNull();
    cleanup();
    render(<RouteDetourNotice route={routes.ROUTES.find((r) => r.code === '60XL')!} />);
    await vi.waitFor(() => expect(document.querySelectorAll('[data-route-detour] a[data-gps-notice]')).toHaveLength(2));
    expect(document.querySelector('[data-official-corte]')).toBeNull();
    // Una línea del corte sin desvío del GPS lo sigue diciendo.
    cleanup();
    render(<RouteDetourNotice route={routes.ROUTES.find((r) => r.code === '60ZM')!} />);
    await vi.waitFor(() => expect(document.querySelector('[data-route-detour] [data-official-corte]')).not.toBeNull());
  });

  it('el resumen de la ficha de avisos dice cuántas líneas pasan', () => {
    const directions = (...routeIds: string[]) => routeIds.map((routeId) => ({ routeId, directionId: 0 as const }));
    expect(cortesLead([{ directions: directions('a', 'b', 'a') }])).toBe('2 líneas pasan por el corte.');
    expect(cortesLead([{ directions: directions('a') }, { directions: directions('a') }])).toBe('Una línea pasa por los cortes.');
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
    expect(figures(notice)).toEqual(['43 micros por otra calle', '2 días', '0 pasaron por aquí']);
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
    expect(figures(notice)).toEqual(['11 micros por otra calle', '2 días', '0 pasaron por aquí']);
    expect(notice.querySelector('[data-detour-show]')).toBeNull();
  });

  it('la ficha de la línea dice por qué paraderos de su recorrido oficial no pasa cada sentido', async () => {
    serve();
    const route = routes.ROUTES.find((r) => r.code === '401')!;
    render(<RouteDetourNotice route={route} directionId={1} />);
    const notice = (await screen.findByText(/^a [^:]+: va por otra calle$/)).closest('[data-route-bypass]')!;
    expect(notice.getAttribute('data-route-bypass')).toBe('1');
    // El sentido en su insignia y los 3 paraderos dibujados, con su nombre.
    expect(notice.querySelector('p')?.textContent).toMatch(/^401a [^:]+: va por otra calle$/);
    expect(notice.querySelector('[data-detour-strip]')?.getAttribute('data-detour-strip')).toBe('3');
    expect(notice.textContent).toContain('Portal');
    expect(notice.textContent).toContain('San Martín esq. Serrano');
    expect(figures(notice)).toEqual(['37 micros por otra calle', '2 días', '0 pasaron por ahí']);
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
    await screen.findByText('No pasan por aquí');
    expect(document.querySelector('[data-stop-bypass]')).toBeNull();
  });
});

describe('desvíos del GPS de una parte de las micros', () => {
  // Los dos reales del 11-12-2026: en Juan Antonio Ríos pasan unas 2 de cada 10; en La Reconquista volvieron a pasar.
  const partial = () => resolveGpsDetours(parseGpsDetours(gpsPartialDetoursFixture(NOW))!, routes.ROUTES, NOW);
  /** Las puntas del tramo, como las dice el dibujo a un lector de pantalla. */
  const FROM = 'Dejan el recorrido después de Alto Horno esq. Gran Bretaña Oriente';
  const TO = 'Lo retoman en España esq. Malaquías Concha';
  const strip = (el: Element) => el.querySelector('[data-detour-strip]')?.textContent ?? '';

  // Las horas van contra el reloj: pasada la medianoche, «a las 23:34» sería
  // «ayer a las 23:34». Con el reloj en NOW (11:00), igual a cualquier hora.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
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
    expect(gpsSummary([rios], NOW)).toEqual({ lead: 'Micros de 7 líneas dejan su recorrido.', detail: null, causes: [{ kind: 'nuevo', count: 1, section: rios }] });
    // Con uno en que no pasa ninguna, también: lo de «micros de» vale para los dos.
    const none = { ...rios, id: 'otro', recent: { passed: 0, skipped: 20 } };
    expect(gpsSummary([rios, none], NOW).lead).toBe('Micros de 7 líneas dejan su recorrido en 2 lugares.');
    expect(gpsSummary([none], NOW).lead).toBe('7 líneas dejan su recorrido.');
    // Volvieron a pasar a las 10:31, aunque se supo a las 10:55.
    expect(gpsSummary([reconquista], NOW)).toEqual({ lead: 'Terminó el desvío.', detail: 'Las micros volvieron a pasar a las 10:31.', causes: [] });
  });

  it('la ficha de avisos dice que pasan menos micros y cuántas de cada 10 se van', () => {
    render(<GpsDetourDetails sections={partial()} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
    const [rios, reconquista] = [...document.querySelectorAll('[data-gps-detour]')];
    expect(rios.getAttribute('data-gps-passing')).toBe('2');
    expect(rios.querySelector('h3')?.textContent).toBe('Pasan menos micros por 6 paraderos');
    expect([...rios.querySelectorAll('[data-fact]')].map((f) => f.textContent)).toEqual(['desde las 08:35', '8 de cada 10 micros se desvían']);
    expect(rios.querySelector('[data-tenths-meter]')?.getAttribute('data-tenths-meter')).toBe('8');
    expect(strip(rios)).toContain(FROM);
    expect(strip(rios)).toContain(TO);
    expect(rios.textContent).not.toMatch(/No pasan/);
    expect(reconquista.getAttribute('data-gps-detour')).toBe('ended');
    expect(reconquista.hasAttribute('data-gps-passing')).toBe(false);
    expect(reconquista.querySelector('h3')?.textContent).toMatch(/^Volvieron a pasar por [A-ZÁÉÍÓÚÑ]/);
    expect(reconquista.querySelector('[data-fact="back"]')?.textContent).toBe('a las 10:31');
  });

  it('si no pasa ninguna o no se sabe, sigue diciendo que no pasan', () => {
    const [rios] = partial();
    for (const recent of [{ passed: 0, skipped: 20 }, null]) {
      render(<GpsDetourDetails sections={[{ ...rios, recent }]} now={NOW} onSelectRoute={() => {}} onSelectStop={() => {}} />);
      const section = document.querySelector('[data-gps-detour]')!;
      expect(section.hasAttribute('data-gps-passing')).toBe(false);
      expect(section.querySelector('h3')?.textContent).toBe('No pasan por 6 paraderos');
      expect(strip(section)).toContain(FROM);
      expect(section.textContent).not.toContain('de cada 10');
      expect(section.querySelector('[data-tenths-meter]')).toBeNull();
      cleanup();
    }
  });

  it('lo de siempre y lo que se repite van en su etiqueta; el título dice que pasan menos micros, no que no pasan', () => {
    const [rios] = partial();
    render(
      <GpsDetourDetails
        sections={[{ ...rios, habit: { dayType: 0, hours: [17, 20] } }, { ...rios, id: 'otro', repeats: [NOW - 1440 * 60_000] }]}
        now={NOW}
        onSelectRoute={() => {}}
        onSelectStop={() => {}}
      />,
    );
    expect(document.querySelector('[data-gps-habit]')?.textContent).toBe('Lo de siempre · días hábiles · 17:00–20:00');
    expect(document.querySelector('[data-gps-repeats]')?.textContent).toBe('Se repite · ayer');
    expect([...document.querySelectorAll('[data-gps-detour] h3')].map((h) => h.textContent)).toEqual([
      'Pasan menos micros por 6 paraderos',
      'Pasan menos micros por 6 paraderos',
    ]);
  });

  it('la ficha del paradero dice cuántas de cada 10 se van, con las líneas que se lo saltan', async () => {
    serve(Date.now());
    const stopId = 'gtfs-stop-49349';
    render(<StopDetourNotice stopId={stopId} routes={routesAt(stopId)} onSelectRoute={() => {}} />);
    const title = await screen.findByText('Pasan menos micros por aquí');
    const notice = title.closest('[data-gps-detour]')!;
    expect(notice.getAttribute('data-gps-passing')).toBe('2');
    expect(notice.textContent).toContain('8 de cada 10 micros se desvían');
    expect(notice.querySelector('[data-tenths-meter]')?.getAttribute('data-tenths-meter')).toBe('8');
    expect(strip(notice)).toContain(FROM);
    cleanup();
    resetGpsDetours();
    // En Gran Bretaña 1200 se lo saltan 4 de las 7 líneas: lo de esas 4 (12 de 89 pasaron).
    const edge = 'gtfs-stop-42365';
    render(<StopDetourNotice stopId={edge} routes={routesAt(edge)} onSelectRoute={() => {}} />);
    const edgeTitle = await screen.findByText('Pasan menos micros por aquí');
    expect(edgeTitle.closest('[data-gps-detour]')!.getAttribute('data-gps-passing')).toBe('1');
    expect(edgeTitle.closest('[data-gps-detour]')!.textContent).toContain('9 de cada 10 micros se desvían');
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
    const title = await screen.findByText('Volvieron a pasar por aquí');
    const back = new Date(now - 29 * 60_000).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' });
    expect(title.nextElementSibling?.querySelector('[data-fact="back"]')?.textContent).toBe(`a las ${back}`);
  });

  it('la ficha de la línea dice cuántas de cada 10 micros de ese sentido se van', async () => {
    serve(Date.now());
    const route = routes.ROUTES.find((r) => r.code === '62ON')!;
    render(<RouteDetourNotice route={route} />);
    const notice = (await screen.findByText(/: pasan menos micros por \d+ paraderos$/)).closest('[data-gps-detour]')!;
    expect(notice.getAttribute('data-gps-passing')).toBe('1');
    expect(notice.textContent).toMatch(/^62N a [^:]+: pasan menos micros por \d+ paraderosdesde las \d\d:\d\d/);
    expect(strip(notice)).toContain(FROM);
    expect(strip(notice)).toContain(TO);
    expect(notice.textContent).toContain('9 de cada 10 micros se desvían');
    expect(notice.textContent).toContain('otras 6 líneas hacen lo mismo');
    expect(notice.querySelector('[data-tenths-meter]')?.getAttribute('data-tenths-meter')).toBe('9');
    expect(notice.querySelector('[data-gps-new]')?.textContent).toBe('Puede no haber aviso oficial');
  });

  it('la ficha de la línea de un desvío que terminó dice desde cuándo volvió, con los nombres arreglados', async () => {
    const now = Date.now();
    serve(now);
    const route = routes.ROUTES.find((r) => r.code === '41QV')!;
    render(<RouteDetourNotice route={route} />);
    const title = await screen.findByText(/: volvió a su recorrido$/);
    const notice = title.closest('[data-gps-detour]')!;
    const back = new Date(now - 29 * 60_000).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' });
    expect(title.nextElementSibling?.querySelector('[data-fact="back"]')?.textContent).toBe(`a las ${back}`);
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

  it('con cortes avisados, cuántos rigen o empiezan pronto; con más avisos, cuántos son', () => {
    expect(chipLabel([OFFICIAL_ID], [], anomalies(), [{ soon: true }])).toBe('Corte avisado');
    expect(chipLabel([OFFICIAL_ID], [], anomalies(), [{ soon: true }, { soon: true }, { soon: false }])).toBe('2 cortes avisados');
    expect(chipLabel([OFFICIAL_ID, GPS_ID], [], anomalies(), [{ soon: true }])).toBe('2 avisos');
  });

  it('sin GPS en la mayoría, eso; con tacos y desvíos, cuántos avisos', () => {
    expect(chipLabel([OUTAGE_ID], [], anomalies())).toBe(OUTAGE_TITLE);
    expect(chipLabel([GPS_ID, ...ids('taco:')], [], anomalies())).toBe('2 avisos');
    expect(chipLabel([GPS_ID], [], anomalies())).toBe(GPS_TITLE);
    expect(chipLabel([], [], anomalies())).toBeNull();
  });
});
