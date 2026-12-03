import { describe, expect, it } from 'vitest';
import {
  transformRechargePoints,
  transformRechargeRules,
  transformServiceCenters,
  unwrapBusappResponse,
} from './busapp-points.ts';

describe('unwrapBusappResponse', () => {
  it('devuelve objectResp de una respuesta exitosa', () => {
    expect(unwrapBusappResponse({ isSuccess: true, objectResp: [1] }, 'pdv')).toEqual([1]);
  });

  it('corta con una respuesta que no es la esperada', () => {
    expect(() => unwrapBusappResponse({ isSuccess: false, message: 'error' }, 'pdv')).toThrow(/pdv/);
    expect(() => unwrapBusappResponse('<html>', 'cau')).toThrow(/cau/);
  });
});

describe('transformRechargePoints', () => {
  const base = { type: 'pdv', hours: '', services: [], isRechargePoint: true, sellsCard: false };

  it('no guarda el nombre del local', () => {
    const { points } = transformRechargePoints([
      { ...base, id: '10', name: 'Persona Natural Ejemplo', address: 'Calle  Uno 123', lat: -36.82, lng: -73.05 },
    ]);
    expect(points).toEqual([{ id: '10', address: 'Calle Uno 123', lat: -36.82, lng: -73.05, sellsCard: false }]);
    expect(Object.keys(points[0])).not.toContain('name');
  });

  it('descarta lo que cae fuera del Gran Concepción y corrige la longitud con el signo cambiado', () => {
    const { points, stats } = transformRechargePoints([
      { ...base, id: '1', name: 'x', address: 'Santiago', lat: -33.44, lng: -70.65 },
      { ...base, id: '2', name: 'x', address: 'Signo', lat: -36.8238144, lng: 73.0563511 },
      { ...base, id: '3', name: 'x', address: 'Sin coordenadas', lat: null, lng: null },
    ]);
    expect(points.map((p) => [p.id, p.lng])).toEqual([['2', -73.05635]]);
    expect(stats).toMatchObject({ raw: 3, outsideRegion: 2, signFixed: 1 });
  });

  it('junta el mismo local dado de alta dos veces y conserva si vende la tarjeta', () => {
    const { points, stats } = transformRechargePoints([
      { ...base, id: '569', name: 'x', address: 'Pasaje 9', lat: -36.8, lng: -73.04, sellsCard: true },
      { ...base, id: '249', name: 'x', address: 'Pasaje 9', lat: -36.8, lng: -73.04, sellsCard: false },
    ]);
    expect(points).toEqual([{ id: '249', address: 'Pasaje 9', lat: -36.8, lng: -73.04, sellsCard: true }]);
    expect(stats.merged).toBe(1);
  });
});

describe('transformServiceCenters', () => {
  it('lee nombre, comuna, horario y servicios', () => {
    const centers = transformServiceCenters([
      {
        id: '7',
        type: 'cau',
        name: 'CAU Concepción',
        address: 'Angol 564',
        zone: 'Concepción',
        lat: -36.827556867183176,
        lng: -73.05523743171915,
        phone: '600 600 0701',
        hours: 'lunes a viernes de 08:30 a 19:30 horas',
        status: 0,
        services: [{ id: '6', name: 'Venta de tarjetas', color: 'cyan' }, { id: '7', name: 'Recarga' }],
        images: [],
      },
    ]);
    expect(centers).toEqual([
      {
        id: '7',
        name: 'CAU Concepción',
        address: 'Angol 564',
        comuna: 'Concepción',
        lat: -36.82756,
        lng: -73.05524,
        hours: 'lunes a viernes de 08:30 a 19:30 horas',
        phone: '600 600 0701',
        services: ['Venta de tarjetas', 'Recarga'],
      },
    ]);
  });
});

describe('transformRechargeRules', () => {
  it('lee mínimo, máximo y saldo máximo', () => {
    expect(transformRechargeRules({ min: 580, max: 25000, maxBalance: 50000, quickAmounts: [1000] })).toEqual({
      min: 580,
      max: 25000,
      maxBalance: 50000,
    });
    expect(transformRechargeRules({ min: '580' })).toBeNull();
  });
});
