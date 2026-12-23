import { describe, expect, it } from 'vitest';
import {
  aheadLabel,
  estimateTooltip,
  gpsTooltip,
  nearbyPassLabel,
  simulationVehicleLabels,
} from '@/lib/vehicle-labels';
import type { Route, RouteDirection } from '@/types/transport';

function direction(directionId: 0 | 1, variant: string | undefined, destination: string | undefined): RouteDirection {
  return { directionId, headsign: `Vía ${variant ?? ''} ${destination ?? 'Sin destino'}`, variant, destination, path: [], stops: [] };
}

const R24MF = {
  id: 'gtfs-route-800',
  code: '24MF',
  directions: [direction(0, '24M', 'Lomas de San Andrés'), direction(1, '24F', 'Hualpén')],
} as unknown as Route;
const R401 = {
  id: 'gtfs-route-835',
  code: '401',
  directions: [direction(0, undefined, 'Tomé'), direction(1, undefined, undefined)],
} as unknown as Route;
const L1 = { id: 'bt-l1', code: 'L1' } as unknown as Route;

describe('textos del globo de una micro', () => {
  it('GPS: destino, edad del dato y al final la patente', () => {
    expect(gpsTooltip({ destination: 'Hualpén', ageMs: 20_000, plate: 'PRUE51' })).toEqual({
      destination: 'Hualpén',
      status: 'GPS hace 20 s',
      detail: 'Patente PRUE51',
    });
    // Sin patente no hay última fila: la fuente no va en el globo.
    expect(gpsTooltip({ destination: 'Hualpén', ageMs: 4 * 60_000, plate: null })).toEqual({
      destination: 'Hualpén',
      status: 'GPS hace 4 min',
    });
    expect(gpsTooltip({ destination: null, ageMs: 3_000, plate: null }).status).toBe('GPS recién');
    // Sin hora del GPS no se inventa una edad.
    expect(gpsTooltip({ destination: 'Tomé', ageMs: null, plate: 'PRUE58' }).status).toBe('GPS');
  });

  it('junto a la edad, apagado: si espera en la cabecera y si la posición es estimada', () => {
    expect(gpsTooltip({ destination: 'Concepción', ageMs: 10_000, plate: null, departure: 'sale 19:00' })).toMatchObject({
      status: 'GPS hace 10 s',
      note: 'en cabecera, sale 19:00',
    });
    // Avanzó desde ese GPS a la velocidad del tramo: la posición es estimada y lo dice.
    expect(gpsTooltip({ destination: 'Hualpén', ageMs: 40_000, plate: 'PRUE51', aheadM: 254 })).toMatchObject({
      status: 'GPS hace 40 s',
      note: 'estimada ~250 m adelante',
    });
    expect(gpsTooltip({ destination: 'Hualpén', ageMs: 40_000, plate: null }).note).toBeUndefined();
  });

  it('cuánto se adelantó la posición estimada: de a 10 m, y en km desde 1 km', () => {
    expect(aheadLabel(16)).toBe('~20 m');
    expect(aheadLabel(4)).toBe('~10 m');
    expect(aheadLabel(996)).toBe('~1000 m');
    expect(aheadLabel(1_240)).toBe('~1,2 km');
  });

  it('estimada: dice una sola vez que es según el programa y no trae patente ni fuente en vivo', () => {
    const tooltip = estimateTooltip('Concepción');
    expect(tooltip).toEqual({ destination: 'Concepción', status: 'Estimada según el programa' });
    expect(JSON.stringify(tooltip).match(/según el programa/g)).toHaveLength(1);
    expect(estimateTooltip(null).destination).toBeNull();
  });

  it('estimada con la frecuencia medida o con el programa corregido: lo dice en vez del programa', () => {
    expect(estimateTooltip('Concepción', 'measured')).toEqual({ destination: 'Concepción', status: 'Estimada con la frecuencia medida' });
    expect(estimateTooltip('Concepción', 'corrected')).toEqual({ destination: 'Concepción', status: 'Estimada con el programa corregido' });
  });
});

describe('simulationVehicleLabels', () => {
  it('GTFS por "<routeId>#<sentido>" con el letrero del sentido; sin letrero, el código de la línea', () => {
    const labels = simulationVehicleLabels([R24MF, R401]);
    expect(labels.get('gtfs-route-800#0')).toEqual({ code: '24M', destination: 'Lomas de San Andrés' });
    expect(labels.get('gtfs-route-800#1')).toEqual({ code: '24F', destination: 'Hualpén' });
    expect(labels.get('gtfs-route-835#0')).toEqual({ code: '401', destination: 'Tomé' });
    // Sin destino corto queda el letrero completo.
    expect(labels.get('gtfs-route-835#1')).toEqual({ code: '401', destination: 'Vía  Sin destino' });
  });

  it('Biotrén por id de patrón, con el destino de "Origen → Destino"', () => {
    const labels = simulationVehicleLabels([L1]);
    expect(labels.get('bt-l1-hualqui-mercado-weekday')).toEqual({ code: 'L1', destination: 'Mercado Talcahuano' });
    // Patrones de líneas que no se pasan no tienen letrero.
    expect([...labels.keys()].every((key) => key.startsWith('bt-l1'))).toBe(true);
  });
});

describe('pasadas de «Cerca de ti»', () => {
  it('cada pasada con su unidad; sin GPS con «~»; en la cabecera, su salida', () => {
    expect(nearbyPassLabel({ minutes: 1, realtime: true, departure: null })).toBe('1 min');
    expect(nearbyPassLabel({ minutes: 6, realtime: false, departure: null })).toBe('~6 min');
    expect(nearbyPassLabel({ minutes: 0, realtime: true, departure: null })).toBe('ahora');
    expect(nearbyPassLabel({ minutes: 4, realtime: true, departure: 'sale 08:42' })).toBe('en cabecera, sale 08:42');
    expect(nearbyPassLabel({ minutes: 0, realtime: true, departure: 'saliendo' })).toBe('en cabecera, saliendo');
  });

  it('una línea con dos pasadas se lee como dos micros, sin cifras sueltas', () => {
    const passes = [
      { code: '62H', pass: { minutes: 1, realtime: true, departure: null } },
      { code: '62H', pass: { minutes: 6, realtime: false, departure: null } },
      { code: '30Q', pass: { minutes: 4, realtime: true, departure: null } },
      { code: '30Q', pass: { minutes: 12, realtime: true, departure: 'sale 08:42' } },
    ];
    const read = passes.map(({ code, pass }) => `${code} · ${nearbyPassLabel(pass)}`);
    expect(read).toEqual(['62H · 1 min', '62H · ~6 min', '30Q · 4 min', '30Q · en cabecera, sale 08:42']);
    for (const text of read) {
      expect(text).not.toMatch(/\d,\s/);
      expect(text).toMatch(/(\d+ min|ahora|sale \d{2}:\d{2}|saliendo)$/);
    }
  });
});
