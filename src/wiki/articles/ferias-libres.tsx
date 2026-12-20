// Ferias libres del Gran Concepción y los desvíos de micros que causan. La
// lista, los días, el horario y el tramo de calle de cada feria son
// src/data/ferias.generated.ts (ODEPA y OpenStreetMap): el mismo dato de la
// capa Ferias libres y de los avisos de desvío del visor, así el artículo y
// el mapa no se separan. Lo que vio el GPS es una medición propia: las listas
// de desvíos del recolector del 9 al 14 de diciembre de 2026, repasadas con
// la regla del visor (src/lib/ferias.ts).

import { DetourStrip, FeriaChip, TenthsMeter } from '@/components/detour-parts';
import { FERIAS, FERIAS_SOURCE } from '@/data/ferias.generated';
import {
  FERIA_AFTER_MIN,
  FERIA_BEFORE_MIN,
  FERIA_NEAR_M,
  FERIA_POINT_NEAR_M,
  FERIA_START_AFTER_MIN,
  feriaDays,
  feriaHours,
  feriaName,
  feriaPlace,
  feriaStreets,
} from '@/lib/ferias';
import { OFFICIAL_BEFORE_MIN, OFFICIAL_NEAR_M } from '@/lib/official-notices';
import { cn } from '@/lib/utils';
import { ArticleSummary, DataTable, FactStrip, PendingBanner, Section, SourceLink, Sources } from './_components';

const LINK = 'underline underline-offset-2';
const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Las de cada semana por día (una de varios días va en cada uno); las del mes, aparte. */
const BY_DAY = WEEKDAYS.map((label, day) => ({
  label,
  ferias: FERIAS.filter((f) => f.monthWeek == null && f.days.includes(day)),
}));
const COMMUNES = new Set(FERIAS.map((f) => f.commune)).size;
const ON_STREET = FERIAS.filter((f) => f.onStreet).length;
const PLACED = FERIAS.filter((f) => f.path).length;
const BUSIEST = [...BY_DAY].sort((a, b) => b.ferias.length - a.ferias.length)[0];
/** Por comuna, en orden alfabético, y en cada una por nombre. */
const BY_COMMUNE = [...new Set(FERIAS.map((f) => f.commune))]
  .sort((a, b) => a.localeCompare(b, 'es'))
  .map((commune) => ({
    commune,
    ferias: FERIAS.filter((f) => f.commune === commune).sort((a, b) => feriaName(a).localeCompare(feriaName(b), 'es')),
  }));

const hours = (minutes: number) => `${minutes / 60} h`;
const FERIA_BY_ID = new Map(FERIAS.map((f) => [f.id, f]));

/**
 * Lo que vio el GPS del 9 al 14 de diciembre de 2026: los tramos de desvío
 * junto a una feria de ese día, juntos por feria y día. Servicios: los
 * distintos (línea, letra y sentido) que se desviaron; de `from` a `to`:
 * desde que el GPS vio el primero hasta que volvieron a pasar. La feria (su
 * nombre, calles y horario) sale de la lista de ODEPA por su id.
 */
const SEEN: ReadonlyArray<{ day: string; feria: number; services: number; from: string; to: string }> = [
  { day: 'Jueves 10', feria: 936, services: 1, from: '07:03', to: '18:01' },
  { day: 'Viernes 11', feria: 984, services: 10, from: '06:38', to: '16:46' },
  { day: 'Sábado 12', feria: 939, services: 1, from: '07:04', to: '17:02' },
  { day: 'Sábado 12', feria: 973, services: 10, from: '07:49', to: '11:16' },
  { day: 'Sábado 12', feria: 959, services: 1, from: '10:38', to: '12:19' },
  { day: 'Domingo 13', feria: 961, services: 6, from: '06:48', to: '19:36' },
  { day: 'Domingo 13', feria: 985, services: 20, from: '06:49', to: '19:32' },
  { day: 'Domingo 13', feria: 948, services: 5, from: '08:43', to: '16:45' },
];
const SEEN_ROWS = SEEN.flatMap((row) => {
  const feria = FERIA_BY_ID.get(row.feria);
  return feria ? [{ ...row, feria }] : [];
});

