// «Filas de paradero y de línea» del manual (/wiki/sistema-grafico-interfaz):
// las muestras son StopRow, LineRow y LineLabel, los mismos componentes del
// visor, con datos de ejemplo (sin GTFS). Va aparte del artículo para que la
// sección se pueda leer y cambiar sola.

import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { MicroPictogram } from '@/components/brand/pictogram';
import { LINE_ROW_CONTAINER, LineLabel, LineRow } from '@/components/line-row';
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
            'El código del sentido si se habla de un sentido (10A); el de la línea si no (10A/N). Debajo, el nombre de la línea (ver «Nombre de la línea en la insignia»).',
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
          <List>
            <LineRow
              code="10A"
              color="#b10086"
              destination="Centinela"
              lineName="Vía Láctea"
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
              lineName="Expreso Chiguayante"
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
              lineName="Ruta Las Playas"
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
          <List>
            <LineRow code="10A" color="#b10086" destination="Centinela" lineName="Vía Láctea" detail="a 600 m · patente PRUE20" arrival={{ minutes: 2, live: true }} />
            <LineRow code="30Q" color="#0d7215" destination="Penco Chico" lineName="Ruta Las Playas" detail="estimada por la fuente" arrival={{ minutes: 7, live: false }} />
          </List>
        </Sample>
        <Sample label="Sin sentido, con el nombre de la línea: recorridos cerca de un lugar.">
          <List>
            <LineRow code="10A/N" color="#b10086" name="Centinela ↔ Los Bloques" lineName="Vía Láctea" detail={<Detail>Micro · 120 m</Detail>} onClick={() => {}} />
          </List>
        </Sample>
        <Sample label="En un renglón, dentro de otro botón: resultado del buscador de recorridos." className={cn('space-y-2 py-2.5', LINE_ROW_CONTAINER)}>
          <LineLabel code="201" color="#0f766e" destination="Santa Juana" lineName="Santa Juana" className="text-sm font-medium" />
          <LineLabel code="L2" color="#075985" name="Concepción ↔ Coronel" lineName="Biotrén" className="text-sm" />
        </Sample>
        <Sample label="Solo el código: un sentido dentro de la ficha de su propia línea (Recorrido, Horarios), donde la cabecera ya la nombra." className="space-y-2 py-2.5">
          <LineLabel code="24M" color="#0071ca" destination="Los Fresnos" className="text-sm font-medium" />
        </Sample>
      </div>

      <h3 className="pt-2 text-[14px] font-semibold">Nombre de la línea en la insignia</h3>
      <p>
        En el Gran Concepción la línea se conoce por su nombre: la 24M es «la San Remo», la 10A «la Vía Láctea».
        Por eso la insignia de una fila de línea lleva el nombre debajo del código, como lo pinta la micro.
      </p>
      <KeyValueList
        items={[
          [
            'Micros urbanas',
            'El nombre que lleva pintado la micro: San Remo, Vía Láctea, Nueva Sotrapel. Sin «Buses» ni «Mini Buses» delante: Cóndor, Hualpencillo, San Pedro (22) y San Pedro del Mar (23); la 31 y la 32, las dos Ruta del Mar (casi la misma empresa: las separa el número). La 17, «Expreso Chiguayante» en estas dos formas (en un renglón, «Expresos» no cabe). En la 50, la de cada recorrido (Campanil o Denavi Sur).',
          ],
          ['Interurbanos', 'Su corredor: Santa Juana (201), Lota (302, 304), Tomé (401, 401Y, 421). La 411 termina en Dichato: «Tomé – Dichato».'],
          ['Biotrén', '«Biotrén», bajo L1 o L2.'],
          [
            'Letra',
            'Roboto Condensed en 500 a 11 px, centrado. La letra angosta es solo para este nombre. El ancho de la insignia es fijo, así el destino de cada fila empieza en la misma columna.',
          ],
          [
            'Fila angosta',
            'Toda ficha, en el teléfono y en el computador (la ficha mide 380 px, casi lo mismo que un teléfono), y el buscador del teléfono. Dos pisos: el código y, debajo, el nombre en hasta dos renglones parejos, en 4,25 rem. El ancho lo fija la palabra más larga, Hualpencillo (54,6 px): la insignia crece 10 px sobre la de solo código y el destino no se corta. 27 nombres van en un renglón y 15 en dos.',
          ],
          [
            'Fila ancha',
            'Desde 28 rem: el buscador del computador y el wiki. El nombre en un renglón, en 6,5 rem: cabe el más largo, Expreso Chiguayante (91,5 px), con 2,5 px de holgura. Lo decide el ancho de la fila, no el aparato.',
          ],
          [
            'Si no cabe',
            'El nombre nunca se corta y la insignia no se ensancha. Si una línea nueva trae un nombre más largo que Expreso Chiguayante, o una palabra más larga que Hualpencillo, se le da a mano una forma corta en la tabla de líneas.',
          ],
          [
            'Solo el código',
            'Donde van varias insignias en un renglón (fila de paradero, Cerca de ti, globo del paradero, isla del paradero seguido), en el selector de sentido, en el globo de la micro (no crece) y dentro de la ficha de la misma línea fuera de la cabecera y de Sentidos.',
          ],
        ]}
      />
      <div className="grid gap-2">
        {(['narrow', 'wide'] as const).map((form) => (
          <Sample
            key={form}
            label={form === 'narrow' ? 'Fila angosta (fichas, buscador del teléfono): dos pisos.' : 'Fila ancha (buscador del computador, wiki): un renglón.'}
            className="flex flex-wrap items-center gap-1.5 py-2.5"
          >
            <RouteBadge code="24M/F" color="#0071ca" name="San Remo" form={form} />
            <RouteBadge code="17A/W" color="#0d7215" name="Expreso Chiguayante" form={form} />
            <RouteBadge code="42F/W" color="#ce5504" name="Hualpencillo" form={form} />
            <RouteBadge code="411" color="#155e75" name="Tomé – Dichato" form={form} />
            <RouteBadge code="201" color="#0f766e" name="Santa Juana" form={form} />
            <RouteBadge code="L1" color="#0284c7" name="Biotrén" form={form} />
          </Sample>
        ))}
      </div>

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
          <LineRow code="10A" color="#b10086" destination="Centinela" lineName="Vía Láctea" detail="a 600 m · patente PRUE20" arrival={{ minutes: 2, live: true }} />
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
