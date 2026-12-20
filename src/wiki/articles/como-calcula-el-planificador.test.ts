// El artículo «Cómo calcula el planificador» dice las cifras del código con
// palabras: si una cambia en el motor y no en el artículo, esto falla. Las
// cifras de una medición (la caminata contra la exacta, los tramos medidos)
// llevan su fecha en el artículo y no se prueban: cambian con cada sync.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatClp, URBAN_FARES } from '@/lib/fares';
import { APP_ERROR, LIVE_OPTIONS } from '@/lib/journey-live';
import { JOURNEY_LABEL_TEXT, JOURNEY_ORDER_TEXT } from '@/lib/journey-order';
import { WHEN_DAYS, WHEN_STEP_MIN } from '@/lib/journey-when';
import { CENTRAL_WEIGHTS, COST_WEIGHTS, FARE_SHARES, OUTSIDE_WEIGHTS, TRANSFER_PENALTIES_MIN, VALUE_OF_TIME_CLP_PER_HOUR } from '@/lib/journey-cost';
import { ALTERNATIVE_MIN, ALTERNATIVE_SHARE, MAX_JOURNEYS, MAX_RIDES, TRANSFER_REACH_M, WAIT_WEIGHT, WALK_REACH_M } from '@/lib/journeys';
import { WALK_M_PER_MIN } from '@/lib/nearby';
import { walkLimitLabel } from '@/lib/planner';
import { DEFAULT_WALK_FACTOR } from '@/lib/street-walk';
import { WALK_RINGS_M } from '@/lib/walk-codec';
import { RIDE } from '@/lib/ride-progress';
import { GUIDE } from '@/lib/trip-guide';
import { TODAY_FACTOR_MAX, TODAY_FACTOR_MIN, TODAY_MAX_AGE_MS, TODAY_MIN_BUSES } from '@/lib/today-traffic';
import { MAX_SCHEDULE_WAIT_MIN, MIN_MEASURED_SHARE, UNKNOWN_WAIT_MIN } from '@/lib/trip-times';
import { APP_ERROR_MIN_ANNOUNCEMENTS } from '@/realtime/app-error';
import { SNAPSHOT_MAX_AGE_MS } from '@/realtime/live-arrivals';
import { findArticle } from '@/wiki/articles';
import { PLANNER_ARTICLE } from '@/components/planner-about';
import { EXAMPLE, EXAMPLE_COSTS, EXAMPLE_WINNERS, examplePieces } from './_planificador';

const source = readFileSync(new URL('./como-calcula-el-planificador.tsx', import.meta.url), 'utf8');
// El texto de JSX parte renglones donde quiere: se compara con los espacios juntos.
const text = source.replace(/\s+/g, ' ');
const WORDS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis'];
const num = (value: number) => value.toLocaleString('es-CL').replace('-', '−');

