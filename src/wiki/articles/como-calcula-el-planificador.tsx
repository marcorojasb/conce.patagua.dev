// Cómo calcula el planificador: de dónde salen las opciones, los minutos, la
// caminata y el pasaje, qué mira en vivo y qué no sabe. Las cifras son las del
// código (src/lib/journeys.ts, trip-times.ts, street-walk.ts, journey-live.ts,
// today-traffic.ts, trip-fares.ts, journey-when.ts, journey-order.ts y, de
// «Ir» paso a paso, ride-progress.ts y trip-guide.ts):
// como-calcula-el-planificador.test.ts falla si una cambia y el artículo no.
// Lo que dice el panel en «Sobre estos datos» (src/components/planner-about.tsx)
// enlaza aquí.

import { AppWindow, Link2, Route as RouteIcon, Server } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { CompareBars, type CompareBar } from '@/components/ui/compare-bars';
import { DataRows, type DataRow } from '@/components/ui/data-rows';
import { FigureRow, type Figure } from '@/components/ui/figure-row';
import {
  CollapsibleSection,
  DataTable,
  FactStrip,
  KeyValueList,
  Lead,
  Section,
  SourceLink,
  Sources,
} from './_components';
import {
  CostExample,
  CostFormula,
  DayBands,
  FallbackChain,
  GuideStagesRule,
  RegularityScale,
  RideAlertRule,
  SharedLegBadges,
  WeightsGrid,
  WinChips,
} from './_planificador';

const REPO = 'https://github.com/marcorojasb/conce.patagua.dev/blob/main';

function WikiLink({ slug, children }: { slug: string; children: string }) {
  return (
    <a href={`/wiki/${slug}`} className="underline underline-offset-2">
      {children}
    </a>
  );
}

// Error de los minutos que anuncia la app, por plazo, cuando no hay medición (APP_ERROR de src/lib/journey-live.ts).
const APP_ERROR_ROWS: [string, string, string, string][] = [
  ['Menos de 2 min', '0', '0,8', '2,9'],
  ['2 a 5 min', '0,1', '1,5', '4,6'],
  ['5 a 10 min', '0,1', '2', '6,9'],
  ['10 a 20 min', '0,3', '3', '7,8'],
  ['20 min o más', '−0,1', '4,2', '9,8'],
];


// Lo que se mira a pie (los mismos números del texto: el test los compara con journeys.ts y nearby.ts).
const WALK_FIGURES: Figure[] = [
  { key: 'speed', value: '75 m', label: 'por minuto a pie' },
  { key: 'reach', value: '2 km', label: 'de A o B al paradero' },
  { key: 'transfer', value: '600 m', label: 'a pie en un cambio' },
];

// Banco de pruebas del 11-dic-2026 (tramos-a-pie): qué cambió al sacar los topes fijos a pie.
const WALK_BENCH: Figure[] = [
  { key: 'far', value: '0', label: 'cambian mirando hasta 3 km' },
  { key: 'old', value: '51', label: 'cambiaban con 1 km y 400 m' },
  { key: 'hop', value: '15 → 0', label: 'con un tramo corto antes de cambiar' },
];

// De A o B al paradero contra la caminata exacta (11-dic-2026), en metros: la mitad y 9 de cada 10.
const WALK_ERROR_ROWS: { range: string; how: string; half: number; p90: number }[] = [
  { range: 'Hasta 800 m', how: 'con el rodeo', half: 21, p90: 105 },
  { range: 'Hasta 800 m', how: 'línea recta', half: 136, p90: 384 },
  { range: '900 m a 2 km', how: 'con el rodeo', half: 69, p90: 385 },
  { range: '900 m a 2 km', how: 'como antes', half: 131, p90: 927 },
];

// Franjas horarias de los minutos del recolector (/api/travel-times), por su hora de comienzo.
const TRAVEL_BANDS = [0, 6, 7, 9, 12, 14, 17, 20, 22];

// Bloques de horas del error de la app (/api/app-error), por su hora de comienzo.
const APP_ERROR_BLOCKS = [0, 6, 9, 12, 15, 17, 20];

const TRAVEL_FALLBACK = [
  'todas las líneas por ese par, a esa hora',
  'la línea, todo el día',
  'el par, todo el día',
  'otro tipo de día',
];

// La espera calculada contra la real (GPS del 6 al 10-dic-2026, mediana de 9.142 grupos de líneas).
const WAIT_CHECK: CompareBar[] = [
  { key: 'real', label: 'la real', value: 1, display: '1', tone: 'muted' },
  { key: 'fit', label: 'esta cuenta', value: 0.95, display: '0,95', tone: 'foreground', emphasis: true },
  { key: 'random', label: 'al azar', value: 0.7, display: '0,70', tone: 'stale' },
];

