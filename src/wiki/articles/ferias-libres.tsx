// Ferias libres del Gran Concepción y los desvíos de micros que causan. La
// lista, los días, el horario y el tramo de calle de cada feria son
// src/data/ferias.generated.ts (ODEPA y OpenStreetMap): el mismo dato de la
// capa Ferias libres y de los avisos de desvío del visor, así el artículo y
// el mapa no se separan. Lo que vio el GPS es una medición propia: las listas
// de desvíos del recolector del 9 al 14 de diciembre de 2026, repasadas con
// la regla del visor (src/lib/ferias.ts).

import { FERIAS, FERIAS_SOURCE, type Feria } from '@/data/ferias.generated';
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
} from '@/lib/ferias';
import { ArticleSummary, DataTable, FactStrip, PendingBanner, Section, SourceLink, Sources } from './_components';

const LINK = 'underline underline-offset-2';
const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Las de cada semana por día (una de varios días va en cada uno); las del mes, aparte. */
const BY_DAY = WEEKDAYS.map((label, day) => ({
  label,
  ferias: FERIAS.filter((f) => f.monthWeek == null && f.days.includes(day)),
}));
const MONTHLY = FERIAS.filter((f) => f.monthWeek != null || f.days.length === 0);
const COMMUNES = new Set(FERIAS.map((f) => f.commune)).size;
const ON_STREET = FERIAS.filter((f) => f.onStreet).length;
const PLACED = FERIAS.filter((f) => f.path).length;
const BUSIEST = [...BY_DAY].sort((a, b) => b.ferias.length - a.ferias.length)[0];

const hours = (minutes: number) => `${minutes / 60} h`;

/**
 * Lo que vio el GPS del 9 al 14 de diciembre de 2026: los tramos de desvío
 * junto a una feria de ese día, juntos por feria y día. Servicios: los
 * distintos (línea, letra y sentido) que se desviaron; horas: desde que el
 * GPS vio el primero hasta que volvieron a pasar.
 */
const SEEN: ReadonlyArray<{ day: string; feria: string; commune: string; street: string; services: number; hours: string }> = [
  { day: 'Jueves 10', feria: 'Chillancito', commune: 'Concepción', street: 'Santa María', services: 1, hours: '07:03–18:01' },
  { day: 'Viernes 11', feria: 'Feria Libre Hualpén 2', commune: 'Hualpén', street: 'Reconquista', services: 10, hours: '06:38–16:46' },
  { day: 'Sábado 12', feria: 'Villa CAP', commune: 'Concepción', street: 'Quinchamalí', services: 1, hours: '07:04–17:02' },
  { day: 'Sábado 12', feria: 'Feria Arenal', commune: 'Talcahuano', street: 'Malaquias Concha', services: 10, hours: '07:49–11:16' },
  { day: 'Sábado 12', feria: 'Feria Libre Michaihue', commune: 'San Pedro de la Paz', street: 'Nueva Uno', services: 1, hours: '10:38–12:19' },
  { day: 'Domingo 13', feria: 'Feria San Pedro de la Costa', commune: 'San Pedro de la Paz', street: 'Av. Central', services: 6, hours: '06:48–19:36' },
  { day: 'Domingo 13', feria: 'Feria Libre Hualpén 3', commune: 'Hualpén', street: 'Reconquista, Grecia y Suecia', services: 20, hours: '06:49–19:32' },
  { day: 'Domingo 13', feria: 'Leonera', commune: 'Chiguayante', street: 'Los Andes y Escocia', services: 5, hours: '08:43–16:45' },
];

