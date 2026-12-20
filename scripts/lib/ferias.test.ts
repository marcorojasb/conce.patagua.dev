import { describe, expect, it } from 'vitest';
import { feriaStreetPath, isRailName, monthlyOf, parseHours, sameStreet, streetNames, streetWords, weekdayOf, type StreetWay } from './ferias.ts';
import type { LatLng } from './geo.ts';

describe('días y horario de ODEPA', () => {
  it('lee el día de la semana como chileClock y deja fuera los que no son uno', () => {
    expect(weekdayOf('Lunes')).toBe(0);
    expect(weekdayOf('Miércoles')).toBe(2);
    expect(weekdayOf('sábado')).toBe(5);
    expect(weekdayOf('Domingo')).toBe(6);
    expect(weekdayOf('No definido')).toBeNull();
  });

  it('reconoce las del mes y qué semana dicen', () => {
    expect(monthlyOf('Segundo lunes de cada mes')).toEqual({ week: 2 });
    expect(monthlyOf('Una vez al mes (Primera Semana)')).toEqual({ week: 1 });
    expect(monthlyOf('Mensual')).toEqual({ week: null });
    expect(monthlyOf('Martes y Viernes')).toBeNull();
    expect(monthlyOf('Lunes a Domingo')).toBeNull();
  });

  it('lee el horario en minutos', () => {
    expect(parseHours('07:00 a 15:00 Hrs')).toEqual({ opens: 420, closes: 900 });
    expect(parseHours('09:30 a 16:30 Hrs')).toEqual({ opens: 570, closes: 990 });
    expect(parseHours('Sin información')).toBeNull();
    expect(parseHours('16:00 a 09:00 Hrs')).toBeNull();
  });
});

describe('nombres de calle', () => {
  it('quita tildes, palabras genéricas y paréntesis, y pasa los números a cifras', () => {
    expect(streetWords('Avenida La Reconquista')).toEqual(['reconquista']);
    expect(streetWords('Suecia (Hasta Patria Vieja)')).toEqual(['suecia']);
    expect(streetWords('Nueva Uno')).toEqual(['nueva', '1']);
    expect(streetWords('Gral. Novoa')).toEqual(['general', 'novoa']);
  });

  it('separa las calles de un campo con «/»', () => {
    expect(streetNames('Raimundo Morris/Avenida Los Héroes')).toEqual(['Raimundo Morris', 'Avenida Los Héroes']);
    expect(streetNames(null)).toEqual([]);
  });

  it('reconoce la misma calle escrita distinto en ODEPA y en OSM', () => {
    expect(sameStreet('Reconquista', 'Avenida La Reconquista')).toBe(true);
    expect(sameStreet('Malaquias Concha', 'Malaquías Concha')).toBe(true);
    expect(sameStreet('Almirante Juan Latorre', 'Almirante Latorre')).toBe(true);
    expect(sameStreet('Carlos Ditborn', 'Carlos Dittborn')).toBe(true);
    expect(sameStreet('Almirante Nef', 'Almirante Neff')).toBe(true);
    expect(sameStreet('Baudillo Cruz', 'Baudilio Cruz')).toBe(true);
    expect(sameStreet('Nueva Uno', 'Calle 1 Nueva')).toBe(true);
    expect(sameStreet('J.J Manzano', 'José Joaquín Manzano')).toBe(true);
  });

  it('no junta calles distintas', () => {
    expect(sameStreet('Talcahuano', 'Autopista Concepción - Talcahuano')).toBe(false);
    expect(sameStreet('Lota', 'Lata')).toBe(false);
    expect(sameStreet('Calle 2', 'Calle 3')).toBe(false);
    expect(sameStreet('Los Andes', 'Escocia')).toBe(false);
    expect(sameStreet('Nueva Uno', 'Pasaje 15')).toBe(false);
    expect(sameStreet('Pasaje 1', 'Pasaje 15')).toBe(false);
  });

  it('una «Línea Férrea» es la vía del tren', () => {
    expect(isRailName('Línea Ferrea')).toBe(true);
    expect(isRailName('Ignacio Díaz')).toBe(false);
  });
});

describe('feriaStreetPath', () => {
  // Una cuadrícula: Principal de oeste a este (nodos 1–5, cada ~100 m) cruzada por Norte–Sur en 1, 3 y 5.
  const lat = -36.8;
  const step = 0.00112; // ~100 m de longitud a esta latitud
  const nodes = new Map<number, LatLng>([
    [1, [lat, -73.0]],
    [2, [lat, -73.0 + step]],
    [3, [lat, -73.0 + 2 * step]],
    [4, [lat, -73.0 + 3 * step]],
    [5, [lat, -73.0 + 4 * step]],
    [11, [lat + 0.0009, -73.0]],
    [13, [lat + 0.0009, -73.0 + 2 * step]],
    [15, [lat + 0.0009, -73.0 + 4 * step]],
    [21, [lat - 0.0009, -73.0]],
  ]);
  const ways: StreetWay[] = [
    { name: 'Avenida Principal', nodes: [1, 2, 3] },
    // Cortada en OSM: el segundo tramo no comparte el nodo 3, pero empieza a pocos metros.
    { name: 'Principal', nodes: [4, 5] },
    { name: 'Primera', nodes: [11, 1, 21] },
    { name: 'Tercera', nodes: [13, 3] },
    { name: 'Quinta', nodes: [15, 5] },
  ];
  const at: LatLng = [lat, -73.0 + 1.5 * step];

  it('va por la calle principal de una esquina a la otra', () => {
    const path = feriaStreetPath(at, ['Principal'], ['Primera'], ['Tercera'], ways, nodes);
    expect(path).toEqual([nodes.get(1), nodes.get(2), nodes.get(3)]);
  });

  it('cruza un corte de OSM de pocos metros', () => {
    const near = new Map(nodes);
    near.set(4, [lat, -73.0 + 2 * step + 0.0002]); // ~18 m del nodo 3
    const path = feriaStreetPath(at, ['Principal'], ['Primera'], ['Quinta'], ways, near);
    expect(path?.[0]).toEqual(nodes.get(1));
    expect(path?.at(-1)).toEqual(nodes.get(5));
  });

  it('sin una de las esquinas, o lejos del punto de ODEPA, queda en nada', () => {
    expect(feriaStreetPath(at, ['Principal'], ['Primera'], ['Inexistente'], ways, nodes)).toBeNull();
    expect(feriaStreetPath([lat + 0.01, -73.0], ['Principal'], ['Primera'], ['Tercera'], ways, nodes)).toBeNull();
  });

  it('dos puntas en la misma esquina no dicen hasta dónde va', () => {
    // La Tercera cruza la Principal a ~15 m de la Primera; más allá, otra «Tercera» la vuelve a cruzar.
    const corner = new Map(nodes);
    corner.set(6, [lat, -73.0 + 0.00017]);
    const short: StreetWay[] = [
      { name: 'Avenida Principal', nodes: [1, 6, 2, 3, 4, 5] },
      { name: 'Primera', nodes: [11, 1, 21] },
      { name: 'Tercera', nodes: [13, 6] },
      { name: 'Tercera', nodes: [15, 5] },
    ];
    expect(feriaStreetPath([lat, -73.0], ['Principal'], ['Primera'], ['Tercera'], short, corner)).toBeNull();
  });

  it('una punta que también es calle principal es la esquina', () => {
    const path = feriaStreetPath(at, ['Primera', 'Principal'], ['Primera'], ['Tercera'], ways, nodes);
    expect(path).toEqual([nodes.get(1), nodes.get(2), nodes.get(3)]);
  });
});
