// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MicrosControl } from '@/components/micros-control';
import type { GpsLineStatus, GpsModeView } from '@/types/ui-contracts';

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
      onOpenLines={() => {}}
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
  it('sin líneas en el mapa: lo dice una vez, con «Elegir líneas», sin aviso', () => {
    const bar = compactBar(gps([]));
    expect(bar.times('Sin líneas en el mapa')).toBe(1);
    expect(bar.text).toContain('Elegir líneas');
    expect(bar.row).toBeNull();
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
