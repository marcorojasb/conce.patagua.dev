import { describe, expect, it } from 'vitest';

import type { Feria } from '@/data/ferias.generated';
import { feriaDay, feriaDays, feriaHours, feriaInStreet, feriaMeters, feriaName, feriaPlace, feriasAt, feriasOfDay, feriaStreets } from '@/lib/ferias';

// La Feria Libre Hualpén 2 como la trae ODEPA (los viernes de 09:30 a 15:30, en
// La Reconquista de Bremen a Curanilahue) con su tramo de calle de OSM.
const HUALPEN_2: Feria = {
  id: 984,
  name: 'Feria Libre Hualpén 2',
  commune: 'Hualpén',
  street: 'Reconquista',
  from: 'Bremen',
  to: 'Curanilahue',
  days: [4],
  daysText: 'Viernes',
  monthWeek: null,
  opens: 570,
  closes: 930,
  lat: -36.793888,
  lng: -73.0963,
  onStreet: true,
  path: [
    [-36.79566, -73.09902],
    [-36.79283, -73.09487],
    [-36.7927, -73.09441],
    [-36.79108, -73.09439],
  ],
};

// Una en un estacionamiento, sin tramo: los martes y viernes de 07:00 a 15:00.
const ESTADIO: Feria = {
  id: 937,
  name: 'Estadio Municipal Ester Roa Rebolledo',
  commune: 'Concepción',
  street: 'Estacionamiento Avenida Collao',
  from: 'Estacionamiento Avenida Collao',
  to: 'Estacionamiento Avenida Collao',
  days: [1, 4],
  daysText: 'Martes y Viernes',
  monthWeek: null,
  opens: 420,
  closes: 900,
  lat: -36.816618,
  lng: -73.024243,
  onStreet: false,
  path: null,
};

// Paraderos de verdad (GTFS): La Reconquista esq. Patria Nueva, a ~70 m del tramo; Los Metálicos, a ~460 m.
const PATRIA_NUEVA: [number, number] = [-36.7915354, -73.0943277];
const LOS_METALICOS: [number, number] = [-36.7901852, -73.0893431];

const at = (iso: string) => Date.parse(iso);
/** Viernes 11-12-2026, hora de Chile. */
const friday = (clock: string) => at(`2026-12-11T${clock}:00-03:00`);

describe('ferias libres junto a lo que ve el GPS', () => {
  it('mide al tramo de calle o, sin tramo, al punto de ODEPA', () => {
    expect(feriaMeters(PATRIA_NUEVA, HUALPEN_2)).toBeLessThan(80);
    expect(feriaMeters(LOS_METALICOS, HUALPEN_2)).toBeGreaterThan(400);
    expect(feriaMeters([ESTADIO.lat, ESTADIO.lng], ESTADIO)).toBe(0);
  });

  it('el desvío del viernes 11 en La Reconquista es de la feria: empezó al armarse y sigue hasta que se limpia la calle', () => {
    // Como lo vio el GPS: desde las 06:37 hasta las 16:45.
    expect(feriasAt([PATRIA_NUEVA], friday('06:37'), friday('12:00'), [HUALPEN_2])).toEqual([HUALPEN_2]);
    expect(feriasAt([PATRIA_NUEVA], friday('06:37'), friday('16:45'), [HUALPEN_2])).toEqual([HUALPEN_2]);
    // La más cercana primero; un paradero lejos no la hace calzar.
    expect(feriasAt([LOS_METALICOS, PATRIA_NUEVA], friday('06:37'), friday('12:00'), [ESTADIO, HUALPEN_2])).toEqual([HUALPEN_2]);
    expect(feriasAt([LOS_METALICOS], friday('06:37'), friday('12:00'), [HUALPEN_2])).toEqual([]);
  });

  it('no calza otro día de la semana, ni algo que empezó mucho antes de armarse o después de cerrar', () => {
    expect(feriasAt([PATRIA_NUEVA], at('2026-12-10T08:00:00-03:00'), at('2026-12-10T12:00:00-03:00'), [HUALPEN_2])).toEqual([]);
    // Cuatro horas antes de abrir (09:30) es lo más temprano; una hora después de cerrar (15:30), lo más tarde.
    expect(feriasAt([PATRIA_NUEVA], friday('05:29'), friday('12:00'), [HUALPEN_2])).toEqual([]);
    expect(feriasAt([PATRIA_NUEVA], friday('05:30'), friday('12:00'), [HUALPEN_2])).toEqual([HUALPEN_2]);
    expect(feriasAt([PATRIA_NUEVA], friday('16:30'), friday('17:00'), [HUALPEN_2])).toEqual([HUALPEN_2]);
    expect(feriasAt([PATRIA_NUEVA], friday('16:31'), friday('17:00'), [HUALPEN_2])).toEqual([]);
  });

  it('deja de calzar cuando la feria ya no está en la calle, o si empezó otro día', () => {
    expect(feriasAt([PATRIA_NUEVA], friday('07:00'), friday('19:30'), [HUALPEN_2])).toEqual([HUALPEN_2]);
    expect(feriasAt([PATRIA_NUEVA], friday('07:00'), friday('19:31'), [HUALPEN_2])).toEqual([]);
    // Empezó el jueves en la noche: no es de la feria del viernes.
    expect(feriasAt([PATRIA_NUEVA], at('2026-12-10T23:00:00-03:00'), friday('10:00'), [HUALPEN_2])).toEqual([]);
    // El viernes siguiente, algo que empezó el viernes anterior tampoco.
    expect(feriasAt([PATRIA_NUEVA], friday('07:00'), at('2026-12-18T10:00:00-03:00'), [HUALPEN_2])).toEqual([]);
  });

  it('un desvío solo puede ser por una feria en la calle; un taco, por cualquiera', () => {
    const parking: [number, number] = [-36.8170, -73.0270]; // a ~280 m del punto del estadio
    expect(feriasAt([parking], friday('08:00'), friday('10:00'), [ESTADIO])).toEqual([ESTADIO]);
    expect(feriasAt([parking], friday('08:00'), friday('10:00'), [ESTADIO], { onStreetOnly: true })).toEqual([]);
  });

  it('las del día y si están en la calle', () => {
    expect(feriasOfDay([HUALPEN_2, ESTADIO], friday('12:00'))).toEqual([HUALPEN_2, ESTADIO]);
    expect(feriasOfDay([HUALPEN_2, ESTADIO], at('2026-12-08T12:00:00-03:00'))).toEqual([ESTADIO]);
    expect(feriaInStreet(HUALPEN_2, friday('05:29'))).toBe(false);
    expect(feriaInStreet(HUALPEN_2, friday('05:30'))).toBe(true);
    expect(feriaInStreet(HUALPEN_2, at('2026-12-12T10:00:00-03:00'))).toBe(false);
  });
});

