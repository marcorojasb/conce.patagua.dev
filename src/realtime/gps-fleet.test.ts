import { describe, expect, it } from 'vitest';
import { gpsFleetFixture } from './gps-fleet.fixtures';
import { parseElectricPlates, parseGpsFleet } from './gps-fleet';

const NOW = Date.parse('2026-12-08T19:00:00Z');

describe('parseGpsFleet', () => {
  it('lee la cuenta del recolector: totales, líneas y recorridos', () => {
    const fleet = parseGpsFleet(gpsFleetFixture(NOW))!;
    expect(fleet.generatedAt).toBe('2026-12-08T18:00:00.000Z');
    expect(fleet.days).toBe(14);
    expect(fleet.universal).toBe(60);
    expect(fleet.lines[0]).toEqual({ line: '22', operator: 'Buses San Pedro', vehicles: 50, universal: 14 });
    expect(fleet.routes.get('22XE')).toEqual({ vehicles: 15, universal: 14 });
    expect(fleet.routes.get('80KH')).toBeUndefined();
    expect(fleet.access.get('18PY')).toEqual([
      { days: 4, withAccess: 4, blocks: 281, blocksWithAccess: 224 },
      { days: 1, withAccess: 0, blocks: 70, blocksWithAccess: 0 },
      { days: 3, withAccess: 0, blocks: 173, blocksWithAccess: 0 },
    ]);
    expect(fleet.access.get('80JQ')?.[0]).toEqual({ days: 4, withAccess: 0, blocks: 585, blocksWithAccess: 0 });
  });

  it('sin `access` (el recolector de antes) no hay días, y los que no calzan quedan fuera', () => {
    const { access: _, ...old } = gpsFleetFixture(NOW);
    expect(parseGpsFleet(old)!.access.size).toBe(0);
    const fleet = parseGpsFleet({
      ...gpsFleetFixture(NOW),
      access: {
        '22XE': [[4, 4, 261, 261], [1, 1, 56, 56], [3, 3, 134, 134]],
        '10AN': [[4, 5, 278, 74], [1, 0, 71, 0], [3, 1, 155, 7]],
        '10BO': [[4, 0, 272, 0], [1, 0, 67, 0]],
        '10CP': [[4, 0, 275, 0], [1, 0, 71, 0], [3, 0, 162, -1]],
      },
    })!;
    expect([...fleet.access.keys()]).toEqual(['22XE']);
  });

  it('sin cuenta (el recolector no la ha hecho o venció) no hay nada que mostrar', () => {
    expect(parseGpsFleet({ network: 'x', generatedAt: null, days: 14, vehicles: 0, universal: 0, lines: [], routes: {} })).toBeNull();
    expect(parseGpsFleet({ ...gpsFleetFixture(NOW), vehicles: 0 })).toBeNull();
    expect(parseGpsFleet(null)).toBeNull();
    expect(parseGpsFleet([])).toBeNull();
  });

  it('deja fuera las filas que no calzan', () => {
    const fleet = parseGpsFleet({
      ...gpsFleetFixture(NOW),
      lines: [{ line: '22', vehicles: 5, universal: 6 }, { line: 22, vehicles: 5, universal: 1 }, { line: '30', vehicles: 4, universal: 1 }],
      routes: { '22XE': [5, 6], '30ZH': [4, 1], '42FW': [3], '42UH': ['3', 1] },
    })!;
    expect(fleet.lines).toEqual([{ line: '30', operator: '', vehicles: 4, universal: 1 }]);
    expect([...fleet.routes.keys()]).toEqual(['30ZH']);
  });

  it('lee `power`, los días con alguna eléctrica, igual que `access`', () => {
    const fleet = parseGpsFleet(gpsFleetFixture(NOW))!;
    expect([...fleet.power.keys()].sort()).toEqual(['10JL', '30ZH']);
    expect(fleet.power.get('30ZH')?.[0]).toEqual({ days: 3, withAccess: 3, blocks: 210, blocksWithAccess: 204 });
    const { power: _, ...old } = gpsFleetFixture(NOW);
    expect(parseGpsFleet(old)!.power.size).toBe(0);
  });
});

describe('parseElectricPlates', () => {
  it('las patentes de las eléctricas que andan, solo las que parecen patentes', () => {
    expect([...parseElectricPlates(gpsFleetFixture(NOW))!].sort()).toEqual(['PRUE10', 'PRUE56']);
    expect([...parseElectricPlates({ electricPlates: ['abcd12', 'LCK6850', '', 42, 'VPRL54'] })!].sort()).toEqual(['ABCD12', 'VPRL54']);
  });

  it('sin la lista (el recolector recién partió o es el de antes), no se sabe: null', () => {
    expect(parseElectricPlates({ electricPlates: null })).toBeNull();
    expect(parseElectricPlates({})).toBeNull();
    expect(parseElectricPlates(null)).toBeNull();
    expect(parseElectricPlates({ electricPlates: [] })!.size).toBe(0);
  });
});
