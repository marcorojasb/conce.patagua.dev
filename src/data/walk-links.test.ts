import { describe, expect, it } from 'vitest';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '@/data/biotren.generated';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { WALK_FACTORS, WALK_LINKS, WALK_LINKS_META, WALK_STOP_IDS } from '@/data/walk-links.generated';
import { distanceMeters } from '@/lib/geo';
import { DEFAULT_WALK_FACTOR, streetWalkFrom } from '@/lib/street-walk';
import { WALK_RINGS_M, WALK_SECTORS, decodeWalkTables } from '@/lib/walk-codec';

const tables = decodeWalkTables(WALK_STOP_IDS, WALK_FACTORS, WALK_LINKS);
const walk = streetWalkFrom(tables, WALK_LINKS_META.defaultFactor);
const stopById = new Map([...GTFS_STOPS, ...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS].map((s) => [s.id, s]));

describe('walk-links.generated', () => {
  it('tiene el largo que dice su formato', () => {
    expect(WALK_FACTORS.length).toBe(WALK_STOP_IDS.length * WALK_SECTORS * WALK_RINGS_M.length);
    expect(WALK_LINKS.split(',').length).toBe(WALK_STOP_IDS.length);
    expect(WALK_LINKS_META.stops).toBe(WALK_STOP_IDS.length);
  });

  it('cubre los paraderos del visor y todas las estaciones del Biotrén (si no, falta correr sync:walks)', () => {
    const missing = GTFS_STOPS.filter((s) => !tables.index.has(s.id));
    expect(missing.length / GTFS_STOPS.length).toBeLessThan(0.01);
    for (const station of [...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS]) expect(tables.index.has(station.id), station.name).toBe(true);
    expect(WALK_LINKS_META.snapped / WALK_LINKS_META.stops).toBeGreaterThan(0.95);
  });

  it('el factor típico de la red es el que usa el visor mientras bajan los datos', () => {
    expect(Math.abs(WALK_LINKS_META.defaultFactor - DEFAULT_WALK_FACTOR)).toBeLessThanOrEqual(0.05);
  });

  it('la estimación de A o B al paradero erra poco contra la caminata exacta', () => {
    expect(WALK_LINKS_META.check.pairs).toBeGreaterThan(10_000);
    expect(WALK_LINKS_META.check.p50).toBeLessThan(40);
    expect(WALK_LINKS_META.check.p90).toBeLessThan(160);
    // Y bastante menos que la línea recta.
    expect(WALK_LINKS_META.check.p90).toBeLessThan(WALK_LINKS_META.check.straightP90 / 2);
  });

  it('de 900 m a 2 km también, y mejor que con el último anillo de antes (900 m)', () => {
    const { far } = WALK_LINKS_META.check;
    expect(far.pairs).toBeGreaterThan(2_000);
    expect(far.p90).toBeLessThan(600);
    expect(far.p90).toBeLessThan(far.beforeP90);
    // Quedarse 500 m o más corto (un río o una vía sin paso de por medio) es lo que más daña: lo da por cerca.
    expect(far.short500).toBeLessThan(far.short500Before / 2);
  });

  it('no cambia de micro cruzando la vía del tren en Chiguayante en línea recta', () => {
    // «Colón Viejo esq. Estadio Español Oriente» (8 Oriente, al oeste de la vía)
    // y «Estadio Español» (O'Higgins, al este) quedan a ~70 m, pero el cruce
    // más cercano de la vía está a ~500 m: por calles son ~1,2 km.
    const west = stopById.get('gtfs-stop-42293')!;
    const east = stopById.get('gtfs-stop-49288')!;
    expect(distanceMeters([west.lat, west.lng], [east.lat, east.lng])).toBeLessThan(80);
    expect(walk.between(west, east)).toBe(Infinity);
    // Del mismo lado de la vía, O'Higgins con Caupolicán sí sirve.
    const sameSide = stopById.get('gtfs-stop-40951')!;
    const meters = walk.between(sameSide, east);
    expect(meters).toBeGreaterThan(50);
    expect(meters).toBeLessThan(250);
  });

  it('los cambios son simétricos y nunca más cortos que la línea recta', () => {
    let checked = 0;
    tables.links.forEach((neighbors, i) => {
      const a = stopById.get(WALK_STOP_IDS[i]);
      if (!a) return;
      for (const [j, meters] of neighbors) {
        expect(tables.links[j].get(i)).toBe(meters);
        const b = stopById.get(WALK_STOP_IDS[j]);
        if (!b) continue;
        // 10 m de redondeo y lo que se camina hasta la vereda.
        expect(meters + 40).toBeGreaterThanOrEqual(distanceMeters([a.lat, a.lng], [b.lat, b.lng]) * 0.9);
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(20_000);
  });
});
