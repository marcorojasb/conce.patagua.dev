import { describe, expect, it } from 'vitest';
import { detouredHeading } from '@/components/next-stop-services';

describe('encabezado de las líneas que no pasan por el paradero (Horario)', () => {
  it('lo dice una vez para todas; con más de un motivo, cada fila dice el suyo', () => {
    expect(detouredHeading([{ detour: 'bypass' }])).toBe('1 línea no pasa por aquí: va por otra calle.');
    expect(detouredHeading([{ detour: 'bypass' }, { detour: 'bypass' }])).toBe('2 líneas no pasan por aquí: van por otra calle.');
    expect(detouredHeading([{ detour: 'bypass' }, { detour: 'gps' }])).toBe('2 líneas no pasan por aquí.');
    expect(detouredHeading([{ detour: 'notice' }, { detour: 'gps' }])).toBe('2 líneas desviadas hoy: no pasan por aquí.');
    expect(detouredHeading([{ detour: 'gps' }])).toBe('1 línea desviada hoy según el GPS: no pasa por aquí.');
    expect(detouredHeading([{ detour: 'notice' }, { detour: 'notice' }])).toBe('2 líneas desviadas hoy por un aviso de desvío: no pasan por aquí.');
  });

  it('si el GPS ve que de sus últimas micros algunas siguen pasando, dice que pasan menos', () => {
    expect(detouredHeading([{ detour: 'fewer' }])).toBe('1 línea desviada hoy según el GPS: pasa menos por aquí.');
    expect(detouredHeading(Array.from({ length: 7 }, () => ({ detour: 'fewer' as const })))).toBe(
      '7 líneas desviadas hoy según el GPS: pasan menos por aquí.',
    );
    expect(detouredHeading([{ detour: 'fewer' }, { detour: 'gps' }])).toBe('2 líneas desviadas hoy: no pasan o pasan menos por aquí.');
    expect(detouredHeading([{ detour: 'fewer' }, { detour: 'bypass' }])).toBe('2 líneas no pasan o pasan menos por aquí.');
  });
});