describe('artículo «Cómo calcula el planificador»', () => {
  it('es el que enlaza el panel', () => {
    expect(findArticle(PLANNER_ARTICLE)?.slug).toBe(PLANNER_ARTICLE);
  });

  it('dice lo que busca y lo que se camina como el motor', () => {
    expect(text).toContain(`Hasta ${MAX_RIDES} micros o trenes (${MAX_RIDES - 1} cambios)`);
    expect(text).toContain(`hasta ${WORDS[MAX_RIDES]} micros o trenes`);
    expect(text).toContain(`Se muestran hasta ${MAX_JOURNEYS}`);
    expect(text).toContain(`entre ${num(OUTSIDE_WEIGHTS[0])} y ${num(OUTSIDE_WEIGHTS.at(-1)!)} veces lo mismo arriba de la micro`);
    expect(text).toContain(`entre ${TRANSFER_PENALTIES_MIN[0]} y ${TRANSFER_PENALTIES_MIN.at(-1)} minutos por cada cambio`);
    expect(text).toContain(`$${num(VALUE_OF_TIME_CLP_PER_HOUR)} la hora`);
    // El pasaje más bajo que se cuenta es el de estudiante (un tercio del adulto).
    expect(FARE_SHARES[0]).toBeCloseTo(1 / 3, 1);
    expect(text).toContain(`un tercio, lo que paga un estudiante (${formatClp(URBAN_FARES.student.amount)} de ${formatClp(URBAN_FARES.adult.amount)})`);
    expect(text).toContain(`mira paraderos hasta ${walkLimitLabel(WALK_REACH_M)} y cambios hasta ${TRANSFER_REACH_M} m`);
    expect(text).toContain(`paraderos hasta ${walkLimitLabel(WALK_REACH_M)} de A y de B y cambios a pie de hasta ${TRANSFER_REACH_M} metros`);
    expect(text).toContain(`con cada minuto a pie entre ${num(OUTSIDE_WEIGHTS[0])} y ${num(OUTSIDE_WEIGHTS.at(-1)!)} veces uno arriba`);
    // Otra forma de partir: un cuarto de la más rápida y ALTERNATIVE_MIN minutos, con los pesos del medio.
    expect(ALTERNATIVE_SHARE).toBe(0.25);
    expect(text).toContain(`a lo más un cuarto de lo que tarda la más rápida y ${ALTERNATIVE_MIN} minutos más que la de menor costo`);
    expect(text).toContain(`${WALK_M_PER_MIN} metros por minuto (${num((WALK_M_PER_MIN * 60) / 1000)} km/h)`);
    expect(text).toContain(`línea recta × ${num(DEFAULT_WALK_FACTOR)}`);
    // Ir todo a pie entra a la comparación como en journeys.ts (onFootMeters), hasta donde hay medición.
    expect(text).toContain('Todo a pie de A a B, para comparar, es la línea recta por el rodeo que miden');
    expect(text).toContain(`A más de ${walkLimitLabel(WALK_REACH_M)} no se compara`);
    expect(text).toContain('Cada opción se compara también con ir todo a pie, con los mismos pesos');
    // Los anillos del rodeo (walk-codec.ts) y que la búsqueda no mira más allá del último.
    expect(text).toContain(`${WORDS[WALK_RINGS_M.length]} distancias: hasta ${WALK_RINGS_M.map(num).join(', ').replace(/, ([\d.]+)$/, ' y $1')} m`);
    expect(WALK_REACH_M).toBeLessThanOrEqual(WALK_RINGS_M.at(-1)!);
    for (const label of Object.values(JOURNEY_LABEL_TEXT)) expect(text).toContain(`«${label}»`);
  });

  it('dice con qué peso se eligen las líneas juntas', () => {
    expect(text).toContain(`con cada minuto de espera a ${num(WAIT_WEIGHT)} veces uno arriba`);
    expect(text).toContain('src/lib/common-lines.ts');
  });

  it('dice cómo se elige la recomendada como journey-cost', () => {
    expect(COST_WEIGHTS).toHaveLength(2 * OUTSIDE_WEIGHTS.length * TRANSFER_PENALTIES_MIN.length * FARE_SHARES.length);
    expect(text).toContain(
      `más de esos ${COST_WEIGHTS.length} juegos de pesos (día normal o lento, ${WORDS[OUTSIDE_WEIGHTS.length]} pesos para caminar y esperar, ${WORDS[TRANSFER_PENALTIES_MIN.length]} para los cambios y ${WORDS[FARE_SHARES.length]} para el pasaje)`,
    );
    expect(text).toContain(`En «Ordenar por», «${JOURNEY_ORDER_TEXT.recomendada}» es el orden de la recomendada`);
  });

  it('dice las reglas de los minutos como trip-times', () => {
    expect(text).toContain(`menos del ${MIN_MEASURED_SHARE * 100} % de los tramos`);
    expect(text).toContain(`como si esperara ${UNKNOWN_WAIT_MIN} minutos`);
    expect(text).toContain(`Si no sale en ${MAX_SCHEDULE_WAIT_MIN / 60} horas`);
    expect(text).toContain(`hoy y ${WHEN_DAYS - 1} más`);
    expect(text).toContain(`al paso de ${WHEN_STEP_MIN} minutos`);
  });

  it('dice lo de «Ahora» como journey-live y today-traffic', () => {
    expect(text).toContain(`Las ${WORDS[LIVE_OPTIONS]} primeras opciones`);
    expect(text).toContain(`a lo más ${WORDS[LIVE_OPTIONS]} consultas por búsqueda`);
    expect(text).toContain(`hace menos de ${SNAPSHOT_MAX_AGE_MS / 60_000} minutos`);
    expect(text).toContain(`${TODAY_MIN_BUSES} micros o más y el dato es de hace menos de ${TODAY_MAX_AGE_MS / 60_000} minutos`);
    expect(text).toContain(`entre ${num(TODAY_FACTOR_MIN)} y ${num(TODAY_FACTOR_MAX)} veces lo típico`);
    expect(text).toContain(`con menos de ${APP_ERROR_MIN_ANNOUNCEMENTS} anuncios medidos a esa hora y plazo`);
    // La tabla del error de la app sin medición, fila por fila y en el mismo orden.
    const rows = [...source.matchAll(/\['[^']+', '([^']+)', '([^']+)', '([^']+)'\]/g)].map((m) => m.slice(1, 4));
    expect(rows).toEqual(APP_ERROR.map((band) => [num(band.biasMin), num(band.typicalMin), num(band.p90Min)]));
  });

  it('dice el pasaje urbano de fares.ts', () => {
    const { adult, student, senior } = URBAN_FARES;
    expect(text).toContain(`$${adult.amount} adulto, $${student.amount} estudiante con TNE, $${senior.amount} persona mayor`);
  });

  it('dice cuándo «Ir» cambia de etapa y avisa antes de bajar, como trip-guide.ts', () => {
    expect(text).toContain(`a ${GUIDE.atStopM} m del paradero empiezas a esperar`);
    expect(text).toContain(`cuando avanzas ${GUIDE.boardedM} m por el recorrido más allá de la subida`);
    expect(text).toContain(`queda a ${RIDE.warnM} m o menos por el recorrido`);
    expect(text).toContain(`A ${RIDE.arrivedM} m de la parada dice que llegaste`);
    expect(text).toContain(`menos precisa que ${RIDE.maxAccuracyM} m`);
    expect(text).toContain(`a más de ${RIDE.maxOffsetM} m del recorrido`);
    expect(text).toContain(`Se apaga solo a las ${GUIDE.maxMs / 3_600_000} horas`);
  });

  it('dibuja las mismas cifras que dice', () => {
    expect(text).toContain(`{ key: 'speed', value: '${WALK_M_PER_MIN} m', label: 'por minuto a pie' }`);
    expect(text).toContain(`{ key: 'reach', value: '${walkLimitLabel(WALK_REACH_M)}', label: 'de A o B al paradero' }`);
    expect(text).toContain(`{ key: 'transfer', value: '${TRANSFER_REACH_M} m', label: 'a pie en un cambio' }`);
    expect(text).toContain(`<RideAlertRule warnM={${RIDE.warnM}} arrivedM={${RIDE.arrivedM}} />`);
    expect(text).toContain(`<GuideStagesRule atStopM={${GUIDE.atStopM}} boardedM={${GUIDE.boardedM}} arrivedM={${RIDE.arrivedM}} />`);
  });

  it('el ejemplo del costo suma lo mismo que journey-cost y la recomendada no es la más rápida', () => {
    EXAMPLE.forEach((option, i) => {
      const sum = examplePieces(option).reduce((total, piece) => total + piece.minutes, 0);
      expect(sum).toBeCloseTo(EXAMPLE_COSTS[i], 6);
    });
    // Con los pesos del medio, el costo de la primera opción es menor (si no, el ejemplo no enseña nada).
    expect(EXAMPLE_COSTS[0]).toBeLessThan(EXAMPLE_COSTS[1]);
    expect(text).toContain(`con los pesos del medio (× ${num(CENTRAL_WEIGHTS.outside)} y ${CENTRAL_WEIGHTS.transfer} minutos por cambio)`);
    // Cada opción gana con algún juego de pesos y la directa con más: los cuadros muestran las dos.
    const wins = EXAMPLE.map((_, i) => EXAMPLE_WINNERS.filter((w) => w === i).length);
    expect(Math.min(...wins)).toBeGreaterThan(0);
    expect(wins[0]).toBeGreaterThan(wins[1]);
  });
});
