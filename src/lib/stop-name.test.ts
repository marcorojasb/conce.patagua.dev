import { describe, expect, it } from 'vitest';
import { GTFS_STOPS, RETIRED_STOP_IDS, STOP_NAME_BY_ID } from '@/data/gtfs-stops';
import { GTFS_STOPS as SOURCE_STOPS } from '@/data/gtfs-stops.generated';
import { stopCorner, tidyStopName } from '@/lib/stop-name';

describe('tidyStopName', () => {
  it('pasa a mayúscula inicial los nombres que vienen enteros en mayúsculas', () => {
    expect(tidyStopName('INES DE SUAREZ')).toBe('Inés de Suárez');
    expect(tidyStopName('BATALLA DE MEMBRILLAR')).toBe('Batalla de Membrillar');
    expect(tidyStopName('CERRO PORTEÑO')).toBe('Cerro Porteño');
    expect(tidyStopName('PISCIS')).toBe('Piscis');
  });

  it('deja las siglas y la letra del lado de la calle', () => {
    expect(tidyStopName('JJVV COSMITO')).toBe('JJVV Cosmito');
    expect(tidyStopName('RUBEN HURTADO A')).toBe('Rubén Hurtado A');
    expect(tidyStopName('YERBAS BUENAS A')).toBe('Yerbas Buenas A');
  });

  it('el artículo es parte del nombre, salvo después de «de» o «hacia»', () => {
    expect(tidyStopName('PLAZA LOS CONQUISTADORES')).toBe('Plaza Los Conquistadores');
    expect(tidyStopName('LA ERMITA')).toBe('La Ermita');
    expect(tidyStopName('ESCUELA FORJADORES DE CHILE')).toBe('Escuela Forjadores de Chile');
  });

  it('deja igual un nombre bien escrito, aunque traiga siglas o una letra al final', () => {
    expect(tidyStopName('Pedro Aguirre Cerda esq. CESFAM Lirquén')).toBe('Pedro Aguirre Cerda esq. CESFAM Lirquén');
    expect(tidyStopName('Ex YMCA')).toBe('Ex YMCA');
    expect(tidyStopName('Paradero 37477')).toBe('Paradero 37477');
    expect(tidyStopName('Villa Italia A')).toBe('Villa Italia A');
    expect(tidyStopName('Mall Plaza Trébol hacia el Norte (Paradero Norte)')).toBe('Mall Plaza Trébol hacia el Norte (Paradero Norte)');
    expect(tidyStopName('Jardín de los Carmines 469')).toBe('Jardín de los Carmines 469');
    expect(tidyStopName('Juan Bosco (Entre Av. Collao y Padre Korda)')).toBe('Juan Bosco (Entre Av. Collao y Padre Korda)');
    expect(tidyStopName('Daniel Vera esq. ex Copec')).toBe('Daniel Vera esq. ex Copec');
  });

  it('pasa a mayúscula un nombre propio que viene en minúscula', () => {
    expect(tidyStopName('Camino el Patagual hacia concepción')).toBe('Camino El Patagual hacia Concepción');
    expect(tidyStopName('Av. Chacabuco esq. Colo colo (S)')).toBe('Av. Chacabuco esq. Colo Colo (S)');
    expect(tidyStopName('Vicente Palacios esq alvaro Jara')).toBe('Vicente Palacios esq. Álvaro Jara');
    expect(tidyStopName('Ruta de la Madera - el Madrigal')).toBe('Ruta de la Madera - El Madrigal');
    expect(tidyStopName('las canchas (PF)')).toBe('Las Canchas (PF)');
  });

  it('«esq» pegado a los números de una dirección va suelto, como en los demás', () => {
    expect(tidyStopName('Corral 958esq976')).toBe('Corral 958 esq. 976');
    expect(tidyStopName('O Higgins 3406esq3460')).toBe('O’Higgins 3406 esq. 3460');
    expect(tidyStopName('O esq 52')).toBe('O esq. 52');
    // Ningún nombre de la fuente arreglado deja «esq» pegado a un número.
    expect(GTFS_STOPS.filter((stop) => stop.name && /\p{N}esq|esq(?:uina)?\.?\p{N}/iu.test(stop.name)).map((stop) => stop.name)).toEqual([]);
  });

  it('«esq», «Esq» y «esquina» en medio del nombre son «esq.»', () => {
    expect(tidyStopName('Collao esq Maipu')).toBe('Collao esq. Maipú');
    expect(tidyStopName('Lautaro esquina Alonso de Ercilla')).toBe('Lautaro esq. Alonso de Ercilla');
    expect(tidyStopName('Ernesto Pinto Lagarrigue Esq las camelias')).toBe('Ernesto Pinto Lagarrigue esq. Las Camelias');
    expect(tidyStopName('Pedro de Valdivia Esquina Pedro Aguirre Cerda')).toBe('Pedro de Valdivia esq. Pedro Aguirre Cerda');
  });

  it('«De» y «Del» en medio van en minúscula, y el artículo tras ellos', () => {
    expect(tidyStopName('Grecia esq 12 De Octubre')).toBe('Grecia esq. 12 de Octubre');
    expect(tidyStopName('Consultorio San Pedro De La Costa')).toBe('Consultorio San Pedro de la Costa');
    expect(tidyStopName('Rosamel Del Solar esq Pedro Leon Gallo')).toBe('Rosamel del Solar esq. Pedro León Gallo');
    expect(tidyStopName('Central esq Pasaje Treinta Y Dos')).toBe('Central esq. Pasaje Treinta y Dos');
    expect(tidyStopName('Calle Y')).toBe('Calle Y');
  });

  it('pone las tildes de la lista y corrige las erratas comprobadas', () => {
    expect(tidyStopName('Hospital Regional De Concepcion')).toBe('Hospital Regional de Concepción');
    expect(tidyStopName('Manuel Rodriguezz esq Esperanza Poniente')).toBe('Manuel Rodríguez esq. Esperanza Poniente');
    expect(tidyStopName('Lietur - Barros Arana')).toBe('Lientur - Barros Arana');
    expect(tidyStopName('TERMINAR RURAL')).toBe('Terminal Rural');
    expect(tidyStopName('Treinte De Octubre esq Pje Tres')).toBe('Treinta de Octubre esq. Pje. Tres');
    expect(tidyStopName('Vasco Nunez De Balboa esq Calle Uno Oriente')).toBe('Vasco Núñez de Balboa esq. Calle Uno Oriente');
    // Lo que no está en la lista queda como viene.
    expect(tidyStopName('Manuel Bayon esq Pasaje Dos A')).toBe('Manuel Bayon esq. Pasaje Dos A');
  });

  it('abreviaturas con su punto, y enteras las que se leen mejor así', () => {
    expect(tidyStopName('Av Las Torres esq La Marina')).toBe('Av. Las Torres esq. La Marina');
    expect(tidyStopName('Rene Schneider esq Pje Los Peumos')).toBe('René Schneider esq. Pje. Los Peumos');
    expect(tidyStopName('Univ Sn Sebastian esq Paicavi')).toBe('Univ. San Sebastián esq. Paicaví');
    expect(tidyStopName('Porvenir esq. Pje 20 (N)')).toBe('Porvenir esq. Pje. 20 (N)');
    expect(tidyStopName('Gibraltar esq Seis Nte')).toBe('Gibraltar esq. Seis Nte.');
    expect(tidyStopName('Bdo O Higgins esq Calle 2')).toBe('Bernardo O’Higgins esq. Calle 2');
    expect(tidyStopName('Pque Zoologico Concepcion Poniente')).toBe('Parque Zoológico Concepción Poniente');
    expect(tidyStopName('Toscana esq Patria Nva')).toBe('Toscana esq. Patria Nueva');
    expect(tidyStopName('Gran Bretana esq Camino A Lenga')).toBe('Gran Bretaña esq. Camino a Lenga');
    expect(tidyStopName('Calle A esq Calle D')).toBe('Calle A esq. Calle D');
  });

  it('O’Higgins y el Biobío', () => {
    expect(tidyStopName('O`Higgins esq San Carlos')).toBe('O’Higgins esq. San Carlos');
    expect(tidyStopName('Avenida O Higgins 6039')).toBe('Avenida O’Higgins 6039');
    expect(tidyStopName("O'higgins Esq. Lincoyan")).toBe('O’Higgins esq. Lincoyán');
    expect(tidyStopName('Av. Venus esq Bio Bio Norte')).toBe('Av. Venus esq. Biobío Norte');
  });
});

