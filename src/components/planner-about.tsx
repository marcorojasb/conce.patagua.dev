// «Sobre estos datos» del planificador, al pie del panel (anatomía de ficha):
// cerrado dice de qué medición salen los minutos de las filas; abierto, cómo se
// leen los minutos y la barra, lo que no entra y el artículo del wiki que lo
// explica entero (src/wiki/articles/como-calcula-el-planificador.tsx).

import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import { OPERATOR_TIMETABLES } from '@/data/operator-timetables';
import { EFE_VALID_FROM } from '@/data/static-service-patterns';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { LIVE_OPTIONS } from '@/lib/journey-live';
import type { WhenMode } from '@/lib/journey-when';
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
  const few = measurement != null && measurement.serviceDays > 0 && measurement.serviceDays < FEW_DAYS;
  return (
    <AboutDataFold source={plannerSourceParts(measurement, streets)}>
      <p data-planner-times-note>
        Los minutos son {mode === 'now' ? 'a esta hora' : 'a la hora elegida'}: a pie{' '}
        {streets ? 'por calles y veredas de OpenStreetMap' : 'estimado en línea recta'}, la espera media en el paradero y lo que
        tardaron las micros según su GPS en los últimos {measurement?.days ?? 21} días; el rango llega hasta un día lento. Con
        varias líneas en un tramo, la espera es hasta la primera que pase. El Biotrén y la 201, según su horario.
        {measurement && measurement.serviceDays > 0 && (
          <>
            {' '}
            En esos días hay {measuredDays(measurement)} con medición{few ? ': todavía es poco y el rango puede quedar corto' : ''}.
          </>
        )}
      </p>
      {mode === 'now' && (
        <p>
          Con «Ahora», además, la espera de las {LIVE_OPTIONS} primeras es hasta la micro que la app anuncia en vivo y que alcanzas
          caminando, con sus minutos corregidos por lo que la app suele errar a esa hora, en esa línea y en ese paradero; los
          tramos llevan la velocidad de la última hora y no se sube ni se baja donde la línea va desviada hoy.
        </p>
      )}
      {timed && (
        <p>
          La barra va en la misma escala para todas: punteado a pie, gris la espera, cada micro en su color y, con borde
          discontinuo, lo que suma un día lento.
        </p>
      )}
      <p>
        No entran los buses rurales ni los colectivos. El punto medio caminando y la caminata por calles en el mapa los traza routing.openstreetmap.de con A y B, solo
        si lo pides; lo demás se calcula en tu navegador.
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
