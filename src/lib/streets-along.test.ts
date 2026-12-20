import { describe, expect, it } from 'vitest';
import { distanceMeters, type LatLng } from '@/lib/geo';
import {
  NAMED_STREET_M,
  pathMeters,
  SAME_STREET_M,
  sameStreetName,
  streetAt,
  streetNamed,
  streetRuns,
  streetsAlong,
  type NamedStreet,
} from '@/lib/streets-along';

// Una cuadrícula inventada en el centro de Concepción, en metros desde un punto: x al este, y al norte.
const LAT = -36.827;
const LNG = -73.05;
const at = (x: number, y: number): LatLng => [LAT + y / 111_320, LNG + x / (111_320 * Math.cos((LAT * Math.PI) / 180))];
const street = (name: string, ...points: Array<[number, number]>): NamedStreet => ({ name, lines: [points.map(([x, y]) => at(x, y))] });

const FREIRE = street('Freire', [-100, 0], [600, 0]);
const PAICAVI = street('Paicaví', [300, -100], [300, 500]);
const OROMPELLO = street('Orompello', [150, -200], [150, 200]);

describe('streetsAlong', () => {
  it('cuenta los metros por cada calle, en el orden en que las recorre', () => {
    const path = [at(0, 0), at(300, 0), at(300, 200)];
    const stretches = streetsAlong(path, [FREIRE, PAICAVI, OROMPELLO]);
    expect(stretches.map((s) => s.name)).toEqual(['Freire', 'Paicaví']);
    expect(stretches[0].meters).toBeGreaterThan(280);
    expect(stretches[0].meters).toBeLessThan(310);
    expect(stretches[1].meters).toBeGreaterThan(180);
    expect(stretches[1].meters).toBeLessThan(210);
  });

  it('la calle que cruza no suma: tiene otro rumbo', () => {
    const stretches = streetsAlong([at(0, 0), at(300, 0)], [FREIRE, OROMPELLO]);
    expect(stretches.map((s) => s.name)).toEqual(['Freire']);
  });

  it(`una calle a más de ${SAME_STREET_M} m no cuenta, aunque vaya al lado`, () => {
    const beside = street('Al lado', [-100, 30], [600, 30]);
    expect(streetsAlong([at(0, 0), at(300, 0)], [beside])).toEqual([]);
    const near = street('Cerca', [-100, 10], [600, 10]);
    expect(streetsAlong([at(0, 0), at(300, 0)], [near]).map((s) => s.name)).toEqual(['Cerca']);
  });

  it('una calle que vuelve a aparecer suma a la primera vez', () => {
    // Freire, un quiebre de una cuadra por Paicaví y Freire otra vez (otro trozo de la misma calle).
    const freire = { name: 'Freire', lines: [[at(-100, 0), at(310, 0)], [at(290, 100), at(700, 100)]] };
    const stretches = streetsAlong([at(0, 0), at(300, 0), at(300, 100), at(600, 100)], [freire, PAICAVI]);
    expect(stretches.map((s) => s.name)).toEqual(['Freire', 'Paicaví']);
    expect(stretches[0].meters).toBeGreaterThan(560);
  });

  it('sin trazado o sin calles, nada', () => {
    expect(streetsAlong([at(0, 0)], [FREIRE])).toEqual([]);
    expect(streetsAlong([at(0, 0), at(300, 0)], [])).toEqual([]);
  });
});

describe('streetRuns', () => {
  it('los trozos seguidos por cada calle, en orden, con su recorrido', () => {
    const runs = streetRuns([at(0, 0), at(300, 0), at(300, 200)], [FREIRE, PAICAVI]);
    expect(runs.map((r) => r.name)).toEqual(['Freire', 'Paicaví']);
    expect(runs[0].meters).toBeGreaterThan(280);
    expect(runs[1].meters).toBeGreaterThan(180);
    // Cada trozo va por su calle: Freire en y = 0, Paicaví en x = 300.
    for (const [lat] of runs[0].path) expect(lat).toBeCloseTo(LAT, 4);
    expect(runs[0].path[0][1]).toBeCloseTo(LNG, 4);
  });

  it('un tramo sin calle conocida corta el trozo: la misma calle después es otro', () => {
    // Freire, una cuadra por fuera de toda calle (a 40 m) y Freire de nuevo.
    const runs = streetRuns([at(0, 0), at(200, 0), at(200, 40), at(300, 40), at(300, 0), at(500, 0)], [FREIRE]);
    expect(runs.map((r) => r.name)).toEqual(['Freire', 'Freire']);
    expect(streetsAlong([at(0, 0), at(200, 0), at(200, 40), at(300, 40), at(300, 0), at(500, 0)], [FREIRE])).toHaveLength(1);
  });
});