/** La línea de tiempo va de las 06:00 a las 21:00. */
const AXIS_FROM = 6 * 60;
const AXIS_TO = 21 * 60;
const AXIS_TICKS = [6, 9, 12, 15, 18, 21];
const minutesOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const axisPct = (minutes: number) => `${((Math.min(AXIS_TO, Math.max(AXIS_FROM, minutes)) - AXIS_FROM) / (AXIS_TO - AXIS_FROM)) * 100}%`;
const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * Cada feria que desvió micros: su horario, una banda verde (el verde con
 * que el mapa dibuja la feria, con borde para que se lea sobre el fondo), y
 * el desvío que vio el GPS, una barra ámbar (el color de los desvíos en el
 * mapa) encima. Se ve que el desvío empieza antes de abrir y termina después
 * de cerrar. La tabla con las mismas cifras va plegada debajo.
 */
function DetourTimeline() {
  return (
    <figure className="space-y-3" data-feria-timeline={SEEN_ROWS.length}>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground" aria-hidden>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-3.5 w-6 rounded-[4px] border border-feria bg-feria/20" />
          Horario de la feria
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-2 w-6 rounded-full bg-stale" />
          Desvío que vio el GPS
        </span>
      </div>
      <ul className="space-y-2.5">
        {SEEN_ROWS.map(({ day, feria, services, from, to }) => {
          const opens = feria.opens ?? 0;
          const closes = feria.closes ?? 24 * 60;
          const start = minutesOf(from);
          const end = minutesOf(to);
          return (
            <li key={`${day}-${feria.id}`} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[15rem_1fr]">
              <span className="sr-only">
                {day}, {feriaName(feria)}: abre de {clockOf(opens)} a {clockOf(closes)}; el GPS vio el desvío de {from} a {to}, en {services}{' '}
                {services === 1 ? 'servicio' : 'servicios'}.
              </span>
              <span aria-hidden className="text-[13px] leading-snug">
                {/* La calle va en la tabla: en el renglón partía la fila y dejaba el «·» colgando. */}
                <span className="block font-medium">{feriaName(feria)}</span>
                <span className="block text-muted-foreground">
                  <span className="text-foreground">{day}</span> · {services} {services === 1 ? 'servicio' : 'servicios'}
                </span>
              </span>
              <span aria-hidden className="relative block h-7">
                {AXIS_TICKS.map((h) => (
                  <span key={h} className="absolute inset-y-0 w-px bg-border" style={{ left: axisPct(h * 60) }} />
                ))}
                <span
                  className="absolute inset-y-0.5 rounded-[4px] border border-feria bg-feria/20"
                  style={{ left: axisPct(opens), width: `calc(${axisPct(closes)} - ${axisPct(opens)})` }}
                  title={`${feriaName(feria)} · ${feriaStreets(feria)} · ${clockOf(opens)}–${clockOf(closes)}`}
                />
                <span
                  className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-stale ring-2 ring-background"
                  style={{ left: axisPct(start), width: `calc(${axisPct(end)} - ${axisPct(start)})` }}
                  title={`Desvío: ${from}–${to}`}
                />
              </span>
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="grid gap-x-4 sm:grid-cols-[15rem_1fr]">
        <span className="max-sm:hidden" />
        <span className="relative block h-4 text-[12px] tabular-nums text-muted-foreground">
          {AXIS_TICKS.map((h, i) => (
            // La primera y la última hora, hacia adentro: centradas en su raya se salen del ancho en un teléfono.
            <span
              key={h}
              className={cn('absolute', i === 0 ? '' : i === AXIS_TICKS.length - 1 ? '-translate-x-full' : '-translate-x-1/2')}
              style={{ left: axisPct(h * 60) }}
            >
              {String(h).padStart(2, '0')}:00
            </span>
          ))}
        </span>
      </div>
      <details className="text-[13px]">
        <summary className="cursor-pointer text-muted-foreground underline underline-offset-2">Las mismas cifras en una tabla</summary>
        <div className="pt-2">
          <DataTable columns={['Día', 'Feria', 'Calle', 'Horario', { label: 'Servicios', numeric: true }, 'Desvío']}>
            {SEEN_ROWS.map(({ day, feria, services, from, to }) => (
              <tr key={`${day}-${feria.id}`}>
                <td className="whitespace-nowrap px-3 py-2">{day}</td>
                <td className="px-3 py-2">
                  <span className="font-medium">{feriaName(feria)}</span>
                  <span className="text-muted-foreground"> · {feria.commune}</span>
                </td>
                <td className="px-3 py-2">{feriaStreets(feria)}</td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{feriaHours(feria)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{services}</td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {from}–{to}
                </td>
              </tr>
            ))}
          </DataTable>
        </div>
      </details>
    </figure>
  );
}

/** El día de una feria en la semana: un punto verde si se pone; hueco si es solo una semana del mes. */
function DayDot({ on, monthly }: { on: boolean; monthly: boolean }) {
  if (!on) return <span aria-hidden className="inline-block size-1.5 rounded-full bg-border" />;
  return <span aria-hidden className={cn('inline-block size-2.5 rounded-full', monthly ? 'border-2 border-feria' : 'bg-feria')} />;
}

/**
 * Todas las ferias en una tabla, por comuna, con la semana en puntos: se ve
 * de un vistazo qué días se ponen, qué día hay más y cuáles se ponen varios
 * días. Arriba de cada día, cuántas se ponen.
 */
function FeriasWeek() {
  const counts = WEEKDAYS.map((_, day) => FERIAS.filter((f) => f.days.includes(day)).length);
  return (
    <div className="overflow-x-auto rounded-md border" data-ferias-week={FERIAS.length}>
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b bg-muted/40 text-[12px] text-muted-foreground">
            <th className="px-3 py-2 text-left font-medium">Feria</th>
            {DAY_LETTERS.map((letter, day) => (
              <th key={day} className="w-7 px-0 py-2 text-center font-medium">
                <abbr title={WEEKDAYS[day]} className="no-underline">
                  {letter}
                </abbr>
                <span className="block font-normal tabular-nums">{counts[day]}</span>
              </th>
            ))}
            <th className="px-3 py-2 text-left font-medium max-sm:hidden">Horario</th>
          </tr>
        </thead>
        {BY_COMMUNE.map(({ commune, ferias }) => (
          <tbody key={commune} className="divide-y border-b last:border-b-0">
            <tr className="bg-muted/20">
              <th colSpan={9} scope="colgroup" className="px-3 py-1.5 text-left text-[12px] font-semibold">
                {commune} <span className="font-normal text-muted-foreground">· {ferias.length}</span>
              </th>
            </tr>
            {ferias.map((f) => {
              const monthly = f.monthWeek != null || f.days.length === 0;
              return (
                <tr key={f.id}>
                  <td className="px-3 py-2 align-top">
                    <span className="font-medium">{feriaName(f)}</span>
                    <span className="block text-[12px] text-muted-foreground">
                      {feriaPlace(f)}
                      {monthly && ` · ${feriaDays(f)}`}
                      <span className="sm:hidden"> · {feriaHours(f) || 'sin horario'}</span>
                    </span>
                    <span className="sr-only">
                      {feriaDays(f)}, {feriaHours(f) || 'sin horario'}
                    </span>
                  </td>
                  {WEEKDAYS.map((_, day) => (
                    <td key={day} className="px-0 py-2 text-center align-top">
                      <DayDot on={f.days.includes(day)} monthly={monthly} />
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums max-sm:hidden">{feriaHours(f) || 'Sin horario'}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/**
 * Cómo se ve en la ficha: la etiqueta de la feria y el tramo dibujado, con
 * las mismas piezas del visor (src/components/detour-parts.tsx) y el desvío
 * del domingo 13 en La Reconquista.
 */
function FeriaExample() {
  const feria = FERIA_BY_ID.get(985);
  if (!feria) return null;
  return (
    <figure className="space-y-2 rounded-md border bg-muted/20 p-3" data-feria-example>
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-[12px]">
        <span className="font-semibold">Pasan menos micros por estos 12 paraderos</span>
        <span className="text-muted-foreground">desde las 06:35</span>
      </p>
      <FeriaChip feria={feria} />
      <DetourStrip from="Grecia esq. Atenas Sur" to="Grecia esq. Atenas Norte" skipped={Array.from({ length: 12 }, () => '')} countOnly partial plural />
      <p className="flex items-start gap-2 text-[12px]">
        <TenthsMeter leaving={9} />
        <span>9 de cada 10 micros se desvían.</span>
      </p>
      <figcaption className="text-[12px] text-muted-foreground">
        La ficha de avisos el domingo 13 de diciembre de 2026, en La Reconquista.
      </figcaption>
    </figure>
  );
}

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps chronology, citations, and copy review coherent.
export default function FeriasLibres() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <PendingBanner>
        <strong>La lista de ferias es de ODEPA, actualizada en {FERIAS_SOURCE.updated}</strong>, y ODEPA advierte que puede no
        estar al día: una feria nueva, que cambió de calle o de día, no sale hasta que ODEPA la cambie. Lo del GPS es medición
        propia del 9 al 14 de diciembre de 2026.
      </PendingBanner>

      <FactStrip
        snapshot="2026-12-14"
        items={[
          { label: 'Ferias', value: `${FERIAS.length} en ${COMMUNES} comunas` },
          { label: 'En la calle', value: `${ON_STREET}, ${PLACED} con su tramo ubicado` },
          { label: 'Día con más', value: `${BUSIEST.label} (${BUSIEST.ferias.length})` },
          { label: 'Lista', value: `ODEPA, ${FERIAS_SOURCE.updated}` },
          { label: 'Visto por el GPS', value: '16 desvíos, 9 al 14 de diciembre de 2026' },
        ]}
      />

      <ArticleSummary
        bullets={[
          <>
            Una feria libre ocupa una o varias cuadras un día fijo de la semana. Las micros que pasan por esa calle se desvían, y
            las de las calles de al lado van más lentas.
          </>,
          <>
            El GPS de las micros lo ve: del 9 al 14 de diciembre de 2026, 16 tramos de desvío estuvieron junto a una feria de ese
            día, desde unas tres horas antes de abrir hasta casi cuatro horas después de cerrar.
          </>,
          <>
            En el visor, un desvío junto a una feria de hoy lleva la etiqueta de la feria, con su calle y su horario, no cuenta como
            desvío nuevo y se dibuja con la feria. La{' '}
            <a href="/?ferias=1" className={LINK}>
              capa Ferias libres
            </a>{' '}
            muestra las de hoy y las de los demás días.
          </>,
          <>
            Otros eventos que se repiten cada semana, aunque no estén en ninguna lista, el visor los reconoce como «lo de siempre» a
            esa hora.
          </>,
        ]}
      />

      <Section title="Qué hace una feria con las micros">
        <p>
          Los feriantes arman los puestos de madrugada y la calle queda cortada hasta que se limpia, en la tarde: la feria ocupa la
          calle bastante más que su horario. Las micros que tienen recorrido por ahí dan la vuelta por las calles del lado y se
          saltan los paraderos de esas cuadras. Si la feria está en un estacionamiento, una plaza o una manzana, la calle no se
          corta, pero la gente y los autos que llegan llenan las de alrededor.
        </p>
      </Section>

      <Section title="Lo que vio el GPS">
        <p>
          Del 9 al 14 de diciembre de 2026 el recolector del visor encontró 37 tramos de desvío en toda la red. Dieciséis estaban
          junto a una feria libre de ese día. Por feria, su horario y el desvío que vio el GPS, contando cada línea y sentido que
          se desvió como un servicio:
        </p>
        <DetourTimeline />
        <p>
          Los domingos son los días más marcados: tres ferias juntas desviaron micros de 31 servicios. Las ferias en la calle de
          Talcahuano, Coronel, Penco y Tomé no se notan en esa semana, ya sea porque ninguna micro pasa por su calle o porque las
          micros que pasan no tienen GPS.
        </p>
        <p>
          En las calles de al lado, durante el horario de la feria, las micros tardaron entre 1,2 y 1,5 veces lo de los otros días
          junto a seis ferias (Arenal, Hualpén 2 y 3, Las Canchas, la de Loma y Villa Nonguén). Junto a la mayoría no se notó.
        </p>
      </Section>

      <Section title="Cómo lo muestra el visor">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            En la ficha de avisos y en la de cada línea o paradero, un desvío junto a una feria de hoy lleva la etiqueta de la feria,
            con sus calles y su horario. No suma al número de avisos del mapa ni sale en las redes como desvío nuevo.
          </li>
          <li>
            En la ficha, el tramo del desvío va dibujado como en el mapa: en ámbar los paraderos donde las micros dejan y retoman el
            recorrido y, entre ellos, en gris, por donde no pasan.
          </li>
          <li>Al ver ese desvío en el mapa, la feria va dibujada en verde: el tramo de calle que ocupa o, si no se sabe, su punto.</li>
          <li>
            Un taco fuera de lo común junto a una feria de hoy también lleva su etiqueta. Para los tacos cuentan además las ferias en
            estacionamientos y plazas.
          </li>
          <li>
            Un desvío o un taco junto a un corte que avisó la autoridad en Transporte Informa Biobío lleva la etiqueta «Aviso
            oficial», con su calle, su horario y el enlace al aviso, y el mapa lo dibuja en índigo. Ese sí cuenta como desvío nuevo.
          </li>
          <li>
            Los cortes avisados para hoy salen aunque el GPS no vea un desvío: en la ficha de avisos, con las líneas que pasan por la
            calle cortada; en la de cada una de esas líneas y de los paraderos a {OFFICIAL_NEAR_M} m o menos, y en el mapa. Desde{' '}
            {hours(OFFICIAL_BEFORE_MIN)} antes del corte cuentan en el número de avisos del mapa.
          </li>
          <li>
            La{' '}
            <a href="/?ferias=1" className={LINK}>
              capa Ferias libres
            </a>
            , en el grupo «Ahora en la calle», marca las de hoy con su pin y su calle, y las de los demás días con un punto gris. Al
            tocar una dice cuándo se pone y dónde.
          </li>
        </ul>
        <FeriaExample />
      </Section>

      <Section title="Cómo se decide que un desvío es por una feria">
        <p>Un tramo de desvío es por una feria cuando se cumple todo esto, igual para todas las ferias:</p>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>Empieza el día de la semana de la feria; si la feria es del mes, en la semana que dice.</li>
          <li>
            Empieza entre {hours(FERIA_BEFORE_MIN)} antes de que abra y {hours(FERIA_START_AFTER_MIN)} después de que cierre, y sigue
            a lo más hasta {hours(FERIA_AFTER_MIN)} después del cierre.
          </li>
          <li>
            Algún paradero que se saltan, o donde dejan o retoman el recorrido, está a {FERIA_NEAR_M} m o menos del tramo de calle
            de la feria, o a {FERIA_POINT_NEAR_M} m de su punto si no se sabe el tramo.
          </li>
          <li>La feria está en la calle. Una en un estacionamiento o una plaza no corta la calle: solo cuenta para los tacos.</li>
        </ul>
        <p>
          Las cifras salen de esa semana: los 16 desvíos junto a ferias empezaron entre 2,9 horas antes de abrir y 4,9 horas
          después, terminaron hasta 3,6 horas después del cierre y quedaron a 187 m o menos del tramo, o a 395 m del punto. Ninguno
          de los otros 21 tramos cumple con eso junto a una feria de ese día.
        </p>
        <p>
          El tramo de cada feria sale de las calles de OpenStreetMap: la calle principal que da ODEPA, de la esquina con su calle de
          inicio a la esquina con la de término. De {ON_STREET} ferias en la calle, {PLACED} tienen su tramo; las demás van como un
          punto, porque ODEPA nombra varias calles o una esquina que no se encontró.
        </p>
      </Section>

      <Section title="Ferias de la semana">
        <p>
          Según ODEPA, por comuna. Cada punto es un día en que se pone la feria; arriba, cuántas hay ese día. Un punto hueco es una
          feria de una sola semana del mes. En el mapa, con la{' '}
          <a href="/?ferias=1" className={LINK}>
            capa Ferias libres
          </a>
          .
        </p>
        <FeriasWeek />
      </Section>

      <Section title="Lo que todavía no sabe">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Si la lista de ODEPA cambió. Esa semana hubo un desvío en la calle de una feria pero otro día: el domingo 13 en Maipú
            esquina Cruz, junto a la feria de Penco, que ODEPA da los sábados. Con más semanas de datos se sabrá si se repite. El del
            sábado 12 en Abdón Cifuentes esquina Sady Zañartu, la calle de la feria Santa Sabina, no era la feria: ese día la
            autoridad avisó una poda ahí de 09:00 a 16:00.
          </li>
          <li>
            Otros eventos: los cortes por obras, corridas y desfiles que avisa la autoridad en Transporte Informa Biobío sí los
            nombra el visor. Partidos, conciertos y procesiones sin aviso no tienen una lista pública con calles y horas. Los que se
            repiten a la misma hora los reconoce el visor por lo que ya vio otros días: el desvío dice «Lo de siempre» o «Se
            repite» y tampoco cuenta como nuevo.
          </li>
        </ul>
      </Section>

      <Sources>
        <SourceLink href={FERIAS_SOURCE.page}>ODEPA · Localizador Nacional de Ferias Libres</SourceLink>
        <SourceLink href="https://biobio.transporteinforma.cl/estado-de-la-movilidad/">
          Transporte Informa Biobío · Estado de la movilidad
        </SourceLink>
        <SourceLink href="https://www.openstreetmap.org/copyright">OpenStreetMap · calles (ODbL)</SourceLink>
      </Sources>
    </div>
  );
}
