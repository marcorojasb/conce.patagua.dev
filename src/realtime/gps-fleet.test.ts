import { describe, expect, it } from 'vitest';
import { gpsFleetFixture } from './gps-fleet.fixtures';
import { parseGpsFleet } from './gps-fleet';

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
});
