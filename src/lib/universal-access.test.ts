import { describe, expect, it } from 'vitest';
import { gpsFleetFixture } from '@/realtime/gps-fleet.fixtures';
import { parseGpsFleet } from '@/realtime/gps-fleet';
import {
  accessDaysLabel,
  accessTimePercent,
  daysWithoutAccess,
  hasRecurrentAccess,
  isRecurrentAccess,
  RECURRENT_ACCESS,
  recurrentAccessLabel,
  routeAccessLabel,
  routeAccessOf,
  routeElectricLabel,
  routeElectricOf,
} from './universal-access';
import { ROUTES } from '@/data/routes';

const fleet = parseGpsFleet(gpsFleetFixture(Date.parse('2026-12-14T19:00:00Z')))!;

describe('isRecurrentAccess', () => {
  it('más de la mitad de los días con GPS, y al menos el mínimo de días', () => {
    expect(RECURRENT_ACCESS.minDays).toBe(3);
    expect(isRecurrentAccess({ days: 8, withAccess: 8 })).toBe(true);
    expect(isRecurrentAccess({ days: 8, withAccess: 5 })).toBe(true);
    // La mitad justa no es la mayoría.
    expect(isRecurrentAccess({ days: 8, withAccess: 4 })).toBe(false);
    expect(isRecurrentAccess({ days: 14, withAccess: 8 })).toBe(true);
    // Uno o dos días no se repiten lo bastante, aunque sean todos.
    expect(isRecurrentAccess({ days: 2, withAccess: 2 })).toBe(false);
    expect(isRecurrentAccess({ days: 3, withAccess: 2 })).toBe(false);
    expect(isRecurrentAccess({ days: 3, withAccess: 3 })).toBe(true);
    expect(isRecurrentAccess({ days: 0, withAccess: 0 })).toBe(false);
  });
});

describe('routeAccessOf', () => {
  it('con la cuenta del 14 dic: los recorridos que la tienen de forma recurrente', () => {
    const recurrent = [...fleet.access.keys()].filter((code) => hasRecurrentAccess(fleet, code)).sort();
    expect(recurrent).toEqual([
      '10AN', '201', '22XE', '23AQ', '23CH', '23LP', '23NT', '30ZH', '32EG', '32JK', '42FW', '42UH', '62ON', '70F', '70G', '70I', 'B02',
    ]);
  });

  it('suma los tipos de día y dice cuánto rato y qué días no', () => {
    const b02 = routeAccessOf(fleet, 'B02')!;
    expect(b02).toMatchObject({ days: 8, withAccess: 8, blocks: 465, blocksWithAccess: 437, recurrent: true });
    expect(accessDaysLabel(b02)).toBe('8 de 8 días');
    expect(accessTimePercent(b02)).toBe(94);
    expect(daysWithoutAccess(b02)).toEqual([]);
    // Cuatro micros todos los días hábiles, ninguna el fin de semana: la mitad de los días.
    const r18 = routeAccessOf(fleet, '18PY')!;
    expect(r18).toMatchObject({ days: 8, withAccess: 4, recurrent: false });
    expect(daysWithoutAccess(r18)).toEqual(['los sábados', 'los domingos y festivos']);
    // Una micro un solo día.
    expect(routeAccessOf(fleet, '22JO')).toMatchObject({ days: 8, withAccess: 1, recurrent: false });
    expect(routeAccessOf(fleet, '80JQ')).toMatchObject({ withAccess: 0, recurrent: false });
    expect(recurrentAccessLabel(routeAccessOf(fleet, '62ON')!)).toBe('Con micros de acceso universal: alguna anduvo 5 de 8 días');
  });

  it('sin cuenta o sin días del recorrido, nada', () => {
    expect(routeAccessOf(null, '22XE')).toBeNull();
    expect(hasRecurrentAccess(null, '22XE')).toBe(false);
    expect(routeAccessOf(fleet, 'L1')).toBeNull();
    expect(accessTimePercent({ blocks: 0, blocksWithAccess: 0 })).toBe(0);
    expect(accessDaysLabel({ days: 1, withAccess: 1 })).toBe('1 de 1 día');
  });
});

describe('routeAccessLabel', () => {
  // Los recorridos de micros llegan después (chunk diferido): basta con lo que la regla mira.
  const micro = (code: string, network?: string) => ({ code, type: 'micro' as const, network });

  it('las líneas del Biotrén lo llevan siempre: todos sus trenes, sin la cuenta del GPS', () => {
    const biotren = ROUTES.filter((r) => r.type === 'biotren');
    expect(biotren.map((r) => r.code).sort()).toEqual(['L1', 'L2']);
    for (const r of biotren) {
      expect(routeAccessLabel(fleet, r)).toBe('Con acceso universal: todos los trenes del Biotrén');
      expect(routeAccessLabel(null, r)).toBe('Con acceso universal: todos los trenes del Biotrén');
    }
  });

  it('una micro o un interurbano, por la regla de los días', () => {
    expect(routeAccessLabel(fleet, micro('22XE'))).toBe('Con micros de acceso universal: alguna anduvo 8 de 8 días');
    expect(routeAccessLabel(fleet, micro('201', 'Interurbano Santa Juana'))).toBe('Con micros de acceso universal: alguna anduvo 8 de 8 días');
    expect(routeAccessLabel(fleet, micro('22JO'))).toBeNull();
    expect(routeAccessLabel(null, micro('22XE'))).toBeNull();
  });
});

describe('routeElectricLabel', () => {
  const micro = (code: string, network?: string) => ({ code, type: 'micro' as const, network });

  it('el Biotrén es eléctrico entero, con o sin la cuenta del GPS', () => {
    for (const r of ROUTES.filter((route) => route.type === 'biotren')) {
      expect(routeElectricLabel(fleet, r)).toBe('Eléctrico: todos los trenes del Biotrén');
      expect(routeElectricLabel(null, r)).toBe('Eléctrico: todos los trenes del Biotrén');
    }
  });

  it('una micro, por la misma regla de los días que el acceso universal, con `power`', () => {
    expect(routeElectricLabel(fleet, micro('30ZH'))).toBe('Con micros eléctricas: alguna anduvo 6 de 6 días');
    // Su única eléctrica anduvo 3 de 8 días: no es la mayoría.
    expect(routeElectricOf(fleet, '10JL')).toMatchObject({ days: 8, withAccess: 3, recurrent: false });
    expect(routeElectricLabel(fleet, micro('10JL'))).toBeNull();
    // Con acceso universal recurrente no basta: la 22X/E no tiene eléctricas.
    expect(routeElectricLabel(fleet, micro('22XE'))).toBeNull();
    expect(routeElectricLabel(null, micro('30ZH'))).toBeNull();
  });

  it('sin `power` (el recolector de antes), ninguna micro lo lleva', () => {
    const { power: _, ...old } = gpsFleetFixture(Date.parse('2026-12-14T19:00:00Z'));
    const before = parseGpsFleet(old)!;
    expect(routeElectricLabel(before, micro('30ZH'))).toBeNull();
    expect(routeAccessLabel(before, micro('30ZH'))).toBe('Con micros de acceso universal: alguna anduvo 6 de 6 días');
  });
});
