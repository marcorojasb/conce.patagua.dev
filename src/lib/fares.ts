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
  note: string;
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
      note: 'Tarifas vigentes desde el 2 ene 2026: se cobra según la zona de la estación donde se sube y la de la estación donde se baja (10 zonas). Abre una estación para ver el pasaje desde ahí a cada una de las otras. Se paga con la tarjeta Conecta en los validadores de estación. La tarjeta BusApp de las micros no sirve en el Biotrén: no hay integración tarifaria.',
      busapp: false,
      validation: null,
    };
  }
  if (route.network === 'Interurbano Santa Juana') {
    return {
      value: '$1.000',
      unit: 'CLP adulto',
      payment: BUSAPP_CHIP[phase],
      note: 'Tarifa del servicio licitado Santa Juana ↔ Concepción (DTPR ELC0007); no aplica la tarifa urbana. Estudiantes $330; adultos mayores y personas con discapacidad, gratis.',
      busapp: true,
      validation: null,
    };
  }
  if (route.network === 'Interurbano Tomé') {
    return {
      value: '$780 – $830',
      unit: 'CLP adulto',
      payment: BUSAPP_CHIP[phase],
      note: '$780 hasta Tomé y $830 hasta Dichato desde el reajuste del 23 feb 2025 (perímetro de exclusión de Tomé); no aplica la tarifa urbana.',
      busapp: true,
      validation:
        phase === 'cash-only'
          ? null
          : 'Pago electrónico por tramo: valida al subir y otra vez al bajar (en cualquier validador) para que se cobre solo el tramo de tu viaje.',
    };
  }
  if (route.network === 'Interurbano Lota') {
    return {
      value: 'Sin tarifa única',
      unit: 'interurbano',
      payment: null,
      note: 'No hay una tarifa única publicada para Lota ↔ Concepción: varía por operador y tramo. No está confirmado que acepte el pago electrónico BusApp: las comunas anunciadas no incluyen Coronel ni Lota. Revisa el artículo del corredor en el wiki.',
      busapp: false,
      validation: null,
    };
  }
  if (isInterurban(route)) {
    return {
      value: 'Tarifa propia',
      unit: 'interurbano',
      payment: null,
      note: 'No aplica la tarifa urbana. Revisa el artículo del recorrido en el wiki.',
      busapp: false,
      validation: null,
    };
  }
  return {
    value: formatClp(URBAN_FARES.adult.amount),
    unit: 'CLP adulto',
    payment: BUSAPP_CHIP[phase],
    note: `Tarifa urbana del Gran Concepción vigente desde el 23 feb 2025: persona mayor ${formatClp(URBAN_FARES.senior.amount)} con su tarjeta, estudiante ${formatClp(URBAN_FARES.student.amount)} con TNE. El pago electrónico no la cambió.`,
    busapp: true,
    validation: null,
  };
}
