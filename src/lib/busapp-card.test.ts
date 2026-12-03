import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { maskCardNumber, normalizeCardNumber, rechargeUrl, tripsFor } from './busapp-card';
import { formatClp, URBAN_FARES } from './fares';

// Número inventado, con la forma de los de BusApp (letras y números).
const EXAMPLE = 'TEST0000001AB';

describe('número de tarjeta', () => {
  it('normaliza mayúsculas, espacios, puntos y guiones', () => {
    expect(normalizeCardNumber(' test 0000-001.ab ')).toBe(EXAMPLE);
  });

  it('rechaza lo que no tiene la forma de un número', () => {
    for (const bad of ['', 'abc12', 'A'.repeat(21), 'TEST0000/01', 'TEST000001ñ', '<script>']) {
      expect(normalizeCardNumber(bad), bad).toBeNull();
    }
  });

  it('el enlace de recarga lleva el número en Base64, como el botón de mibusapp.cl', () => {
    expect(rechargeUrl(EXAMPLE)).toBe('https://mibusapp.cl/recargar/?c=VEVTVDAwMDAwMDFBQg%3D%3D');
  });

  it('en pantalla solo los últimos 4', () => {
    expect(maskCardNumber(EXAMPLE)).toBe('•••• 01AB');
  });
});

describe('pasajes', () => {
  it('cuenta pasajes enteros con la tarifa elegida', () => {
    expect(tripsFor(5_000, URBAN_FARES.adult.amount)).toBe(8);
    expect(tripsFor(5_000, URBAN_FARES.senior.amount)).toBe(17);
    expect(tripsFor(5_000, URBAN_FARES.student.amount)).toBe(26);
    expect(tripsFor(579, 580)).toBe(0);
    expect(tripsFor(-100, 580)).toBe(0);
  });

  it('formatea pesos chilenos', () => {
    expect(formatClp(25_000)).toBe('$25.000');
    expect(formatClp(580)).toBe('$580');
  });
});

describe('store de la tarjeta', () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map();
    vi.resetModules();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sin pedir recordarla queda solo en memoria', async () => {
    const mod = await import('./busapp-card');
    mod.setBusappCard(EXAMPLE, false);
    expect(mod.getBusappCard().card).toBe(EXAMPLE);
    expect(stored.size).toBe(0);
  });

  it('recordarla la guarda en el equipo y se lee al volver; olvidarla la borra', async () => {
    let mod = await import('./busapp-card');
    const listener = vi.fn();
    mod.subscribeBusappCard(listener);
    mod.setBusappCard(EXAMPLE, true);
    mod.setBusappFare('senior');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(JSON.parse(stored.get('conce.busapp-card')!)).toEqual({ card: EXAMPLE, fare: 'senior' });

    vi.resetModules();
    mod = await import('./busapp-card');
    expect(mod.getBusappCard()).toEqual({ card: EXAMPLE, remembered: true, fare: 'senior' });

    mod.forgetBusappCard();
    expect(mod.getBusappCard().card).toBeNull();
    expect(stored.size).toBe(0);
  });

  it('dejar de recordarla la borra del equipo pero sigue en la pestaña', async () => {
    const mod = await import('./busapp-card');
    mod.setBusappCard(EXAMPLE, true);
    mod.setBusappCard(EXAMPLE, false);
    expect(stored.size).toBe(0);
    expect(mod.getBusappCard().card).toBe(EXAMPLE);
  });

  it('lo guardado que no es una tarjeta se ignora', async () => {
    stored.set('conce.busapp-card', JSON.stringify({ card: '../x', fare: 'adult' }));
    const mod = await import('./busapp-card');
    expect(mod.getBusappCard().card).toBeNull();
  });

  it('sin almacenamiento disponible igual funciona en memoria', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
      removeItem: () => {
        throw new Error('bloqueado');
      },
    });
    const mod = await import('./busapp-card');
    mod.setBusappCard(EXAMPLE, true);
    expect(mod.getBusappCard().card).toBe(EXAMPLE);
  });
});
