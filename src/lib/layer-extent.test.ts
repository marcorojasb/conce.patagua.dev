import { describe, expect, it } from 'vitest';
import { INTERURBAN_CORRIDORS } from '@/data/interurban-corridors';
import { RURAL_SERVICES } from '@/data/rural-services';
import { outOfView } from '@/lib/layer-extent';
import type { MapBounds } from '@/lib/map-viewport';

// El centro de Concepción, como queda el mapa al abrir un paradero de la plaza.
const CENTRO: MapBounds = [
  [-36.84, -73.07],
  [-36.81, -73.03],
];
const CORONEL: MapBounds = [
  [-37.04, -73.18],
  [-37.0, -73.13],
];
// Toda la provincia y más.
const REGION: MapBounds = [
  [-37.8, -73.8],
  [-36.3, -72.2],
];

describe('capas de pocas cosas fuera de la vista', () => {
  it('desde Coronel no se ve ningún corredor: dice cuántos y encuadra todos', () => {
    const hidden = outOfView('corridors', CORONEL);
    expect(hidden?.text).toBe(`${INTERURBAN_CORRIDORS.length} corredores fuera de la vista`);
    expect(hidden?.path.length).toBeGreaterThan(INTERURBAN_CORRIDORS.length);
  });

  it('el que sale del centro cuenta como a la vista', () => {
    // El de Florida sale de la plaza; el de Yumbel, de más al oriente.
    expect(outOfView('corridors', CENTRO)?.text).toBe('1 corredor fuera de la vista');
  });

  it('cuenta los servicios rurales en singular o plural', () => {
    const hidden = outOfView('rural', CENTRO);
    expect(hidden?.text).toMatch(/^\d+ servicios? rurales? fuera de la vista$/);
    expect(Number(hidden?.text.split(' ')[0])).toBeLessThanOrEqual(RURAL_SERVICES.length);
  });

  it('con todo a la vista no dice nada', () => {
    expect(outOfView('corridors', REGION)).toBeNull();
    expect(outOfView('rural', REGION)).toBeNull();
    expect(outOfView('future', REGION)).toBeNull();
  });

  it('un tramo que cruza la vista sin tener un punto adentro se ve', () => {
    // Una franja angosta que corta el encuadre de la Ruta 160 por el medio.
    const strip: MapBounds = [
      [-36.9, -73.2],
      [-36.899, -73.1],
    ];
    expect(outOfView('future', strip)?.text).not.toMatch(/^2 /);
  });
});
