import { describe, expect, it } from 'vitest';
import { ROUTES_BY_ID } from '@/data/routes';
import { biotrenFare } from '@/lib/biotren-fares';
import { fareSystem, tripFare, type FareLeg } from '@/lib/trip-fares';

const stop = (id: string, lat = -36.82) => ({ id, lat });
const urban = (from: string, to: string): FareLeg => ({ system: 'urbano', board: stop(from), alight: stop(to) });

describe('fareSystem', () => {
  it('reconoce cada red por su nombre', () => {
    expect(fareSystem({ type: 'biotren', network: undefined })).toBe('biotren');
    expect(fareSystem({ type: 'micro', network: undefined })).toBe('urbano');
    expect(fareSystem({ type: 'micro', network: 'Interurbano Santa Juana' })).toBe('santa-juana');
    expect(fareSystem({ type: 'micro', network: 'Interurbano Tomé' })).toBe('tome');
    expect(fareSystem({ type: 'micro', network: 'Interurbano Lota' })).toBe('lota');
    expect(fareSystem({ type: 'micro', network: 'Interurbano Florida' })).toBe('otro');
  });
});

describe('tripFare', () => {
  it('cada micro se paga aparte: dos urbanas son dos pasajes', () => {
    const fare = tripFare([urban('a', 'b'), urban('b', 'c')], [false, false]);
    expect(fare.parts).toHaveLength(2);
    expect(fare.total).toEqual({ adult: 1160, student: 380, senior: 580 });
  });

  it('L2 con L1 sin salir de la estación es un solo pasaje, de la primera a la última; caminando, son dos', () => {
    const [l1, l2] = [ROUTES_BY_ID.get('bt-l1')!, ROUTES_BY_ID.get('bt-l2')!];
    const coronel = l2.stops[0];
    const concepcion = l2.stops.at(-1)!;
    const talcahuano = l1.stops.at(-1)!;
    const legs: FareLeg[] = [
      { system: 'biotren', board: coronel, alight: concepcion },
      { system: 'biotren', board: concepcion, alight: talcahuano },
    ];
    const once = tripFare(legs, [false, false]);
    expect(once.parts).toEqual([{ system: 'biotren', legs: [0, 1], amounts: biotrenFare(coronel.id, talcahuano.id) }]);
    expect(once.total.adult).toBe(biotrenFare(coronel.id, talcahuano.id)?.adult);
    expect(tripFare(legs, [false, true]).parts).toHaveLength(2);
  });

  it('Santa Juana y Tomé con su tarifa; Tomé hacia Dichato más caro y un tramo corto sin monto; sin monto publicado, el total no se inventa', () => {
    expect(tripFare([{ system: 'santa-juana', board: stop('sj'), alight: stop('c') }]).total).toEqual({ adult: 1000, student: 330, senior: 0 });
    expect(tripFare([{ system: 'tome', board: stop('t', -36.62), alight: stop('c') }]).total.adult).toBe(780);
    expect(tripFare([{ system: 'tome', board: stop('d', -36.54), alight: stop('c') }]).total.adult).toBe(830);
    // Un tramo que no llega a Tomé se cobra por tramo, sin monto publicado.
    expect(tripFare([{ system: 'tome', board: stop('p', -36.74), alight: stop('c') }]).total.adult).toBeNull();
    const lota = tripFare([{ system: 'lota', board: stop('l'), alight: stop('c') }, urban('c', 'u')], [false, false]);
    expect(lota.total.adult).toBeNull();
    expect(lota.known.adult).toBe(580);
  });
});
