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

  it('no toca un nombre con minúsculas, aunque traiga siglas', () => {
    expect(tidyStopName('Pedro Aguirre Cerda esq CESFAM Lirquen')).toBe('Pedro Aguirre Cerda esq CESFAM Lirquen');
    expect(tidyStopName('Ex YMCA')).toBe('Ex YMCA');
    expect(tidyStopName('Paradero 37477')).toBe('Paradero 37477');
  });
});