describe('streetAt', () => {
  it('la calle de un paradero: la del trazado a su lado, no la que cruza en la esquina siguiente', () => {
    const path = [at(0, 0), at(300, 0), at(300, 200)];
    // Paradero de Freire a 6 m del eje, a 40 m de la esquina con Paicaví.
    expect(streetAt(path, at(260, 6), [FREIRE, PAICAVI, OROMPELLO])).toBe('Freire');
    // Pasada la esquina, en Paicaví.
    expect(streetAt(path, at(306, 80), [FREIRE, PAICAVI, OROMPELLO])).toBe('Paicaví');
    // En la esquina misma, la que más trazado lleva en sus 30 m a cada lado.
    expect(['Freire', 'Paicaví']).toContain(streetAt(path, at(300, 0), [FREIRE, PAICAVI]));
  });

  it('si por ahí el trazado no va por una calle conocida, null', () => {
    expect(streetAt([at(0, 50), at(300, 50)], at(150, 50), [FREIRE])).toBeNull();
    expect(streetAt([at(0, 0)], at(0, 0), [FREIRE])).toBeNull();
    expect(streetAt([at(0, 0), at(300, 0)], at(150, 0), [])).toBeNull();
  });
});

describe('pistas de buses', () => {
  it('un paso va por la calle y no por la pista de buses que tiene al lado; por la pista, solo si no hay otra', () => {
    const corridor: NamedStreet = { ...street('Corredor de Transporte Público Avenida Paicaví', [300, -100], [300, 500]), busway: true };
    const avenue = street('Avenida Paicaví', [308, -100], [308, 500]);
    const path = [at(300, 0), at(300, 300)];
    expect(streetsAlong(path, [corridor, avenue]).map((s) => s.name)).toEqual(['Avenida Paicaví']);
    expect(streetAt(path, at(296, 150), [corridor, avenue])).toBe('Avenida Paicaví');
    expect(streetsAlong(path, [corridor]).map((s) => s.name)).toEqual(['Corredor de Transporte Público Avenida Paicaví']);
  });
});

describe('sameStreetName', () => {
  it('sin tildes, mayúsculas, puntos ni el tipo de vía, con las abreviaturas de los paraderos enteras', () => {
    expect(sameStreetName('Avenida Paicaví', 'Paicavi')).toBe(true);
    expect(sameStreetName('General Cruz', 'Gral. Cruz')).toBe(true);
    expect(sameStreetName("Avenida Bernardo O'Higgins", 'O’Higgins')).toBe(true);
    expect(sameStreetName('Avenida 21 de Mayo', '21 de Mayo')).toBe(true);
  });

  it('el lado de la calle al final del nombre del paradero no cuenta', () => {
    expect(sameStreetName('Argomedo', 'Argomedo Oriente')).toBe(true);
    expect(sameStreetName('Brasil', 'Brasil Sur')).toBe(true);
    // Si la calle se llama así, también.
    expect(sameStreetName('Costanera Sur', 'Costanera Sur')).toBe(true);
  });

  it('uno al final del otro solo con una palabra de cuatro letras o más', () => {
    expect(sameStreetName('Corredor de Transporte Público Avenida Paicaví', 'Paicaví')).toBe(true);
    expect(sameStreetName('Calle 4', 'Pasaje 14')).toBe(false);
    expect(sameStreetName('Los Aromos', 'Aromos')).toBe(true);
    expect(sameStreetName('Pasaje 2', 'Argomedo')).toBe(false);
    expect(sameStreetName('Magallanes', 'Venezuela')).toBe(false);
  });
});

describe('streetNamed', () => {
  // Paraderos de esquina que la fuente pone lejos de ella: Argomedo pasa a 70 m y más cerca hay un pasaje.
  const argomedo = street('Argomedo', [70, -300], [70, 300]);
  const pasaje = street('Pasaje 2', [18, -100], [18, 100]);

  it('la calle de ese nombre más cerca del paradero, con su nombre como lo escribe el mapa y su trozo', () => {
    const named = streetNamed('Argomedo Oriente', at(0, 0), [pasaje, argomedo]);
    expect(named?.name).toBe('Argomedo');
    for (const [, lng] of named!.path) expect(lng).toBeCloseTo(at(70, 0)[1], 5);
    expect(named!.meters).toBeGreaterThan(290);
    expect(named!.meters).toBeLessThan(310);
    expect(streetNamed('Gral. Cruz', at(0, 0), [street('General Cruz', [-100, 40], [100, 40])])?.name).toBe('General Cruz');
  });

  it(`a más de ${NAMED_STREET_M} m, o con otro nombre, ninguna`, () => {
    expect(streetNamed('Argomedo', at(-NAMED_STREET_M, 0), [argomedo])).toBeNull();
    expect(streetNamed('Magallanes', at(0, 0), [pasaje, argomedo])).toBeNull();
  });

  it('junta los trozos de una calle cortada en el borde de una tesela', () => {
    const cut: NamedStreet = { name: 'Argomedo', lines: [[at(70, 2), at(70, 300)], [at(70, -300), at(70, 2)]] };
    expect(streetNamed('Argomedo', at(0, 0), [cut])?.meters).toBeGreaterThan(290);
  });
});

describe('pathMeters', () => {
  it('suma los tramos', () => {
    const path = [at(0, 0), at(300, 0), at(300, 200)];
    expect(pathMeters(path)).toBeCloseTo(distanceMeters(path[0], path[1]) + distanceMeters(path[1], path[2]), 6);
    expect(pathMeters(path)).toBeGreaterThan(495);
    expect(pathMeters(path)).toBeLessThan(505);
    expect(pathMeters([at(0, 0)])).toBe(0);
  });
});
