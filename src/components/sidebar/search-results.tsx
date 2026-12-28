// Paraderos que calzan con lo buscado en la barra, después de los
// recorridos: hasta 5 como filas de paradero y «+N paraderos», que abre el
// buscador del visor con lo escrito.

import { useMemo } from 'react';
import { List } from '@/components/ui/list';
import { SectionLabel } from '@/components/ui/section-label';
import { Pictogram } from '@/components/brand/pictogram';
import { StopRow } from '@/components/stop-row';
import { STOPS, useRoutesVersion } from '@/data/routes';
import { findStops } from '@/lib/stop-search';
import { linesAtStop, stopCode } from '@/lib/stop-lines';
import { cn } from '@/lib/utils';
import { stopKind, TEXT_BUTTON } from './shared';

export const SIDEBAR_STOPS = 5;

export function StopResults({
  query,
  onSelectStop,
  onSearchAll,
}: {
  query: string;
  onSelectStop: (id: string) => void;
  /** Abre el buscador del visor con lo escrito. */
  onSearchAll: (query: string) => void;
}) {
  // `STOPS` crece al llegar el chunk de micros (misma identidad): la versión rehace la búsqueda.
  const routesVersion = useRoutesVersion();
  const matches = useMemo(() => {
    void routesVersion;
    return findStops(STOPS, query).items;
  }, [query, routesVersion]);
  if (matches.length === 0) return null;
  const shown = matches.slice(0, SIDEBAR_STOPS);
  const more = matches.length - shown.length;
  return (
    <section aria-label="Paraderos" data-sidebar-stops={matches.length}>
      <SectionLabel icon={<Pictogram kind="paradero" />} aside={matches.length}>
        Paraderos
      </SectionLabel>
      <List>
        {shown.map((stop) => (
          <StopRow
            key={stop.id}
            name={stop.name}
            code={stopCode(stop.id)}
            kind={stopKind(stop)}
            lines={linesAtStop(stop.id)}
            maxBadges={5}
            onClick={() => onSelectStop(stop.id)}
          />
        ))}
      </List>
      {more > 0 && (
        <button type="button" onClick={() => onSearchAll(query)} className={cn(TEXT_BUTTON, 'tabular-nums')} data-sidebar-more-stops>
          +{more} {more === 1 ? 'paradero' : 'paraderos'}
        </button>
      )}
    </section>
  );
}
