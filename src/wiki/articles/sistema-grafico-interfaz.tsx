// Segunda parte del manual de normas gráficas: fundamentos de la interfaz
// (espaciado, radios, superficies, foco, toque, movimiento, temas), los
// componentes con muestras vivas (los mismos de src/components/ui) y la
// paleta del mapa base y de las capas. La marca, los pictogramas y el mapa de
// la red están en sistema-grafico.tsx. Sin datos GTFS.

import { useState, type ReactNode } from 'react';
import { ArrowRight, Info } from 'lucide-react';
import { AccessSymbol } from '@/components/access-symbol';
import { ElectricSymbol, Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { List, ListRow, ListRowText } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatTile } from '@/components/ui/stat-tile';
import { StatusChip } from '@/components/ui/status-chip';
import { StatusDot } from '@/components/ui/status-dot';
import { useCurrentTheme } from '@/hooks/use-theme';
import { BASEMAP_PALETTE } from '@/lib/basemap-style';
import { POI_LABEL } from '@/components/map/pin-html';
import { FUTURE_MODE_LABEL, type FutureProjectMode } from '@/data/future-projects';
import {
  FUTURE_LINE,
  FUTURE_PROJECT_COLOR,
  MAP_THEME,
  POI_COLOR,
  RECHARGE_COLOR,
  SCHOOL_COLOR,
  type SchoolKindColor,
} from '@/lib/map-theme';
import type { PoiCategory } from '@/types/transport';
import { cn } from '@/lib/utils';
import { ArticleSummary, CollapsibleSection, FactStrip, KeyValueList, Section } from './_components';

const LINK = 'underline underline-offset-2';
const CAPTION = 'text-[12px] leading-snug text-muted-foreground';

/** Muestra viva con su nombre y la regla de uso. */
function Specimen({ name, rule, children, className }: { name: string; rule: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className="overflow-hidden rounded-md border">
      <div className={cn('flex min-h-16 flex-wrap items-center gap-2 bg-card px-3 py-3', className)}>{children}</div>
      <div className="border-t bg-muted/40 px-3 py-2 text-[12px] leading-snug">
        <span className="font-medium text-foreground">{name}.</span> <span className="text-muted-foreground">{rule}</span>
      </div>
    </div>
  );
}

function Swatch({ hex, label, note }: { hex: string; label: string; note?: string }) {
  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <span aria-hidden className="size-7 shrink-0 rounded-md border border-foreground/10" style={{ background: hex }} />
      <span className="min-w-0 text-[13px] leading-snug">
        {label} <code className="font-mono text-[12px] text-muted-foreground">{hex}</code>
        {note && <span className="block text-[12px] text-muted-foreground">{note}</span>}
      </span>
    </li>
  );
}

// Copia de SCHOOL_KIND_LABEL (schools-layer.tsx importa Leaflet, que el wiki no carga).
const SCHOOL_LABEL: Record<SchoolKindColor, string> = {
  kindergarten: 'Jardín infantil',
  school: 'Colegio',
  college: 'Liceo / técnico',
  university: 'Universidad',
};

function LayerColors({
  title,
  rule,
  items,
  dashed = false,
}: {
  title: string;
  rule: string;
  items: Array<[string, string]>;
  dashed?: boolean;
}) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold">{title}</h3>
      <ul className="py-1">
        {items.map(([label, hex]) => (
          <li key={label} className="flex items-center gap-2 py-1 text-[13px]">
            {dashed ? (
              <svg aria-hidden width="28" height="6" className="shrink-0">
                <line x1="0" y1="3" x2="28" y2="3" stroke={hex} strokeWidth="4" strokeDasharray={FUTURE_LINE.dash} />
              </svg>
            ) : (
              <span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-white shadow-sm" style={{ background: hex }} />
            )}
            <span className="first-letter:uppercase">{label}</span>
            <code className="font-mono text-[12px] text-muted-foreground">{hex}</code>
          </li>
        ))}
      </ul>
      <p className={CAPTION}>{rule}</p>
    </div>
  );
}

