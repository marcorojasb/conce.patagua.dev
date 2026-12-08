import { describe, expect, it } from 'vitest';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '@/data/biotren.generated';
import { BIOTREN_FARE_ZONE, BIOTREN_ZONE_FARES } from '@/data/biotren-fares';
import { BIOTREN_ADULT_RANGE, biotrenFare, biotrenFareZone } from './biotren-fares';

const byName = (name: string) => {
  const stop = [...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS].find((s) => s.name === name);
  if (!stop) throw new Error(`sin estación ${name}`);
  return stop.id;
};

describe('biotrenFare', () => {
  it('toda estación de L1 y L2 tiene zona, y no hay zonas de estaciones que ya no existen', () => {
    const ids = new Set([...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS].map((s) => s.id));
    for (const id of ids) expect(biotrenFareZone(id), id).not.toBeNull();
    expect(Object.keys(BIOTREN_FARE_ZONE).sort()).toEqual([...ids].sort());
  });

  it('la matriz es de 10 × 10, simétrica y sin valores en la diagonal', () => {
    expect(BIOTREN_ZONE_FARES).toHaveLength(10);
    BIOTREN_ZONE_FARES.forEach((row, i) => {
      expect(row).toHaveLength(10);
      row.forEach((cell, j) => {
        if (i === j) expect(cell).toBeNull();
        else expect(cell).toEqual(BIOTREN_ZONE_FARES[j][i]);
      });
    });
  });

  it('hacia Concepción calza con la tabla de EFE del reajuste 2026', () => {
    const toConcepcion = {
      Hualqui: 550,
      Chiguayante: 510,
      'Lorenzo Arenas': 420,
      'UTF Santa María': 500,
      'Mercado de Talcahuano': 540,
      'Juan Pablo II': 570,
      'Lomas Coloradas': 570,
      'Hito Galvarino': 850,
      Huinca: 850,
      Coronel: 880,
    };
    for (const [name, adult] of Object.entries(toConcepcion)) {
      expect(biotrenFare(byName(name), byName('Concepción'))?.adult, name).toBe(adult);
    }
  });

  it('cobra lo mismo en los dos sentidos y entre estaciones fuera de Concepción', () => {
    expect(biotrenFare(byName('Chiguayante'), byName('El Arenal'))).toEqual({ adult: 550, student: 180, senior: 280 });
    expect(biotrenFare(byName('El Arenal'), byName('Chiguayante'))).toEqual({ adult: 550, student: 180, senior: 280 });
    // Hualqui (L1) ↔ Coronel (L2), con transbordo en Concepción: un solo pasaje, el más caro de la red.
    expect(biotrenFare(byName('Hualqui'), byName('Coronel'))).toEqual({ adult: 970, student: 320, senior: 490 });
  });

  it('dentro de una zona solo da el par que EFE publica', () => {
    expect(biotrenFare(byName('Concepción'), byName('Lorenzo Arenas'))).toEqual({ adult: 420, student: null, senior: null });
    expect(biotrenFare(byName('Chiguayante'), byName('La Leonera'))).toBeNull();
    expect(biotrenFare(byName('Coronel'), byName('Coronel'))).toBeNull();
  });

  it('nada si alguna no es estación del Biotrén', () => {
    expect(biotrenFare('gtfs-stop-1234', byName('Concepción'))).toBeNull();
    expect(biotrenFareZone('gtfs-stop-1234')).toBeNull();
  });

  it('rango adulto de la red', () => {
    expect(BIOTREN_ADULT_RANGE).toEqual({ min: 420, max: 970 });
  });
});
