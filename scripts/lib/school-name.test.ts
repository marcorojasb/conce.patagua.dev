import { describe, expect, it } from 'vitest';
import { schoolName } from './school-name.ts';

describe('schoolName', () => {
  it('pasa a minúscula y deja las palabras cortas en minúscula', () => {
    expect(schoolName('LICEO TÉCNICO FEMENINO A-29 DE CONCEPCIÓN')).toBe('Liceo Técnico Femenino A-29 de Concepción');
    expect(schoolName('SAN PEDRO DE LA PAZ')).toBe('San Pedro de la Paz');
  });

  it('respeta siglas, romanos, códigos y apóstrofos', () => {
    expect(schoolName('LICEO BICENTENARIO DE EXCELENCIA COMERCIAL INSUCO')).toBe('Liceo Bicentenario de Excelencia Comercial INSUCO');
    expect(schoolName('ESCUELA PIO XII')).toBe('Escuela Pio XII');
    expect(schoolName('ESCUELA BASICA D-532')).toBe('Escuela Basica D-532');
    expect(schoolName("COLEGIO BERNARDO O'HIGGINS")).toBe("Colegio Bernardo O'Higgins");
  });

  it('el artículo es parte del nombre salvo después de una preposición', () => {
    expect(schoolName('COLEGIO LOS CONDORES')).toBe('Colegio Los Condores');
    expect(schoolName('LICEO DE LA CIUDAD')).toBe('Liceo de la Ciudad');
  });

  it('la primera palabra va con mayúscula aunque sea corta', () => {
    expect(schoolName('EL SEMBRADOR')).toBe('El Sembrador');
  });
});
