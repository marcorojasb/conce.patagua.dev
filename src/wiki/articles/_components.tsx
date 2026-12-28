// Componentes reutilizables para los artículos del wiki.
//
// Originalmente vivían inline en ruta-201-santa-juana.tsx. Se extrajeron
// aquí porque el corredor de El Pimentón sumó dos artículos hermanos que
// necesitan exactamente la misma UI (KeyValueList, Timeline, banners).
//
// Mantener la API estable: el 201 sigue importando los mismos nombres.

import { Children, cloneElement, createContext, Fragment, isValidElement, use, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, CircleCheck } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { ToDestination } from '@/components/to-destination';
import { Notice } from '@/components/ui/notice';
import { StatusChip } from '@/components/ui/status-chip';
import { curatedRouteColor } from '@/data/route-identity';
import { cn } from '@/lib/utils';
import { ArticleTitle, readableDate } from '@/wiki/article-context';
import { CiteMark, CiteMarks, sourcesIn } from '@/wiki/citations';
import { PrintEdition } from '@/wiki/print-edition';
import { FoldSection, SectionHeading, useFoldedSections } from '@/wiki/wiki-section';

export { SectionHeading };

// Título de la sección que envuelve a una tabla: nombra su zona de desplazamiento.
const SectionTitle = createContext<string | null>(null);

/**
 * Las fuentes de una sección (<Sources>) van como llamadas numeradas pegadas
 * al párrafo o a la lista que las precede, como en un wiki («…en 2026.[3][4]»).
 * Si lo de antes es una tabla, una ficha o un aviso, van en su propio renglón.
 */
function withCitations(children: ReactNode, sectionTitle: string): ReactNode {
  // En «Fuentes» o «Bibliografía» las fuentes son el contenido: van como lista.
  if (BIBLIOGRAPHY.test(sectionTitle)) return children;
  const out: ReactNode[] = [];
  for (const item of Children.toArray(children)) {
    if (isValidElement<{ children?: ReactNode }>(item) && item.type === Sources) {
      const sources = sourcesIn(item.props.children);
      const marks = <CiteMarks key={`citas-${String(item.key)}`} sources={sources} />;
      const prev = out[out.length - 1];
      if (isValidElement<{ children?: ReactNode }>(prev) && prev.type === 'p') {
        out[out.length - 1] = cloneElement(prev, undefined, ...Children.toArray(prev.props.children), marks);
        continue;
      }
      if (isValidElement<{ children?: ReactNode }>(prev) && (prev.type === 'ul' || prev.type === 'ol')) {
        const items = Children.toArray(prev.props.children);
        const last = items[items.length - 1];
        if (isValidElement<{ children?: ReactNode }>(last) && last.type === 'li') {
          items[items.length - 1] = cloneElement(last, undefined, ...Children.toArray(last.props.children), marks);
          out[out.length - 1] = cloneElement(prev, undefined, ...items);
          continue;
        }
      }
    }
    out.push(item);
  }
  return out;
}

const BIBLIOGRAPHY = /^(fuentes|bibliograf)/i;

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const folded = useFoldedSections();
  const body = <SectionTitle value={title}>{withCitations(children, title)}</SectionTitle>;
  if (folded) return <FoldSection title={title}>{body}</FoldSection>;
  return (
    <section className="space-y-3 pt-4">
      <SectionHeading title={title} />
      <div className="space-y-3">{body}</div>
    </section>
  );
}

/**
 * Nota al inicio de un artículo que se confunde con otro de nombre parecido:
 * de qué trata este y dónde está el otro. Una línea gris, sin caja ni ícono,
 * antes de los avisos.
 */
