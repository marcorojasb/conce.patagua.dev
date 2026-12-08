import { describe, expect, it } from 'vitest';
import { FLEET_REGISTRY } from '@/data/fleet-registry.generated';
import type { RegisteredBus } from '@/data/fleet-registry.generated';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { MAKE_COUNTRY, byLine, byMake, compareLineKeys, folioLines, matchesBusQuery, median, modelFamily, yearBands } from './fleet-census';

function bus(plate: string, over: Partial<RegisteredBus>): RegisteredBus {
  return {
    plate,
    routes: [],
    universal: false,
    firstSeen: '2026-12-08',
    lastSeen: '2026-12-08',
    checked: '2026-12-08',
    year: null,
    make: null,
    model: null,
    rntSince: null,
    folio: null,
    folioFleet: null,
    ...over,
  };
}

const BUSES: RegisteredBus[] = [
  bus('AAAA11', { routes: ['30ZH'], universal: true, year: 2025, make: 'Zhongtong', model: 'LCK6850 EVG', rntSince: '2025-04-01', folio: '1', folioFleet: 94 }),
  bus('AAAA12', { routes: ['30BC'], year: 2013, make: 'Mercedes-Benz', model: 'LO 916 45', rntSince: '2013-02-01', folio: '1', folioFleet: 94 }),
  bus('AAAA13', { routes: ['30BC'], year: 2011, make: 'Mercedes-Benz', model: 'LO 916', rntSince: '2011-02-01', folio: '1', folioFleet: 94 }),
  bus('BBBB21', { routes: ['02AD'], year: 2008, make: 'Mercedes-Benz', model: 'LO 915', rntSince: '2008-01-01', folio: '2', folioFleet: 38 }),
  bus('BBBB22', { routes: ['02AD', '30BC'], year: 2026, make: 'Mercedes-Benz', model: 'LO 916', rntSince: '2026-09-22', folio: '2', folioFleet: 38 }),
  bus('CCCC31', { routes: ['B02'], checked: null }),
];

describe('cuentas de la lista de micros', () => {
  it('junta los largos y versiones de un mismo chasis', () => {
    expect(modelFamily('LO 916 45')).toBe('LO 916');
    expect(modelFamily('LO 915 48 AUT')).toBe('LO 915');
    expect(modelFamily('DW9 LO 915')).toBe('LO 915');
    expect(modelFamily('LCK6850 EVG')).toBe('LCK6850 EVG');
  });

  it('mediana de años', () => {
    expect(median([2011, 2013, 2025])).toBe(2013);
    expect(median([2010, 2013])).toBe(2012);
    expect(median([])).toBeNull();
  });

  it('por marca, con país del chasis, modelos y años', () => {
    const [first, second] = byMake(BUSES);
    expect(first).toEqual({
      make: 'Mercedes-Benz',
      country: 'Brasil',
      buses: 4,
      universal: 0,
      models: [['LO 916', 3], ['LO 915', 1]],
      firstYear: 2008,
      lastYear: 2026,
    });
    expect(second).toMatchObject({ make: 'Zhongtong', country: 'China', buses: 1, universal: 1 });
  });

  it('un folio va a la línea donde se vio la mayoría de sus micros', () => {
    expect(folioLines(BUSES)).toEqual(new Map([['1', '30'], ['2', '2']]));
  });

  it('por línea: micros vistas, flota inscrita y nuevas', () => {
    const lines = byLine(BUSES, '2025-01-01');
    expect(lines.map((l) => l.label)).toEqual(['02', '30', 'B0']);
    const thirty = lines.find((l) => l.key === '30');
    expect(thirty).toMatchObject({ name: 'Ruta Las Playas', buses: 4, withRecord: 4, universal: 1, registered: 94, recent: 2, newestYear: 2026 });
    expect(thirty?.topModel).toEqual(['Mercedes-Benz LO 916', 3]);
    expect(lines.find((l) => l.key === 'B0')).toMatchObject({ buses: 1, withRecord: 0, registered: null, medianYear: null });
  });

  it('tramos de año', () => {
    expect(yearBands(BUSES).map((b) => [b.label, b.buses])).toEqual([
      ['2024 o después', 2],
      ['2019 a 2023', 0],
      ['2014 a 2018', 0],
      ['2009 a 2013', 2],
      ['2008 o antes', 1],
    ]);
  });

  it('busca por patente, línea o recorrido', () => {
    const [zhongtong] = BUSES;
    expect(matchesBusQuery(zhongtong, 'aaaa1')).toBe(true);
    expect(matchesBusQuery(zhongtong, '30')).toBe(true);
    expect(matchesBusQuery(zhongtong, 'línea 30')).toBe(true);
    expect(matchesBusQuery(zhongtong, '30zh')).toBe(true);
    expect(matchesBusQuery(zhongtong, '30BC')).toBe(false);
    expect(matchesBusQuery(zhongtong, '02')).toBe(false);
    expect(matchesBusQuery(BUSES[3], '2')).toBe(true);
    expect(matchesBusQuery(zhongtong, '')).toBe(true);
  });

  it('ordena líneas por número y deja las otras al final', () => {
    expect(['B0', '30', '2', '201'].sort(compareLineKeys)).toEqual(['2', '30', '201', 'B0']);
  });
});

describe('lista generada', () => {
  const routes = new Set(GTFS_BUS_ROUTES.map((route) => route.ref));

  it('cada micro tiene una patente válida y solo recorridos del visor', () => {
    for (const item of FLEET_REGISTRY) {
      expect(item.plate).toMatch(/^[A-Z]{2,4}\d{2,4}$/);
      for (const code of item.routes) expect(routes.has(code), `${item.plate}: ${code}`).toBe(true);
    }
  });

  it('las marcas de la lista tienen país del chasis', () => {
    const makes = new Set(FLEET_REGISTRY.map((item) => item.make).filter(Boolean));
    for (const make of makes) expect(MAKE_COUNTRY[make!], make!).toBeDefined();
  });

  it('nunca trae el nombre del responsable del servicio', () => {
    for (const item of FLEET_REGISTRY) expect(Object.keys(item).sort()).toEqual(Object.keys(bus('X', {})).sort());
  });
});