// Error típico de la app el 9-dic-2026, sin corregir y corregido con lo del 6 al 8.
const APP_ERROR_CHECK: { label: string; bars: CompareBar[] }[] = [
  {
    label: '10 a 20 min de plazo',
    bars: [
      { key: 'raw', label: 'sin corregir', value: 3, display: '3 min', tone: 'muted' },
      { key: 'fixed', label: 'corregido', value: 2.4, display: '2,4 min', tone: 'foreground', emphasis: true },
    ],
  },
  {
    label: '20 min o más',
    bars: [
      { key: 'raw', label: 'sin corregir', value: 4.3, display: '4,3 min', tone: 'muted' },
      { key: 'fixed', label: 'corregido', value: 3.1, display: '3,1 min', tone: 'foreground', emphasis: true },
    ],
  },
];
const APP_ERROR_CHECK_MAX = 4.3;

// Error del taco de hoy en un trecho de 8 tramos según la edad del dato (9-dic-2026).
const TRAFFIC_AGE: Figure[] = [
  { key: 'now', value: '±12,8 %', label: 'con el dato al día' },
  { key: '15', value: '±13,3 %', label: 'de hace 15 min' },
  { key: '30', value: '±13,8 %', label: 'de hace 30 min', tone: 'stale' },
  { key: 'none', value: '±13,5 %', label: 'sin taco' },
];

// Lo medido al 9-dic-2026.
const COVERAGE_FIGURES: Figure[] = [
  { key: 'directions', value: '192 de 196', label: 'sentidos medidos' },
  { key: 'segments', value: '97,5 %', label: 'de los 3.456 tramos' },
  { key: 'walk', value: '±21 m', label: 'caminata, lo típico' },
];

// Líneas juntas de ejemplo, con su color de pantalla.
const SHARED_EXAMPLE = [
  { code: '10A', color: '#b10086' },
  { code: '11E', color: '#ad0101' },
  { code: '16H', color: '#ce5504' },
];

