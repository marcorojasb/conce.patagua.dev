// «Filas de paradero y de línea» del manual (/wiki/sistema-grafico-interfaz):
// las muestras son StopRow, LineRow y LineLabel, los mismos componentes del
// visor, con datos de ejemplo (sin GTFS). Va aparte del artículo para que la
// sección se pueda leer y cambiar sola.

import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { AccessSymbol } from '@/components/access-symbol';
import { MicroPictogram } from '@/components/brand/pictogram';
import { LineLabel, LineRow } from '@/components/line-row';
import { OnMapMark } from '@/components/on-map-mark';
import { RouteBadge } from '@/components/route-badge';
import { StopRow, type StopLine } from '@/components/stop-row';
import { List } from '@/components/ui/list';
import { HeadwayTicks } from '@/components/ui/headway-ticks';
import { StatusChip } from '@/components/ui/status-chip';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import { DataTable, KeyValueList, Section } from './_components';

const CAPTION = 'text-[12px] leading-snug text-muted-foreground';

const COLLAO: StopLine[] = [
  { code: '10A', color: '#b10086', destination: 'Centinela', arrival: { minutes: 2, live: true } },
  { code: '30Q', color: '#0d7215', destination: 'Penco Chico', arrival: { minutes: 7, live: false } },
  { code: '62H', color: '#1d4ed8', destination: 'Lirquén' },
];
const MANY: StopLine[] = [
  ...COLLAO,
  { code: '13A', color: '#c2410c' },
  { code: '18Q', color: '#7e22ce' },
  { code: '24F', color: '#1d4ed8' },
  { code: '41O', color: '#be123c' },
  { code: '57B', color: '#0e7490' },
];

