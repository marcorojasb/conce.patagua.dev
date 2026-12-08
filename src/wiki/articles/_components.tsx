// Componentes reutilizables para los artículos del wiki.
//
// Originalmente vivían inline en ruta-201-santa-juana.tsx. Se extrajeron
// aquí porque el corredor de El Pimentón sumó dos artículos hermanos que
// necesitan exactamente la misma UI (KeyValueList, Timeline, banners).
//
// Mantener la API estable: el 201 sigue importando los mismos nombres.

import { createContext, Fragment, use, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, CircleCheck } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { ToDestination } from '@/components/to-destination';
import { Notice } from '@/components/ui/notice';
import { StatusChip } from '@/components/ui/status-chip';
import { curatedRouteColor } from '@/data/route-identity';
import { cn } from '@/lib/utils';
import { anchorId, ArticleTitle, readableDate } from '@/wiki/article-context';
import { PrintEdition } from '@/wiki/print-edition';

// Título de la sección que envuelve a una tabla: nombra su zona de desplazamiento.
const SectionTitle = createContext<string | null>(null);

/**
 * Título de sección del artículo, con filete abajo como en un wiki. Con
 * `data-toc` entra a la tabla de contenidos (src/wiki/article-page.tsx) y su
 * ancla es el título: /wiki/biotren#tarifas-vigentes-2026.
 */
export function SectionHeading({ title, className }: { title: string; className?: string }) {
  return (
    <h2
      id={anchorId(title)}
      data-toc={title}
      className={cn(
        'scroll-mt-4 border-b pb-1.5 text-[19px] font-semibold leading-snug tracking-tight md:text-[20px]',
        className,
      )}
    >
      {title}
    </h2>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 pt-4">
      <SectionHeading title={title} />
      <div className="space-y-3">
        <SectionTitle value={title}>{children}</SectionTitle>
      </div>
    </section>
  );
}

