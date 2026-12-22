// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MicrosControl } from '@/components/micros-control';
import type { GpsLineStatus, GpsModeView, StartActions } from '@/types/ui-contracts';

afterEach(cleanup);

const line = (code: string, status: GpsLineStatus['status'], vehicles = 0, estimated = 0): GpsLineStatus => ({
  routeId: `id-${code}`,
  code,
  color: '#0e7490',
  status,
  vehicles,
  estimated,
});

const gps = (lines: GpsLineStatus[], over: Partial<GpsModeView> = {}): GpsModeView => ({
  active: true,
  loading: false,
  failure: null,
  fetchedAt: null,
  lines,
  vehicles: lines.reduce((n, l) => n + l.vehicles, 0),
  estimated: lines.reduce((n, l) => n + (l.estimated ?? 0), 0),
  stale: 0,
  sourceDown: false,
  ...over,
});

/** La barra de un teléfono con una ficha abierta: solo la fila de arriba y, si hace falta, la línea de la ficha. */
function compactBar(view: GpsModeView, selectedRouteId: string | null = null) {
  const { container } = render(
    <MicrosControl
      mode="on"
      onModeChange={() => {}}
      scope="visible"
      onScopeChange={() => {}}
      gps={view}
      compact
      selectedRouteId={selectedRouteId}
    />,
  );
  const bar = container.querySelector('[data-micros-control]') as HTMLElement;
  const text = bar.textContent ?? '';
  return {
    text,
    times: (phrase: string) => text.split(phrase).length - 1,
    row: bar.querySelector<HTMLElement>('[data-state="compact"]'),
  };
}

describe('la barra «Ahora en el mapa» con una ficha abierta en el teléfono', () => {
  it('sin líneas en el mapa no hay qué contar: la barra no va', () => {
    const bar = compactBar(gps([]));
    expect(bar.text).toBe('');
  });

  it('sin GPS en la fuente: «Sin GPS ahora» una vez, también con la ficha de una línea', () => {
    const lines = [line('401', 'estimated', 0, 6), line('24MF', 'estimated', 0, 20)];
    for (const selected of [null, 'id-401']) {
      const bar = compactBar(gps(lines, { sourceDown: true }), selected);
      expect(bar.times('Sin GPS ahora')).toBe(1);
      expect(bar.text).toContain('26 estimadas');
      expect(bar.row).toBeNull();
      cleanup();
    }
  });

  it('sin micros: «Ninguna micro con GPS ahora» o «Sin micros a esta hora» una vez', () => {
    expect(compactBar(gps([line('24MF', 'no-gps')])).times('Ninguna micro con GPS ahora')).toBe(1);
    cleanup();
    const off = compactBar(gps([line('24MF', 'off')]), 'id-24MF');
    expect(off.text.toLowerCase().split('sin micros a esta hora').length - 1).toBe(1);
    expect(off.row).toBeNull();
  });

  it('la línea de la ficha sin GPS se nombra abajo como en el detalle por línea, sin ⚠ si es lo normal', () => {
    const lines = [line('24MF', 'live', 5), line('401', 'no-gps'), line('10T', 'off'), line('421', 'unavailable', 0, 3)];
    const noGps = compactBar(gps(lines), 'id-401');
    expect(noGps.row?.getAttribute('data-gps-selected-line')).toBe('401');
    expect(noGps.row?.textContent).toBe('401sin GPS ahora');
    expect(noGps.row?.querySelector('.text-stale')).toBeNull();
    cleanup();
    const off = compactBar(gps(lines), 'id-10T');
    expect(off.row?.textContent).toBe('10Tsin micros a esta hora');
    cleanup();
    // La consulta que falló sí va en el tono de advertencia, como en el detalle.
    const failed = compactBar(gps(lines), 'id-421');
    expect(failed.row?.textContent).toBe('421no se pudo consultar · 3 estimadas');
    cleanup();
    expect(compactBar(gps(lines), 'id-24MF').row).toBeNull();
  });
});

describe('la barra con el mapa vacío', () => {
  const start: StartActions = {
    onOpenLines: () => {},
    onShowStops: () => {},
    onOpenPlanner: () => {},
    onShowAll: () => {},
    onSelectRoute: () => {},
    onSelectStop: () => {},
  };
  const empty = (actions: StartActions) =>
    render(<MicrosControl mode="on" onModeChange={() => {}} scope="visible" onScopeChange={() => {}} gps={gps([])} start={actions} />).container;

  it('dice por dónde partir; con la barra de recorridos a la vista, sin «Líneas»', () => {
    const labels = (box: HTMLElement) => [...box.querySelectorAll('[data-start-tiles] button')].map((b) => b.textContent);
    expect(labels(empty(start))).toEqual(['Líneas', 'Paraderos', 'Planificar', 'Toda la red']);
    cleanup();
    expect(labels(empty({ ...start, onOpenLines: undefined }))).toEqual(['Paraderos', 'Planificar', 'Toda la red']);
  });

  it('con líneas en el mapa vuelve a contar las micros', () => {
    const { container } = render(
      <MicrosControl mode="on" onModeChange={() => {}} scope="visible" onScopeChange={() => {}} gps={gps([line('24MF', 'live', 5)])} start={start} />,
    );
    expect(container.querySelector('[data-start-tiles]')).toBeNull();
    expect(container.textContent).toContain('5 con GPS');
  });
});
