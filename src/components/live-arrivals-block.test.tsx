// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ArrivalRow, LiveArrivalsBlock, stopDetourOf } from './live-arrivals-block';
import { List } from '@/components/ui/list';
import { ROUTES } from '@/data/routes';
import type { StopDetourKind } from '@/lib/stop-schedule-list';
import { indexLiveServices, INITIAL_LIVE_STATE, type ArrivalGroup, type LiveArrival } from '@/realtime/live-arrivals';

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
function seen(fields: Partial<LiveArrival> = {}, gps: Partial<NonNullable<LiveArrival['gps']>> = {}): LiveArrival {
  return arrival({
    route: '201AUI',
    arrivalAt: NOW + 4 * 60_000,
    timeLabel: null,
    distanceM: null,
    plate: 'PRUE71',
    tripId: null,
    universalAccess: true,
    gps: { alongM: 4200, positionAt: NOW - 20_000, bearing: 10, timed: true, ...gps },
    unlisted: true,
    ...fields,
  });
}

function row(group: ArrivalGroup, compact = false, detour?: StopDetourKind, onShowOnMap?: () => void) {
  const services = indexLiveServices(ROUTES);
  return render(
    <List lines>
      <ArrivalRow
        group={group}
        match={services.get(group.next.route)}
        detour={detour}
        onShowOnMap={onShowOnMap}
        now={NOW}
        fetchedAt={NOW}
        stale={false}
        compact={compact}
      />
    </List>,
  ).container;
}

describe('ArrivalRow de una línea que no pasa por el paradero', () => {
  it('la fuente la anuncia igual: la fila lo dice primero, con el motivo corto', () => {
    const bypass = row({ next: arrival({ realtime: false }), later: [] }, false, 'bypass').querySelector('[data-realtime]')!;
    expect(bypass.getAttribute('data-detoured')).toBe('bypass');
    expect(bypass.querySelector('[data-row-below]')!.textContent).toMatch(/^va por otra calleestimado, sin GPS/);
    cleanup();
    const gps = row({ next: arrival(), later: [] }, false, 'gps').querySelector('[data-realtime]')!;
    expect(gps.getAttribute('data-detoured')).toBe('gps');
    expect(gps.textContent).toContain('desviada hoy');
    cleanup();
    // Si de sus últimas micros algunas siguen pasando (pasan menos), igual va desviada: la mayoría no pasa.
    const fewer = row({ next: arrival(), later: [] }, false, 'fewer').querySelector('[data-realtime]')!;
    expect(fewer.getAttribute('data-detoured')).toBe('fewer');
    expect(fewer.textContent).toContain('desviada hoy');
    cleanup();
    const plain = row({ next: arrival(), later: [] }).querySelector('[data-realtime]')!;
    expect(plain.hasAttribute('data-detoured')).toBe(false);
    expect(plain.textContent).not.toMatch(/desviada|otra calle/);
  });

  it('en Cerca de ti, más corto y junto a su hora', () => {
    const el = row({ next: arrival(), later: [] }, true, 'bypass').querySelector('[data-realtime]')!;
    expect(el.textContent).toContain('otra calle');
    expect(el.textContent).not.toContain('va por otra calle');
    expect(el.querySelector('[data-row-below]')).toBeNull();
  });

  it('busca la línea y el sentido de la fila entre las que no pasan', () => {
    const match = indexLiveServices(ROUTES).get('201I')!;
    const key = `${match.route.id}#${match.direction.directionId}`;
    expect(stopDetourOf(new Map([[key, 'bypass']]), match)).toBe('bypass');
    expect(stopDetourOf(new Map([[`${match.route.id}#${1 - match.direction.directionId}`, 'bypass']]), match)).toBeUndefined();
    expect(stopDetourOf(undefined, match)).toBeUndefined();
    expect(stopDetourOf(new Map([[key, 'gps']]), undefined)).toBeUndefined();
  });
});