describe('cómo se nombra una feria', () => {
  it('dónde, a qué hora y qué días', () => {
    expect(feriaPlace(HUALPEN_2)).toBe('Reconquista, de Bremen a Curanilahue');
    expect(feriaPlace({ ...HUALPEN_2, street: 'Avenida Las Torres', from: 'Diagonal Biobío', to: 'Aviación' })).toBe('Av. Las Torres, de Diagonal Biobío a Aviación');
    expect(feriaPlace({ ...HUALPEN_2, street: 'Reconquista/Grecia/Suecia', from: 'Rotonda Corral', to: 'Suecia (Hasta Patria Vieja)' })).toBe(
      'Reconquista, Grecia y Suecia',
    );
    expect(feriaPlace(ESTADIO)).toBe('Estacionamiento Av. Collao');
    expect(feriaHours(HUALPEN_2)).toBe('09:30–15:30');
    expect(feriaHours({ opens: null, closes: null })).toBe('');
    expect(feriaDays(HUALPEN_2)).toBe('Los viernes');
    expect(feriaDays(ESTADIO)).toBe('Los martes y viernes');
    expect(feriaDays({ days: [0, 1, 2, 3, 4, 5, 6], daysText: 'Lunes a Domingo', monthWeek: null })).toBe('Todos los días');
    expect(feriaDays({ days: [], daysText: 'Una vez al mes (Primera Semana)', monthWeek: 1 })).toBe('Una vez al mes (primera semana)');
    expect(feriaDays({ days: [0], daysText: 'Segundo lunes de cada mes', monthWeek: 2 })).toBe('Segundo lunes de cada mes');
    // Los avisos dicen solo sus calles: de qué esquina a cuál lo dibuja el mapa.
    expect(feriaStreets(HUALPEN_2)).toBe('Reconquista');
    expect(feriaStreets({ street: 'Reconquista / Grecia / Suecia' })).toBe('Reconquista, Grecia y Suecia');
    expect(feriaStreets({ street: 'Avenida Central (Costanera)' })).toBe('Av. Central');
  });

  it('el nombre lleva «Feria» delante, «libre» en minúscula y mayúscula en cada palabra que no es de enlace, sin paréntesis', () => {
    expect(feriaName(HUALPEN_2)).toBe('Feria libre Hualpén 2');
    expect(feriaName({ name: 'Barrio Norte' })).toBe('Feria Barrio Norte');
    expect(feriaName({ name: 'Estadio Municipal Ester roa Rebolledo' })).toBe('Feria Estadio Municipal Ester Roa Rebolledo');
    expect(feriaName({ name: 'Feria Libre de Lota' })).toBe('Feria libre de Lota');
    // Lo que aclara el paréntesis es la calle, que el globo y el wiki dicen al lado.
    expect(feriaName({ name: 'Feria San Pedro de la Costa (Avenida Central)' })).toBe('Feria San Pedro de la Costa');
    expect(feriaName({ name: 'Feria Arenal (Malaquias Concha)' })).toBe('Feria Arenal');
    expect(feriaName({ name: 'Libre del Estadio' })).toBe('Feria libre del Estadio');
  });
});

describe('ferias del mes', () => {
  // «Segundo lunes de cada mes»: diciembre de 2026 empieza en martes, así que el segundo lunes es el 14.
  const SEGUNDO_LUNES = { days: [0], monthWeek: 2 };
  it('se ponen solo la semana del mes que dicen', () => {
    expect(feriaDay(SEGUNDO_LUNES, at('2026-12-07T10:00:00-03:00'))).toBe(false);
    expect(feriaDay(SEGUNDO_LUNES, at('2026-12-14T10:00:00-03:00'))).toBe(true);
    expect(feriaDay(SEGUNDO_LUNES, at('2026-12-21T10:00:00-03:00'))).toBe(false);
    expect(feriaDay(SEGUNDO_LUNES, at('2026-12-15T10:00:00-03:00'))).toBe(false);
  });

  it('una que no dice qué día no se pone ningún día, y un desvío junto a ella no es por la feria', () => {
    const varela = { ...HUALPEN_2, days: [], daysText: 'Una vez al mes (Primera Semana)', monthWeek: 1 };
    expect(feriaDay(varela, friday('10:00'))).toBe(false);
    expect(feriasAt([PATRIA_NUEVA], friday('09:00'), friday('10:00'), [varela])).toEqual([]);
    expect(feriasOfDay([varela, HUALPEN_2], friday('10:00'))).toEqual([HUALPEN_2]);
  });
});