/** Una muestra con su rótulo: dónde se usa esa variante. */
function Sample({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <figure className="overflow-hidden rounded-md border">
      <div className={cn('bg-card px-3 py-1', className)}>{children}</div>
      <figcaption className="border-t bg-muted/40 px-3 py-1.5 text-[12px] leading-snug text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

function Detail({ children }: { children: ReactNode }) {
  return (
    <>
      <MicroPictogram className="size-[11px] shrink-0" />
      <span className="truncate">{children}</span>
    </>
  );
}

const chevron = <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />;

export function RowsSection() {
  return (
    <Section title="Filas de paradero y de línea">
      <p>
        Un paradero y una línea se ven igual en todo el visor: en la ficha del paradero, la del recorrido y la de
        un lugar, en Cerca de ti, el buscador y el planificador, en los globos del mapa, en las imágenes para
        compartir y en el wiki. Cambia cuánto se muestra, no cómo.
      </p>

      <h3 className="pt-2 text-[14px] font-semibold">Fila de línea</h3>
      <KeyValueList
        items={[
          [
            '1. Insignia',
            'El código del sentido si se habla de un sentido (10A); el de la línea si no (10A/N). Al lado, el nombre de la línea (ver «Nombre de la línea en la insignia»). Junto a la insignia, el símbolo de acceso universal si el recorrido lo tiene de forma recurrente o es del Biotrén (todos sus trenes lo tienen), también en una fila con hora (junto a la hora, el símbolo es de esa micro). Una fila sin él no guarda su espacio.',
          ],
          [
            '2. Sentido',
            <>
              «<span className="to-word">a</span> Centinela»: la «a» liviana y en gris, el destino en el peso del
              renglón. Si el sentido termina en ese paradero, «termina aquí» en gris. Sin sentido, el nombre corto de
              la línea.
            </>,
          ],
          [
            '3. Detalle',
            'Opcional, a 12 px y en gris: tipo, distancia o de dónde sale el dato. El operador solo si no es ya el nombre de la insignia (interurbanos, Biotrén).',
          ],
          [
            '4. A la derecha',
            'El estado y el chevron si abre algo. Si la fila dice cuándo pasa una micro, es una fila con hora (abajo).',
          ],
        ]}
      />
      <div className="grid gap-2">
        <Sample label="Completa, con acción: «Recorridos que pasan» en la ficha del paradero.">
          <List lines>
            <LineRow
              code="10A"
              color="#b10086"
              destination="Centinela"
              livery={['Vía', 'Láctea']}
              detail={<Detail>Micro</Detail>}
              trailing={
                <>
                  <StatusDot on label="Operando ahora" />
                  {chevron}
                </>
              }
              onClick={() => {}}
            />
            <LineRow
              code="17A"
              color="#0d7215"
              destination="Cerro Verde"
              livery={['Expresos', 'Chiguayante']}
              detail={<Detail>Micro</Detail>}
              trailing={
                <>
                  <StatusDot on={false} label="Fuera de horario ahora" />
                  {chevron}
                </>
              }
              onClick={() => {}}
            />
            <LineRow
              code="42F"
              color="#ce5504"
              destination="Prat con Freire"
              livery={['Hualpencillo']}
              routeMarks={<AccessSymbol className="size-3.5" label="Con micros de acceso universal: alguna anduvo 8 de 8 días" />}
              detail={<Detail>Micro</Detail>}
              trailing={
                <>
                  <StatusDot on label="Operando ahora" />
                  {chevron}
                </>
              }
              onClick={() => {}}
            />
            <LineRow
              code="30E"
              color="#0d7215"
              ends
              livery={['Ruta', 'Las Playas']}
              detail={<Detail>Micro</Detail>}
              trailing={
                <>
                  <StatusDot on label="Operando ahora" />
                  {chevron}
                </>
              }
              onClick={() => {}}
            />
          </List>
        </Sample>
        <Sample label="Sin sentido, con el nombre de la línea: recorridos cerca de un lugar, bajo su paradero más cercano (la distancia va una vez, en el paradero).">
          <List lines>
            <li className="col-span-full flex items-baseline gap-1.5 pb-1 pt-1 text-detalle leading-4 text-muted-foreground">
              <span className="min-w-0 text-balance font-medium text-foreground">Av. Collao esq Chiloé</span>
              <span className="shrink-0 tabular-nums">120 m · 2 min a pie</span>
            </li>
            <LineRow code="10A/N" color="#b10086" name="Centinela ↔ Los Bloques" livery={['Vía', 'Láctea']} onClick={() => {}} />
            <LineRow code="02C" color="#b38800" destination="Mirador del Pacífico" livery={['Hualpensan']} onClick={() => {}} />
          </List>
        </Sample>
        <Sample label="En un renglón, dentro de otro botón: resultado del buscador de recorridos." className="space-y-2 py-2.5">
          <LineLabel code="201" color="#0f766e" destination="Santa Juana" livery={['Santa', 'Juana']} className="text-sm font-medium" />
          <LineLabel code="L2" color="#075985" name="Concepción ↔ Coronel" livery={['Biotrén']} className="text-sm" />
        </Sample>
        <Sample label="Solo el código: un sentido dentro de la ficha de su propia línea (Recorrido, Horarios), donde la cabecera ya la nombra." className="space-y-2 py-2.5">
          <LineLabel code="24M" color="#0071ca" destination="Los Fresnos" className="text-sm font-medium" />
        </Sample>
      </div>

      <h3 className="pt-2 text-[14px] font-semibold">Fila con hora</h3>
      <p>
        Las llegadas en vivo, las próximas pasadas y las últimas de hoy del paradero dicen cuándo pasa cada línea. La
        insignia con nombre ocupa hasta 8,5 rem de una ficha de ~21 rem: con la hora y lo que la sigue en una
        tercera columna, el destino y el detalle quedaban en ~5 rem y se partían en cuatro o cinco renglones. Por eso
        esta fila va en dos pisos.
      </p>
      <KeyValueList
        items={[
          ['1. Arriba', 'Lo que se busca de un vistazo: la insignia, «a destino» (hasta dos renglones antes de cortarse) y la hora a la derecha.'],
          [
            '2. La hora',
            <ul className="ml-4 list-disc space-y-0.5">
              <li>
                En vivo, en verde. Si el GPS de su línea ve venir a la micro, los minutos los estima el visor con ese GPS y la
                velocidad de la última hora, ajustados con lo que suelen errar a esa hora, la anuncie o no la app.
              </li>
              <li>Si no, los de la app, corregidos con lo que suele errar a esa hora, en esa línea y en ese paradero.</li>
              <li>Sin GPS, con «~» delante; en la cabecera, su hora de salida («sale 12:30»).</li>
              <li>Una que la app no anuncia y va por un trecho sin velocidad medida, con la distancia por el recorrido («4,2 km»).</li>
              <li>Del horario, la hora («aprox.» delante si la calcula el visor) o «cada ~13 min» si pasa a intervalos.</li>
            </ul>,
          ],
          [
            '3. Símbolos de la micro',
            'Acceso universal y eléctrica, junto a la hora de esa micro: son de la micro, no de la línea (igual en «luego», Cerca de ti y la isla del paradero seguido). Nunca en una hora del horario.',
          ],
          [
            '4. Abajo',
            'A todo el ancho de la fila, a 12 px y en gris: el detalle (estimado sin GPS, en cabecera, distancia y patente, de dónde sale) y, bajo la hora, lo que la sigue («luego 8 y 15 min», «en 12 min») o las rayas de cada cuánto pasa. Cada dato entero: si no caben, baja el que sigue, nunca una cifra lejos de su unidad. Lo que vale para casi todas las filas («con GPS», «frecuencia programada») va una vez en el título de la sección; la excepción lo dice en su fila.',
          ],
          [
            '5. Tocarla',
            'Una llegada con GPS que el mapa dibuja es un botón y lleva la marca del mapa delante de su distancia, sin texto que lo explique: el mapa va a esa micro, la dibuja destacada encima de las demás y abre su globo (en el teléfono la hoja baja a la mitad si tapaba el mapa). Las estimadas sin GPS y las del horario no se tocan: no hay una micro que mostrar.',
          ],
        ]}
      />
      <div className="grid gap-2">
        <Sample label="Llegadas en vivo (ficha del paradero). En vivo en verde, con los minutos que estima el visor desde el GPS de cada micro y lo que le falta por el recorrido según esos minutos; la marca del mapa, en las que el mapa dibuja; sin GPS, con «~»; en la cabecera, la hora de salida; una que la app no anuncia y su GPS ve venir, marcada así.">
          <List lines>
            <LineRow
              code="24T"
              color="#9f2a24"
              destination="Los Fresnos"
              livery={['San', 'Remo']}
              detail={
                <span>
                  <OnMapMark />a menos de 50 m · patente PRUE20
                </span>
              }
              arrival={{ minutes: 0, live: true, byVisor: true }}
              timeNote="luego 8 y 15 min"
            />
            <LineRow
              code="42F"
              color="#ce5504"
              destination="Prat con Freire"
              livery={['Hualpencillo']}
              marks={<AccessSymbol />}
              detail={
                <span>
                  <OnMapMark />a unos 1,2 km · patente PRUE21
                </span>
              }
              arrival={{ minutes: 4, live: true, byVisor: true }}
              timeNote="luego 26 min"
            />
            <LineRow
              code="10L"
              color="#7e22ce"
              destination="Los Bloques"
              livery={['Vía', 'Láctea']}
              detail={
                <>
                  <StatusChip tone="estimate">estimado, sin GPS</StatusChip>
                  <span>a 919 m · patente PRUE30</span>
                </>
              }
              arrival={{ minutes: 5, live: false }}
            />
            <LineRow
              code="90Y"
              color="#9f2a24"
              destination="Los Queules"
              livery={['Nueva', 'Sol Yet']}
              detail={
                <>
                  <StatusChip tone="muted">en cabecera</StatusChip>
                  <span>a 2,2 km · patente PRUE40</span>
                </>
              }
              arrival={{ minutes: 8, live: true, label: 'sale 12:20' }}
              timeNote="luego sale 12:40"
            />
            <LineRow
              code="201"
              color="#0f766e"
              destination="Concepción"
              livery={['Santa', 'Juana']}
              marks={<AccessSymbol />}
              detail={
                <>
                  <StatusChip tone="muted">no la anuncia la app</StatusChip>
                  <span>
                    <OnMapMark />a unos 3,8 km · patente PRUE50
                  </span>
                </>
              }
              arrival={{ minutes: 11, live: true, byVisor: true }}
            />
          </List>
        </Sample>
        <Sample label="Próximas pasadas y últimas de hoy: la hora o cada cuánto pasa, con sus rayas si lo midió el GPS.">
          <List lines>
            <LineRow
              code="10N"
              color="#b10086"
              destination="Los Bloques"
              livery={['Vía', 'Láctea']}
              detail="espera ~9 min"
              time={<span className="text-sm font-semibold tabular-nums">cada ~13 min</span>}
              timeNote={<HeadwayTicks minutes={13} className="inline-block" />}
            />
            <LineRow
              code="201"
              color="#0f766e"
              destination="Santa Juana"
              livery={['Santa', 'Juana']}
              detail="sale de Concepción 21:40"
              time={
                <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                  <span className="text-[12px] font-normal text-muted-foreground">aprox. </span>22:05
                </span>
              }
              timeNote="en 12 min"
            />
            <LineRow
              code="63I"
              color="#15803d"
              destination="Recodo"
              livery={['Rengo', 'Lientur']}
              time={<span className="text-sm font-semibold tabular-nums">22:22</span>}
              timeNote="en 2 min"
            />
          </List>
        </Sample>
      </div>

      <h3 className="pt-2 text-[14px] font-semibold">Nombre de la línea en la insignia</h3>
      <p>
        En el Gran Concepción la línea se conoce por su nombre: la 24M es «la San Remo», la 10A «la Vía Láctea».
        Por eso la insignia de una fila de línea lleva el nombre al lado del código, como lo pinta la micro: el
        número grande y el nombre en sus dos renglones («22 | San / Pedro», «30 | Ruta / Las Playas»).
      </p>
      <KeyValueList
        items={[
          [
            'Micros urbanas',
            'El nombre que lleva pintado la micro, con el mismo corte de renglón: Vía / Láctea, Nueva / Sotrapel, Expresos / Chiguayante. Sin «Buses» ni «Mini Buses» delante: Cóndor, Hualpencillo, San / Pedro (22) y San Pedro / del Mar (23); la 31 y la 32, las dos Ruta / del Mar (casi la misma empresa: las separa el número). En la 50, la de cada recorrido (Campanil o Denavi / Sur). Un nombre de una palabra va en un renglón.',
          ],
          ['Interurbanos', 'Su corredor: Santa / Juana (201), Lota (302, 304), Tomé (401, 401Y, 421). La 411 termina en Dichato: «Tomé – / Dichato».'],
          ['Biotrén', '«Biotrén», al lado de L1 o L2.'],
          [
            'Letra',
            'Roboto Condensed: el código en 700 a 22 px y el nombre en 500 a 11 px, a la izquierda. La letra angosta es solo para la insignia.',
          ],
          [
            'Ancho',
            'Con nombre, lo que miden su código y su nombre, con el contenido a la izquierda como la placa de la micro; solo con el código, al menos 3,75 rem y centrado. En una lista de filas de línea (recorridos y próximas pasadas del paradero, llegadas, planificador, buscador, barra de recorridos) las filas comparten columnas y las insignias miden lo que la más ancha de esa lista: el destino empieza en la misma columna en todas. En el código, una List con `lines`.',
          ],
          [
            'Si no cabe',
            'El nombre nunca se corta ni se achica. Si con una línea nueva la insignia pasa de 8,5 rem (la más ancha hoy: 42F/W con Hualpencillo), se le da a mano otro corte de renglón en la tabla de líneas (LIVERY_LINES); la prueba S23 mide cada nombre. En un teléfono de menos de 360 px (320 px, el más angosto que se prueba) va solo el código: con el nombre, la insignia se llevaba la mitad de la fila y el destino se partía letra a letra.',
          ],
          [
            'Solo el código',
            'La misma letra, sin nombre: en el selector de sentido si los sentidos tienen códigos distintos, dentro de la ficha de la misma línea fuera de la cabecera y de Sentidos, y bajo el encabezado de una línea en la barra. La chica (13 px) donde van varias en un renglón o en una tarjeta sobre el mapa: fila de paradero, llegadas de Cerca de ti, isla del paradero seguido, globo del mapa.',
          ],
        ]}
      />
      <Sample label="Con nombre, como en la micro; sin nombre; y la chica de las filas densas." className="flex flex-wrap items-center gap-1.5 py-2.5">
        <RouteBadge code="24M" color="#0071ca" livery={['San', 'Remo']} />
        <RouteBadge code="17A" color="#0d7215" livery={['Expresos', 'Chiguayante']} />
        <RouteBadge code="42F" color="#ce5504" livery={['Hualpencillo']} />
        <RouteBadge code="411" color="#155e75" livery={['Tomé –', 'Dichato']} />
        <RouteBadge code="201" color="#0f766e" livery={['Santa', 'Juana']} />
        <RouteBadge code="L1" color="#0284c7" livery={['Biotrén']} />
        <RouteBadge code="24M" color="#0071ca" />
        <RouteBadge code="24M" color="#0071ca" size="sm" />
      </Sample>

      <h3 className="pt-2 text-[14px] font-semibold">Fila de paradero</h3>
      <KeyValueList
        items={[
          ['1. Pictograma', 'Lo que es: paradero, estación del Biotrén o terminal. En gris, a 16 px.'],
          ['2. Nombre', 'Como lo trae la fuente pero sin mayúsculas sostenidas, a 14 px y en peso medio. Se corta al final.'],
          ['3. Código y distancia', '«37477 · 250 m · 4 min a pie», en línea recta. El código en mono; sin ubicación, solo el código.'],
          [
            '4. Líneas',
            'Compacta: las insignias pequeñas en un renglón, hasta 6 y «+N». Completa: una línea por renglón con su sentido y, si hay, su llegada.',
          ],
        ]}
      />
      <div className="grid gap-2">
        <Sample label="Compacta: Cerca de ti y el buscador. En el globo del mapa, las mismas insignias bajo el nombre.">
          <List>
            <StopRow name="Av. Collao esq Chiloé" code="37477" meters={247} lines={COLLAO} onClick={() => {}} />
            <StopRow name="Av. Collao esq Las Golondrinas" code="37481" meters={430} lines={MANY} onClick={() => {}} />
          </List>
        </Sample>
        <Sample label="Completa, con tiempo real: cuando importa hacia dónde va cada línea y cuándo pasa (paraderos cerca de un lugar).">
          <List>
            <StopRow name="Av. Collao esq Chiloé" code="37477" meters={247} lines={COLLAO} density="full" onClick={() => {}} />
          </List>
        </Sample>
        <Sample label="Estación y sin distancia: paso del planificador, resultado del buscador.">
          <List>
            <StopRow
              name="Estación Concepción"
              kind="estacion"
              lines={[{ code: 'L1', color: '#0284c7', destination: 'Hualqui' }, { code: 'L2', color: '#075985', destination: 'Coronel' }]}
              density="full"
            />
          </List>
        </Sample>
      </div>

      <h3 className="pt-2 text-[14px] font-semibold">Teléfono, escritorio y temas</h3>
      <ul className="ml-5 list-disc space-y-1">
        <li>
          En el teléfono una fila con acción mide 44 px o más de alto, para el dedo; en el escritorio, lo que ocupe.
          El fondo al pasar el puntero sobresale 8 px a cada lado, así el texto queda alineado con el título.
        </li>
        <li>
          Los textos no se cortan con «…»: el nombre o «a destino» pasa a otro renglón (hasta tres, parejos), también
          en 320 px. La insignia y lo de la derecha nunca se cortan ni se achican. Solo se corta, en un renglón, lo que tiene su ficha a
          un toque, como el nombre del paradero en la isla sobre el mapa.
        </li>
        <li>
          Claro y oscuro usan los mismos tokens. La insignia toma el color de pantalla de la línea en cada tema:
        </li>
      </ul>
      <div className="dark rounded-md border bg-background px-3 py-1 text-foreground">
        <List>
          <StopRow name="Av. Collao esq Chiloé" code="37477" meters={247} lines={COLLAO} density="full" onClick={() => {}} />
          <LineRow code="10A" color="#b10086" destination="Centinela" livery={['Vía', 'Láctea']} detail="a 600 m · patente PRUE20" arrival={{ minutes: 2, live: true }} timeNote="luego 9 min" />
        </List>
      </div>
      <p className={CAPTION}>Las mismas filas en el tema oscuro.</p>

      <h3 className="pt-2 text-[14px] font-semibold">Dónde va cada una</h3>
      <DataTable columns={['Lugar', 'Fila']}>
        {(
          [
          [
            'Ficha del paradero',
            'Recorridos que pasan: línea con nombre y sentido (o «termina aquí»), tipo (u operador, si no es el nombre) y chevron. Llegadas en vivo, próximas pasadas y últimas de hoy: fila con hora, en dos pisos (insignia, sentido y hora arriba; el detalle y lo que sigue a la hora abajo, a todo el ancho).',
          ],
          [
            'Ficha del recorrido',
            <ul key="ficha" className="ml-4 list-disc space-y-0.5">
              <li>
                La cabecera y Sentidos, con la insignia con el nombre de la línea; el sobretítulo no repite el medio ni la
                empresa si la insignia ya los dice.
              </li>
              <li>
                El selector, la lista de paraderos y los horarios: el sentido como insignia (solo el código) y «a destino»; con
                el mismo código en los dos sentidos, el selector dice solo «a destino».
              </li>
              <li>La lista de paraderos, un trazado propio sin insignias: en cada paradero tapaban el orden.</li>
            </ul>,
          ],
          ['Ficha de un lugar', 'Paradero compacto con distancia; después, los recorridos que pasan cerca, agrupados bajo su paradero más cercano (nombre y distancia a pie, una vez): línea con nombre y sus dos puntas o «a destino», sin tipo ni distancia en cada fila.'],
          ['Cerca de ti', 'Paradero compacto con código, distancia a pie e insignias; bajo el más cercano, sus próximas micros en vivo como filas con hora de un renglón: hasta tres líneas y sentidos, con la insignia chica, «a destino» y la hora («sin GPS» a su lado si es estimada); sin distancia, patente ni las que siguen. La estación del Biotrén a 1.500 m o menos, como fila de estación con su distancia a pie y, debajo, el próximo tren de cada sentido con su hora («aprox.» fuera de la cabecera).'],
          [
            'Barra de recorridos',
            <ul key="barra" className="ml-4 list-disc space-y-0.5">
              <li>
                Cada recorrido, una fila con la insignia «como en la micro», su nombre corto (o «a destino») en hasta tres
                renglones, el punto de «Operando ahora» y la casilla del mapa.
              </li>
              <li>Un interurbano, con su operador debajo solo si la insignia no lo dice y se sabe quién es.</li>
              <li>Cada línea de micros, su insignia en gris con número y nombre; bajo ella, sus recorridos solo con el código.</li>
              <li>Las insignias de una lista miden lo que la más ancha, así el texto empieza en la misma columna.</li>
              <li>Lo dibujado no se repite en insignias aparte: «9 en el mapa» filtra la lista a esas filas.</li>
            </ul>,
          ],
          ['Buscador', 'Línea en un renglón (insignia con nombre y «a destino» si va en un solo sentido o si se buscó un destino; si no, sus dos puntas); el medio, solo en los interurbanos. Paradero compacto con código e insignias, sin distancia.'],
          ['Planificador', 'Cada viaje es una fila de línea: insignia con nombre, «a destino», dónde sube y baja, y la tarifa. La subida dice la distancia a pie como el paradero.'],
          ['Globo del mapa', 'Micro: insignia (solo el código: el globo no crece) y «a destino». Paradero: pictograma y nombre, y debajo las insignias de sus líneas, hasta 6 y «+N».'],
          ['Imágenes para compartir', 'La misma anatomía dibujada: insignia y «a destino» o «termina aquí», una línea por renglón.'],
          ['Wiki', 'Los códigos con la insignia del visor; un sentido, con insignia y «a destino» (Micros urbanas, «Cómo se nombran»).'],
        ] as [string, ReactNode][]
        ).map(([place, row]) => (
          <tr key={place}>
            <td className="px-3 py-2 font-medium">{place}</td>
            <td className="px-3 py-2">{row}</td>
          </tr>
        ))}
      </DataTable>
    </Section>
  );
}
