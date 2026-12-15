import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { SERVICE_NOTICES } from '@/data/service-notices';
import { cutBetween, detourDrawings, noticeDetoursToDraw, noticeDrawing, SAME_STREET_M, withoutOverlap, type DetourView } from '@/lib/detour-map';
import { distanceMeters, distanceToPathMeters } from '@/lib/geo';
import { resolveGpsDetours } from '@/lib/gps-detours';
import { parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture } from '@/realtime/gps-detours.fixtures';
import { FERIA_SUNDAY, FERIAS_FIXTURE, gpsFeriaDetoursFixture } from '@/realtime/gps-detours-feria.fixtures';
import { parseOfficialNotices } from '@/realtime/official-notices';
import { gpsPodaDetoursFixture, officialNoticesFixture, PODA_NOTICE, PODA_SATURDAY } from '@/realtime/official-notices.fixtures';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import type { LatLngTuple } from '@/types/transport';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

const MAY = Date.parse('2026-05-12T11:00:00-04:00');
const ALL: DetourView = { kind: 'all' };
const stop = (id: string) => `gtfs-stop-${id}`;
const at = (id: string): LatLngTuple => {
  const s = GTFS_STOPS.find((x) => x.id === stop(id))!;
  return [s.lat, s.lng];
};
const routeId = (code: string) => routes.ROUTES.find((r) => r.code === code)!.id;
const sections = () => resolveGpsDetours(parseGpsDetours(gpsDetoursFixture(MAY))!, routes.ROUTES, MAY);
const meters = (path: readonly LatLngTuple[]) => path.slice(1).reduce((sum, p, i) => sum + distanceMeters(path[i], p), 0);
/** Lo más lejos que queda un punto de los trazados dibujados. */
const awayFrom = (points: readonly LatLngTuple[], paths: readonly LatLngTuple[][]) =>
  Math.max(...points.map((p) => Math.min(...paths.map((path) => distanceToPathMeters(p, path)))));
/** Un trazado recto de `n` puntos cada `step` grados de longitud, corrido `north` grados al norte. */
const line = (n: number, step: number, north = 0, west = 0): LatLngTuple[] =>
  Array.from({ length: n }, (_, i) => [-36.82 + north, -73.05 + west + i * step]);

