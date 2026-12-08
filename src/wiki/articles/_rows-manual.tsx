// «Filas de paradero y de línea» del manual (/wiki/sistema-grafico-interfaz):
// las muestras son StopRow, LineRow y LineLabel, los mismos componentes del
// visor, con datos de ejemplo (sin GTFS). Va aparte del artículo para que la
// sección se pueda leer y cambiar sola.

import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { MicroPictogram } from '@/components/brand/pictogram';
import { LineLabel, LineRow } from '@/components/line-row';
import { RouteBadge } from '@/components/route-badge';
import { StopRow, type StopLine } from '@/components/stop-row';
import { List } from '@/components/ui/list';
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
            'El código del sentido si se habla de un sentido (10A); el de la línea si no (10A/N). Al lado, el nombre de la línea (ver «Nombre de la línea en la insignia»).',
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
            'La llegada (en vivo en verde; sin GPS, con «~» delante), una hora o el chevron si abre algo.',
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
        <Sample label="Con tiempo real o con horario: las llegadas y las próximas pasadas del paradero. En vivo en verde; sin GPS, con «~».">
          <List lines>
            <LineRow code="10A" color="#b10086" destination="Centinela" livery={['Vía', 'Láctea']} detail="a 600 m · patente PRUE20" arrival={{ minutes: 2, live: true }} />
            <LineRow code="30Q" color="#0d7215" destination="Penco Chico" livery={['Ruta', 'Las Playas']} detail="estimada por la fuente" arrival={{ minutes: 7, live: false }} />
          </List>
        </Sample>
        <Sample label="Sin sentido, con el nombre de la línea: recorridos cerca de un lugar.">
          <List lines>
            <LineRow code="10A/N" color="#b10086" name="Centinela ↔ Los Bloques" livery={['Vía', 'Láctea']} detail={<Detail>Micro · 120 m</Detail>} onClick={() => {}} />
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
            'El nombre nunca se corta ni se achica. Si con una línea nueva la insignia pasa de 8,5 rem (la más ancha hoy: 42F/W con Hualpencillo), se le da a mano otro corte de renglón en la tabla de líneas (LIVERY_LINES); la prueba S23 mide cada nombre.',
          ],
          [
            'Solo el código',
            'La misma letra, sin nombre: en el selector de sentido, dentro de la ficha de la misma línea fuera de la cabecera y de Sentidos, y bajo el encabezado de una línea en la barra. La chica (13 px) donde van varias en un renglón: fila de paradero, Cerca de ti, isla del paradero seguido, globo del mapa.',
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
          Los textos largos se cortan al final con «…»; la insignia y lo de la derecha nunca se cortan ni se
          achican.
        </li>
        <li>
          Claro y oscuro usan los mismos tokens. La insignia toma el color de pantalla de la línea en cada tema:
        </li>
      </ul>
      <div className="dark rounded-md border bg-background px-3 py-1 text-foreground">
        <List>
          <StopRow name="Av. Collao esq Chiloé" code="37477" meters={247} lines={COLLAO} density="full" onClick={() => {}} />
          <LineRow code="10A" color="#b10086" destination="Centinela" livery={['Vía', 'Láctea']} detail="a 600 m · patente PRUE20" arrival={{ minutes: 2, live: true }} />
        </List>
      </div>
      <p className={CAPTION}>Las mismas filas en el tema oscuro.</p>

      <h3 className="pt-2 text-[14px] font-semibold">Dónde va cada una</h3>
      <DataTable columns={['Lugar', 'Fila']}>
        {[
          [
            'Ficha del paradero',
            'Recorridos que pasan: línea con nombre y sentido (o «termina aquí»), tipo (u operador, si no es el nombre) y chevron. Llegadas en vivo, próximas pasadas y últimas de hoy: línea con nombre y sentido, detalle y la hora a la derecha.',
          ],
          [
            'Ficha del recorrido',
            'La cabecera y Sentidos llevan la insignia con el nombre de la línea. El selector, la lista de paraderos y los horarios, el sentido como insignia (solo el código) y «a destino». La lista de paraderos es un trazado propio, sin insignias: casi todos combinan con otras líneas y las insignias en cada uno tapaban el orden.',
          ],
          ['Ficha de un lugar', 'Paradero compacto con distancia; después, línea con nombre, sin sentido, con tipo y distancia.'],
          ['Cerca de ti', 'Paradero compacto con código, distancia a pie e insignias; bajo el más cercano, sus próximas micros en vivo.'],
          [
            'Barra de recorridos',
            'La insignia «como en la micro»: el código grande y el nombre al lado, en sus renglones. Cada recorrido, una fila de línea con esa insignia, su nombre corto en hasta dos renglones, el punto de «Operando ahora» y la casilla del mapa; un interurbano, con su operador debajo. Cada línea de micros, su insignia en gris con el número y el nombre, y bajo ella sus recorridos solo con el código (la línea ya está nombrada). Las insignias de una lista miden lo que la más ancha, así el texto empieza en la misma columna. «En el mapa», las insignias con nombre, cada una con su «x».',
          ],
          ['Buscador', 'Línea en un renglón (insignia con nombre y sentido o nombre corto); paradero compacto con código e insignias, sin distancia.'],
          ['Planificador', 'Cada viaje es una fila de línea: insignia con nombre, «a destino», dónde sube y baja, y la tarifa. La subida dice la distancia a pie como el paradero.'],
          ['Globo del mapa', 'Micro: insignia (solo el código: el globo no crece) y «a destino». Paradero: pictograma y nombre, y debajo las insignias de sus líneas, hasta 6 y «+N».'],
          ['Imágenes para compartir', 'La misma anatomía dibujada: insignia y «a destino» o «termina aquí», una línea por renglón.'],
          ['Wiki', 'Los códigos con la insignia del visor; un sentido, con insignia y «a destino» (Micros urbanas, «Cómo se nombran»).'],
        ].map(([place, row]) => (
          <tr key={place}>
            <td className="px-3 py-2 font-medium">{place}</td>
            <td className="px-3 py-2">{row}</td>
          </tr>
        ))}
      </DataTable>
    </Section>
  );
}
