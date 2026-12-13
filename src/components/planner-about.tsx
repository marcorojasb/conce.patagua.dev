// «Sobre estos datos» del planificador, al pie del panel (anatomía de ficha):
// cerrado dice de qué medición salen los minutos de las filas; abierto, lo que
// el panel ya no explica en cada fila (qué se busca, de dónde salen los minutos
// y la espera, qué es «sin medición», la barra, el pasaje), lo que no entra y
// el artículo del wiki que lo explica entero
// (src/wiki/articles/como-calcula-el-planificador.tsx).

import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import { OPERATOR_TIMETABLES } from '@/data/operator-timetables';
import { EFE_VALID_FROM } from '@/data/static-service-patterns';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { LIVE_OPTIONS } from '@/lib/journey-live';
import type { WhenMode } from '@/lib/journey-when';
import { MAX_RIDES, TRANSFER_REACH_M, WALK_REACH_M } from '@/lib/journeys';
import { ridesWord, walkLimitLabel } from '@/lib/planner';
import type { PlannerMeasurement } from '@/types/ui-contracts';
import type { TravelDayType } from '@/realtime/travel-times';
import { wikiUrl } from '@/wiki/map-links';

export const PLANNER_ARTICLE = 'como-calcula-el-planificador';

/** Bajo esto, la nota dice que los días medidos de ese tipo todavía son pocos. */
const FEW_DAYS = 5;

const DAY_NOUN: Readonly<Record<TravelDayType, readonly [string, string]>> = {
  0: ['día hábil', 'días hábiles'],
  1: ['sábado', 'sábados'],
  2: ['domingo o festivo', 'domingos o festivos'],
};

/** «1 día hábil», «3 sábados». */
export function measuredDays(measurement: PlannerMeasurement): string {
  const [one, many] = DAY_NOUN[measurement.dayType];
  return `${measurement.serviceDays} ${measurement.serviceDays === 1 ? one : many}`;
}

/** Lo que dice cerrado: la medición de los minutos, su fecha y las calles. */
export function plannerSourceParts(measurement: PlannerMeasurement | null, streets: boolean): string[] {
  const walk = streets ? ['calles de OpenStreetMap'] : [];
  if (!measurement || measurement.serviceDays === 0) return ['Sin minutos del GPS', ...walk];
  return [`GPS de ${measuredDays(measurement)}`, `al ${formatIsoDate(chileDate(new Date(measurement.generatedAt)))}`, ...walk];
}

const SANTA_JUANA_LIST = OPERATOR_TIMETABLES.find((timetable) => timetable.sourceUrl.includes('kupos.cl'));

export function PlannerAboutData({
  measurement,
  streets,
  timed,
  mode,
}: {
  measurement: PlannerMeasurement | null;
  streets: boolean;
  /** Hay opciones con minutos (y con barra). */
  timed: boolean;
  mode: WhenMode;
}) {
  const measured = measurement != null && measurement.serviceDays > 0;
  const few = measured && measurement.serviceDays < FEW_DAYS;
  const hour = mode === 'now' ? 'esta hora' : 'esa hora';
  return (
    <AboutDataFold source={plannerSourceParts(measurement, streets)}>
      <p data-planner-limits-note>
        Viajes con hasta {ridesWord(MAX_RIDES)} micros o trenes, con paraderos hasta {walkLimitLabel(WALK_REACH_M)} a pie de A y
        de B y cambios a pie de hasta {walkLimitLabel(TRANSFER_REACH_M)}; cuánto conviene caminar se decide con el costo de cada
        opción, como lo demás, y ninguna que pierda contra ir todo a pie. No entran los buses rurales ni los colectivos.
      </p>
      <p data-planner-times-note>
        Los minutos son {mode === 'now' ? 'a esta hora' : 'a la hora elegida'}: la caminata{' '}
        {streets ? 'por calles y veredas' : 'en línea recta, con «~»'}, la espera media en el paradero y el viaje según el GPS de
        las micros en los últimos {measurement?.days ?? 21} días{measured && `, ${measuredDays(measurement)} con medición`}. El
        rango va de un día normal a uno lento{few && ' y, con tan pocos días, puede quedar corto'}. El Biotrén y la 201 van con
        su horario.
      </p>
      <p data-planner-unmeasured-note>
        Con poca medición a {hour}, los minutos de una línea salen de las que van por los mismos paraderos o de otras horas, y
        su paso lo dice. Sin medición suficiente, o en micros que el GPS no sigue, como la 302 y la 304, la opción queda sin
        minutos{mode === 'arrive' && ' ni hora de salida'} y, por tiempo, va al final. Una espera sin medir deja el total con «+».
      </p>
      {mode === 'now' && (
        <p>
          Con «Ahora», la espera de las {LIVE_OPTIONS} primeras es hasta la micro que la app anuncia en vivo, con sus minutos
          corregidos por lo que la app suele errar a esa hora, en esa línea y en ese paradero; un día lento cuenta que llegue
          más tarde. El viaje lleva la velocidad de la última hora y no se sube ni se baja donde la línea va desviada hoy. Una
          línea que no pasa hace mucho más que su intervalo común no tiene espera conocida hasta que la app anuncie una micro suya.
        </p>
      )}
      {mode === 'arrive' && <p>Con «Llegar a las», la hora de salir alcanza también en un día lento.</p>}
      {timed && (
        <p>
          La barra va en la misma escala para todas: puntos a pie, gris la espera, cada micro en su color y, al final, una
          línea delgada hasta donde llega un día lento.
        </p>
      )}
      <p>
        El pasaje es el del pasajero elegido. Entre micros no hay transbordo: en una combinación se paga cada una; L2 con L1 del
        Biotrén es un solo pasaje.
      </p>
      <p>
        La caminata por calles en el mapa y el punto medio los traza routing.openstreetmap.de con A y B, solo al pedirlos; lo
        demás se calcula en tu navegador.
      </p>
      <p>
        Cómo se calcula, con sus fuentes y lo que todavía no sabe:{' '}
        <a href={wikiUrl(PLANNER_ARTICLE)} className="underline underline-offset-2 hover:text-foreground" data-planner-article>
          Cómo calcula el planificador
        </a>
        .
      </p>
      <SourceList
        items={[
          { href: 'https://www.openstreetmap.org/copyright', label: 'OpenStreetMap', aside: 'calles y veredas' },
          { href: 'https://www.efe.cl/itinerario-biotren/', label: 'EFE · itinerario del Biotrén', aside: `desde ${EFE_VALID_FROM}` },
          ...(SANTA_JUANA_LIST ? [{ href: SANTA_JUANA_LIST.sourceUrl, label: 'kupos.cl · salidas de la 201', aside: 'lista del operador' }] : []),
        ]}
      />
    </AboutDataFold>
  );
}
