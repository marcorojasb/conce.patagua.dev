// Cuánto le cuesta un viaje a quien lo hace, en minutos arriba de la micro: el
// «costo generalizado» con que se planifica el transporte. El planificador lo
// usa para elegir qué opciones mostrar, no para ordenarlas (la lista se ordena
// por tiempo, a pie, precio o cambios).
//
// No hay un solo peso correcto: a una persona le cuesta más caminar, a otra
// cambiar de micro, a otra el pasaje. Por eso se mira un rango de pesos,
// sacado de estudios y no de casos de prueba, y una opción se muestra si sería
// la mejor (o casi, por SHOW_EPS_MIN) para alguien dentro de ese rango:
//
// - Caminar y esperar pesan entre 1,5 y 2 veces lo mismo arriba de la micro.
//   El Ministerio de Desarrollo Social pone 2 (Precios Sociales 2025: $6.252
//   la hora esperando o caminando, el doble que arriba), y OpenTripPlanner
//   camina con 2; en Santiago, lo que más se castiga de un transbordo es la
//   caminata (Navarrete y Ortúzar, 2013).
// - Cada cambio, aparte de su caminata y su espera, suma entre 5 y 15 minutos.
//   OpenTripPlanner cobra 10 por subida; en Madrid, con pasaje integrado,
//   Garcia-Martinez et al. (2018) miden de 15 a 18.
// - El pasaje se cuenta al valor social del tiempo urbano en Chile (MDSF,
//   Precios Sociales 2025: $3.126 la hora arriba del vehículo): entero, o la
//   parte que paga un estudiante ($190 de $580, un tercio), que es también lo
//   que pesa el pasaje adulto para quien gana el triple. Aquí cada micro se
//   paga aparte: un cambio cuesta también otro pasaje.
// - Los minutos, los de un día normal o los de uno lento (el mismo rango que
//   muestra cada opción): quien tiene que llegar a la hora mira el día lento,
//   y ahí un tren con horario le gana a una micro que se atrasa con el taco.
//
// Así, subirse a una micro para dos cuadras casi nunca vale (otra espera, otro
// cambio y otro pasaje por lo que se camina en 3 minutos), pero una sola
// parada de la 201, que avanza kilómetros, sí.

import { URBAN_FARES } from '@/lib/fares';

/** Lo que pesan caminar y esperar contra ir arriba de la micro. */
export const OUTSIDE_WEIGHTS = [1.5, 1.75, 2] as const;
/** Minutos que suma cada cambio, aparte de su caminata y su espera. */
export const TRANSFER_PENALTIES_MIN = [5, 10, 15] as const;
/** Valor social del tiempo urbano en Chile, por hora arriba del vehículo (MDSF, Precios Sociales 2025). */
export const VALUE_OF_TIME_CLP_PER_HOUR = 3126;
/** Qué parte del pasaje adulto se cuenta: la de un estudiante (o de quien gana el triple) y entero. */
export const FARE_SHARES = [URBAN_FARES.student.amount / URBAN_FARES.adult.amount, 1] as const;
/** Un pasaje que no está publicado se cuenta como uno urbano adulto. */
const UNKNOWN_FARE_CLP = URBAN_FARES.adult.amount;

export interface CostWeights {
  /** Con los minutos de un día lento. */
  slow: boolean;
  /** Peso de caminar y esperar (1: como arriba de la micro). */
  outside: number;
  /** Minutos por cada cambio. */
  transfer: number;
  /** Minutos por peso de pasaje adulto. */
  perPeso: number;
}

const MINUTES_PER_PESO = 60 / VALUE_OF_TIME_CLP_PER_HOUR;

/** Todas las combinaciones de pesos que se miran. */
export const COST_WEIGHTS: readonly CostWeights[] = [false, true].flatMap((slow) =>
  OUTSIDE_WEIGHTS.flatMap((outside) =>
    TRANSFER_PENALTIES_MIN.flatMap((transfer) => FARE_SHARES.map((share) => ({ slow, outside, transfer, perPeso: share * MINUTES_PER_PESO }))),
  ),
);

/** Los de referencia, para ordenar antes de elegir: el medio de cada rango y el pasaje adulto entero. */
export const CENTRAL_WEIGHTS: CostWeights = { slow: false, outside: 1.75, transfer: 10, perPeso: MINUTES_PER_PESO };

/** Lo que entra al costo de una opción. */
export interface CostParts {
  /** Minutos de puerta a puerta, un día normal y uno lento (ya cuentan la caminata y las esperas una vez). */
  totalMin: number;
  slowTotalMin: number;
  walkMin: number;
  waitMin: number;
  rides: number;
  /** Pasaje adulto conocido y si falta alguno. */
  fare: number;
  fareUnknown: boolean;
}

/** El costo de una opción con esos pesos, en minutos arriba de la micro. */
export function journeyCost(parts: CostParts, weights: CostWeights): number {
  const fare = parts.fare + (parts.fareUnknown ? UNKNOWN_FARE_CLP : 0);
  return (
    (weights.slow ? parts.slowTotalMin : parts.totalMin) +
    (weights.outside - 1) * (parts.walkMin + parts.waitMin) +
    weights.transfer * Math.max(0, parts.rides - 1) +
    weights.perPeso * fare
  );
}

/** El costo con cada combinación de COST_WEIGHTS, en el mismo orden. */
export function journeyCosts(parts: CostParts): number[] {
  return COST_WEIGHTS.map((weights) => journeyCost(parts, weights));
}