describe('ArrivalRow con una micro que solo ve el GPS', () => {
  it('dice que la app no la anuncia, su distancia y los minutos que estima el visor, en verde', () => {
    const container = row({ next: seen(), later: [] });
    const el = container.querySelector('[data-by-gps]')!;
    expect(el.getAttribute('data-by-gps')).toBe('timed');
    expect(el.hasAttribute('data-unlisted')).toBe(true);
    expect(el.textContent).toContain('no la anuncia la app');
    // La distancia de ahora según esos minutos: 4,2 km hace 20 s, a 4 min del paradero.
    expect(el.textContent).toContain('a unos 3,9 km');
    // «por el recorrido» no se repite en cada fila.
    expect(el.textContent).not.toContain('por el recorrido');
    expect(el.textContent).toContain('patente PRUE71');
    // «4 min» en verde: son minutos en vivo, con su GPS.
    const time = container.querySelector('[title^="En vivo: minutos del visor"]')!;
    expect(time.textContent).toBe('4 min, en vivo, según su GPS');
    expect(time.className).toContain('text-live');
    expect(container.querySelector('[data-access-symbol]')).not.toBeNull();
  });

  it('una que la lista trae, con los minutos del GPS: su distancia y sin la marca', () => {
    const container = row({ next: arrival({ gps: { alongM: 900, positionAt: NOW - 30_000, bearing: 90, timed: true } }), later: [] });
    const el = container.querySelector('[data-by-gps]')!;
    expect(el.getAttribute('data-by-gps')).toBe('timed');
    expect(el.hasAttribute('data-unlisted')).toBe(false);
    expect(el.textContent).not.toContain('no la anuncia la app');
    // 900 m hace 30 s y llega en 6 min: le faltan unos 830 m.
    expect(el.textContent).toContain('a unos 830 m');
    expect(el.textContent).not.toContain('3,1 km');
    expect(container.querySelector('[title^="En vivo: minutos del visor"]')!.textContent).toBe('6 min, en vivo, según su GPS');
  });

  it('con los minutos del visor corridos con lo medido, se ve igual: solo lo dice el título', () => {
    // 4 min 30 s del visor, 0,5 min antes con lo medido (live-arrivals.ts, visorMinutesCorrection).
    const shifted = seen({ arrivalAt: NOW + 4 * 60_000 }, { shiftMs: -30_000 });
    const container = row({ next: shifted, later: [] });
    const el = container.querySelector('[data-by-gps]')!;
    expect(el.getAttribute('data-visor-shift')).toBe('-30');
    const time = container.querySelector('[title^="En vivo: minutos del visor"]')!;
    expect(time.getAttribute('title')).toMatch(/, ajustados a su error habitual$/);
    expect(time.textContent).toBe('4 min, en vivo, según su GPS');
    expect(time.className).toContain('text-live');
    cleanup();
    // Sin correr (sin medición, o con lo medido en 0), el título de siempre.
    for (const gps of [{}, { shiftMs: 0 }]) {
      const plain = row({ next: seen({}, gps), later: [] });
      expect(plain.querySelector('[data-by-gps]')!.hasAttribute('data-visor-shift')).toBe(false);
      expect(plain.querySelector('[title^="En vivo: minutos del visor"]')!.getAttribute('title')).not.toContain('ajustados');
      cleanup();
    }
  });

  it('una que la lista trae y el GPS ve sin velocidad medida: los minutos de la fuente y la distancia del GPS', () => {
    const container = row({ next: arrival({ gps: { alongM: 900, positionAt: NOW - 30_000, bearing: 90, timed: false } }), later: [] });
    const el = container.querySelector('[data-realtime]')!;
    expect(el.hasAttribute('data-by-gps')).toBe(false);
    expect(el.textContent).toContain('a 900 m');
    expect(container.querySelector('[title="En vivo, con GPS"]')!.textContent).toBe('6 min, en vivo');
  });

  it('sin velocidad medida no da minutos: la distancia va en lugar de la hora', () => {
    const container = row({ next: seen({}, { timed: false }), later: [] });
    const el = container.querySelector('[data-by-gps]')!;
    expect(el.getAttribute('data-by-gps')).toBe('distance');
    // El porqué va en el título de la distancia, no escrito en la fila.
    expect(el.textContent).not.toContain('sin velocidad medida');
    expect(el.textContent).not.toMatch(/\d+ min/);
    expect(container.querySelector('[title^="Distancia por el recorrido"]')!.textContent).toBe(
      '4,2 km por el recorrido, según su GPS',
    );
  });

  it('con un GPS de hace un minuto o más, lo dice', () => {
    const container = row({ next: seen({}, { positionAt: NOW - 3 * 60_000 }), later: [] });
    expect(container.querySelector('[data-by-gps]')!.textContent).toContain('GPS de hace 3 min');
  });

  it('«llegando» con la distancia de ahora, no la de su último GPS', () => {
    // A 676 m hace 50 s y llega en 20 s: ya no está a 676 m.
    const due = row({ next: arrival({ arrivalAt: NOW + 20_000, gps: { alongM: 676, positionAt: NOW - 50_000, bearing: 90, timed: true } }), later: [] });
    const el = due.querySelector('[data-by-gps]')!;
    expect(due.querySelector('[title^="En vivo: minutos del visor"]')!.textContent).toBe('llegando, en vivo, según su GPS');
    expect(el.textContent).toContain('a unos 190 m');
    expect(el.textContent).not.toContain('676 m');
    cleanup();
    const there = row({ next: arrival({ arrivalAt: NOW - 10_000, gps: { alongM: 300, positionAt: NOW - 60_000, bearing: 90, timed: true } }), later: [] });
    expect(there.querySelector('[data-by-gps]')!.textContent).toContain('a menos de 50 m');
  });

  it('tras la próxima de la lista, en «luego» va con sus minutos o con su distancia', () => {
    const timed = row({ next: arrival(), later: [seen({ arrivalAt: NOW + 12 * 60_000 })] });
    expect(timed.querySelector('[data-later-passes]')!.textContent).toBe(
      'luego 12 min según su GPS Acceso universal',
    );
    cleanup();
    const untimed = row({ next: arrival(), later: [seen({ arrivalAt: NOW + 12 * 60_000 }, { timed: false })] });
    expect(untimed.querySelector('[data-later-passes]')!.textContent).toBe(
      'luego otra a 4,2 km por el recorrido, según su GPS Acceso universal',
    );
  });

  it('en Cerca de ti (compacta): sus minutos y nada más', () => {
    const container = row({ next: seen(), later: [] }, true);
    expect(container.textContent).toContain('4 min');
    expect(container.textContent).not.toContain('~');
    expect(container.textContent).not.toContain('no la anuncia la app');
  });

  it('la que el mapa dibuja lleva la marca del mapa dentro de su primer dato; las demás, no', () => {
    const gps = { alongM: 900, positionAt: NOW - 30_000, bearing: 90, timed: true };
    const onMap = row({ next: arrival({ gps }), later: [] }, false, undefined, () => {});
    const mark = onMap.querySelector('[data-on-map-mark]')!;
    expect(mark.getAttribute('aria-label')).toBe('Ver en el mapa');
    // Dentro del texto del dato, no como una pieza aparte del renglón: así no
    // mueve la línea de base ni le quita ancho a lo que sigue a la hora.
    expect(mark.parentElement!.textContent).toMatch(/^a unos 830 m/);
    expect(onMap.querySelector('button')).not.toBeNull();
    cleanup();
    expect(row({ next: arrival({ gps }), later: [] }).querySelector('[data-on-map-mark]')).toBeNull();
    cleanup();
    // En Cerca de ti (compacta) no hay detalle: tampoco la marca.
    expect(row({ next: arrival({ gps }), later: [] }, true, undefined, () => {}).querySelector('[data-on-map-mark]')).toBeNull();
  });
});

