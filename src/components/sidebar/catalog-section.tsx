// El catálogo de la barra por medio (Biotrén, interurbanos y micros por
// línea), con la fila de cada recorrido, el encabezado que abre una línea de
// micros y la lista vacía que dice qué la vació.

import { memo, useCallback, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Checkbox, type CheckboxState } from '@/components/ui/checkbox';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusDot } from '@/components/ui/status-dot';
import { Pictogram } from '@/components/brand/pictogram';
import { LineRowContent, RouteMarks } from '@/components/line-row';
import { RouteSymbols, routeSymbolsNode, useLineSymbols, useRouteSymbols } from '@/components/route-access-mark';
import { RouteBadge } from '@/components/route-badge';
import { isRouteOperatingNow } from '@/lib/operating-hours';
import { useMeasuredServiceToday } from '@/realtime/measured-service';
import {
  groupDetail,
  lineLiveryName,
  routeDirectionsLabel,
  routeLiveryName,
  routeOneWayDestination,
  routeOperatorNote,
  routePillCode,
  routeShortName,
  type RouteGroup,
} from '@/lib/route-labels';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transport';
import { ROW_BUTTON, ROW_COLUMNS, ROW_ITEM, TEXT_BUTTON, type Catalog, type ListGroup } from './shared';

const recorridos = (n: number) => `${n} ${n === 1 ? 'recorrido' : 'recorridos'}`;

/** "Centinela ↔ / Los Bloques" y no "Centinela ↔ Los / Bloques": la flecha va pegada al primer destino. */
const shortName = (route: Route) => routeShortName(route).replace(' ↔ ', ' ↔ ');

const EMPTY_KEYS: ReadonlySet<string> = new Set();

const expandKey = (query: string, key: string) => (query ? `${query}\u0000${key}` : key);

/**
 * Líneas de micros abiertas a mano. Al buscar, la línea que calza por número
 * o empresa ya viene abierta, y lo que se abre o cierra vale solo para esa
 * búsqueda: la clave lleva lo buscado ("via lactea\u000010").
 */
export function useExpandedLines(query: string) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(EMPTY_KEYS);
  const isOpen = (group: ListGroup) => (group.match === 'open') !== expanded.has(expandKey(query, group.key));
  const toggleGroup = useCallback(
    (key: string) =>
      setExpanded((cur) => {
        const next = new Set(cur);
        const k = expandKey(query, key);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        return next;
      }),
    [query],
  );
  return { isOpen, toggleGroup };
}

/** Las tres secciones del catálogo, cada una con su fila de recorrido o, en micros, de línea. */
export function CatalogSections({
  sections,
  routeItem,
  lineItems,
}: {
  sections: Catalog;
  routeItem: (route: Route, detail?: string) => ReactNode;
  lineItems: (group: ListGroup) => ReactNode;
}) {
  return (
    <>
      {sections.biotren.length > 0 && (
        <section aria-label="Biotrén">
          <SectionLabel icon={<Pictogram kind="biotren" />} aside={sections.biotren.length}>
            Biotrén
          </SectionLabel>
          <ul className={cn(ROW_COLUMNS, 'divide-y')}>{sections.biotren.map((route) => routeItem(route))}</ul>
        </section>
      )}

      {sections.interurban.length > 0 && (
        <section aria-label="Interurbanos">
          <SectionLabel icon={<Pictogram kind="interurbano" />} aside={sections.interurban.reduce((n, g) => n + g.routes.length, 0)}>
            Interurbanos
          </SectionLabel>
          {/* El corredor ya va en la insignia («401 · Tomé»): una fila por recorrido y, debajo, su operador si
              dice algo más que la insignia («Transportes Tomé» bajo la 411 «Tomé – Dichato», no bajo «401 Tomé»). */}
          <ul className={cn(ROW_COLUMNS, 'divide-y')}>
            {sections.interurban.flatMap((group) => group.routes.map((route) => routeItem(route, routeOperatorNote(route) ?? undefined)))}
          </ul>
        </section>
      )}

      {sections.micro.length > 0 && (
        <section aria-label="Micros urbanas">
          <SectionLabel icon={<Pictogram kind="micro" />} aside={sections.micro.reduce((n, g) => n + g.routes.length, 0)}>
            Micros urbanas
          </SectionLabel>
          <ul className={cn(ROW_COLUMNS, 'divide-y')}>{sections.micro.map(lineItems)}</ul>
        </section>
      )}
    </>
  );
}

