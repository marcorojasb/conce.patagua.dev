// «Filas de paradero y de línea» del manual (/wiki/sistema-grafico-interfaz):
// las muestras son StopRow, LineRow y LineLabel, los mismos componentes del
// visor, con datos de ejemplo (sin GTFS). Va aparte del artículo para que la
// sección se pueda leer y cambiar sola.

import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { MicroPictogram } from '@/components/brand/pictogram';
import { LineLabel, LineRow } from '@/components/line-row';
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
          ['1. Insignia', 'El código del sentido si se habla de un sentido (10A); el de la línea si no (10A/N).'],
          [
            '2. Sentido',
            <>
              «<span className="to-word">a</span> Centinela»: la «a» liviana y en gris, el destino en el peso del
              renglón. Sin sentido, el nombre corto de la línea.
            </>,
          ],
          ['3. Detalle', 'Opcional, a 12 px y en gris: tipo, operador, distancia o de dónde sale el dato.'],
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
              detail={<Detail>Buses Vía Láctea</Detail>}
              trailing={
                <>
                  <StatusDot on label="Operando ahora" />
                  {chevron}
                </>
              }
              onClick={() => {}}
            />
            <LineRow
              code="62H"
              color="#1d4ed8"
              destination="Lirquén"
              detail={<Detail>Expresos Chiguayante</Detail>}
              trailing={
                <>
                  <StatusDot on={false} label="Fuera de horario ahora" />
                  {chevron}
                </>
              }
              onClick={() => {}}
            />
          </List>
        </Sample>
        <Sample label="Con tiempo real: las llegadas del paradero. En vivo en verde; sin GPS, con «~».">
          <List>
            <LineRow code="10A" color="#b10086" destination="Centinela" detail="a 600 m · patente PRUE20" arrival={{ minutes: 2, live: true }} />
            <LineRow code="30Q" color="#0d7215" destination="Penco Chico" detail="estimada por la fuente" arrival={{ minutes: 7, live: false }} />
          </List>
        </Sample>
        <Sample label="Sin sentido, con el nombre de la línea: recorridos cerca de un lugar.">
          <List>
            <LineRow code="10A/N" color="#b10086" name="Vía Láctea – Centinela" detail={<Detail>Micro · 120 m</Detail>} onClick={() => {}} />
          </List>
        </Sample>
        <Sample label="Compacta, dentro de otro renglón: resultado del buscador, paso del planificador, texto del wiki." className="space-y-2 py-2.5">
          <LineLabel code="201" color="#0f766e" destination="Santa Juana" className="text-sm font-medium" />
          <LineLabel code="L2" color="#075985" name="Biotrén Concepción – Coronel" className="text-sm" />
        </Sample>
      </div>

      <h3 className="pt-2 text-[14px] font-semibold">Fila de paradero</h3>
      <KeyValueList
        items={[
          ['1. Pictograma', 'Lo que es: paradero, estación del Biotrén o terminal. En gris, a 16 px.'],
          ['2. Nombre', 'Como lo trae la fuente pero sin mayúsculas sostenidas, a 14 px y en peso medio. Se corta al final.'],
          ['3. Código y distancia', '«P37477 · 250 m · 4 min a pie», en línea recta. El código en mono.'],
          [
            '4. Líneas',
            'Compacta: las insignias pequeñas en un renglón, hasta 6 y «+N». Completa: una línea por renglón con su sentido y, si hay, su llegada.',
          ],
        ]}
      />
      <div className="grid gap-2">
        <Sample label="Compacta: paraderos cerca de un lugar, Cerca de ti y el buscador.">
          <List>
            <StopRow name="Av. Collao esq Chiloé" code="P37477" meters={247} lines={COLLAO} onClick={() => {}} />
            <StopRow name="Av. Collao esq Las Golondrinas" code="P37481" meters={430} lines={MANY} onClick={() => {}} />
          </List>
        </Sample>
        <Sample label="Completa, con tiempo real: el paradero más cercano en Cerca de ti.">
          <List>
            <StopRow name="Av. Collao esq Chiloé" code="P37477" meters={247} lines={COLLAO} density="full" onClick={() => {}} />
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
          <StopRow name="Av. Collao esq Chiloé" code="P37477" meters={247} lines={COLLAO} density="full" onClick={() => {}} />
          <LineRow code="10A" color="#b10086" destination="Centinela" detail="a 600 m · patente PRUE20" arrival={{ minutes: 2, live: true }} />
        </List>
      </div>
      <p className={CAPTION}>Las mismas filas en el tema oscuro.</p>

      <h3 className="pt-2 text-[14px] font-semibold">Dónde va cada una</h3>
      <DataTable columns={['Lugar', 'Fila']}>
        {[
          ['Ficha del paradero', 'Línea con llegada (en vivo) y línea con sentido, detalle y chevron (recorridos que pasan).'],
          ['Ficha del recorrido', 'Línea con sentido en el selector; paraderos del recorrido con nombre y código.'],
          ['Ficha de un lugar', 'Paradero compacto con distancia; después, línea sin sentido con tipo y distancia.'],
          ['Cerca de ti', 'Paradero compacto con distancia; el más cercano, completo con tiempo real.'],
          ['Buscador', 'Línea compacta (insignia y sentido o nombre); paradero compacto sin distancia.'],
          ['Planificador', 'Paradero de subida y de bajada; línea compacta con sentido en cada tramo.'],
          ['Globo del mapa', 'La misma anatomía en una fila: insignia y «a destino», o pictograma y nombre del paradero.'],
          ['Imágenes para compartir', 'La misma anatomía dibujada: insignia y «a destino», una línea por renglón.'],
          ['Wiki', 'Línea compacta dentro del texto o de una tabla.'],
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
