// Ficha del aeropuerto Carriel Sur (la ficha de lugar, `?poi=`, del
// aeropuerto): su paradero de micros (las micros no entran al terminal) y las
// líneas que pasan de verdad por él, de la lista comprobada de
// src/data/airport.ts, no las que el GTFS hace parar ahí. Cada línea con su
// color y destino del visor; la que el GTFS no tiene (30Z), en gris y con su
// sentido.

import { useMemo } from 'react';
import { Pictogram } from '@/components/brand/pictogram';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { LineRow } from '@/components/line-row';
import { PlanHereButtons } from '@/components/plan-here-buttons';
import { RouteAccessSymbol, useRouteAccessLabelOf } from '@/components/route-access-mark';
import { CenterOnMapButton, OsmLinkTool, SheetActions } from '@/components/sheet-actions';
import { StopRow } from '@/components/stop-row';
import { List } from '@/components/ui/list';
import { SectionLabel } from '@/components/ui/section-label';
import { AIRPORT } from '@/data/airport';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { distanceMeters } from '@/lib/geo';
import { routeLiveryName } from '@/lib/route-labels';
import { stopCode } from '@/lib/stop-lines';
import { DIRECTION_LABEL, indexLiveServices, liveServiceLabel } from '@/realtime/live-arrivals';
import type { PoiDetailSheetProps } from '@/types/ui-contracts';

/** Gris de una línea que el visor no tiene, como en las llegadas en vivo. */
const NEUTRAL_COLOR = '#71717a';

const [year, month, day] = AIRPORT.checked.split('-').map(Number);
const CHECKED = `${day} ${MONTH_ABBREVIATIONS[month - 1]} ${year}`;
const OSM_URL = `https://www.openstreetmap.org/${AIRPORT.osmType}/${AIRPORT.osmId}`;

export function AirportSheet({
  chrome,
  onFocus,
  onSelectStop,
  onSelectRoute,
  onPlanFrom,
  onPlanTo,
}: Omit<PoiDetailSheetProps, 'placeId'>) {
  const routesVersion = useRoutesVersion();
  const accessOf = useRouteAccessLabelOf();
  const lines = useMemo(() => {
    void routesVersion;
    const services = indexLiveServices(ROUTES);
    return AIRPORT.lines.map(({ service, direction }) => {
      const match = services.get(service);
      return {
        service,
        code: liveServiceLabel(service, match),
        color: match?.route.color ?? NEUTRAL_COLOR,
        destination: match?.direction.destination,
        name: match?.direction.destination ? undefined : `Sentido ${DIRECTION_LABEL[direction]}`,
        routeId: match?.route.id,
        route: match?.route,
        livery: match ? routeLiveryName(match.route) : undefined,
      };
    });
  }, [routesVersion]);
  const stop = GTFS_STOPS.find((s) => s.id === AIRPORT.stopId);
  if (!stop) return null;
  const meters = distanceMeters([AIRPORT.lat, AIRPORT.lng], [stop.lat, stop.lng]);

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={AIRPORT.name}
      eyebrow={
        <>
          <Pictogram kind="aeropuerto" className="size-3.5" />
          <span>Aeropuerto</span>
        </>
      }
      // Un renglón: dónde se toman. Que no entran al terminal lo dice la sección del paradero.
      description="Micros en la rotonda de Av. Jorge Alessandri"
      headerTools={<OsmLinkTool href={OSM_URL} />}
      actions={
        <SheetActions>
          <PlanHereButtons point={AIRPORT} place="este lugar" onPlanFrom={onPlanFrom} onPlanTo={onPlanTo} />
          <CenterOnMapButton onClick={onFocus} />
        </SheetActions>
      }
    >
      <section aria-label="Paradero de micros del aeropuerto" data-airport-stop>
        <SectionLabel icon={<Pictogram kind="paradero" />}>Paradero de micros</SectionLabel>
        <p className="-mt-1 mb-1 text-detalle leading-snug text-muted-foreground">
          Las micros no entran al terminal: se toman en la rotonda de Av. Jorge Alessandri.
        </p>
        <List className="-mt-1">
          <StopRow
            name={stop.name ?? 'Rotonda Aeropuerto Carriel Sur'}
            code={stopCode(stop.id)}
            meters={meters}
            onClick={() => onSelectStop(stop.id)}
          />
        </List>
      </section>

      <section aria-label="Micros que pasan por el paradero" data-airport-lines>
        <SectionLabel icon={<Pictogram kind="micro" />} aside={`GPS, ${CHECKED}`}>
          Micros que pasan
        </SectionLabel>
        <List lines className="-mt-1">
          {lines.map(({ service, code, color, destination, name, routeId, route, livery }) => {
            const accessLabel = accessOf(route);
            return (
              <LineRow
                key={service}
                code={code}
                color={color}
                destination={destination}
                name={name}
                livery={livery}
                routeMarks={accessLabel && <RouteAccessSymbol label={accessLabel} />}
                  onClick={routeId ? () => onSelectRoute(routeId) : undefined}
              />
            );
          })}
        </List>
      </section>
    </FloatingInfoPanel>
  );
}