describe('desvíos en el mapa', () => {
  it('con la ficha de avisos se dibujan los que siguen, también el que se repite otros días; el que terminó, no', () => {
    const drawings = detourDrawings(sections(), routes.ROUTES, ALL);
    expect(drawings.map((d) => d.id.split('@')[0])).toEqual(['39600', '39660', '91164', '39547']);
    // Lientur trae la calle por donde van (por Freire y Paicaví); los otros, no.
    expect(drawings.map((d) => d.streets.length)).toEqual([1, 0, 0, 0]);
  });

  it('el tramo saltado pasa por los paraderos por donde no pasan, y las puntas no son paraderos saltados', () => {
    const [lientur] = detourDrawings(sections(), routes.ROUTES, ALL);
    expect(lientur.stops).toHaveLength(6);
    expect(awayFrom(lientur.stops, lientur.skipped)).toBeLessThan(40);
    // Las puntas del tramo, como lo dice la ficha: no las de cada línea, que llegan a cientos de metros.
    expect(lientur.ends).toEqual([at('39599'), at('37506')]);
    // La calle sale de Lientur esq. Freire y llega a O'Higgins esq. Orompello.
    const [street] = lientur.streets;
    expect(distanceMeters(street[0], at('39599'))).toBeLessThan(60);
    expect(distanceMeters(street[street.length - 1], at('37506'))).toBeLessThan(60);
    // Encuadra todo lo dibujado.
    expect(lientur.bounds).toEqual(expect.arrayContaining([...lientur.stops, ...lientur.ends, ...street]));
  });

  it('las 27 líneas de Lientur no se dibujan encimadas: cada una agrega solo lo suyo', () => {
    const [section] = sections();
    const [lientur] = detourDrawings([section], routes.ROUTES, ALL);
    // Cada línea por separado, sumadas, contra lo dibujado.
    const each = section.lines.flatMap((l) => detourDrawings([{ ...section, lines: [l], paths: [] }], routes.ROUTES, ALL));
    const separate = each.reduce((sum, d) => sum + d.skipped.reduce((s, p) => s + meters(p), 0), 0);
    const drawn = lientur.skipped.reduce((sum, p) => sum + meters(p), 0);
    expect(drawn).toBeLessThan(separate / 4);
    // Y no se pierde nada: todo lo que salta cada línea queda cerca de lo dibujado.
    for (const d of each) expect(awayFrom(d.skipped.flat(), lientur.skipped)).toBeLessThan(SAME_STREET_M + 15);
  });

  it('un desvío por una feria libre de hoy dibuja la feria: su tramo de calle o, sin tramo, su punto, y la encuadra', () => {
    const sunday = Date.parse(FERIA_SUNDAY);
    const found = resolveGpsDetours(parseGpsDetours(gpsFeriaDetoursFixture())!, routes.ROUTES, sunday, SERVICE_NOTICES, FERIAS_FIXTURE);
    const drawings = detourDrawings(found, routes.ROUTES, ALL);
    const byFeria = new Map(drawings.map((d) => [d.id.split('@')[0], d.feria] as const));
    // Penco no es por una feria (la de Penco es el sábado); Reconquista, por la Hualpén 3, que no tiene tramo: su punto.
    expect(byFeria.get('50017')).toBeNull();
    const reconquista = [...byFeria.entries()].find(([, f]) => f?.id === 985)![1]!;
    expect(reconquista.path).toBeNull();
    // San Pedro de la Costa: su tramo de Av. Central, el mismo en los dos tramos del desvío.
    const costa = drawings.filter((d) => d.feria?.id === 961);
    expect(costa).toHaveLength(2);
    for (const d of costa) {
      expect(d.feria!.path!.length).toBeGreaterThan(1);
      expect(d.bounds).toEqual(expect.arrayContaining(d.feria!.path!));
    }
    // Sin ferias, ningún desvío trae una.
    const plain = detourDrawings(resolveGpsDetours(parseGpsDetours(gpsFeriaDetoursFixture())!, routes.ROUTES, sunday), routes.ROUTES, ALL);
    expect(plain.every((d) => d.feria === null)).toBe(true);
  });

  it('un desvío con aviso oficial dibuja el aviso, sus lugares y sus calles, sin encuadrarlo', () => {
    const saturday = Date.parse(PODA_SATURDAY);
    const [poda] = parseOfficialNotices(officialNoticesFixture())!;
    const found = resolveGpsDetours(parseGpsDetours(gpsPodaDetoursFixture())!, routes.ROUTES, saturday, SERVICE_NOTICES, [], [poda]);
    const drawings = detourDrawings(found, routes.ROUTES, ALL);
    const withNotice = drawings.filter((d) => d.notice);
    // Los dos de Abdón Cifuentes, con los dos puntos del mapa de su ficha; el de Brasil esq. Talcahuano terminó y no se dibuja.
    expect(withNotice.map((d) => d.id.split('@')[0])).toEqual(['39537', '40193']);
    for (const d of withNotice) expect(d.notice).toEqual({ id: PODA_NOTICE.id, points: PODA_NOTICE.points, lines: [] });
    expect(drawings.filter((d) => !d.notice)).toHaveLength(2);
    // Un aviso por sus calles: sus líneas, sin las de un punto. Una corrida puede cruzar media ciudad: el encuadre es el del desvío.
    const far: LatLngTuple[] = [[-36.75, -73.0], [-36.7, -72.95]];
    const [lined] = detourDrawings([{ ...found[0], notice: { ...poda, points: [], lines: [far, [far[0]]] } }], routes.ROUTES, ALL);
    expect(lined.notice).toEqual({ id: poda.id, points: [], lines: [far] });
    expect(lined.bounds).toEqual(withNotice[0].bounds);
    expect(lined.bounds).not.toEqual(expect.arrayContaining([far[1]]));
    // Un aviso sin lugar no se dibuja.
    expect(detourDrawings([{ ...found[0], notice: { ...poda, points: [], lines: [] } }], routes.ROUTES, ALL)[0].notice).toBeNull();
  });

  it('un corte avisado solo, sin desvío: el aviso y el encuadre en él', () => {
    const [poda] = parseOfficialNotices(officialNoticesFixture())!;
    expect(noticeDrawing(poda)).toEqual({
      id: `aviso:${poda.id}`,
      skipped: [],
      streets: [],
      stops: [],
      ends: [],
      feria: null,
      notice: { id: poda.id, points: PODA_NOTICE.points, lines: [] },
      bounds: PODA_NOTICE.points,
    });
    // Con su calle: la calle entra al encuadre; una línea de un punto no.
    const street: LatLngTuple[] = [[-36.79, -73.05], [-36.791, -73.049]];
    expect(noticeDrawing({ id: 'calle', points: [], lines: [street, [street[0]]] })).toMatchObject({ notice: { lines: [street] }, bounds: street });
    expect(noticeDrawing({ id: 'nada', points: [], lines: [[street[0]]] })).toBeNull();
  });

  it('con la ficha de una línea, solo sus desvíos y, con un sentido elegido, solo ese', () => {
    const all = sections();
    const view = (code: string, directionId: 0 | 1 | null): DetourView => ({ kind: 'route', routeId: routeId(code), directionId });
    // La 14U deja Lientur en Freire: con la calle.
    const [line14] = detourDrawings(all, routes.ROUTES, view('14ZU', null));
    expect(line14).toMatchObject({ streets: [expect.any(Array)] });
    expect(line14.stops).toEqual(['39600', '37496', '45064'].map(at));
    expect(detourDrawings(all, routes.ROUTES, view('14ZU', 1))).toHaveLength(1);
    expect(detourDrawings(all, routes.ROUTES, view('14ZU', 0))).toEqual([]);
    // La 70I lo deja antes (no en Freire): no va en el grupo de la calle.
    expect(detourDrawings(all, routes.ROUTES, view('70I', 0))[0].streets).toEqual([]);
    // En la ficha de la línea, sus propias puntas: la 43T deja el recorrido en Vilumilla esq. Maipú y lo retoma en Freire esq. Castellón.
    const [line43] = detourDrawings(all, routes.ROUTES, view('43JT', 1));
    expect(line43.ends).toEqual([at('40831'), at('39624')]);
    expect(distanceMeters(line43.skipped[0][0], at('40831'))).toBeLessThan(30);
    // La 71I va desviada en sus dos sentidos, en Hualpencillo.
    expect(detourDrawings(all, routes.ROUTES, view('71ZI', null))[0].stops).toHaveLength(7);
    // La de La Reconquista terminó: nada que dibujar.
    expect(detourDrawings(all, routes.ROUTES, view('44AB', null))).toEqual([]);
  });

  it('con la ficha de un paradero, las líneas que se lo saltan', () => {
    const all = sections();
    const [galvarino] = detourDrawings(all, routes.ROUTES, { kind: 'stop', stopId: stop('37496') });
    expect(galvarino.streets).toHaveLength(1);
    // Tribunales solo se lo salta la 43T: sus paraderos, sin la calle de las otras.
    const [tribunales] = detourDrawings(all, routes.ROUTES, { kind: 'stop', stopId: stop('49496') });
    expect(tribunales.streets).toEqual([]);
    expect(tribunales.stops).toEqual(['39600', '37496', '45064', '49496', '49497'].map(at));
    // Sus puntas no son las del tramo: va de su primer a su último paradero saltado, sin puntas.
    expect(tribunales.ends).toEqual([]);
    expect(distanceMeters(tribunales.skipped[0][0], at('39600'))).toBeLessThan(30);
    expect(detourDrawings(all, routes.ROUTES, { kind: 'stop', stopId: stop('45011') })).toEqual([]);
  });

  it('un aviso curado se dibuja del primer al último paradero por donde no pasan, sin calle ni puntas', () => {
    const virgen = SERVICE_NOTICES.find((n) => n.id === 'cerro-la-virgen-2026')!;
    const detours = noticeDetoursToDraw([virgen], routes.ROUTES);
    expect(detours).toHaveLength(virgen.detours.filter((d) => d.lines.length > 0 && d.skippedStops.length > 0).length);
    for (const detour of detours) {
      for (const l of detour.lines) {
        const direction = routes.ROUTES.find((r) => r.id === l.routeId)!.directions!.find((d) => d.directionId === l.directionId)!;
        const order = direction.stops.map((s) => s.id);
        // Solo paraderos de ese sentido, en su orden.
        expect(l.stopIds.map((id) => order.indexOf(id))).toEqual([...l.stopIds.map((id) => order.indexOf(id))].sort((a, b) => a - b));
        expect(l).toMatchObject({ fromStopId: null, toStopId: null });
      }
    }
    const [drawing] = detourDrawings(detours, routes.ROUTES, ALL);
    expect(drawing.streets).toEqual([]);
    expect(drawing.ends).toEqual([]);
    expect(drawing.skipped.length).toBeGreaterThan(0);
    expect(awayFrom(drawing.stops, drawing.skipped)).toBeLessThan(40);
  });

  it('corta el trazado donde caen los paraderos, sin cola hacia atrás', () => {
    // Una calle recta con vértices cada ~89 m (0,001° de longitud); los paraderos a un lado, a ~11 m.
    const street = line(5, 0.001);
    const cut = cutBetween(street, [-36.8199, -73.0497], [-36.8199, -73.0472]);
    expect(cut[0][1]).toBeCloseTo(-73.0497, 6);
    expect(cut[0][0]).toBeCloseTo(-36.82, 6);
    expect(cut.at(-1)![1]).toBeCloseTo(-73.0472, 6);
    // Solo hacia adelante: nada antes del primero ni después del segundo.
    expect(cut.map((p) => p[1])).toEqual([...cut.map((p) => p[1])].sort((a, b) => a - b));
    expect(cut).toHaveLength(4);
    // El segundo nunca antes que el primero, aunque el trazado vuelva a pasar cerca.
    const loop: LatLngTuple[] = [...street, [-36.8195, -73.046], [-36.8195, -73.05]];
    expect(cutBetween(loop, [-36.8199, -73.0472], [-36.8196, -73.0497]).length).toBeGreaterThan(3);
  });

  it('de trazados encimados queda el primero entero y de los demás lo que agregan', () => {
    const step = 0.0002; // ~18 m de longitud
    const base = line(20, step);
    // Corrido ~6 m al norte (la misma calle, otra fuente) y 5 puntos más largo hacia el oriente.
    const longer = line(25, step, 0.00005);
    // Otra calle, ~110 m al norte.
    const other = line(10, step, 0.001);
    const out = withoutOverlap([base, longer, other]);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual(base);
    // Lo que agrega el segundo: desde la punta del primero (con el punto de empalme) hasta su fin.
    expect(meters(out[1])).toBeGreaterThan(80);
    expect(meters(out[1])).toBeLessThan(5 * 18 + 30);
    expect(out[1].at(-1)).toEqual(longer.at(-1));
    expect(meters(out[2])).toBeCloseTo(meters(other), 0);
    // Uno que agrega menos de 30 m no se dibuja.
    expect(withoutOverlap([base, line(21, step, 0.00005)])).toEqual([base]);
    expect(withoutOverlap([])).toEqual([]);
  });
});
