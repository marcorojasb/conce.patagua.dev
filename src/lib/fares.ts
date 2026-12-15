// Tarifas de cada red y cómo se pagan: la ficha del recorrido, el
// planificador y "Tarjeta BusApp" leen de aquí.

import { BIOTREN_ADULT_RANGE } from '@/lib/biotren-fares';
import type { BusPaymentPhase } from '@/lib/bus-payment';
import { isInterurban } from '@/lib/route-labels';
import type { Route } from '@/types/transport';

export type FareKind = 'adult' | 'senior' | 'student';

/** Tarifa urbana desde el 23 feb 2025; el pago electrónico no la cambió. */
export const URBAN_FARES: Record<FareKind, { label: string; amount: number }> = {
  adult: { label: 'Adulto', amount: 580 },
  senior: { label: 'Persona mayor', amount: 290 },
  student: { label: 'Estudiante (TNE)', amount: 190 },
};

export function formatClp(amount: number): string {
  return `$${Math.round(amount).toLocaleString('es-CL')}`;
}

export interface Fare {
  value: string;
  unit: string;
  /** Medio de pago, cuando se sabe cuál es. */
  payment: string | null;
  /** Lo que pagan otros pasajeros o otros tramos, en cifras: «Persona mayor $290». */
  others: { label: string; amount: string }[];
  /** Datos sueltos para chips: desde cuándo rige, zonas, que no es la urbana. */
  facts: string[];
  /** Una oración corta, si las cifras y los chips no bastan. */
  note: string | null;
  /** Servicio del pago electrónico BusApp: la tarjeta dice cómo pagar y dónde recargar. */
  busapp: boolean;
  /**
   * Cómo validar cuando de eso depende lo que se cobra (Tomé, por tramo): va a
   * la vista y no en la nota. La segunda validación es para que se cobre el
   * tramo del viaje (El Conquistador, 1-12-2026; docs/research/buspay-2026-12-02.md).
   */
  validation: string | null;
}

const BUSAPP_CHIP: Record<BusPaymentPhase, string> = {
  'cash-only': 'Efectivo',
  mixed: 'Efectivo o BusApp',
  electronic: 'Solo pago electrónico',
};

// Tarifa adulto vigente de cada red, la misma que citan sus artículos del
// wiki (biotren, ruta-201-santa-juana, concepcion-tome,
// concepcion-coronel-lota, buspay y el perímetro de exclusión urbano). El
// pago electrónico BusApp cubre las micros urbanas, Tomé y Santa Juana; no
// cambió la tarifa.
export function routeFare(route: Pick<Route, 'type' | 'network'>, phase: BusPaymentPhase): Fare {
  if (route.type === 'biotren') {
    return {
      value: `${formatClp(BIOTREN_ADULT_RANGE.min)} – ${formatClp(BIOTREN_ADULT_RANGE.max)}`,
      unit: 'CLP adulto, por tramo',
      payment: 'Tarjeta Conecta',
      others: [],
      facts: ['10 zonas', 'desde 2 ene 2026', 'sin BusApp'],
      note: 'De la zona de subida a la de bajada, con la tarjeta Conecta.',
      busapp: false,
      validation: null,
    };
  }
  if (route.network === 'Interurbano Santa Juana') {
    return {
      value: '$1.000',
      unit: 'CLP adulto',
      payment: BUSAPP_CHIP[phase],
      others: [
        { label: 'Estudiante', amount: '$330' },
        { label: 'Persona mayor', amount: 'gratis' },
        { label: 'Con discapacidad', amount: 'gratis' },
      ],
      facts: ['licitada · DTPR ELC0007', 'no es la urbana'],
      note: null,
      busapp: true,
      validation: null,
    };
  }
  if (route.network === 'Interurbano Tomé') {
    return {
      value: '$780 – $830',
      unit: 'CLP adulto',
      payment: BUSAPP_CHIP[phase],
      others: [
        { label: 'Hasta Tomé', amount: '$780' },
        { label: 'Hasta Dichato', amount: '$830' },
      ],
      facts: ['reajuste del 23 feb 2025', 'no es la urbana'],
      note: null,
      busapp: true,
      validation:
        phase === 'cash-only'
          ? null
          : 'Por tramo: valida al subir y otra vez al bajar, en cualquier validador.',
    };
  }
  if (route.network === 'Interurbano Lota') {
    return {
      value: 'Sin tarifa única',
      unit: 'interurbano',
      payment: null,
      others: [],
      facts: ['por operador y tramo', 'BusApp sin confirmar'],
      note: 'Las comunas anunciadas para el pago electrónico no incluyen Coronel ni Lota.',
      busapp: false,
      validation: null,
    };
  }
  if (isInterurban(route)) {
    return {
      value: 'Tarifa propia',
      unit: 'interurbano',
      payment: null,
      others: [],
      facts: ['no es la urbana'],
      note: null,
      busapp: false,
      validation: null,
    };
  }
  return {
    value: formatClp(URBAN_FARES.adult.amount),
    unit: 'CLP adulto',
    payment: BUSAPP_CHIP[phase],
    others: [
      { label: 'Persona mayor', amount: formatClp(URBAN_FARES.senior.amount) },
      { label: 'Estudiante (TNE)', amount: formatClp(URBAN_FARES.student.amount) },
    ],
    facts: ['tarifa urbana', 'desde 23 feb 2025', 'igual con pago electrónico'],
    note: null,
    busapp: true,
    validation: null,
  };
}
