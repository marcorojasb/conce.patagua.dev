import { describe, expect, it } from 'vitest';
import { shortHours, tidyAddress } from './recharge-points';

describe('tidyAddress', () => {
  it('ordena mayúsculas y minúsculas sin tocar lo que ya viene bien', () => {
    expect(tidyAddress('ANIBAL PINTO 410')).toBe('Anibal Pinto 410');
    expect(tidyAddress('AV RUCALHUE 443, LOCAL 1')).toBe('Av Rucalhue 443, Local 1');
    expect(tidyAddress('VICUÑA MAKENA 1798')).toBe('Vicuña Makena 1798');
    expect(tidyAddress('Padre Alberto hurtado 95')).toBe('Padre Alberto Hurtado 95');
    expect(tidyAddress('AVDA PEDRO DE VALDIVIA 1161')).toBe('Avda Pedro de Valdivia 1161');
    expect(tidyAddress('Manuel Gutiérrez 1730')).toBe('Manuel Gutiérrez 1730');
  });
});

describe('shortHours', () => {
  it('acorta el horario para el tooltip', () => {
    expect(shortHours('lunes a viernes de 08:30 a 19:30 horas.')).toBe('L–V 08:30–19:30');
  });
});
