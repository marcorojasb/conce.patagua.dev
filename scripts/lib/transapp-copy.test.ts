import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { copyFromExport, formatTransappCopy, MAX_LOST_SHARE, reviewTransappCopy, type AppGtfsExport, type TransappCopyFile } from './transapp-copy.ts';

const copyText = readFileSync(new URL('../../data/transapp/gtfs.json', import.meta.url), 'utf8');
const copy = JSON.parse(copyText) as TransappCopyFile;

/**
 * Un día después de la copia del repo, y su fecha: la copia la pone al día el sync diario,
 * así que las pruebas no pueden fijar una fecha (con una copia más nueva que la fecha fija, toda versión
 * «nueva» salía `unchanged` y el sync quedaba en rojo).
 */
const NEXT_FETCH = new Date(Date.parse(copy.fetchedAt) + 24 * 3_600_000).toISOString();
const TODAY = NEXT_FETCH.slice(0, 10);
/** El último día del calendario de la copia (AAAA-MM-DD) y el que le sigue. */
const CALENDAR_END = copy.calendar
  .map((c) => String(c.end_date))
  .sort()
  .at(-1)!
  .replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
const AFTER_CALENDAR = new Date(Date.parse(`${CALENDAR_END}T12:00:00Z`) + 24 * 3_600_000).toISOString().slice(0, 10);

/** La copia del repo como la entrega `/api/app-gtfs`: con versión, variante y desordenada. */
function exportOf(file: TransappCopyFile, fetchedAt = NEXT_FETCH): AppGtfsExport {
  return {
    v: 1,
    version: 'f00dcafe',
    fetchedAt,
    calendar: file.calendar,
    calendarDates: file.calendarDates,
    routes: [...file.routes].reverse().map((route) => ({ ...route, variant: '-' })),
    stops: file.stops,
    shapes: file.shapes,
    dropped: 0,
  };
}

describe('copia del GTFS de la app desde el recolector', () => {
  it('rehace la copia del repo byte a byte: sin versión ni variante, recorridos por servicio, sentido y día', () => {
    expect(formatTransappCopy(copyFromExport(exportOf(copy, copy.fetchedAt)))).toBe(copyText);
  });

  it('la misma versión (o una más vieja) no cambia nada', () => {
    expect(reviewTransappCopy(copy, exportOf(copy, copy.fetchedAt), TODAY).status).toBe('unchanged');
    expect(reviewTransappCopy(copy, exportOf(copy, new Date(Date.parse(copy.fetchedAt) - 24 * 3_600_000).toISOString()), TODAY).status).toBe('unchanged');
  });

  it('una línea nueva de la app entra y se nombra', () => {
    // Nombres que la app no usa (80T y 80C ya vienen en la copia del 17-12-2026): así la línea es nueva con cualquier copia.
    expect(copy.routes.some((r) => r.name === '99T' || r.name === '99C')).toBe(false);
    const next = exportOf(copy);
    const outbound = copy.routes.filter((r) => r.name === '80J').map((r) => ({ ...r, name: '99T', shape: '99T_I' }));
    const inbound = copy.routes.filter((r) => r.name === '80Q').map((r) => ({ ...r, name: '99C', shape: '99C_R' }));
    expect(outbound.length * inbound.length).toBeGreaterThan(0);
    next.routes.push(...outbound, ...inbound);
    next.shapes = { ...copy.shapes, '99T_I': copy.shapes[copy.routes.find((r) => r.name === '80J')!.shape!], '99C_R': copy.shapes[copy.routes.find((r) => r.name === '80Q')!.shape!] };
    const review = reviewTransappCopy(copy, next, TODAY);
    expect(review).toMatchObject({ status: 'accepted', problems: [], addedServices: ['99C:R', '99T:I'], removedServices: [] });
    const text = formatTransappCopy(copyFromExport(next));
    expect(text.split('\n').filter((line) => line.startsWith('{"name":"99T"'))).toHaveLength(outbound.length);
  });

  it('si faltan servicios de golpe, sigue la copia de antes', () => {
    const next = exportOf(copy);
    next.routes = next.routes.filter((r) => !r.name.startsWith('2'));
    const review = reviewTransappCopy(copy, next, TODAY);
    expect(review.status).toBe('rejected');
    expect(review.removedServices.length).toBeGreaterThan(new Set(copy.routes.map((r) => `${r.name}:${r.direction}`)).size * MAX_LOST_SHARE);
    expect(review.problems[0]).toMatch(/^faltan \d+ de \d+ servicios/);
  });

  it('unos pocos servicios menos sí pasan', () => {
    const next = exportOf(copy);
    next.routes = next.routes.filter((r) => r.name !== '02A');
    const review = reviewTransappCopy(copy, next, TODAY);
    expect(review.status).toBe('accepted');
    expect(review.removedServices).toEqual(['02A:I']);
  });

  it('si los sábados y domingos desaparecen, no pasa', () => {
    const next = exportOf(copy);
    next.routes = next.routes.filter((r) => r.dayType === 'L');
    const review = reviewTransappCopy(copy, next, TODAY);
    expect(review.status).toBe('rejected');
    expect(review.problems.join(' ')).toMatch(/pierden un tipo de día/);
  });

  it('sin trazado, con paraderos desconocidos o lejos de la zona, no pasa', () => {
    const next = exportOf(copy);
    const shape = next.routes[0].shape!;
    next.shapes = Object.fromEntries(Object.entries(copy.shapes).filter(([id]) => id !== shape));
    next.routes[1] = { ...next.routes[1], stops: [...next.routes[1].stops, 'P99999999'] };
    const used = next.routes[2].stops[0];
    next.stops = copy.stops.map((s) => (s.code === used ? { ...s, lat: -33.45, lon: -70.66 } : s));
    const review = reviewTransappCopy(copy, next, TODAY);
    expect(review.status).toBe('rejected');
    expect(review.problems.join('\n')).toMatch(/recorridos sin trazado/);
    expect(review.problems.join('\n')).toMatch(/paraderos que la lista no trae/);
    expect(review.problems.join('\n')).toMatch(/paraderos fuera de la zona/);
  });

  it('un recorrido sin horario, filas dejadas fuera o un calendario vencido no pasan', () => {
    const noSchedule = exportOf(copy);
    noSchedule.routes[0] = { ...noSchedule.routes[0], schedule: null };
    expect(reviewTransappCopy(copy, noSchedule, TODAY).problems.join(' ')).toMatch(/recorrido inválido/);

    const dropped = { ...exportOf(copy), dropped: 3 };
    expect(reviewTransappCopy(copy, dropped, TODAY)).toMatchObject({ status: 'rejected' });

    expect(reviewTransappCopy(copy, exportOf(copy), AFTER_CALENDAR).problems).toEqual([`el calendario terminó el ${CALENDAR_END}`]);
  });
});
