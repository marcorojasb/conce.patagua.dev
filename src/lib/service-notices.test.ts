import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SERVICE_NOTICES, type ServiceNotice } from '@/data/service-notices';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import * as routes from '@/data/routes';
import { indexLiveServices } from '@/realtime/live-arrivals';
import {
  activeServiceNotices,
  directionDetour,
  noticeCheckedLabel,
  noticeWhenLabel,
  stopDetours,
} from '@/lib/service-notices';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

const at = (iso: string) => Date.parse(iso);
const VIRGEN = SERVICE_NOTICES.find((n) => n.id === 'cerro-la-virgen-2026')!;

describe('avisos de servicio: datos', () => {
  it('ids únicos, fechas que se leen y en orden', () => {
    expect(new Set(SERVICE_NOTICES.map((n) => n.id)).size).toBe(SERVICE_NOTICES.length);
    for (const n of SERVICE_NOTICES) {
      const [start, end, hide, checked] = [n.start, n.end, n.hideAfter, n.checkedAt].map(Date.parse);
      expect(Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(hide) && Number.isFinite(checked)).toBe(true);
      expect(start).toBeLessThan(end);
      expect(end).toBeLessThanOrEqual(hide);
      expect(n.sources.length).toBeGreaterThan(0);
      for (const s of n.sources) expect(s.url).toMatch(/^https:\/\//);
    }
  });

  it('cada línea desviada existe en el visor y cada paradero en el GTFS', () => {
    const services = indexLiveServices(routes.ROUTES);
    const stopIds = new Set(GTFS_STOPS.map((s) => s.id));
    for (const n of SERVICE_NOTICES) {
      for (const d of n.detours) {
        expect(d.lines.filter((l) => !services.has(l))).toEqual([]);
        expect(new Set(d.lines).size).toBe(d.lines.length);
        expect(d.skippedStops.filter((s) => !stopIds.has(s))).toEqual([]);
      }
    }
  });

  it('cada paradero saltado lo recorre, según el GTFS, alguna de las líneas desviadas', () => {
    const services = indexLiveServices(routes.ROUTES);
    for (const n of SERVICE_NOTICES) {
      for (const d of n.detours) {
        for (const stopId of d.skippedStops) {
          const served = d.lines.some((l) => services.get(l)?.direction.stops.some((s) => s.id === stopId));
          expect(served, stopId).toBe(true);
        }
      }
    }
  });
});

describe('avisos de servicio: cuándo rigen', () => {
  it('se ve desde el inicio hasta hideAfter', () => {
    expect(activeServiceNotices(at('2026-12-07T19:59:00-03:00'), [VIRGEN])).toEqual([]);
    expect(activeServiceNotices(at('2026-12-07T20:00:00-03:00'), [VIRGEN])).toEqual([VIRGEN]);
    expect(activeServiceNotices(at('2026-12-08T22:30:00-03:00'), [VIRGEN])).toEqual([VIRGEN]);
    expect(activeServiceNotices(at('2026-12-08T23:00:00-03:00'), [VIRGEN])).toEqual([]);
  });

  it('dice hasta cuándo en la hora de Chile', () => {
    expect(noticeWhenLabel(VIRGEN, at('2026-12-08T10:20:00-03:00'))).toBe('Hasta al menos las 21:00');
    expect(noticeWhenLabel(VIRGEN, at('2026-12-07T21:00:00-03:00'))).toBe('Hasta mañana al menos las 21:00');
    expect(noticeWhenLabel(VIRGEN, at('2026-12-07T08:00:00-03:00'))).toBe('Desde las 20:00, hasta mañana al menos las 21:00');
    expect(noticeWhenLabel(VIRGEN, at('2026-12-08T21:30:00-03:00'))).toBe('Anunciado hasta las 21:00; puede seguir');
    expect(noticeCheckedLabel(VIRGEN, at('2026-12-08T12:00:00-03:00'))).toBe('hoy 10:20');
  });

  it('un aviso que dura días nombra el día', () => {
    const long: ServiceNotice = { ...VIRGEN, start: '2026-12-10T08:00:00-03:00', end: '2026-12-14T18:00:00-03:00', endAtLeast: false, hideAfter: '2026-12-14T19:00:00-03:00' };
    expect(noticeWhenLabel(long, at('2026-12-11T09:00:00-03:00'))).toBe('Hasta el lunes 14 las 18:00');
  });
});

describe('avisos de servicio: líneas y paraderos', () => {
  const during = at('2026-12-08T12:00:00-03:00');
  const after = at('2026-12-09T08:00:00-03:00');

  it('la 21QB hacia Candelaria (21B) va desviada; hacia Collao (21Q), no', () => {
    const route = routes.ROUTES.find((r) => r.code === '21QB')!;
    const toCandelaria = route.directions!.find((d) => d.variant === '21B')!;
    const toCollao = route.directions!.find((d) => d.variant === '21Q')!;
    expect(directionDetour(route, toCandelaria, during, [VIRGEN])?.detour.label).toBe('Hacia el centro por Lientur');
    expect(directionDetour(route, toCollao, during, [VIRGEN])).toBeNull();
    expect(directionDetour(route, toCandelaria, after, [VIRGEN])).toBeNull();
  });

  it('Lientur esq. Barros Arana tiene aviso mientras rige; un paradero de Freire, no', () => {
    expect(stopDetours('gtfs-stop-39600', during, [VIRGEN])).toHaveLength(1);
    expect(stopDetours('gtfs-stop-45011', during, [VIRGEN])).toEqual([]);
    expect(stopDetours('gtfs-stop-39600', after, [VIRGEN])).toEqual([]);
  });
});
