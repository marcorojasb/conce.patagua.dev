// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ArrivalRow } from './live-arrivals-block';
import { List } from '@/components/ui/list';
import { ROUTES } from '@/data/routes';
import { indexLiveServices, type ArrivalGroup, type LiveArrival } from '@/realtime/live-arrivals';

afterEach(cleanup);

// Los recorridos de micro llegan en un chunk aparte: sin la 201, «201AUI» no calza con su línea.
beforeAll(async () => {
  await vi.waitFor(() => expect(ROUTES.some((r) => r.code === '201')).toBe(true), { timeout: 5_000 });
});

const NOW = Date.UTC(2026, 11, 9, 13, 0, 0);

function arrival(fields: Partial<LiveArrival> = {}): LiveArrival {
  return {
    route: '201I',
    direction: 'I',
    arrivalAt: NOW + 6 * 60_000,
    timeLabel: '5 a 7 min',
    distanceM: 3100,
    plate: 'PRUE70',
    tripId: '201I_I_L_0930',
    departsAt: null,
    position: { lat: -36.95, lng: -73.0 },
    realtime: true,
    universalAccess: false,
    electric: false,
    seenAt: NOW,
    ...fields,
  };
}

/** Una que la lista no trae y el GPS ve venir (stop-gps.ts). */
function seen(fields: Partial<LiveArrival> = {}, gps: Partial<NonNullable<LiveArrival['gpsOnly']>> = {}): LiveArrival {
  return arrival({
    route: '201AUI',
    arrivalAt: NOW + 4 * 60_000,
    timeLabel: null,
    distanceM: null,
    plate: 'PRUE71',
    tripId: null,
    universalAccess: true,
    gpsOnly: { alongM: 4200, positionAt: NOW - 20_000, bearing: 10, timed: true, ...gps },
    ...fields,
  });
}

function row(group: ArrivalGroup, compact = false) {
  const services = indexLiveServices(ROUTES);
  return render(
    <List lines>
      <ArrivalRow
        group={group}
        match={services.get(group.next.route)}
        onShowOnMap={undefined}
        now={NOW}
        fetchedAt={NOW}
        stale={false}
        compact={compact}
      />
    </List>,
  ).container;
}

describe('ArrivalRow con una micro que solo ve el GPS', () => {
  it('dice que la app no la anuncia, su distancia por el recorrido y los minutos que estima el visor, con «~»', () => {
    const container = row({ next: seen(), later: [] });
    const el = container.querySelector('[data-gps-only]')!;
    expect(el.getAttribute('data-gps-only')).toBe('timed');
    expect(el.textContent).toContain('no la anuncia la app');
    expect(el.textContent).toContain('a 4,2 km por el recorrido');
    expect(el.textContent).toContain('patente PRUE71');
    // «~4 min», sin el verde de una llegada en vivo de la fuente.
    const time = container.querySelector('[title^="Estimada por el visor"]')!;
    expect(time.textContent).toBe('~4 min, estimada por el visor con el GPS');
    expect(time.className).not.toContain('text-live');
    expect(container.querySelector('[data-access-symbol]')).not.toBeNull();
  });

  it('sin velocidad medida no da minutos: la distancia va en lugar de la hora', () => {
    const container = row({ next: seen({}, { timed: false }), later: [] });
    const el = container.querySelector('[data-gps-only]')!;
    expect(el.getAttribute('data-gps-only')).toBe('distance');
    expect(el.textContent).toContain('sin velocidad medida para dar minutos');
    expect(el.textContent).not.toMatch(/\d+ min/);
    expect(container.querySelector('[title^="Distancia por el recorrido"]')!.textContent).toBe(
      '4,2 km por el recorrido, según su GPS',
    );
  });

  it('con una posición de hace un minuto o más, lo dice', () => {
    const container = row({ next: seen({}, { positionAt: NOW - 3 * 60_000 }), later: [] });
    expect(container.querySelector('[data-gps-only]')!.textContent).toContain('posición de hace 3 min');
  });

  it('tras la próxima de la lista, en «luego» va con «~» o con su distancia', () => {
    const timed = row({ next: arrival(), later: [seen({ arrivalAt: NOW + 12 * 60_000 })] });
    expect(timed.querySelector('[data-later-passes]')!.textContent).toBe(
      'luego ~12 min estimada por el visor con el GPS Acceso universal',
    );
    cleanup();
    const untimed = row({ next: arrival(), later: [seen({ arrivalAt: NOW + 12 * 60_000 }, { timed: false })] });
    expect(untimed.querySelector('[data-later-passes]')!.textContent).toBe(
      'luego otra a 4,2 km por el recorrido, según su GPS Acceso universal',
    );
  });

  it('en Cerca de ti (compacta): «~» y nada más', () => {
    const container = row({ next: seen(), later: [] }, true);
    expect(container.textContent).toContain('~4 min');
    expect(container.textContent).not.toContain('no la anuncia la app');
  });
});