describe('las que la app no anuncia', () => {
  const block = (listed: LiveArrival[], fromGps: LiveArrival[] = []) => {
    const fetchedAt = Date.now();
    const at = (a: LiveArrival) => ({ ...a, arrivalAt: a.arrivalAt - NOW + fetchedAt, seenAt: fetchedAt, gps: a.gps && { ...a.gps, positionAt: a.gps.positionAt - NOW + fetchedAt } });
    return render(
      <LiveArrivalsBlock
        live={{
          stopId: 'gtfs-stop-20318',
          stopCode: 'P20318',
          loading: false,
          state: {
            ...INITIAL_LIVE_STATE,
            snapshot: { fetchedAt, arrivals: listed.map(at), routeInfo: [], alerts: [] },
            gps: { fetchedAt, arrivals: fromGps.map(at), passed: [] },
          },
        }}
        routes={ROUTES.filter((r) => r.code === '201')}
        micros="on"
        onShowMicros={() => {}}
      />,
    ).container;
  };

  it('el título de la lista dice cuántas y cada una lleva su marca', () => {
    const container = block([], [seen()]);
    expect(container.querySelector('[data-unlisted-count]')!.textContent).toBe('1 sin anunciar en la app');
    expect(container.querySelectorAll('[data-unlisted-mark]')).toHaveLength(1);
  });

  it('si la app las anuncia todas, nada', () => {
    const container = block([arrival()]);
    expect(container.querySelector('[data-realtime]')).not.toBeNull();
    expect(container.querySelector('[data-unlisted-count]')).toBeNull();
  });
});
