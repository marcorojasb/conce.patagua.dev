// «Sobre estos datos» del planificador, al pie del panel (anatomía de ficha):
// cerrado dice de qué medición salen los minutos de las filas; abierto, lo que
// el panel ya no explica en cada fila, en filas con chips (qué se busca, de
// dónde salen la caminata, la espera, el viaje y el pasaje), la barra con sus
// piezas al lado, las marcas de la lista con lo que quieren decir y el
// artículo del wiki que lo explica entero
// (src/wiki/articles/como-calcula-el-planificador.tsx).

import { BookOpen } from 'lucide-react';
import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import { Pictogram } from '@/components/brand/pictogram';
import { JourneyBarLegend } from '@/components/journey-bar';
import { DataRows, SourceChip, TermList, type DataRow } from '@/components/ui/data-rows';
import { OPERATOR_TIMETABLES } from '@/data/operator-timetables';
import { EFE_VALID_FROM } from '@/data/static-service-patterns';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { LIVE_OPTIONS } from '@/lib/journey-live';
import type { WhenMode } from '@/lib/journey-when';
import { MAX_RIDES, TRANSFER_REACH_M, WALK_REACH_M } from '@/lib/journeys';
import { walkLimitLabel } from '@/lib/planner';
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
  const now = mode === 'now';
  // Qué busca: cuántas micros, cuánto a pie y qué no entra.
  const search: DataRow[] = [
    {
      key: 'viajes',
      icon: <Pictogram kind="micro" />,
      what: 'Viajes',
      value: <SourceChip>hasta {MAX_RIDES} micros o trenes</SourceChip>,
    },
    {
      key: 'a-pie',
      icon: <Pictogram kind="peaton" />,
      what: 'A pie',
      value: (
        <>
          <SourceChip>hasta {walkLimitLabel(WALK_REACH_M)} de A y de B</SourceChip>
          <SourceChip>cambios hasta {walkLimitLabel(TRANSFER_REACH_M)}</SourceChip>
          <SourceChip>{streets ? 'por calles y veredas' : 'en línea recta, con «~»'}</SourceChip>
        </>
      ),
      note: 'Cuánto caminar lo decide el costo; ninguna opción pierde contra ir todo a pie.',
    },
    {
      key: 'fuera',
      icon: <Pictogram kind="colectivo" />,
      what: 'No entran',
      value: (
        <>
          <SourceChip>buses rurales</SourceChip>
          <SourceChip>colectivos</SourceChip>
        </>
      ),
    },
  ];
  // De dónde salen los minutos de cada trecho, la hora y el pasaje.
  const minutes: DataRow[] = [
    {
      key: 'espera',
      icon: <Pictogram kind="paradero" />,
      what: 'Espera',
      value: (
        <>
          <SourceChip>media en el paradero</SourceChip>
          {now && <SourceChip>en vivo en las {LIVE_OPTIONS} primeras</SourceChip>}
        </>
      ),
      note: now ? 'En vivo, la que anuncia la app, ajustada a su error; si la línea no pasa, sin dato.' : undefined,
    },
    {
      key: 'viaje',
      icon: <Pictogram kind="en-vivo" />,
      what: 'Viaje',
      value: (
        <>
          <SourceChip>GPS · últimos {measurement?.days ?? 21} días</SourceChip>
          {measured && <SourceChip tone={few ? 'stale' : 'muted'}>{measuredDays(measurement)} con medición</SourceChip>}
          {now && <SourceChip>velocidad de la última hora</SourceChip>}
          {now && <SourceChip>evita los desvíos de hoy</SourceChip>}
        </>
      ),
    },
    {
      key: 'horario',
      icon: <Pictogram kind="biotren" />,
      what: 'Biotrén y 201',
      value: <SourceChip>con su horario</SourceChip>,
    },
    ...(mode === 'arrive'
      ? [
          {
            key: 'llegar',
            icon: <Pictogram kind="horario" />,
            what: 'Llegar a las',
            value: <SourceChip>la salida alcanza en un día lento</SourceChip>,
          },
        ]
      : []),
    {
      key: 'pasaje',
      icon: <Pictogram kind="tarjeta" />,
      what: 'Pasaje',
      value: (
        <>
          <SourceChip>del pasajero elegido</SourceChip>
          <SourceChip>cada micro se paga</SourceChip>
          <SourceChip>L2 con L1: un pasaje</SourceChip>
        </>
      ),
    },
    {
      key: 'calculo',
      what: 'Se calcula',
      value: <SourceChip>en tu navegador</SourceChip>,
      note: 'Salvo la caminata del mapa y el punto medio, al pedirlos: A y B van a routing.openstreetmap.de.',
    },
  ];
  // Las marcas de la lista y del paso a paso, cada una con lo que quiere decir.
  const terms = [
    { term: '48–58 min', meaning: few ? 'de un día normal a uno lento; con tan pocos días, puede quedar corto' : 'de un día normal a uno lento' },
    { term: '48+ min', meaning: 'alguna espera sin medir' },
    {
      term: 'sin medición',
      meaning: `poca medición o micro sin GPS (302, 304): sin minutos${mode === 'arrive' ? ' ni hora de salida' : ''} y, por tiempo, al final`,
    },
    { term: 'medido en otras horas o días', meaning: 'o con las líneas que van por los mismos paraderos' },
  ];
  return (
    <AboutDataFold source={plannerSourceParts(measurement, streets)}>
      <div data-planner-limits-note>
        <DataRows rows={search} />
      </div>
      <div className="border-t pt-1.5" data-planner-times-note>
        <DataRows rows={minutes} />
      </div>
      {timed && <JourneyBarLegend className="border-t pt-1.5" />}
      <TermList terms={terms} className="border-t pt-1.5" />
      <a
        href={wikiUrl(PLANNER_ARTICLE)}
        className="inline-flex min-h-8 items-center gap-1.5 underline decoration-foreground/20 underline-offset-2 transition-colors hover:text-foreground focus-ring max-md:min-h-10"
        data-planner-article
      >
        <BookOpen className="size-3.5 shrink-0" aria-hidden />
        Cómo calcula el planificador
      </a>
      <SourceList
        items={[
          { href: 'https://www.openstreetmap.org/copyright', label: 'OpenStreetMap', aside: 'calles y veredas' },
          { href: 'https://routing.openstreetmap.de/', label: 'routing.openstreetmap.de', aside: 'a pie en el mapa' },
          { href: 'https://www.efe.cl/itinerario-biotren/', label: 'EFE · itinerario del Biotrén', aside: `desde ${EFE_VALID_FROM}` },
          ...(SANTA_JUANA_LIST ? [{ href: SANTA_JUANA_LIST.sourceUrl, label: 'kupos.cl · salidas de la 201', aside: 'lista del operador' }] : []),
        ]}
      />
    </AboutDataFold>
  );
}