export function Hatnote({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-snug text-muted-foreground">{children}</p>;
}

export function KeyValueList({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="overflow-hidden border border-[hsl(var(--wiki-border))]">
      {items.map(([key, value], i) => (
        // En el teléfono la etiqueta va encima, como sobretítulo: en dos
        // columnas de 140 px el valor quedaba en la mitad del ancho.
        <div
          key={key}
          className={cn(
            'grid grid-cols-1 gap-0.5 px-3 py-2 text-[14px] leading-normal sm:grid-cols-[150px_1fr] sm:gap-3',
            i > 0 && 'border-t border-[hsl(var(--wiki-border)/0.6)]',
          )}
        >
          <dt className="text-[13px] font-semibold">{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Enlace a una fuente. Suelto en el texto es un enlace más y entra a
 * «Enlaces externos» al pie; dentro de <Sources> es una llamada numerada que
 * entra a «Referencias» (src/wiki/citations.tsx).
 */
export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" data-source={href} className="rounded-sm focus-ring">
      {children}
    </a>
  );
}

/**
 * Las fuentes de una sección. Dentro de una sección van como llamadas
 * numeradas (ver `withCitations`); sueltas, en su renglón. En una sección
 * «Fuentes» o «Bibliografía», como una lista de enlaces.
 */
export function Sources({ children }: { children: ReactNode }) {
  const sectionTitle = use(SectionTitle);
  if (sectionTitle && BIBLIOGRAPHY.test(sectionTitle)) {
    return <div className="flex flex-col items-start gap-1 text-[14px] max-md:[&>a]:py-1.5">{children}</div>;
  }
  return (
    <p className="text-[13px] text-muted-foreground">
      Fuentes
      <CiteMarks sources={sourcesIn(children)} />
    </p>
  );
}

export function Timeline({
  items,
}: {
  items: Array<{ date: string; event: ReactNode; source?: { href: string; label: string } }>;
}) {
  return (
    <ol className="space-y-2 border-l-2 border-[hsl(var(--wiki-border)/0.6)] pl-4">
      {items.map((item) => (
        <li key={`${item.date}-${item.source?.href ?? item.source?.label ?? ''}`} className="relative">
          <span
            aria-hidden
            className="absolute -left-[21px] mt-1.5 inline-block size-2 rounded-full bg-[hsl(var(--wiki-border))]"
          />
          <div className="text-[13px] font-semibold tabular-nums">{item.date}</div>
          <div className="text-[14px] leading-normal">
            {item.event}
            {item.source && <CiteMark href={item.source.href} label={item.source.label} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

// Avisos al tope de un artículo o de una sección, con la caja de aviso del
// sitio (Notice): verde lo verificado (--live), ámbar lo pendiente o un
// problema conocido (--stale).

function Ambox({ tone, icon, children }: { tone: 'ok' | 'warning'; icon: ReactNode; children: ReactNode }) {
  return (
    <Notice tone={tone === 'ok' ? 'success' : 'warning'} icon={icon} className="text-[13px]">
      {children}
    </Notice>
  );
}

/**
 * Estado de verificación del artículo. En el teléfono, como en un wiki
 * móvil, se ve su primera frase (la que va en negrita) y el detalle se abre
 * al tocarla: así la entrada del artículo queda en la primera pantalla.
 */
export function VerifiedBanner({ children }: { children: ReactNode }) {
  const folded = useFoldedSections();
  const parts = Children.toArray(children);
  const head = parts[0];
  if (folded && isValidElement<{ children?: ReactNode }>(head) && head.type === 'strong') {
    return (
      <aside aria-label="Bloque verificado">
        <details className="group rounded-md border border-live/30 bg-live/10 text-[13px] leading-snug">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 px-3 py-2 focus-ring marker:content-none [&::-webkit-details-marker]:hidden">
            <CircleCheck aria-hidden className="size-4 shrink-0 text-live" />
            <strong className="min-w-0 flex-1 font-semibold">{head.props.children}</strong>
            <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3 pb-2 pl-[2.375rem]">{parts.slice(1)}</div>
        </details>
      </aside>
    );
  }
  return (
    <aside aria-label="Bloque verificado">
      <Ambox tone="ok" icon={<CircleCheck />}>
        {children}
      </Ambox>
    </aside>
  );
}

// Igual que Sources: aviso dentro del flujo de la sección. Marcarlo como
// landmark repetía el mismo nombre accesible varias veces por artículo.
export function PendingBanner({ children }: { children: ReactNode }) {
  return (
    <Ambox tone="warning" icon={<AlertTriangle />}>
      {children}
    </Ambox>
  );
}

/** Problema o crítica conocida: título y detalle, con sus fuentes. */
export function IssueNotice({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <Ambox tone="warning" icon={<AlertTriangle />}>
      <div className="font-semibold">{title}</div>
      <div className="mt-1">{children}</div>
    </Ambox>
  );
}

/**
 * Código de servicio: la insignia del visor (RouteBadge). Biotrén e
 * interurbanos llevan su color de identidad, el mismo de su píldora en el
 * visor (route-identity.ts, sin cargar el GTFS); las urbanas quedan neutras
 * (en gris, como la línea entera en la barra), con la misma letra.
 */
export function ServiceCode({ children }: { children: ReactNode }) {
  const color = typeof children === 'string' ? curatedRouteColor(children) : null;
  if (typeof children === 'string') return <RouteBadge code={children} color={color ?? ''} neutral={!color} />;
  return (
    <span className="inline-flex h-[30px] min-w-[3.75rem] shrink-0 items-center justify-center rounded-md border bg-muted px-1.5 font-condensed text-[22px] font-bold leading-none text-foreground">
      {children}
    </span>
  );
}

/** Un sentido como en el visor (fila de línea): la insignia y «a destino». */
export function ServiceSign({ code, destination }: { code: string; destination: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <ServiceCode>{code}</ServiceCode> <ToDestination destination={destination} className="font-medium" />
    </span>
  );
}

// --- Capas de lectura ------------------------------------------------------
// Plantilla de artículo, como la de un wiki:
//   aviso (VerifiedBanner) → Lead (entrada en prosa, con la ficha FactStrip a
//   su lado) → NewsPulse → secciones → CollapsibleSection (historia larga,
//   pendientes)
// La cabecera, la tabla de contenidos, «Véase también», «Referencias»,
// «Enlaces externos» y la tarjeta de la categoría los pone el wiki
// (src/wiki/article-page.tsx): un artículo no los repite.

export type FactItem = { label: string; value: ReactNode };

/**
 * Ficha del artículo, como la de un wiki: el título del artículo arriba, una
 * imagen si la hay (el plano, un trazado) y una tabla de hechos vigentes
 * (operador, tarifa, flota, desde cuándo…). En pantallas anchas va a la
 * derecha y el texto la rodea (.wiki-infobox en index.css); en el teléfono,
 * después de la entrada, a todo el ancho.
 */
export function FactStrip({
  items,
  snapshot,
  image,
  note,
}: {
  items: FactItem[];
  /** Fecha ISO o legible del último cotejo de hechos vigentes. */
  snapshot?: string;
  /** Imagen de la ficha, con su pie (DiagramThumb, un trazado). */
  image?: ReactNode;
  /** Nota al pie de la ficha (lo que explica un asterisco de sus filas). */
  note?: ReactNode;
}) {
  const title = use(ArticleTitle);
  return (
    <aside aria-label="Ficha" className="wiki-infobox wiki-box overflow-hidden text-[13px] leading-snug">
      <div className="wiki-heading px-3 py-2 text-[17px] leading-snug">{title ?? 'Ficha'}</div>
      {image && <div className="border-t border-[hsl(var(--wiki-border)/0.6)] p-2">{image}</div>}
      <table className="w-full border-collapse">
        <tbody>
          {items.map((item) => (
            <tr key={item.label} className="border-t border-[hsl(var(--wiki-border)/0.6)] align-baseline">
              <th scope="row" className="w-[42%] py-1.5 pl-3 pr-2 text-left font-normal text-muted-foreground">
                {item.label}
              </th>
              <td className="py-1.5 pr-3">{item.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="border-t border-[hsl(var(--wiki-border)/0.6)] px-3 py-1.5 text-[11px] text-muted-foreground">{note}</p>}
      {snapshot && (
        <p className="border-t border-[hsl(var(--wiki-border)/0.6)] px-3 py-1.5 text-[11px] text-muted-foreground">
          Datos cotejados el <span className="whitespace-nowrap">{readableDate(snapshot)}</span>
        </p>
      )}
    </aside>
  );
}

/**
 * Entrada del artículo, como la de un wiki: uno o dos párrafos en prosa que
 * dicen qué es (el tema en negrita en la primera oración) y lo que hay que
 * saber hoy, sin título. La ficha va a su lado desde lg y, en el teléfono,
 * después de la entrada, como en la versión móvil de un wiki.
 */
export function Lead({ children, infobox }: { children: ReactNode; infobox?: ReactNode }) {
  return (
    <div data-lead className="flex flex-col gap-5 lg:block">
      {infobox && <div className="order-2">{infobox}</div>}
      <div className="order-1 space-y-3">{children}</div>
    </div>
  );
}

export type PulseItem = {
  date: string;
  title: string;
  detail?: ReactNode;
  source: { href: string; label: string };
};

/**
 * 0–3 novedades estructurales recientes. No renderiza si la lista está vacía.
 * Cada ítem exige una fuente primaria o prensa nombrada (no solo X), que va
 * como llamada numerada.
 */
export function NewsPulse({
  items,
  title = 'Novedades recientes',
}: {
  items: PulseItem[];
  title?: string;
}) {
  const folded = useFoldedSections();
  if (items.length === 0) return null;
  // Filas separadas por líneas, no una tarjeta por novedad.
  const list = (
    <ul className="divide-y divide-[hsl(var(--wiki-border)/0.6)]">
      {items.map((item) => (
        <li key={`${item.date}-${item.title}`} className="py-2.5">
          <div className="text-[13px] font-semibold">{item.date}</div>
          <div className="text-[15px] font-medium leading-snug">{item.title}</div>
          <p className="mt-0.5 text-[14px] leading-normal">
            {item.detail}
            <CiteMark href={item.source.href} label={item.source.label} />
          </p>
        </li>
      ))}
    </ul>
  );
  if (folded) return <FoldSection title={title}>{list}</FoldSection>;
  return (
    <section className="space-y-2 pt-2" aria-label={title}>
      <SectionHeading title={title} />
      {list}
    </section>
  );
}

/**
 * Sección plegada también en el escritorio (nativo &lt;details&gt;). Para
 * historia larga, pendientes y bibliografía sin borrar contenido. En la
 * edición impresa va abierta, como una sección más.
 */
export function CollapsibleSection({
  title,
  children,
  defaultOpen = false,
  printable = true,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  /** `false` para notas de programación (rutas del repo, comandos): no van en la edición impresa. */
  printable?: boolean;
}) {
  const printing = use(PrintEdition);
  if (printing) return printable ? <Section title={title}>{children}</Section> : null;
  return (
    <FoldSection title={title} defaultOpen={defaultOpen} className="pt-2">
      <SectionTitle value={title}>{withCitations(children, title)}</SectionTitle>
    </FoldSection>
  );
}

// Tabla de datos del wiki. El wrapper con scroll, la cabecera estilizada y el
// tbody estaban copiados en cada tabla de cada artículo (10 copias en 9
// archivos): acá viven una sola vez. Las filas van como children porque las
// celdas llevan JSX propio (links, <code>, notas).

/** Columna de cifras (precios): la cabecera va a la derecha, como sus celdas. */
type DataColumn = string | { label: string; numeric: true };

// Sombras laterales solo en CSS: las capas `local` (del color del fondo) se
// mueven con el contenido y tapan las `scroll`, fijas en los bordes, salvo
// donde todavía queda tabla por desplazar.
const SCROLL_SHADOWS: CSSProperties = {
  background: [
    'linear-gradient(to right, hsl(var(--background)) 30%, hsl(var(--background) / 0)) left / 2.5rem 100% no-repeat local',
    'linear-gradient(to left, hsl(var(--background)) 30%, hsl(var(--background) / 0)) right / 2.5rem 100% no-repeat local',
    'radial-gradient(farthest-side at 0 50%, hsl(var(--foreground) / 0.16), transparent) left / 0.75rem 100% no-repeat scroll',
    'radial-gradient(farthest-side at 100% 50%, hsl(var(--foreground) / 0.16), transparent) right / 0.75rem 100% no-repeat scroll',
  ].join(', '),
};

export function DataTable({
  columns,
  children,
  bodyClassName = 'divide-y divide-[hsl(var(--wiki-border)/0.6)] align-top',
  fitsPhone = false,
}: {
  columns: DataColumn[];
  children: ReactNode;
  bodyClassName?: string;
  /**
   * Columnas cortas (zona, precio, código) que caben en un teléfono sin apretarse:
   * sin ancho mínimo, para no esconder una columna tras el desplazamiento.
   */
  fitsPhone?: boolean;
}) {
  const sectionTitle = use(SectionTitle);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const observer = new ResizeObserver(() => setScrolls(wrapper.scrollWidth > wrapper.clientWidth));
    // react-doctor-disable-next-line react-doctor/no-initialize-state -- Si la tabla se desplaza se sabe al medirla ya pintada, no al crear el estado; y cambia con el ancho de la ventana.
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);
  return (
    // Con 560 px de mínimo, en el teléfono la tabla se desplaza de lado en vez
    // de aplastar cada columna a una palabra por línea. Solo cuando se desplaza
    // entra al orden del tabulador (Safari no deja llegar con el teclado a una
    // zona que se desplaza) y lleva nombre; si cabe, no es una parada más.
    <div
      ref={wrapperRef}
      className="overflow-x-auto border border-[hsl(var(--wiki-border))] focus-ring"
      style={SCROLL_SHADOWS}
      {...(scrolls && { tabIndex: 0, role: 'region', 'aria-label': sectionTitle ? `Tabla: ${sectionTitle}` : 'Tabla' })}
    >
      <table className={cn('w-full text-[13px]', !fitsPhone && 'min-w-[560px]')}>
        <thead>
          <tr className="border-b border-[hsl(var(--wiki-border))] bg-[hsl(var(--wiki-band))] text-left text-[12px]">
            {columns.map((column) => {
              const label = typeof column === 'string' ? column : column.label;
              return (
                <th key={label} className={cn('px-3 py-2 font-semibold', typeof column !== 'string' && 'text-right')}>
                  {label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className={bodyClassName}>{children}</tbody>
      </table>
    </div>
  );
}

// Tabla comparativa de operadores en un corredor. La paleta y los bordes
// siguen el patrón de la tabla tarifaria del 201.

export interface OperatorRow {
  name: string;
  routes: string;
  terminal: string;
  notes: ReactNode;
  source?: { href: string; label: string };
}

export function OperatorTable({ rows }: { rows: OperatorRow[] }) {
  return (
    <DataTable
      columns={['Operador', 'Rutas observadas', 'Terminal Concepción', 'Notas y fuente']}
    >
      {rows.map((row) => (
        <tr key={`${row.name}-${row.routes}-${row.terminal}`}>
          <td className="px-3 py-2 font-medium">{row.name}</td>
          <td className="px-3 py-2 text-muted-foreground">{row.routes}</td>
          <td className="px-3 py-2 text-muted-foreground">{row.terminal}</td>
          <td className="px-3 py-2 text-[12px] text-muted-foreground">
            {row.notes}
            {row.source && (
              <>
                {' '}
                <SourceLink href={row.source.href}>({row.source.label})</SourceLink>
              </>
            )}
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

// Fila de servicio para el índice "Recorridos interurbanos". Reutilizable
// si en el futuro otro índice quiere listar artículos del mismo formato:
// código, título, nota corta y opcionalmente link al artículo + badge
// verificado.

export interface ServiceRowProps {
  code: string;
  title: string;
  notes: ReactNode;
  slug?: string;
  verified?: boolean;
  /** Extra slot a la derecha del link "Ver artículo →" (ej. un <MapLink>). */
  extra?: ReactNode;
}

export function ServiceRow({ code, title, notes, slug, verified, extra }: ServiceRowProps) {
  return (
    <div className="wiki-box p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* "201 · 201-AU": una insignia por código, como en el visor; el "·" queda para lectores de pantalla. */}
        <span className="flex flex-wrap gap-1">
          {code.split(' · ').map((c, i) => (
            <Fragment key={c}>
              {i > 0 && <span className="sr-only"> · </span>}
              <ServiceCode>{c}</ServiceCode>
            </Fragment>
          ))}
        </span>
        <span className="text-[14px] font-medium">{title}</span>
        {verified && (
          <StatusChip tone="live" icon={<CircleCheck />} className="ml-auto">
            verificado
          </StatusChip>
        )}
      </div>
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground">{notes}</p>
      {(slug || extra) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
          {slug && (
            <a href={`/wiki/${slug}`}>
              Ver artículo →
            </a>
          )}
          {extra}
        </div>
      )}
    </div>
  );
}