/** Lista vacía: dice qué la vació (búsqueda, tipo, horario) y cómo deshacerlo. */
export function EmptyCatalog({
  query,
  kind,
  onlyOperatingNow,
  matchingCount,
  onClearFilter,
  onClearSearch,
  onClearKind,
}: {
  query: string;
  kind: string | null;
  onlyOperatingNow: boolean;
  /** Coincidencias sin el filtro de horario. */
  matchingCount: number;
  onClearFilter: () => void;
  onClearSearch: () => void;
  onClearKind: () => void;
}) {
  const byFilter = onlyOperatingNow && matchingCount > 0;
  let text: ReactNode;
  if (byFilter) {
    text = query ? (
      <>Ningún recorrido que coincida con «{query}» opera ahora.</>
    ) : (
      <>Ningún recorrido{kind ? ` de ${kind}` : ''} opera ahora.</>
    );
  } else if (query) {
    text = (
      <>
        Ningún recorrido{kind ? ` de ${kind}` : ''} coincide con «{query}».
      </>
    );
  } else {
    text = <>No hay recorridos de {kind ?? 'este tipo'}.</>;
  }
  const action = cn(TEXT_BUTTON, 'text-foreground underline');
  return (
    <div className="space-y-2 rounded-md border border-dashed px-3 py-4 text-center text-cuerpo text-muted-foreground">
      <p>{text}</p>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        {onlyOperatingNow && (
          <button type="button" onClick={onClearFilter} className={action}>
            Quitar filtro
          </button>
        )}
        {query && (
          <button type="button" onClick={onClearSearch} className={action}>
            Borrar búsqueda
          </button>
        )}
        {kind && !byFilter && (
          <button type="button" onClick={onClearKind} className={action}>
            Ver todos los tipos
          </button>
        )}
      </div>
    </div>
  );
}

interface RouteItemProps {
  route: Route;
  visible: boolean;
  selected: boolean;
  /** Segunda línea: el operador de un interurbano (la insignia dice el corredor). */
  detail?: string;
  /** Bajo el encabezado de su línea, que ya la nombra: la insignia solo con el código. */
  inLine?: boolean;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
}

/**
 * Fila de un recorrido: la fila de línea del sistema, con la insignia con el
 * nombre de la línea («10A/N · Vía Láctea») y el nombre corto con sus
 * destinos en el mismo orden («Centinela ↔ Los Bloques») y, aparte, la
 * casilla que la deja o la saca del mapa. Lo normal es que opere: solo la
 * que está fuera de horario lleva su punto. Tocar la fila abre su ficha.
 */
export const RouteItem = memo(function RouteItem({ route, visible, selected, detail, inLine, onSelect, onToggleVisible }: RouteItemProps) {
  useMeasuredServiceToday();
  const operating = isRouteOperatingNow(route);
  const symbols = useRouteSymbols(route);
  return (
    <li className={ROW_ITEM} data-operating={operating}>
      <button
        type="button"
        onClick={() => onSelect(route.id)}
        aria-current={selected ? 'true' : undefined}
        // "10A hacia Centinela, 10N hacia Los Bloques": lo que dice cada letrero.
        title={routeDirectionsLabel(route) ?? undefined}
        className={cn(ROW_BUTTON, selected && 'bg-accent hover:bg-accent')}
      >
        <LineRowContent
          code={routePillCode(route)}
          color={route.color}
          // Un solo sentido: «a Concepción», como junto a cualquier insignia; dos: sus puntas.
          destination={routeOneWayDestination(route) ?? undefined}
          name={routeOneWayDestination(route) ? undefined : shortName(route)}
          livery={inLine ? [] : routeLiveryName(route)}
          routeMarks={routeSymbolsNode(symbols)}
          // Sobre el fondo de la fila elegida el gris secundario no llega a 4,5:1.
          detail={detail && <span className={cn('min-w-0 text-balance', selected && 'text-foreground/70')}>{detail}</span>}
          trailing={operating ? undefined : <StatusDot on={false} label="Fuera de horario ahora" />}
        />
      </button>
      <Checkbox
        checked={visible}
        onCheckedChange={() => onToggleVisible(route.id)}
        aria-label={`Ver ${route.code} en el mapa`}
        title={visible ? 'Quitar del mapa' : 'Mostrar en el mapa'}
      />
    </li>
  );
});