export function KeyValueList({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="overflow-hidden rounded-md border">
      {items.map(([key, value], i) => (
        // En el teléfono la etiqueta va encima, como sobretítulo: en dos
        // columnas de 140 px el valor quedaba en la mitad del ancho.
        <div
          key={key}
          className={cn('grid grid-cols-1 gap-0.5 px-3 py-2 text-[14px] leading-normal sm:grid-cols-[150px_1fr] sm:gap-3', i > 0 && 'border-t')}
        >
          <dt className="text-[13px] text-muted-foreground">
            {key}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Enlace a una fuente: además de citarse donde va, entra a «Fuentes citadas» al pie del artículo. */
export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-source=""
      className="rounded-sm underline underline-offset-2 focus-ring hover:text-foreground"
    >
      {children}
    </a>
  );
}

// Fuentes una por línea (al pie de la sección y en NewsPulse): en el teléfono
// cada enlace es una fila de 40 px, para el dedo. Al ir solas en su línea no
// cambian el ritmo del texto; el margen negativo de abajo descuenta el relleno
// de la última fila.
const SOURCE_ROWS = 'flex flex-col items-start max-md:-mb-2 max-md:[&>a]:min-h-10 max-md:[&>a]:py-[11px]';

// Nota al pie de sección, no un landmark de página: un artículo encadena hasta
// 12 <Sources> y como <aside> producía 12 landmarks "Fuentes citadas" iguales,
// que en el listado de landmarks de un lector de pantalla no aportan nada.
// Sin caja: una nota chica bajo un filete corto, para que no compita con el
// texto. La lista completa, numerada, va al pie del artículo.
export function Sources({ children }: { children: ReactNode }) {
  return (
    <div className="mt-3 border-l-2 pl-3 text-[12px] leading-relaxed text-muted-foreground">
      <span className="font-medium text-foreground">Fuentes</span>
      <div className={cn(SOURCE_ROWS, 'mt-0.5 gap-0.5 max-md:mt-0 max-md:gap-0')}>{children}</div>
    </div>
  );
}

export function Timeline({
  items,
}: {
  items: Array<{ date: string; event: ReactNode; source?: { href: string; label: string } }>;
}) {
  return (
    <ol className="space-y-2 border-l border-muted pl-4">
      {items.map((item) => (
        <li key={`${item.date}-${item.source?.href ?? item.source?.label ?? ''}`} className="relative">
          <span
            aria-hidden
            className="absolute -left-[18px] mt-1 inline-block size-2 rounded-full bg-muted-foreground"
          />
          <div className="text-[12px] font-medium text-muted-foreground tabular-nums">
            {item.date}
          </div>
          <div className="text-[14px] leading-normal">
            {item.event}
            {item.source && (
              <>
                {' '}
                <SourceLink href={item.source.href}>({item.source.label})</SourceLink>
              </>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

// Banners verificación / pendiente. Se usan al tope de un artículo o sección
// para marcar el estatus editorial del bloque que sigue. Son el mismo Notice
// de las fichas del visor (tokens --live / --stale), no colores propios.

export function VerifiedBanner({ children }: { children: ReactNode }) {
  return (
    <aside aria-label="Bloque verificado">
      <Notice tone="success" icon={<CircleCheck />}>
        {children}
      </Notice>
    </aside>
  );
}

// Igual que Sources: aviso dentro del flujo de la sección. Marcarlo como
// landmark repetía el mismo nombre accesible varias veces por artículo.
export function PendingBanner({ children }: { children: ReactNode }) {
  return <Notice tone="warning" icon={<AlertTriangle />}>{children}</Notice>;
}

/** Problema o crítica conocida ("Issues conocidos"): título y detalle, con sus fuentes. */
export function IssueNotice({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <Notice tone="warning" icon={<AlertTriangle />}>
      <div className="font-medium">{title}</div>
      <div className="mt-1">{children}</div>
    </Notice>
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

// --- Capas de lectura (fichas legibles en 60 s) -----------------------------
// Plantilla canónica de artículo:
//   banners → FactStrip (la ficha) → ArticleSummary → NewsPulse → secciones
//   clave → CollapsibleSection(historia | pendientes | bibliografía)
// La cabecera, la tabla de contenidos, «Véase también» y «Fuentes citadas»
// los pone el wiki (src/wiki/article-page.tsx): un artículo no los repite.

export type FactItem = { label: string; value: ReactNode };

/**
 * Ficha del artículo, como la de un wiki: una tabla de hechos vigentes
 * (operador, tarifa, flota, desde cuándo…) encabezada por el título del
 * artículo. En pantallas anchas va a la derecha y el texto la rodea
 * (.wiki-infobox en index.css); en el teléfono y en papel, a todo el ancho.
 */
export function FactStrip({
  items,
  snapshot,
}: {
  items: FactItem[];
  /** Fecha ISO o legible del último cotejo de hechos vigentes. */
  snapshot?: string;
}) {
  const title = use(ArticleTitle);
  return (
    <aside aria-label="Ficha" className="wiki-infobox overflow-hidden rounded-md border bg-card text-[13px] leading-snug">
      <table className="w-full border-collapse">
        <caption className="bg-muted/60 px-3 py-2 text-left text-[14px] font-semibold leading-snug">
          {title ?? 'Ficha'}
        </caption>
        <tbody>
          {items.map((item) => (
            <tr key={item.label} className="border-t align-baseline">
              <th scope="row" className="w-[42%] py-1.5 pl-3 pr-2 text-left font-normal text-muted-foreground">
                {item.label}
              </th>
              <td className="py-1.5 pr-3 font-medium">{item.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {snapshot && (
        <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">
          Datos cotejados el <span className="whitespace-nowrap">{readableDate(snapshot)}</span>
        </p>
      )}
    </aside>
  );
}

/** Lista corta “qué saber hoy” (4–6 bullets). */
export function ArticleSummary({
  bullets,
  title = 'En resumen',
}: {
  bullets: ReactNode[];
  title?: string;
}) {
  return (
    <section className="space-y-2" aria-label={title}>
      <SectionHeading title={title} />
      <ul className="ml-5 list-disc space-y-1.5 marker:text-muted-foreground">
        {bullets.map((b, i) => (
          // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- Lista corta y estática por artículo: los bullets son ReactNode sin id y el orden nunca cambia ni se filtra.
          <li key={i}>{b}</li>
        ))}
      </ul>
    </section>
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
 * Cada ítem exige SourceLink a primaria o prensa nombrada (no solo X).
 */
export function NewsPulse({
  items,
  title = 'Novedades recientes',
}: {
  items: PulseItem[];
  title?: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-2 pt-2" aria-label={title}>
      <SectionHeading title={title} />
      {/* Filas separadas por líneas, no una tarjeta por novedad. */}
      <ul className="divide-y">
        {items.map((item) => (
          <li key={`${item.date}-${item.title}`} className="py-2.5">
            <div className="text-[12px] text-muted-foreground">
              {item.date}
            </div>
            <div className="text-[15px] font-medium leading-snug">{item.title}</div>
            {item.detail && (
              <p className="mt-0.5 text-[13px] leading-normal text-muted-foreground">
                {item.detail}
              </p>
            )}
            <div className={cn(SOURCE_ROWS, 'mt-1 text-[11px] text-muted-foreground max-md:mt-0')}>
              <SourceLink href={item.source.href}>{item.source.label}</SourceLink>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Sección colapsable (nativo &lt;details&gt;). Para historia larga,
 * pendientes y bibliografía sin borrar contenido.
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
  // Controlled open: React's DetailsHTMLAttributes has `open` but not
  // `defaultOpen` in this TS lib version.
  const [open, setOpen] = useState(defaultOpen);
  if (printing) return printable ? <Section title={title}>{children}</Section> : null;
  // Una sección más del artículo, plegada: el mismo título con filete, con
  // una flecha que dice que se abre. Entra a la tabla de contenidos, que la
  // abre al elegirla.
  return (
    <details
      id={anchorId(title)}
      data-toc={title}
      className="group scroll-mt-4 pt-2"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-sm border-b pb-1.5 text-[17px] font-semibold leading-snug tracking-tight focus-ring marker:content-none hover:text-foreground/80 md:text-[18px] [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden
          className={cn('inline-block w-3 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')}
        >
          ›
        </span>
        {title}
      </summary>
      <div className="space-y-3 pt-3">
        <SectionTitle value={title}>{children}</SectionTitle>
      </div>
    </details>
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
  bodyClassName = 'divide-y align-top',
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
      className="overflow-x-auto rounded-md border focus-ring"
      style={SCROLL_SHADOWS}
      {...(scrolls && { tabIndex: 0, role: 'region', 'aria-label': sectionTitle ? `Tabla: ${sectionTitle}` : 'Tabla' })}
    >
      <table className={cn('w-full text-[13px]', !fitsPhone && 'min-w-[560px]')}>
        <thead>
          <tr className="border-b bg-muted/40 text-left text-[12px] text-muted-foreground">
            {columns.map((column) => {
              const label = typeof column === 'string' ? column : column.label;
              return (
                <th key={label} className={cn('px-3 py-2 font-medium', typeof column !== 'string' && 'text-right')}>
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
    <div className="rounded-md border bg-card p-3">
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
            <a
              href={`/wiki/${slug}`}
              className="underline underline-offset-2 hover:text-foreground"
            >
              Ver artículo →
            </a>
          )}
          {extra}
        </div>
      )}
    </div>
  );
}