function FeriaRows({ ferias }: { ferias: readonly Feria[] }) {
  return ferias.map((f) => (
    <tr key={f.id}>
      <td className="px-3 py-2 font-medium">{feriaName(f)}</td>
      <td className="px-3 py-2">{f.commune}</td>
      <td className="px-3 py-2">{feriaPlace(f)}</td>
      <td className="whitespace-nowrap px-3 py-2">{feriaHours(f) || 'Sin horario'}</td>
    </tr>
  ));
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
            En el visor, un desvío junto a una feria de hoy dice «Hoy hay feria libre en…», no cuenta como desvío nuevo y se dibuja
            con la feria. La{' '}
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
          junto a una feria libre de ese día; agrupados por feria:
        </p>
        <DataTable columns={['Día', 'Feria', 'Calle', { label: 'Servicios', numeric: true }, 'Horas']}>
          {SEEN.map((row) => (
            <tr key={`${row.day}-${row.feria}`}>
              <td className="whitespace-nowrap px-3 py-2">{row.day}</td>
              <td className="px-3 py-2">
                <span className="font-medium">{row.feria}</span>
                <span className="text-muted-foreground"> · {row.commune}</span>
              </td>
              <td className="px-3 py-2">{row.street}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.services}</td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums">{row.hours}</td>
            </tr>
          ))}
        </DataTable>
        <p className="text-[13px] text-muted-foreground">
          Servicios: los que se desviaron, contando cada sentido. Horas: desde que el GPS vio el primer desvío hasta que las micros
          volvieron a pasar.
        </p>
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
            En la ficha de avisos y en la de cada línea o paradero, un desvío junto a una feria de hoy dice, por ejemplo, «Hoy hay
            feria libre en Reconquista, Grecia y Suecia, 09:30–16:30». No suma al número de avisos del mapa ni sale en las redes
            como desvío nuevo.
          </li>
          <li>Al ver ese desvío en el mapa, la feria va dibujada en verde: el tramo de calle que ocupa o, si no se sabe, su punto.</li>
          <li>
            Un taco fuera de lo común junto a una feria de hoy también la nombra. Para los tacos cuentan además las ferias en
            estacionamientos y plazas.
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

      <Section title="Ferias por día">
        <p>
          Según ODEPA. Una feria de varios días aparece en cada uno. En el mapa, con la{' '}
          <a href="/?ferias=1" className={LINK}>
            capa Ferias libres
          </a>
          .
        </p>
        {BY_DAY.filter((d) => d.ferias.length > 0).map((d) => (
          <div key={d.label} className="space-y-2">
            <h3 className="pt-2 text-[15px] font-semibold tracking-tight">
              {d.label} <span className="font-normal text-muted-foreground">· {d.ferias.length}</span>
            </h3>
            <DataTable columns={['Feria', 'Comuna', 'Dónde', 'Horario']}>
              <FeriaRows ferias={d.ferias} />
            </DataTable>
          </div>
        ))}
        {MONTHLY.length > 0 && (
          <div className="space-y-2">
            <h3 className="pt-2 text-[15px] font-semibold tracking-tight">Una vez al mes</h3>
            <ul className="ml-5 list-disc space-y-1">
              {MONTHLY.map((f) => (
                <li key={f.id}>
                  <span className="font-medium">{feriaName(f)}</span> ({f.commune}): {feriaDays(f).toLowerCase()}
                  {feriaHours(f) ? `, ${feriaHours(f)}` : ''}, en {feriaPlace(f)}.
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section title="Lo que todavía no sabe">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Si la lista de ODEPA cambió. Esa semana hubo dos desvíos en la calle de una feria pero otro día: el sábado 12 en Abdón
            Cifuentes esquina Sady Zañartu, la calle de la feria Santa Sabina, que ODEPA da los viernes, y el domingo 13 en Maipú
            esquina Cruz, junto a la feria de Penco, que ODEPA da los sábados. Con más semanas de datos se sabrá si se repiten.
          </li>
          <li>
            Otros eventos: partidos, conciertos, procesiones y ferias de temporada no tienen una lista pública con calles y horas
            como la de ODEPA. Los que se repiten a la misma hora los reconoce el visor por lo que ya vio otros días: el desvío dice
            «Lo de siempre» o «Se repite» y tampoco cuenta como nuevo.
          </li>
        </ul>
      </Section>

      <Sources>
        <SourceLink href={FERIAS_SOURCE.page}>ODEPA · Localizador Nacional de Ferias Libres</SourceLink>
        <SourceLink href="https://www.openstreetmap.org/copyright">OpenStreetMap · calles (ODbL)</SourceLink>
      </Sources>
    </div>
  );
}