describe('paraderos de la interfaz', () => {
  it('a las «Parada ficticia» del GTFS: la del museo con su nombre, la de la Ruta de la Madera fuera (ya no existe)', () => {
    const misnamed = SOURCE_STOPS.filter((stop) => /parada ficticia/i.test(stop.name ?? '')).map((stop) => stop.id);
    expect(misnamed.sort()).toEqual([...Object.keys(STOP_NAME_BY_ID), ...RETIRED_STOP_IDS].sort());
    expect(GTFS_STOPS.length).toBe(SOURCE_STOPS.length - RETIRED_STOP_IDS.size);
    const byId = new Map(GTFS_STOPS.map((stop) => [stop.id, stop.name] as const));
    for (const [id, name] of Object.entries(STOP_NAME_BY_ID)) expect(byId.get(id)).toBe(name);
    for (const id of RETIRED_STOP_IDS) expect(byId.has(id)).toBe(false);
    expect(GTFS_STOPS.some((stop) => /ficticia/i.test(stop.name ?? ''))).toBe(false);
  });
});

describe('stopCorner', () => {
  it('las dos calles de un paradero de esquina, sin el lado entre paréntesis', () => {
    expect(stopCorner('Paicaví esq. Paredes')).toEqual({ street: 'Paicaví', cross: 'Paredes' });
    expect(stopCorner('Av. Chacabuco esq. Ongolmo (N)')).toEqual({ street: 'Av. Chacabuco', cross: 'Ongolmo' });
    expect(stopCorner('21 de Mayo esq. Argomedo Oriente')).toEqual({ street: '21 de Mayo', cross: 'Argomedo Oriente' });
  });

  it('un nombre que no es de esquina, null', () => {
    expect(stopCorner('Tucapel - O’Higgins')).toBeNull();
    expect(stopCorner('Benjamin Subercaseaux 472')).toBeNull();
  });

  it('una dirección con dos números no es una esquina; una calle con número por nombre, sí', () => {
    expect(stopCorner('Corral 958 esq. 976')).toBeNull();
    expect(stopCorner('O’Higgins 3406 esq. 3460')).toBeNull();
    expect(stopCorner('O esq. 52')).toEqual({ street: 'O', cross: '52' });
    expect(stopCorner('Grecia esq. 12 de Octubre')).toEqual({ street: 'Grecia', cross: '12 de Octubre' });
  });

  it('los nombres arreglados de la fuente dicen la esquina con «esq.»', () => {
    const corners = GTFS_STOPS.filter((stop) => stop.name && stopCorner(stop.name));
    expect(corners.length).toBeGreaterThan(1000);
  });
});
