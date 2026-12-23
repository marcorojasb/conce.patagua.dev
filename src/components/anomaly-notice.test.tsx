// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnomalyRows } from '@/components/anomaly-notice';
import type { Feria } from '@/data/ferias.generated';
import type { ResolvedAnomalies, Taco } from '@/lib/anomalies';
import { FERIA_SUNDAY, FERIAS_FIXTURE } from '@/realtime/gps-detours-feria.fixtures';
import { parseOfficialNotices, type OfficialNoticeItem } from '@/realtime/official-notices';
import { officialNoticesFixture, PODA_NOTICE, PODA_SATURDAY } from '@/realtime/official-notices.fixtures';

// Las ferias y los avisos oficiales que ven las notas: los de ejemplo, sin bajarlos.
const ferias = vi.hoisted(() => ({ list: [] as Feria[] }));
vi.mock('@/hooks/use-ferias', () => ({ useFerias: () => ferias.list, loadFerias: async () => ferias.list }));
const official = vi.hoisted(() => ({ list: [] as OfficialNoticeItem[] }));
vi.mock('@/realtime/official-notices', async (actual) => ({
  ...(await actual<typeof import('@/realtime/official-notices')>()),
  useOfficialNotices: () => official.list,
}));

afterEach(() => {
  cleanup();
  ferias.list = [];
  official.list = [];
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
  repeats: [],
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
    expect(notes[0].textContent).toBe('Feria libre · Reconquista, Grecia y Suecia · 09:30–16:30');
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

describe('tacos junto a un corte con aviso oficial', () => {
  // Abdón Cifuentes de Benjamín Subercasseaux a Sady Zañartu, junto a la poda del sábado 12-12-2026 (09:00–16:00).
  const SATURDAY = Date.parse(PODA_SATURDAY);
  const abdon = taco('40193>39537', ['40193', '39537'], SATURDAY - 30 * MIN);

  it('la nota nombra el aviso en un enlace a su ficha; lejos, otro día o sin avisos, nada', () => {
    official.list = parseOfficialNotices(officialNoticesFixture())!;
    render(<AnomalyRows anomalies={{ ...anomalies([abdon, paicavi]), at: SATURDAY - 2 * MIN }} now={SATURDAY} open onSelectRoute={() => {}} />);
    const links = [...document.querySelectorAll('a[data-taco-notice]')];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe(PODA_NOTICE.url);
    expect(links[0].textContent).toBe('Aviso oficial · Abdón Cifuentes · 09:00–16:00 (abre en otra pestaña)');
    expect(links[0].closest('[data-taco]')?.getAttribute('data-taco')).toBe('40193>39537');
    cleanup();
    const sunday = SATURDAY + 1440 * MIN;
    render(<AnomalyRows anomalies={anomalies([{ ...abdon, since: sunday - 30 * MIN }])} now={sunday} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco-notice]')).toBeNull();
    cleanup();
    official.list = [];
    render(<AnomalyRows anomalies={anomalies([abdon])} now={SATURDAY} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco-notice]')).toBeNull();
  });
});

describe('cada taco en barras y datos', () => {
  const factsOf = (section: Element) => [...section.querySelectorAll('[data-taco-facts] > *')].map((c) => c.textContent);
  const widthsOf = (section: Element) =>
    [...section.querySelectorAll<HTMLElement>('[data-compare-bars] [style]')].map((bar) => Number.parseInt(bar.style.width, 10));

  it('los minutos de hoy contra los de lo común en barras; desde cuándo, velocidad, largo y micros en un renglón', () => {
    render(<AnomalyRows anomalies={anomalies([paicavi])} now={SUNDAY} open onSelectRoute={() => {}} />);
    const section = document.querySelector('[data-taco="39615>39618"]')!;
    expect(section.querySelector('[data-compare-bars]')?.textContent).toBe('hoy3 minlo común1 min');
    const [since, ...rest] = factsOf(section);
    expect(since).toMatch(/^desde las \d\d:\d\d$/);
    expect(rest).toEqual(['8 km/h', '420 m', '4 de 5 lentas4 de 5 micros lentas']);
  });

  it('todas las barras de la lista se miden contra el taco que más toma', () => {
    const long = { ...reconquista, meters: 4_200 };
    render(<AnomalyRows anomalies={anomalies([long, paicavi])} now={SUNDAY} open onSelectRoute={() => {}} />);
    expect(widthsOf(document.querySelector(`[data-taco="${long.id}"]`)!)).toEqual([100, 38]);
    expect(widthsOf(document.querySelector(`[data-taco="${paicavi.id}"]`)!)).toEqual([10, 4]);
  });

  it('un trecho corto, que en minutos da lo mismo, va en segundos', () => {
    render(<AnomalyRows anomalies={anomalies([{ ...paicavi, meters: 100 }])} now={SUNDAY} open onSelectRoute={() => {}} />);
    const section = document.querySelector('[data-taco]')!;
    expect(section.querySelector('[data-compare-bars]')?.textContent).toBe('hoy45 slo común15 s');
  });

  it('«pocos días medidos» en el taco que lo tiene; si todos lo tienen, una vez en el resumen', () => {
    render(<AnomalyRows anomalies={anomalies([{ ...paicavi, days: 1 }, reconquista])} now={SUNDAY} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco="39615>39618"]')?.textContent).toContain('pocos días medidos');
    expect(document.querySelector('[data-taco="39654>39653"]')?.textContent).not.toContain('pocos días medidos');
    cleanup();
    render(<AnomalyRows anomalies={anomalies([{ ...paicavi, days: 1 }, { ...reconquista, days: 2 }])} now={SUNDAY} open onSelectRoute={() => {}} />);
    expect(document.querySelector('summary')?.textContent).toMatch(/pocos días medidos/);
    for (const section of document.querySelectorAll('[data-taco]')) expect(section.textContent).not.toContain('pocos días medidos');
  });
});

describe('tacos que se repiten otros días a esta hora', () => {
  // El mediodía de Chile de los días antes del domingo 13-12-2026.
  const noon = (date: string) => Date.parse(`${date}T12:00:00-03:00`);

  it('la nota dice qué días; el resumen, si es uno solo, lo mismo, y si son varios, cuántos', () => {
    const repeating = { ...paicavi, repeats: [noon('2026-12-06'), noon('2026-11-29')] };
    render(<AnomalyRows anomalies={anomalies([repeating])} now={SUNDAY} open onSelectRoute={() => {}} />);
    const chips = [...document.querySelectorAll('[data-taco] [data-taco-repeats]')];
    expect(chips.map((c) => c.textContent)).toEqual(['Se repite · el domingo 6 y el domingo 29']);
    expect(document.querySelector('summary [data-taco-repeats]')?.textContent).toBe('Se repite · el domingo 6 y el domingo 29');
    cleanup();
    render(<AnomalyRows anomalies={anomalies([repeating, reconquista])} now={SUNDAY} open onSelectRoute={() => {}} />);
    expect(document.querySelector('summary [data-taco-repeats-count]')?.textContent).toBe('1 se repite');
    expect(document.querySelectorAll('[data-taco] [data-taco-repeats]')).toHaveLength(1);
    expect(document.querySelector('[data-taco="39654>39653"] [data-taco-repeats]')).toBeNull();
  });

  it('ayer y más de tres días se dicen cortos; sin días anteriores, nada', () => {
    const monday = SUNDAY + 1440 * MIN;
    const days = ['2026-12-11', '2026-12-10', '2026-12-09', '2026-12-04'].map(noon);
    render(<AnomalyRows anomalies={anomalies([{ ...paicavi, since: monday - 20 * MIN, repeats: days }])} now={monday} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco] [data-taco-repeats]')?.textContent).toBe('Se repite · el viernes 11 y otros 3 días');
    cleanup();
    render(<AnomalyRows anomalies={anomalies([{ ...paicavi, repeats: [SUNDAY - 1440 * MIN] }])} now={SUNDAY} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco] [data-taco-repeats]')?.textContent).toBe('Se repite · ayer');
    cleanup();
    render(<AnomalyRows anomalies={anomalies([paicavi])} now={SUNDAY} open onSelectRoute={() => {}} />);
    expect(document.querySelector('[data-taco-repeats], [data-taco-repeats-count]')).toBeNull();
  });
});