interface LineGroupItemProps {
  group: RouteGroup;
  expanded: boolean;
  visibleCount: number;
  onToggleExpanded: (key: string) => void;
  onSetVisible: (ids: readonly string[], visible: boolean) => void;
  children: ReactNode;
}

/**
 * Encabezado de una línea de micros: la insignia de la línea entera, en gris
 * (sus recorridos tienen colores distintos), con su número y su nombre como
 * la nombra la gente («14 · Chiguayante Sur»); al lado, de qué comuna a qué
 * comuna llega y cuántos recorridos tiene. Se abre para ver sus recorridos.
 * La casilla pone o saca la línea entera; a medias si solo hay algunos
 * recorridos en el mapa.
 */
export function LineGroupItem({ group, expanded, visibleCount, onToggleExpanded, onSetVisible, children }: LineGroupItemProps) {
  const total = group.routes.length;
  const state: CheckboxState = visibleCount === 0 ? false : visibleCount === total ? true : 'mixed';
  const detail = groupDetail(group);
  const symbols = useLineSymbols(group.routes);
  return (
    <li className={ROW_ITEM}>
      <div className={ROW_ITEM}>
        <button
          type="button"
          onClick={() => onToggleExpanded(group.key)}
          aria-expanded={expanded}
          // Al pasar el puntero, lo que no cabe: todas las comunas.
          title={group.communes.join(', ') || undefined}
          className={ROW_BUTTON}
        >
          {/* El nombre es lo que se ve («Línea 14 Chiguayante Sur, Chiguayante ↔ Concepción, 3 recorridos»), así
              quien maneja por voz lo nombra como lo lee (WCAG 2.5.3). «Línea» y lo dibujado, solo para el lector. */}
          <span className="sr-only">Línea </span>
          <RouteBadge code={group.number ?? group.key} color="" livery={lineLiveryName(group)} neutral />
          {/* Al lado de la insignia, como en las filas de sus recorridos (RouteMarks). */}
          <span className="flex min-w-0 items-center gap-1.5">
            {symbols && (
              <RouteMarks>
                <RouteSymbols labels={symbols} />
              </RouteMarks>
            )}
            <span className="min-w-0">
              <span className="line-clamp-3 break-words text-balance text-cuerpo font-medium leading-5">
                <span className="sr-only">, </span>
                {detail}
              </span>
              <span className="block text-detalle leading-4 tabular-nums text-muted-foreground">
                <span className="sr-only">, </span>
                {recorridos(total)}
                {visibleCount > 0 && <span className="sr-only">, {visibleCount} en el mapa</span>}
              </span>
            </span>
          </span>
          {/* En la columna del estado de los recorridos: la insignia y el texto quedan alineados con los de ellos. */}
          <ChevronRight
            aria-hidden
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
              expanded && 'rotate-90',
            )}
          />
        </button>
        <Checkbox
          checked={state}
          onCheckedChange={(checked) =>
            onSetVisible(
              group.routes.map((r) => r.id),
              checked,
            )
          }
          aria-label={`Ver toda la línea ${group.number} ${group.name} en el mapa`}
          title={state === true ? 'Quitar del mapa' : 'Mostrar en el mapa'}
        />
      </div>
      {expanded && <ul className={cn(ROW_COLUMNS, 'col-span-full mb-1.5 ml-2 border-l pl-2')}>{children}</ul>}
    </li>
  );
}
