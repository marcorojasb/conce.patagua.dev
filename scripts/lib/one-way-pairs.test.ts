import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LatLng } from './geo.ts';
import { chainsWith, pairOneWayDirections, sharedStreetMeters, type OneWayDirection } from './one-way-pairs.ts';
import { decodePolyline, parseTransappCopy } from './transapp-gtfs.ts';

const copy = parseTransappCopy(JSON.parse(readFileSync(resolve('data/transapp/gtfs.json'), 'utf8')));

/** Un sentido de la copia de Transapp, con el color y la empresa que les da el GTFS de la DTPR. */
function transapp(ref: string, colour: string, operator = 'Las Galaxias'): OneWayDirection {
  const row = copy.routes.find((r) => r.name === ref)!;
  return { ref, directionId: row.direction === 'I' ? 0 : 1, operator, colour, path: decodePolyline(copy.shapes[row.shape]) };
}

/** Un trazado recto hacia el este desde `start`, de `km` kilómetros (o hacia el oeste con km negativo). */
function line(start: LatLng, km: number): LatLng[] {
  const points: LatLng[] = [];
  for (let i = 0; i <= 10; i++) points.push([start[0], start[1] + (km * i) / 10 / 89]);
  return points;
}

describe('pairOneWayDirections', () => {
  it('junta los sentidos de la 80 como los nombra la DTPR: 80JQ, 80KH y 80LZ', () => {
    // Colores del GTFS de la DTPR; el reparto sale de las calles aunque los colores no estuvieran.
    const withColour = [
      transapp('80J', '#ce5504'),
      transapp('80K', '#0071ca'),
      transapp('80L', '#0d7215'),
      transapp('80Q', '#ce5504'),
      transapp('80H', '#0071ca'),
      transapp('80Z', '#0d7215'),
    ];
    expect(pairOneWayDirections(withColour).map((p) => p.ref)).toEqual(['80JQ', '80KH', '80LZ']);
    const withoutColour = withColour.map(({ colour: _colour, ...rest }) => rest);
    expect(pairOneWayDirections(withoutColour).map((p) => p.ref)).toEqual(['80JQ', '80KH', '80LZ']);
  });

  it('el tramo que la 80J hace y la 80K no lo vuelve a hacer la 80Q, no la 80H', () => {
    const [j, k, q, h] = ['80J', '80K', '80Q', '80H'].map((ref) => transapp(ref, ''));
    const jq = sharedStreetMeters(j.path, q.path) + sharedStreetMeters(q.path, j.path);
    const jh = sharedStreetMeters(j.path, h.path) + sharedStreetMeters(h.path, j.path);
    const kh = sharedStreetMeters(k.path, h.path) + sharedStreetMeters(h.path, k.path);
    const kq = sharedStreetMeters(k.path, q.path) + sharedStreetMeters(q.path, k.path);
    expect(jq + kh).toBeGreaterThan(jh + kq + 3000);
  });

  it('no junta sentidos que no vuelven al mismo lugar (la 70 y la 11C con la 11M)', () => {
    const seventy = [
      transapp('70I', '#613fa6', 'Las Bahías'),
      transapp('70F', '#613fa6', 'Las Bahías'),
      transapp('70J', '#b38800', 'Las Bahías'),
      transapp('70G', '#b38800', 'Las Bahías'),
    ];
    expect(pairOneWayDirections(seventy)).toEqual([]);
    const eleven = [transapp('11C', '#12ad6d', 'Vía Futuro'), transapp('11M', '#12ad6d', 'Vía Futuro')];
    expect(chainsWith(eleven[0].path, eleven[1].path)).toBe(false);
    expect(pairOneWayDirections(eleven)).toEqual([]);
  });

  it('pide la misma línea, la misma empresa, el mismo color y una ida con un regreso', () => {
    const out = line([-36.8, -73.05], 5);
    const back = [...out].reverse();
    const base = { ref: '99A', directionId: 0 as const, operator: 'X', colour: '#111111', path: out };
    const inbound = { ref: '99B', directionId: 1 as const, operator: 'X', colour: '#111111', path: back };
    expect(pairOneWayDirections([base, inbound]).map((p) => p.ref)).toEqual(['99AB']);
    expect(pairOneWayDirections([base, { ...inbound, ref: '98B' }])).toEqual([]);
    expect(pairOneWayDirections([base, { ...inbound, operator: 'Y' }])).toEqual([]);
    expect(pairOneWayDirections([base, { ...inbound, colour: '#222222' }])).toEqual([]);
    expect(pairOneWayDirections([base, { ...inbound, directionId: 0 }])).toEqual([]);
    // Una variante «-Y» o un código de tres cifras no tiene la forma de un par.
    expect(pairOneWayDirections([{ ...base, ref: '99A-Y' }, inbound])).toEqual([]);
    expect(pairOneWayDirections([{ ...base, ref: '401' }, { ...inbound, ref: '402' }])).toEqual([]);
    // Ni si el código del par ya es de otro recorrido.
    expect(pairOneWayDirections([base, inbound], new Set(['99AB']))).toEqual([]);
  });

  it('una micro tiene que poder encadenarlos en las dos puntas', () => {
    const out = line([-36.8, -73.05], 5);
    const farBack = line([-36.8, -73.05 + 5 / 89 + 0.004], -5); // empieza ~350 m más allá del final de la ida
    expect(chainsWith(out, farBack)).toBe(false);
    const nearBack = line([-36.8, -73.05 + 5 / 89 + 0.001], -5.08); // ~90 m en cada punta
    expect(chainsWith(out, nearBack)).toBe(true);
  });
});
