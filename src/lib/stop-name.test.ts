import { describe, expect, it } from 'vitest';
import { tidyStopName } from '@/lib/stop-name';

describe('tidyStopName', () => {
  it('pasa a mayúscula inicial los nombres que vienen enteros en mayúsculas', () => {
    expect(tidyStopName('INES DE SUAREZ')).toBe('Ines de Suarez');
    expect(tidyStopName('BATALLA DE MEMBRILLAR')).toBe('Batalla de Membrillar');
    expect(tidyStopName('CERRO PORTEÑO')).toBe('Cerro Porteño');
    expect(tidyStopName('PISCIS')).toBe('Piscis');
  });

  it('deja las siglas y la letra del lado de la calle', () => {
    expect(tidyStopName('JJVV COSMITO')).toBe('JJVV Cosmito');
    expect(tidyStopName('RUBEN HURTADO A')).toBe('Ruben Hurtado A');
    expect(tidyStopName('YERBAS BUENAS A')).toBe('Yerbas Buenas A');
  });

  it('el artículo es parte del nombre, salvo después de «de» o «hacia»', () => {
    expect(tidyStopName('PLAZA LOS CONQUISTADORES')).toBe('Plaza Los Conquistadores');
    expect(tidyStopName('LA ERMITA')).toBe('La Ermita');
    expect(tidyStopName('ESCUELA FORJADORES DE CHILE')).toBe('Escuela Forjadores de Chile');
  });

  it('deja igual un nombre bien escrito, aunque traiga siglas o una letra al final', () => {
    expect(tidyStopName('Pedro Aguirre Cerda esq CESFAM Lirquen')).toBe('Pedro Aguirre Cerda esq CESFAM Lirquen');
    expect(tidyStopName('Ex YMCA')).toBe('Ex YMCA');
    expect(tidyStopName('Paradero 37477')).toBe('Paradero 37477');
    expect(tidyStopName('Villa Italia A')).toBe('Villa Italia A');
    expect(tidyStopName('Mall Plaza Trebol hacia el Norte (Paradero Norte)')).toBe('Mall Plaza Trebol hacia el Norte (Paradero Norte)');
    expect(tidyStopName('Jardin de los Carmines 469')).toBe('Jardin de los Carmines 469');
    expect(tidyStopName('Juan Bosco (Entre Av. Collao y Padre Korda)')).toBe('Juan Bosco (Entre Av. Collao y Padre Korda)');
    expect(tidyStopName('Daniel Vera esq. ex Copec')).toBe('Daniel Vera esq. ex Copec');
  });

  it('pasa a mayúscula un nombre propio que viene en minúscula', () => {
    expect(tidyStopName('Camino el Patagual hacia concepción')).toBe('Camino El Patagual hacia Concepción');
    expect(tidyStopName('Av. Chacabuco esq. Colo colo (S)')).toBe('Av. Chacabuco esq. Colo Colo (S)');
    expect(tidyStopName('Vicente Palacios esq alvaro Jara')).toBe('Vicente Palacios esq Alvaro Jara');
    expect(tidyStopName('Ruta de la Madera - el Madrigal')).toBe('Ruta de la Madera - El Madrigal');
    expect(tidyStopName('las canchas (PF)')).toBe('Las Canchas (PF)');
  });

  it('«Esq» en medio del nombre va en minúscula, como en los demás paraderos', () => {
    expect(tidyStopName('Ernesto Pinto Lagarrigue Esq las camelias')).toBe('Ernesto Pinto Lagarrigue esq Las Camelias');
    expect(tidyStopName('Pedro de Valdivia Esquina Pedro Aguirre Cerda')).toBe('Pedro de Valdivia esquina Pedro Aguirre Cerda');
  });
});