/** Escala de espaciado: barras de N × 4 px. */
function SpacingScale() {
  const steps: Array<[string, number, string]> = [
    ['1', 4, 'Entre ícono y texto en chips pequeños.'],
    ['1.5', 6, 'Entre pictograma y texto en títulos de sección y filas.'],
    ['2', 8, 'Entre elementos de una fila; alto de relleno de una fila de lista.'],
    ['3', 12, 'Relleno lateral de avisos, tablas y paneles.'],
    ['4', 16, 'Relleno de las fichas.'],
    ['6', 24, 'Entre secciones de una ficha.'],
  ];
  return (
    <ul className="space-y-1.5">
      {steps.map(([token, px, use]) => (
        <li key={token} className="grid grid-cols-[3.5rem_4rem_1fr] items-center gap-2 text-[13px]">
          <code className="font-mono text-[12px]">{token}</code>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 rounded-sm bg-foreground/70" style={{ width: px }} />
            <span className="text-[12px] text-muted-foreground">{px} px</span>
          </span>
          <span className="text-[12px] leading-snug text-muted-foreground">{use}</span>
        </li>
      ))}
    </ul>
  );
}

function SegmentedSample() {
  const [mode, setMode] = useState<'schedule' | 'gps'>('schedule');
  return (
    <SegmentedControl
      label="Micros en el mapa (muestra)"
      variant="radio"
      value={mode}
      onChange={setMode}
      className="w-full max-w-xs"
      options={[
        { value: 'schedule', label: 'Horario' },
        { value: 'gps', label: 'GPS en vivo' },
      ]}
    />
  );
}

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps the manual's order and copy review coherent.
export default function SistemaGraficoInterfaz() {
  const theme = useCurrentTheme();
  const base = BASEMAP_PALETTE[theme];
  const mapTheme = MAP_THEME[theme];
  const future = FUTURE_PROJECT_COLOR[theme];
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <FactStrip
        items={[
          { label: 'Radio base', value: '8 px' },
          { label: 'Toque mínimo', value: '40 px en el teléfono' },
          { label: 'Superficies', value: '3, opacas' },
          { label: 'Texto mínimo', value: '11 px' },
          { label: 'Movimiento', value: '150 a 220 ms' },
        ]}
        snapshot="5 dic 2026"
      />

      <ArticleSummary
        bullets={[
          <>
            Segunda parte del manual de normas gráficas. La primera,{' '}
            <a href="/wiki/sistema-grafico" className={LINK}>
              Sistema gráfico del visor
            </a>
            , trae la marca, el color, la letra y los pictogramas.
          </>,
          <>Aquí van los fundamentos de la interfaz: espaciado, radios, superficies, foco, toque, movimiento y temas.</>,
          <>
            Cada componente aparece como en el visor, con la regla de cuándo usarlo. Las muestras son los mismos
            componentes de <code className="font-mono">src/components/ui</code>.
          </>,
          <>
            Al final, la paleta del mapa base y de las capas temáticas, en el tema que tengas puesto. Las piezas para
            redes están en la tercera parte,{' '}
            <a href="/wiki/sistema-grafico-piezas" className={LINK}>
              Sistema gráfico · piezas para compartir
            </a>
            .
          </>,
        ]}
      />

      <Section title="Fundamentos">
        <h3 className="text-[14px] font-semibold">Espaciado</h3>
        <p>
          Todo se mide en pasos de 4 px (la escala de Tailwind). Dentro de un mismo bloque, el espacio crece
          con la distancia de significado: poco entre un ícono y su palabra, más entre filas, mucho entre
          secciones.
        </p>
        <SpacingScale />

        <h3 className="pt-2 text-[14px] font-semibold">Radios</h3>
        <KeyValueList
          items={[
            ['8 px (lg)', 'Superficies que flotan: controles sobre el mapa, fichas, paneles, leyenda.'],
            ['6 px (md)', 'Lo que va dentro: botones, insignias de línea, chips, avisos, campos.'],
            ['4 px (sm)', 'Detalles chicos: teclas, barras de progreso.'],
            ['22 %', 'Placas de pictograma (el manual de marca).'],
            ['Redondo', 'Solo lo que es un punto: paraderos, puntos de estado, mi ubicación, micro estimada.'],
          ]}
        />

        <h3 className="pt-2 text-[14px] font-semibold">Superficies</h3>
        <p>
          Hay tres, y todo lo que flota sobre el mapa es una de ellas. Son opacas y sin desenfoque: el
          desenfoque cuesta en cada cuadro al arrastrar el mapa en el teléfono, y con transparencia las líneas
          se veían a través del texto.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="surface-control px-3 py-3 text-[13px]">
            <div className="font-medium">Control</div>
            <div className={CAPTION}>Borde y sombra media. Micros en el mapa, leyenda, riel.</div>
          </div>
          <div className="surface-panel px-3 py-3 text-[13px]">
            <div className="font-medium">Panel</div>
            <div className={CAPTION}>Sombra grande. Fichas, buscador, herramientas.</div>
          </div>
          <div className="grid place-items-start">
            <div className="surface-tooltip">
              <div className="font-medium">Tooltip</div>
              <div className="text-muted-foreground">Una o dos líneas, 12 px.</div>
            </div>
          </div>
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Foco y toque</h3>
        <ul className="ml-5 list-disc space-y-1">
          <li>
            El foco del teclado es un anillo de 2 px separado por 2 px del color del fondo (
            <code className="font-mono">focus-ring</code>), en todo lo que se puede tocar.
          </li>
          <li>
            En el teléfono, todo lo que se toca mide 40 px o más de alto (
            <code className="font-mono">min-h-touch</code>, botones de 40 px); en el escritorio, 32 a 36 px.
          </li>
          <li>La opción elegida se nota por forma y peso (fondo claro, sombra y negrita), no solo por color.</li>
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm">
            Tócame con Tab
          </Button>
          <span className={CAPTION}>Pasa con el tabulador para ver el anillo de foco.</span>
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Movimiento</h3>
        <KeyValueList
          items={[
            ['Aparecer', '150 ms, solo opacidad (avisos, menús).'],
            ['Ficha que entra', '220 ms, curva cubic-bezier(0.32, 0.72, 0, 1): rápida al empezar, suave al llegar.'],
            ['Ficha que sale', '200 ms, la misma curva.'],
            ['Hover y cambios de estado', '150 ms, solo color.'],
            [
              'Movimiento reducido',
              'Con la preferencia del sistema todo pasa al instante, incluido el vuelo del mapa. Los indicadores de carga quedan quietos y dicen en texto que cargan.',
            ],
          ]}
        />

        <h3 className="pt-2 text-[14px] font-semibold">Temas</h3>
        <p>
          Claro y oscuro, con los mismos tokens (variables de <code className="font-mono">src/index.css</code>).
          Ningún color se escribe a mano en un componente: se usa el token. Estas muestras siguen el tema que
          tienes puesto.
        </p>
        <ul className="grid gap-x-4 sm:grid-cols-2">
          {[
            ['background', 'bg-background', 'Fondo de página y de superficies.'],
            ['foreground', 'bg-foreground', 'Texto principal, placas de pictograma.'],
            ['muted', 'bg-muted', 'Rieles, chips neutros, cifras.'],
            ['muted-foreground', 'bg-muted-foreground', 'Texto secundario (4,5:1 o más).'],
            ['border', 'bg-border', 'Bordes y separadores de filas.'],
            ['control-selected', 'bg-control-selected', 'Opción elegida sobre el riel gris.'],
            ['live', 'bg-live', 'En vivo.'],
            ['stale', 'bg-stale', 'Dato viejo.'],
          ].map(([token, cls, use]) => (
            <li key={token} className="flex items-center gap-2.5 py-1.5">
              <span aria-hidden className={cn('size-7 shrink-0 rounded-md border border-foreground/15', cls)} />
              <span className="text-[13px] leading-snug">
                <code className="font-mono text-[12px]">--{token}</code>
                <span className="block text-[12px] text-muted-foreground">{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Componentes">
        <p>
          Cada muestra es el componente real. Si una regla dice «nunca», hay una razón en el código (un
          contraste, un lector de pantalla o una prueba que lo exige).
        </p>
        <div className="grid gap-3">
          <Specimen
            name="Insignia de línea"
            rule="Código en mono sobre el color de pantalla de la línea, con texto negro o blanco según el fondo. Ancho mínimo para que la columna de nombres quede alineada. La pequeña (11 px) va en filas densas."
          >
            <RouteBadge code="10A" color="#b10086" />
            <RouteBadge code="02C-Y" color="#b38800" />
            <RouteBadge code="L1" color="#0284c7" />
            <RouteBadge code="201" color="#0f766e" size="sm" />
            <RouteBadge code="30Q" color="#0d7215" size="sm" />
          </Specimen>

          <Specimen
            name="Chip de estado"
            rule="Una o dos palabras sobre el estado de un dato, a 11 px y con AA en los dos temas. El tono dice el estado; la palabra también, siempre."
          >
            <StatusChip tone="live" icon={<Pictogram kind="en-vivo" />}>
              en vivo
            </StatusChip>
            <StatusChip tone="stale" icon={<Pictogram kind="dato-viejo" />}>
              hace 6 min
            </StatusChip>
            <StatusChip tone="estimate">estimado, sin GPS</StatusChip>
            <StatusChip tone="muted" icon={<Pictogram kind="tarjeta" />}>
              tarjeta o efectivo
            </StatusChip>
            <StatusChip tone="dashed">No está en tu mapa</StatusChip>
          </Specimen>

          <Specimen
            name="Atributos de la micro"
            rule="Junto al destino de una llegada en vivo, nunca en una estimación. Cada uno lleva su nombre para lectores de pantalla."
          >
            <span className="flex items-center gap-1.5 text-sm font-medium">
              hacia Higueras <AccessSymbol />
            </span>
            <span className="flex items-center gap-1.5 text-sm font-medium">
              hacia Lirquén <ElectricSymbol />
            </span>
          </Specimen>

          <Specimen
            name="Punto de estado"
            rule="Sí o no de un vistazo (por ejemplo, si una línea opera ahora). Lleva su texto en aria-label y title."
          >
            <span className="flex items-center gap-1.5 text-[13px]">
              <StatusDot on label="Operando ahora" /> Operando ahora
            </span>
            <span className="flex items-center gap-1.5 text-[13px]">
              <StatusDot on={false} label="Fuera de horario ahora" /> Fuera de horario
            </span>
          </Specimen>

          <Specimen
            name="Aviso"
            rule="Una nota que la persona tiene que leer. Texto siempre en el color principal; el tono va en el borde, el fondo y el ícono. Uno por motivo, no uno por párrafo."
            className="block space-y-2"
          >
            <Notice icon={<Info />}>Nota neutra: de dónde sale un dato o qué falta.</Notice>
            <Notice tone="warning" icon={<Pictogram kind="dato-viejo" />}>
              Dato viejo: la fuente no entrega nada nuevo desde hace 6 min.
            </Notice>
            <Notice tone="success" icon={<Pictogram kind="en-vivo" />}>
              Llegadas en vivo activadas.
            </Notice>
            <Notice tone="danger" icon={<Info />}>
              No se pudo consultar la fuente.
            </Notice>
          </Specimen>

          <Specimen
            name="Título de sección"
            rule="En oración, 14 px y seminegrita, con un pictograma solo si es un concepto de transporte. A la derecha, un dato corto (cuándo se actualizó, cuántos hay)."
            className="block"
          >
            <SectionLabel icon={<Pictogram kind="en-vivo" className="text-live" />} aside="recién">
              Llegadas en vivo · GPS
            </SectionLabel>
          </Specimen>

          <Specimen
            name="Lista"
            rule="Filas separadas por líneas, no una tarjeta por fila. Con acción, toda la fila es el botón; sin acción, no parece tocable."
            className="block"
          >
            <List>
              <ListRow onClick={() => {}}>
                <RouteBadge code="62H" color="#1d4ed8" />
                <ListRowText title="hacia Lirquén">ida · a 211 m · patente PRUE20</ListRowText>
                <span className="font-semibold tabular-nums text-live">1 min</span>
              </ListRow>
              <ListRow>
                <RouteBadge code="30Q" color="#0d7215" />
                <ListRowText title="hacia Higueras">
                  <StatusChip tone="estimate">estimado, sin GPS</StatusChip>
                </ListRowText>
                <span className="font-semibold tabular-nums">6 min</span>
              </ListRow>
            </List>
          </Specimen>

          <Specimen
            name="Cifra"
            rule="Un número que importa, con su rótulo arriba y, si hace falta, un detalle abajo. Cifras tabulares."
          >
            <StatTile label="Tarifa adulto" value="$580" detail="tarjeta o efectivo" className="w-36" />
            <StatTile label="Frecuencia" value="cada 5 min" compact className="w-36" />
          </Specimen>

          <Specimen
            name="Botones"
            rule="Uno principal por ficha como mucho (relleno). El resto, con borde o sin fondo. Un ícono de acción es de Lucide; si el botón lleva a un concepto de transporte, su pictograma."
          >
            <Button type="button" size="sm">
              Seguir
            </Button>
            <Button type="button" size="sm" variant="outline">
              <Pictogram kind="en-vivo" className="size-3.5 text-live" />
              Ver en el mapa con GPS en vivo
            </Button>
            <Button type="button" size="sm" variant="ghost">
              Ver horario
              <ArrowRight className="size-3.5" />
            </Button>
          </Specimen>

          <Specimen
            name="Selector"
            rule="Opciones que se excluyen en un riel gris; la elegida en el color de control, con sombra y negrita. Se maneja con las flechas."
          >
            <SegmentedSample />
          </Specimen>

          <Specimen name="Tecla" rule="Atajos de teclado, en mono a 11 px. Solo en el escritorio.">
            <span className="flex items-center gap-1 text-[13px]">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
              <span className="ml-1 text-muted-foreground">Buscar recorrido o paradero</span>
            </span>
          </Specimen>
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Anatomía de una ficha</h3>
        <p>
          Paradero, recorrido, terminal o punto: todas las fichas tienen el mismo orden, para que se lean sin
          pensar.
        </p>
        <ol className="ml-5 list-decimal space-y-1">
          <li>
            Sobretítulo: pictograma y tipo («Paradero», «Estación Biotrén», «Terminal / Estación intermodal»).
          </li>
          <li>Título: el nombre, en 18 px y seminegrita. Debajo, en 13 px, el código en mono y un dato corto.</li>
          <li>Acciones: dos o tres botones con borde, en una fila que puede partirse.</li>
          <li>Contenido en secciones separadas por 24 px, cada una con su título de sección.</li>
          <li>Donde un dato no es obvio, de dónde sale, en 12 px y en el color secundario.</li>
        </ol>
      </Section>

      <Section title="Mapa base y capas">
        <p>
          El mapa base es gris a propósito: el color es de las líneas. La tierra está medida para que cada
          línea y cada micro llegue a 3:1 encima; si cambia, se vuelven a medir los contrastes (
          <code className="font-mono">map-theme.test.ts</code>). Las etiquetas del mapa van en Noto Sans, la letra
          que sirve OpenFreeMap.
        </p>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <h3 className="text-[13px] font-semibold">Mapa base · tema {theme === 'dark' ? 'oscuro' : 'claro'}</h3>
            <ul>
              <Swatch hex={base.land} label="Tierra" note="El fondo de todo: líneas y micros se miden contra él." />
              <Swatch hex={base.water} label="Agua" note="El Biobío, el Andalién y la bahía." />
              <Swatch hex={base.park} label="Parques" />
              <Swatch hex={base.building} label="Edificios" />
              <Swatch hex={base.road} label="Calles" />
              <Swatch hex={base.roadCasing} label="Borde de calles" />
              <Swatch hex={base.rail} label="Vía férrea" />
              <Swatch hex={base.place} label="Nombres de comunas y lugares" />
            </ul>
          </div>
          <div>
            <h3 className="text-[13px] font-semibold">Sobre el mapa</h3>
            <ul>
              <Swatch hex={mapTheme.live} label="Micro en vivo (anillo)" />
              <Swatch hex={mapTheme.stale} label="Dato viejo (anillo cortado)" />
              <Swatch hex={mapTheme.neutralStop} label="Paradero sin línea elegida" />
              <Swatch hex={mapTheme.cycleway} label="Ciclovías" />
              <Swatch hex={RECHARGE_COLOR} label="Recarga de la tarjeta" note="El verde del buscador de mibusapp.cl." />
            </ul>
          </div>
        </div>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          <LayerColors
            title="Centros de atracción"
            rule="Un color por categoría, con el croma acotado para no competir con las líneas."
            items={(Object.keys(POI_COLOR) as PoiCategory[]).map((k) => [POI_LABEL[k], POI_COLOR[k]])}
          />
          <LayerColors
            title="Educación"
            rule="La universidad lleva el mismo azul en las dos capas, y el liceo técnico el violeta del instituto."
            items={(Object.keys(SCHOOL_COLOR) as SchoolKindColor[]).map((k) => [SCHOOL_LABEL[k], SCHOOL_COLOR[k]])}
          />
          <LayerColors
            title="Proyectos futuros"
            rule="Siempre con guiones de 10 y 7 px: lo que no existe todavía nunca se dibuja como una línea en servicio."
            dashed
            items={(Object.keys(future) as FutureProjectMode[]).map((k) => [FUTURE_MODE_LABEL[k], future[k]])}
          />
        </div>
      </Section>

      <CollapsibleSection title="Cómo agregar un componente" printable={false}>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Antes de crear uno, busca en <code className="font-mono">src/components/ui</code>: casi siempre ya hay
            uno que sirve (chip, aviso, fila, cifra).
          </li>
          <li>Usa los tokens del tema, no colores escritos a mano, y mide el contraste en los dos temas.</li>
          <li>
            Si nombra un concepto de transporte, lleva su pictograma de{' '}
            <code className="font-mono">src/brand/pictograms.ts</code>; si es una acción, un ícono de Lucide.
          </li>
          <li>Si se toca, 40 px de alto en el teléfono y el anillo de foco.</li>
          <li>Agrega su muestra a esta página, con la regla de cuándo usarlo.</li>
        </ul>
      </CollapsibleSection>
    </div>
  );
}