const PRIVACY_ROWS: DataRow[] = [
  {
    key: 'visor',
    icon: <Server />,
    what: 'Pide al visor',
    value: 'los minutos medidos, la velocidad de la última hora, los desvíos del GPS y los paraderos donde van por otra calle',
    note: 'Lo mismo para todos, por tipo de día.',
  },
  {
    key: 'ahora',
    icon: <Pictogram kind="en-vivo" />,
    what: 'Con «Ahora»',
    value: 'cuánto se equivoca la app y las llegadas de hasta tres paraderos de subida, con solo su código',
  },
  { key: 'enlace', icon: <Link2 />, what: 'En el enlace', value: 'A y B, para compartirlo' },
  {
    key: 'pestana',
    icon: <AppWindow />,
    what: 'Solo en la pestaña',
    value: 'lo que escribes para buscar A y B, la hora, el orden, el pasaje y el aviso antes de bajar (la micro, dónde te bajas y tu ubicación)',
  },
  {
    key: 'osm',
    icon: <RouteIcon />,
    what: 'Solo si lo pides',
    value: 'A y B (y los paraderos de la caminata) a routing.openstreetmap.de, para el punto medio caminando y la caminata por calles',
  },
];

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps chronology, citations, and copy review coherent.
export default function ComoCalculaElPlanificador() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Lead
        infobox={
          <FactStrip
            snapshot="2026-12-11"
            items={[
              { label: 'Busca', value: 'Hasta 3 micros o trenes (2 cambios)' },
              { label: 'A pie', value: 'Lo decide el costo; mira paraderos hasta 2 km y cambios hasta 600 m, por calles' },
              { label: 'Minutos', value: 'GPS propio, últimos 21 días, por franja' },
              { label: 'Horario', value: 'Biotrén (EFE) y 201 (operador)' },
              { label: 'En vivo', value: 'Con «Ahora»: 3 paraderos por búsqueda' },
              { label: 'Dónde corre', value: 'En tu navegador' },
            ]}
          />
        }
      >
        <p>
          El <strong>planificador</strong> del visor busca las formas de ir de A a B con hasta tres micros o trenes y
          las compara por lo que demoran, lo que se camina, los cambios y el pasaje. Los minutos salen de lo que
          tardaron de verdad las micros según su GPS en los últimos 21 días, a esa hora y ese tipo de día, nunca del
          programa oficial de frecuencias; el Biotrén y la 201 van con su horario publicado.
        </p>
        <p>
          Lo que se camina va por calles y veredas de <a href="/wiki/openstreetmap-fuente-visor">OpenStreetMap</a>, no
          en línea recta. Con «Ahora», las tres primeras opciones esperan la micro que la app anuncia en vivo, con sus
          minutos corregidos por lo que la app suele errar a esa hora, en esa línea y en ese paradero; los tramos
          llevan el taco de la última hora y no se sube ni se baja donde una línea va desviada hoy.
        </p>
        <p>
          Todo se calcula en tu navegador: A, B y lo que escribes para buscarlos no salen a ningún servicio para armar
          el viaje.
        </p>
      </Lead>

      <Section title="Qué busca">
        <p>
          La búsqueda va por rondas, como RAPTOR, el método que usan las apps de transporte (Delling, Pajor y Werneck, 2015): la
          primera ronda encuentra adónde se llega con una micro, la segunda con dos y la tercera con tres. En cada paradero se
          guardan solo las llegadas que no pierden en todo contra otra:
        </p>
        <WinChips items={['antes', 'caminando menos', 'esperando menos', 'con menos micros', 'más barato']} />
        <p>Se muestran hasta 8: las que ganan en algo y alguna parecida que parte con otra línea.</p>
      </Section>

      <Section title="El costo de cada opción">
        <p>
          Para elegir cuáles mostrar, cada opción tiene un costo en minutos arriba de la micro: caminar y esperar pesan entre
          1,5 y 2 veces lo mismo arriba de la micro, se suman entre 5 y 15 minutos por cada cambio y el pasaje va al valor
          social del tiempo ($3.126 la hora): el de adulto entero o un tercio, lo que paga un estudiante ($190 de $580).
        </p>
        <CostFormula />
        <p className="text-[13px] text-muted-foreground">
          Un ejemplo inventado, con los pesos del medio (× 1,75 y 10 minutos por cambio) y pasaje adulto:
        </p>
        <CostExample />
        <ul className="ml-5 list-disc space-y-1.5 marker:text-muted-foreground">
          <li>
            Se muestra una opción si sería la mejor, o casi, para alguien con alguno de esos pesos: subirse a una micro para dos
            cuadras y cambiar casi nunca lo es; una parada de la 201 que avanza kilómetros, sí.
          </li>
          <li>
            Va también alguna que parte con otra línea, por si esa no pasa: con no más micros que la que menos tiene y que, con
            los pesos del medio, cueste a lo más un cuarto de lo que tarda la más rápida y 5 minutos más que la de menor costo.
          </li>
          <li>
            Un tren o la 201 cuenta como alcanzado solo si se llega 2 minutos antes aunque la micro de antes se atrase (la
            espera, el doble de la media): lo que se atrase un día lento se espera en el andén.
          </li>
          <li>Con los mismos minutos, va primero la de menos micros.</li>
        </ul>
      </Section>

      <Section title="La recomendada">
        <p>
          Arriba va la «Recomendada»: la que sería la mejor con más de esos 36 juegos de pesos (día normal o lento, tres pesos
          para caminar y esperar, tres para los cambios y dos para el pasaje), con el pasaje que paga quien viaja: adulto,
          estudiante o persona mayor. Como no hay un peso único correcto, se cuenta con cuántos gana cada opción: el método
          SMAA (Lahdelma, Hokkanen y Salminen, 1998). En el ejemplo, un cuadro por juego de pesos:
        </p>
        <WeightsGrid />
        <p>
          Las demás siguen de la que gana con más pesos a la que gana con menos. Hace falta que haya al menos dos opciones con
          minutos medidos; si no, van por tiempo.
        </p>
        <p>
          Cada opción dice además lo que gana: «Llega antes», «Camina menos», «Más barata» o «Sin cambios», solo si de verdad
          gana por 2 minutos, 150 metros o cualquier diferencia de pasaje. En «Ordenar por», «Mejor» es el orden de la
          recomendada; también se puede ordenar por tiempo, por lo que se camina, por precio o por cambios.
        </p>
      </Section>

      <Section title="Líneas que hacen el mismo tramo">
        <p>
          Las micros que suben y bajan en los mismos paraderos y se pagan igual van juntas en un tramo:{' '}
          <SharedLegBadges routes={SHARED_EXAMPLE} more={12} />
        </p>
        <p>
          Se espera a la primera que pase de las que conviene tomar, y el viaje dura lo que tarda en promedio la que llega,
          pesado por las veces que pasa primero cada una. Cuáles conviene tomar es la estrategia óptima de Spiess y Florian:
        </p>
        <ol className="ml-5 list-decimal space-y-1.5 marker:text-muted-foreground">
          <li>Se ordenan de la que menos tarda arriba a la que más.</li>
          <li>
            Se suma la siguiente mientras tarde menos que lo que cuesta, en promedio, esperar a las que ya van y viajar en ellas,
            con cada minuto de espera a 1,75 veces uno arriba.
          </li>
          <li>Una que da una vuelta no conviene aunque pase seguido: es mejor dejarla pasar y esperar a una rápida.</li>
        </ol>
        <p>
          Una de las juntas que tarda 5 minutos más que el promedio del tramo (y al menos un cuarto más) lo dice junto a su
          insignia: <SharedLegBadges routes={SHARED_EXAMPLE.slice(1, 2)} extraMin={6} />
        </p>
      </Section>

      <Section title="Lo que se camina">
        <p>
          A pie se cuenta a 75 metros por minuto (4,5 km/h). Cuánto conviene caminar no tiene tope: lo decide el costo de cada
          opción, con cada minuto a pie entre 1,5 y 2 veces uno arriba, como en OpenTripPlanner. Así, caminar algo más hasta
          una micro que va directo le gana a subirse a otra para un par de paradas y cambiar.
        </p>
        <p>
          Lo que sí tiene la búsqueda es hasta dónde mirar: paraderos hasta 2 km de A y de B y cambios a pie de hasta 600
          metros (hasta ahí se midieron las calles).
        </p>
        <FigureRow figures={WALK_FIGURES} />
        <p className="text-[13px] text-muted-foreground">
          En 448 búsquedas de prueba (64 pares de puntos a 7 horas de un miércoles, con los minutos al 11-dic-2026):
        </p>
        <FigureRow figures={WALK_BENCH} />
        <p>
          Cada opción se compara también con ir todo a pie, con los mismos pesos: una que con ninguno le gana a caminar no se
          muestra (subirse para volver caminando, o caminar casi todo y subirse una parada), y si caminar conviene tanto como
          alguna, el panel dice cuánto es todo a pie («Todo a pie 17 min»). En esa cuenta, una espera sin medir no suma.
        </p>
        <p>Los metros son por calles y veredas de OpenStreetMap, calculados antes con la red peatonal entera:</p>
        <ul className="ml-5 list-disc space-y-1.5 marker:text-muted-foreground">
          <li>
            Un cambio de micro usa los metros exactos entre los dos paraderos. Dos paraderos sin un camino corto no sirven para
            cambiar, aunque en línea recta queden cerca, como a los dos lados de la vía del tren o del río.
          </li>
          <li>
            De A o B al paradero es la línea recta por el rodeo que tienen las calles alrededor de ese paradero, hacia ese lado
            y a esa distancia (16 direcciones y cinco distancias: hasta 250, 500, 900, 1.400 y 2.000 m). Un río, la vía del tren
            o un cerro sin paso salen ahí: lo del otro lado queda lejos por calles.
          </li>
          <li>
            Todo a pie de A a B, para comparar, es la línea recta por el rodeo que miden hacia el otro punto el paradero más
            cercano a A y el más cercano a B (el mayor de los dos, así un río de por medio cuenta). A más de 2 km no se
            compara.
          </li>
        </ul>
        <p className="text-[13px] text-muted-foreground">
          Cuánto se equivoca de A o B al paradero contra la caminata exacta (11-dic-2026):
        </p>
        <DataTable
          fitsPhone
          columns={['Distancia', 'Cuenta', { label: 'La mitad, menos de', numeric: true }, { label: '9 de cada 10, menos de', numeric: true }]}
          bodyClassName="divide-y align-top [&_td]:px-3 [&_td]:py-2"
        >
          {WALK_ERROR_ROWS.map((row) => (
            <tr key={`${row.range}-${row.how}`}>
              <td>{row.range}</td>
              <td>{row.how}</td>
              <td className="text-right tabular-nums">{row.half} m</td>
              <td className="text-right tabular-nums">{row.p90} m</td>
            </tr>
          ))}
        </DataTable>
        <p>
          Hasta 800 m son 38.858 pares de prueba y de 900 m a 2 km, 3.355. Antes se medía solo hasta 900 m: en 360 de los pares
          más lejanos se quedaba 500 m o más corto (ahora, en 134).
        </p>
        <p>
          Mientras baja la red de calles (unos 140 KB al abrir el planificador), la caminata es la línea recta × 1,3 y el panel
          pone «~» antes de sus metros. No se cuentan las pendientes: en un cerro se camina más lento de lo que dice.
        </p>
      </Section>

      <Section title="La espera y el viaje en micro">
        <p>
          Los minutos de micro los mide un recolector propio, que guarda por dónde pasa cada micro con GPS y calcula, por línea
          y sentido, cuánto tarda entre cada par de paraderos seguidos. Junta los últimos 21 días, por tipo de día (hábil,
          sábado, domingo o festivo) y por franja horaria:
        </p>
        <DayBands starts={TRAVEL_BANDS} label="Franjas horarias" />
        <p>
          De cada tramo se usa la mediana y, para un día lento, lo que no se pasa 8 de cada 10 veces: por eso cada total es un
          rango. Un tramo sin muestras de esa línea a esa hora toma, en este orden:
        </p>
        <FallbackChain label="Respaldo de un tramo sin muestras" steps={TRAVEL_FALLBACK} />
        <p>
          Si menos del 70 % de los tramos de un viaje quedan medidos, la opción sale «sin medición»: se ordena con una velocidad
          de respaldo (17 km/h en la ciudad y 28 fuera) y ese número nunca se muestra.
        </p>
        <p>
          La espera es la media de quien llega al paradero sin mirar la hora, sacada de los intervalos reales entre micros
          distintas (pesa más un intervalo largo: es más probable caer en él). Con varias líneas en el tramo, es hasta la
          primera que pase de las elegidas.
        </p>
        <p>
          No se cuenta como micros que pasan al azar: en Concepción pasan bastante parejas, y entre líneas parejas sumar otra
          acorta menos la espera. Por eso cada línea va con su intervalo medio y su variación, que salen de su espera y su
          intervalo medidos.
        </p>
        <RegularityScale value={0.16} label="Concepción, la mediana" />
        <p className="text-[13px] text-muted-foreground">
          La espera calculada contra la real hasta la primera que pasó (GPS del 6 al 10 de diciembre de 2026, 9.142 grupos de
          líneas de días hábiles, la mediana):
        </p>
        <CompareBars className="max-w-sm" bars={WAIT_CHECK} />
        <p>
          Con 6 líneas o más, contarla al azar daba un tercio menos que la real. Una línea sin intervalos medidos queda con
          «espera sin medir»: se ordena como si esperara 15 minutos y no se le inventa una.
        </p>
        <p>
          Una micro entra solo si corre a la hora en que se la alcanza: su horario de servicio, el mismo de «Operando ahora»
          (el programa y, además, las horas en que el GPS la ve correr en los días del mismo tipo), se mira a la hora en que se
          sube, en tramos de 5 minutos. Si una que iría de A a B sin cambiar ya no corre a esa hora, el panel lo dice.
        </p>
        <p>
          <strong>Paraderos por donde no pasa.</strong> Tampoco se sube ni se baja donde el GPS ve, desde hace días, que las
          micros de esa línea van por otra calle: el recorrido oficial dice que pasan, pero no pasan (la ficha del paradero lo
          avisa, con cuántas micros y en cuántos días). Vale a cualquier hora, no solo con «Ahora», y se quita solo cuando vuelven
          a pasar. Si una que iría de A a B sin cambiar queda fuera por eso, el panel lo dice.
        </p>
      </Section>

      <Section title="Trenes y la 201, con horario">
        <p>
          El <WikiLink slug="biotren">Biotrén</WikiLink> no tiene GPS público: va con el itinerario oficial de EFE, tren por tren.
          La <WikiLink slug="ruta-201-santa-juana">201</WikiLink> va con la lista de salidas que vende el operador. La espera es
          lo que falta para la próxima salida que se alcanza (el pase dice cuál, «el tren de las 10:40») y la duración se
          reparte por los kilómetros del tramo. Si no sale en 3 horas, no hay opción con ellos. En feriado, la L2 no corre y la
          L1 corre solo con el Tren Laja–Talcahuano.
        </p>
      </Section>

      <Section title="Cuándo salir">
        <p>
          «Ahora» busca desde este minuto. «Salir a las…» y «Llegar a las…» buscan otro día (hoy y 6 más, con los feriados) u
          otra hora, al paso de 5 minutos, con los minutos del GPS de esa franja y ese tipo de día, y cada opción dice a qué
          hora salir y llegar. Si lo primero es un tren o la 201, la espera se hace en casa: se sale para llegar a la estación
          2 minutos antes.
        </p>
        <p>
          «Llegar a las…» busca desde una salida estimada por la distancia y, si la mejor opción no calza, una vez más desde la
          salida que le calza: a lo más dos búsquedas. La hora de salir es para llegar a tiempo un día lento.
        </p>
      </Section>

      <Section title="Con «Ahora»: lo que pasa hoy">
        <p>
          <strong>Llegadas en vivo.</strong> Las tres primeras opciones de la lista, en el orden elegido, que suben a una micro
          con GPS miran las llegadas de su paradero de subida, las mismas de la ficha del paradero: a lo más tres consultas
          por búsqueda, y el paradero que ya tienes abierto no se pide dos veces.
        </p>
        <p>
          La espera pasa a ser hasta la micro anunciada que alcanzas caminando. Solo cuentan llegadas con GPS de hace menos de
          10 minutos; si no hay una que se alcance, queda la espera media del GPS, nunca un «no viene ninguna». Si después va
          un tren o la 201, se vuelve a ver qué salida se alcanza con esa micro, con la misma regla de los 2 minutos.
        </p>
        <p>
          <strong>Los minutos de la app, corregidos.</strong> La app se equivoca más a más plazo, y no igual a toda hora ni en
          toda la red. El recolector lo mide cada día: junta lo que la app anunció para cada micro con GPS con el paso real de
          esa misma micro por el paradero. Con los últimos 14 días saca el atraso mediano por tipo de día, plazo anunciado y
          bloque de horas, y lo que se aparta cada línea y cada paradero:
        </p>
        <DayBands starts={APP_ERROR_BLOCKS} label="Bloques de horas" />
        <p>
          Los minutos de la micro anunciada se corrigen con eso. Del 6 al 9-dic-2026, en las puntas de la tarde las micros
          llegaban después de lo anunciado (hasta 2,4 minutos con 20 minutos o más de plazo) y de madrugada, antes (hasta 6);
          la 201 y la 401 llegaban antes, y la 50S y la 90X, después; y en algunos paraderos la app era muy optimista.
        </p>
        <p className="text-[13px] text-muted-foreground">
          El error típico el 9-dic-2026, corregido con lo aprendido del 6 al 8:
        </p>
        <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {APP_ERROR_CHECK.map((group) => (
            <div key={group.label} className="space-y-1">
              <span className="block text-[13px] font-medium">{group.label}</span>
              <CompareBars bars={group.bars} max={APP_ERROR_CHECK_MAX} />
            </div>
          ))}
        </div>
        <p>
          Una micro cuenta solo si llegas antes que ella aun si pasa antes de lo corregido por su error típico, y un día lento
          suma el error que no se pasa 9 de cada 10 veces, los dos medidos con los minutos ya corregidos. Sin esa medición, o
          con menos de 30 anuncios medidos a esa hora y plazo, valen los minutos de la app con el error por plazo que se midió
          en 184.024 anuncios (7 días al 9-dic-2026):
        </p>
        <DataTable
          fitsPhone
          columns={['Anunciada en', { label: 'Atraso mediano', numeric: true }, { label: 'Error típico', numeric: true }, { label: '9 de cada 10', numeric: true }]}
          bodyClassName="divide-y align-top [&_td]:px-3 [&_td]:py-2"
        >
          {APP_ERROR_ROWS.map(([band, bias, typical, p90]) => (
            <tr key={band}>
              <td>{band}</td>
              <td className="text-right tabular-nums">{bias} min</td>
              <td className="text-right tabular-nums">±{typical} min</td>
              <td className="text-right tabular-nums">±{p90} min</td>
            </tr>
          ))}
        </DataTable>
        <p>
          <strong>El taco de hoy.</strong> En la franja de ahora, cada tramo medido tarda su largo por el trazado a los km/h que
          midió el GPS en la última hora (la medición se rehace cada 5 minutos), si los midieron 2 micros o más y el dato es de
          hace menos de 15 minutos, y entre 0,6 y 2,5 veces lo típico (para que un dato raro no lo dispare).
        </p>
        <p className="text-[13px] text-muted-foreground">
          Con un dato más viejo el taco ya no ayuda. Error en un trecho de 8 tramos, medido el 9 dic 2026:
        </p>
        <FigureRow figures={TRAFFIC_AGE} />
        <p>
          El día lento queda en lo más lento entre hoy y el día lento de siempre. El pase dice lo que suma desde 2 minutos:
          «hoy ~4 min más por el taco».
        </p>
        <p>
          <strong>Paraderos saltados.</strong> No se sube ni se baja donde el GPS ve que esa línea se está saltando el paradero
          hoy, ni donde un aviso de desvío vigente dice que no pasa. Si una que iría directo queda fuera por eso, el panel la
          nombra.
        </p>
        <p>
          <strong>Líneas que no pasan.</strong> Si el recolector ve que una línea tiene micros con GPS pero ninguna cruza la
          mitad de su recorrido en mucho más que su intervalo común (el mismo «no pasa hace…» de las fichas), en la franja de
          ahora su espera media de siempre ya no vale: queda sin espera conocida, se ordena como una espera sin medir y el pase
          dice cuánto lleva sin pasar. Si la app anuncia una micro suya que se alcanza, la espera es hasta ella.
        </p>
        <p>«Salir a las…» y «Llegar a las…» no usan nada de esto: lo de hoy no dice nada de otro día.</p>
      </Section>

      <Section title="El pasaje">
        <KeyValueList
          items={[
            ['Micros urbanas', <>$580 adulto, $190 estudiante con TNE, $290 persona mayor (<WikiLink slug="buspay">BusPay</WikiLink>).</>],
            ['Cambios', <>No hay transbordo entre micros: si combinas, pagas cada una.</>],
            ['Biotrén', <>Por zonas; L2 con L1 sin salir de la estación es un solo pasaje.</>],
            ['201', <>$1.000 adulto, $330 estudiante y gratis persona mayor.</>],
            ['Tomé', <>$780 ($830 desde Dichato), solo si el tramo llega a Tomé; si no, «según el tramo».</>],
            ['Sin monto publicado', <>Lota y otros: el total no se inventa y queda sin monto.</>],
          ]}
        />
      </Section>

      <Section title="Qué tan bien anda">
        <p className="text-[13px] text-muted-foreground">Lo que tenía medido el recolector al 9-dic-2026:</p>
        <FigureRow figures={COVERAGE_FIGURES} />
        <p>
          Como el recolector partió hace poco, de algunos tipos de día hay pocos días: en día hábil había uno solo (el lunes 7;
          el martes 8 fue feriado) y del sábado casi nada. Con pocos días el rango puede quedar corto. El panel dice en «Sobre
          estos datos» de cuántos días salen los minutos que estás viendo.
        </p>
        <p>
          Lo medido es cada parte por separado: los tramos, las esperas, la caminata y el error de la app. Todavía no se ha
          medido cuánto se equivoca el total contra viajes hechos de verdad.
        </p>
      </Section>

      <Section title="Ir paso a paso">
        <p>
          Con una opción abierta, «Ir» la sigue paso a paso con tu ubicación: caminar al paradero, esperar, ir arriba, bajarte
          y caminar a B. Sobre el mapa, una isla dice qué hacer ahora y cuánto falta, y mientras caminas o esperas trae las
          micros de tu tramo que vienen en vivo.
        </p>
        <GuideStagesRule atStopM={40} boardedM={120} arrivedM={40} />
        <p>
          Pasa sola de una etapa a la siguiente: a 40 m del paradero empiezas a esperar, y cuando avanzas 120 m por el
          recorrido más allá de la subida ya vas arriba. Sin ubicación, o si se equivoca, las flechas de la isla cambian de
          etapa a mano.
        </p>
        <RideAlertRule warnM={300} arrivedM={40} />
        <p>
          Avisa una sola vez por bajada, cuando la próxima parada es la tuya o queda a 300 m o menos por el recorrido: con una
          vibración en los teléfonos Android (el iPhone no deja vibrar a una página web) y un aviso en pantalla que también lee
          el lector de pantalla. A 40 m de la parada dice que llegaste y pasa a la etapa siguiente.
        </p>
        <p>
          No usa el GPS de las micros: solo el de tu teléfono, y el viaje no sale de él. No cuenta paradas con una ubicación
          menos precisa que 100 m ni si quedas a más de 150 m del recorrido. El navegador deja de dar la ubicación con la
          pantalla apagada, así que mientras guía el visor pide dejarla encendida. Se apaga solo a las 2 horas.
        </p>
      </Section>

      <Section title="Lo que no sabe">
        <ul className="ml-5 list-disc space-y-1.5 marker:text-muted-foreground">
          <li>
            La 302 y la 304 no tienen GPS en la fuente: sus opciones salen «sin medición», sin minutos, al final de la lista.
          </li>
          <li>
            No entran los buses rurales (sus bases no traen horas de paso), los colectivos ni los buses a Florida y Yumbel, que no
            tienen GTFS.
          </li>
          <li>No se puede pedir un viaje sin escaleras ni con acceso universal: el GTFS no lo trae por paradero.</li>
          <li>
            La caminata no cuenta las pendientes. En el mapa se dibuja en recta punteada entre sus puntas; por calles solo si
            aprietas «Por calles» en la opción abierta. Tocar un «Camina …» lleva el mapa a ese trecho; un paradero, a su ficha; una micro, a su recorrido.
          </li>
          <li>
            Cada minuto a pie pesa lo mismo, sea el primero o el vigésimo: no sabe cuánto le cuesta caminar a cada uno. En
            «Ordenar por», «A pie» pone primero las que caminan menos.
          </li>
          <li>
            Con «Ahora», el rato hasta la salida de un tren o de la 201 cuenta como espera en el andén, aunque se pueda pasar en
            otra parte; con «Salir a las» o «Llegar a las» ya no.
          </li>
          <li>Un festivo se calcula como domingo, igual que el horario de las micros.</li>
          <li>Los primeros días de un tipo de día hay pocas mediciones (ver «Qué tan bien anda»).</li>
        </ul>
      </Section>

      <Section title="Privacidad">
        <p>
          El planificador corre en tu navegador. A y B no salen a ningún servicio para armar el viaje: quedan en el enlace de la
          página, para que puedas compartirlo.
        </p>
        <DataRows className="text-[14px]" rows={PRIVACY_ROWS} />
        <p>
          Más en <WikiLink slug="privacidad">Privacidad y medición de visitas</WikiLink>.
        </p>
      </Section>

      <CollapsibleSection title="Para programadores" printable={false}>
        <KeyValueList
          items={[
            ['Motor', <SourceLink href={`${REPO}/src/lib/journeys.ts`}>src/lib/journeys.ts</SourceLink>],
            ['Líneas juntas', <SourceLink href={`${REPO}/src/lib/common-lines.ts`}>src/lib/common-lines.ts</SourceLink>],
            ['Minutos', <SourceLink href={`${REPO}/src/lib/trip-times.ts`}>src/lib/trip-times.ts</SourceLink>],
            ['Caminata', <SourceLink href={`${REPO}/src/lib/street-walk.ts`}>src/lib/street-walk.ts</SourceLink>],
            ['Cuándo', <SourceLink href={`${REPO}/src/lib/journey-when.ts`}>src/lib/journey-when.ts</SourceLink>],
            ['En vivo', <SourceLink href={`${REPO}/src/lib/journey-live.ts`}>src/lib/journey-live.ts</SourceLink>],
            ['Taco de hoy', <SourceLink href={`${REPO}/src/lib/today-traffic.ts`}>src/lib/today-traffic.ts</SourceLink>],
            ['Pasaje', <SourceLink href={`${REPO}/src/lib/trip-fares.ts`}>src/lib/trip-fares.ts</SourceLink>],
            ['Etiquetas y orden', <SourceLink href={`${REPO}/src/lib/journey-order.ts`}>src/lib/journey-order.ts</SourceLink>],
            ['Ir paso a paso', <SourceLink href={`${REPO}/src/lib/trip-guide.ts`}>src/lib/trip-guide.ts</SourceLink>],
          ]}
        />
        <p>
          Los minutos llegan de <code className="font-mono">/api/travel-times</code> y el error de la app de{' '}
          <code className="font-mono">/api/app-error</code> (contratos en el README); las pruebas y los smokes usan datos de
          ejemplo, nunca el recolector.
        </p>
      </CollapsibleSection>

      <Sources>
        <SourceLink href="https://doi.org/10.1287/trsc.2014.0534">
          Delling, Pajor y Werneck · Round-Based Public Transit Routing (Transportation Science, 2015)
        </SourceLink>
        <SourceLink href="https://sni.gob.cl/storage/docs/Precios_Sociales_2025.pdf">
          Ministerio de Desarrollo Social y Familia · Precios Sociales 2025 (valor social del tiempo urbano)
        </SourceLink>
        <SourceLink href="https://doi.org/10.1016/j.tra.2018.01.016">
          Garcia-Martinez y otros · Transfer penalties in multimodal public transport networks (Transportation Research A, 2018)
        </SourceLink>
        <SourceLink href="https://doi.org/10.1016/j.tranpol.2012.10.006">
          Navarrete y Ortúzar · Subjective valuation of the transit transfer experience: Santiago de Chile (Transport Policy,
          2013)
        </SourceLink>
        <SourceLink href="https://doi.org/10.1016/0191-2615(89)90034-9">
          Spiess y Florian · Optimal strategies: A new assignment model for transit networks (Transportation Research B,
          1989)
        </SourceLink>
        <SourceLink href="https://doi.org/10.1287/trsc.9.2.115">
          Chriqui y Robillard · Common bus lines (Transportation Science, 1975)
        </SourceLink>
        <SourceLink href="https://doi.org/10.1002/047001363X">
          Tijms · A First Course in Stochastic Models (Wiley, 2003): el ajuste de dos momentos de cada línea
        </SourceLink>
        <SourceLink href="https://doi.org/10.1016/S0377-2217(97)00163-X">
          Lahdelma, Hokkanen y Salminen · SMAA: Stochastic multiobjective acceptability analysis (European Journal of
          Operational Research, 1998)
        </SourceLink>
        <SourceLink href="https://docs.opentripplanner.org/en/latest/RouteRequest/">
          OpenTripPlanner · pesos de caminar y de subirse (walk.reluctance, walk.boardCost) y el máximo para buscar a pie
          (accessEgress.maxDuration)
        </SourceLink>
        <SourceLink href="https://www.openstreetmap.org/copyright">OpenStreetMap · calles y veredas (ODbL)</SourceLink>
        <SourceLink href="https://www.efe.cl/itinerario-biotren/">EFE · itinerario del Biotrén</SourceLink>
        <SourceLink href="https://kupos.cl/en/bus/tickets/concepcion/santa-juana">kupos.cl · salidas de la 201</SourceLink>
      </Sources>
    </div>
  );
}
