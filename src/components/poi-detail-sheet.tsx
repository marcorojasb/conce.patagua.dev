// Ficha de lugar: un centro de atracción (hospital, universidad, mall) o un
// establecimiento de las capas Salud y Educación (el aeropuerto tiene la suya,
// airport-sheet.tsx). Primero los paraderos
// cercanos, a cuántos minutos a pie y qué líneas paran en cada uno; después
// los recorridos que paran en los paraderos cercanos (no los que solo pasan
// cerca sin detenerse). Las distancias son en línea recta, como en Cerca de ti
// (lo dicen las Condiciones de uso, no un pie en la ficha).

import { useEffect, useMemo, useRef } from 'react';
import {
  Crosshair,
  ExternalLink,
  GraduationCap,
  HeartPulse,
  ShoppingBag,
} from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { Button } from '@/components/ui/button';
import { List } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { AirportSheet } from '@/components/airport-sheet';
import { LineRow } from '@/components/line-row';
import { PLACE_ACTIONS_ROW, PlanHereButtons } from '@/components/plan-here-buttons';
import { SCHOOL_KIND_LABEL, officialSchoolDetail, osmSchoolDetail } from '@/components/schools-layer';
import { StopRow } from '@/components/stop-row';
import { ROUTES_BY_ID, STOPS, useRoutesVersion } from '@/data/routes';
import { usePlace } from '@/hooks/use-place';
import { plural } from '@/lib/micros-meta';
import { walkLabel } from '@/lib/nearby';
import { nearestPoints } from '@/lib/nearest-stop';
import { placeOsmUrl, type Place } from '@/lib/places';
import { ROUTE_MODE_LABEL, routeLiveryName, routeMode, routePillCode, routeShortName } from '@/lib/route-labels';
import { stopCode } from '@/lib/stop-lines';
import { stopLineRefs } from '@/lib/stop-search';
import type { PoiCategory, Route } from '@/types/transport';
import type { PoiDetailSheetProps } from '@/types/ui-contracts';

export const POI_CATEGORY_LABEL: Record<PoiCategory, string> = {
  hospital: 'Hospital',
  university: 'Universidad',
  college: 'Centro de formación',
  mall: 'Mall / centro comercial',
};

export const POI_CATEGORY_ICON: Record<PoiCategory, typeof HeartPulse> = {
  hospital: HeartPulse,
  university: GraduationCap,
  college: GraduationCap,
  mall: ShoppingBag,
};

/** Paraderos con alguna línea a lo más a ~10 min a pie; se muestran los más cercanos. */
const RADIUS_M = 700;
const STOPS_SHOWN = 4;
const ROUTES_SHOWN = 20;

/** Los paraderos cercanos (todos, del más cercano al más lejano) y las líneas que paran en ellos. */
function nearbyService(place: Place) {
  const withLines = STOPS.filter((s) => s.routes.length > 0);
  const stops = nearestPoints(place, withLines, RADIUS_M, Number.POSITIVE_INFINITY).map(({ item, meters }) => {
    const routes = item.routes.flatMap((id) => {
      const route = ROUTES_BY_ID.get(id);
      return route ? [route] : [];
    });
    return { stop: item, meters, routes };
  });
  // Cada recorrido, con el paradero más cercano donde para.
  const routes = new Map<string, { route: Route; meters: number }>();
  for (const { meters, routes: serving } of stops) {
    for (const route of serving) if (!routes.has(route.id)) routes.set(route.id, { route, meters });
  }
  return {
    stops: stops.slice(0, STOPS_SHOWN).map(({ stop, meters, routes: serving }) => ({
      stop,
      meters,
      lines: stopLineRefs(stop.id, serving),
    })),
    routes: [...routes.values()],
  };
}

/** Lo que es el lugar (sobre el título) y su segunda línea. */
type NearbyPlace = Exclude<Place, { source: 'airport' }>;

function describe(place: NearbyPlace): { Icon: typeof HeartPulse; eyebrow: string; detail: string | null } {
  switch (place.source) {
    case 'poi':
      return {
        Icon: POI_CATEGORY_ICON[place.poi.category],
        eyebrow: `Centro de atracción · ${POI_CATEGORY_LABEL[place.poi.category]}`,
        detail: null,
      };
    case 'health': {
      const h = place.health;
      const owner = `${h.public ? 'Público' : 'Privado'}${h.emergency ? ', con urgencia' : ''}`;
      return {
        Icon: HeartPulse,
        eyebrow: `Salud · ${h.type}`,
        detail: [owner, [h.address, h.commune].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
      };
    }
    case 'school':
      return { Icon: GraduationCap, eyebrow: `Educación · ${SCHOOL_KIND_LABEL.school}`, detail: officialSchoolDetail(place.school) };
    case 'education':
      return {
        Icon: GraduationCap,
        eyebrow: `Educación · ${SCHOOL_KIND_LABEL[place.education.kind]}`,
        detail: osmSchoolDetail(place.education),
      };
  }
}

export function PoiDetailSheet({ placeId, ...props }: PoiDetailSheetProps) {
  const { place, missing, failed, loaded } = usePlace(placeId);
  const onFocus = useRef(props.onFocus);
  onFocus.current = props.onFocus;
  // Llegó por enlace sin su capa: el mapa no sabía dónde mirar hasta cargarlo.
  useEffect(() => {
    if (loaded && place) onFocus.current();
  }, [loaded, place]);

  if (!place) {
    return (
      <FloatingInfoPanel
        chrome={props.chrome}
        title={missing ? 'Lugar no encontrado' : failed ? 'No se pudo cargar el lugar' : 'Cargando lugar…'}
      >
        {missing && <Notice>Este lugar ya no está en los datos del visor.</Notice>}
        {failed && <Notice>Revisa la conexión y vuelve a abrirlo.</Notice>}
      </FloatingInfoPanel>
    );
  }
  return place.source === 'airport' ? <AirportSheet {...props} /> : <PlaceSheet place={place} {...props} />;
}

function PlaceSheet({
  chrome,
  place,
  onFocus,
  onSelectStop,
  onSelectRoute,
  onPlanFrom,
  onPlanTo,
}: Omit<PoiDetailSheetProps, 'placeId'> & { place: NearbyPlace }) {
  // `ROUTES` y `STOPS` se mutan in-place al llegar el chunk de micros: sin la
  // versión en las deps, las listas se quedan con lo del primer paint.
  const routesVersion = useRoutesVersion();
  const { stops, routes } = useMemo(() => {
    void routesVersion;
    return nearbyService(place);
  }, [place, routesVersion]);
  const { Icon, eyebrow, detail } = describe(place);
  const osmUrl = placeOsmUrl(place);

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={place.name}
      eyebrow={
        <>
          <Icon className="size-3.5" />
          <span>{eyebrow}</span>
        </>
      }
      description={detail ?? undefined}
      actions={
        <div className={PLACE_ACTIONS_ROW}>
          <PlanHereButtons point={place} place="este lugar" onPlanFrom={onPlanFrom} onPlanTo={onPlanTo} />
          <Button size="sm" variant="outline" onClick={onFocus}>
            <Crosshair className="size-3.5" />
            Centrar en el mapa
          </Button>
          {osmUrl && (
            <Button asChild size="sm" variant="outline">
              <a href={osmUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5" aria-hidden />
                Ver en OSM
                <span className="sr-only"> (abre en otra pestaña)</span>
              </a>
            </Button>
          )}
        </div>
      }
    >
      <section aria-label="Paraderos cerca" data-place-stops>
        <SectionLabel icon={<Pictogram kind="paradero" />}>Paraderos cerca</SectionLabel>
        {stops.length === 0 ? (
          <Notice>No hay paraderos con micros a {RADIUS_M} m o menos.</Notice>
        ) : (
          <List className="-mt-1">
            {stops.map(({ stop, meters, lines }) => (
              <StopRow
                key={stop.id}
                name={stop.name}
                code={stopCode(stop.id)}
                meters={meters}
                lines={lines}
                density="compact"
                onClick={() => onSelectStop(stop.id)}
              />
            ))}
          </List>
        )}
      </section>

      {routes.length > 0 && (
        <section aria-label="Recorridos que paran cerca" data-place-routes>
          <SectionLabel icon={<Pictogram kind="micro" />} aside={plural(routes.length, 'recorrido', 'recorridos')}>
            Recorridos que paran cerca
          </SectionLabel>
          <>
            <List lines className="-mt-1">
              {routes.slice(0, ROUTES_SHOWN).map(({ route, meters }) => (
                <LineRow
                  key={route.id}
                  code={routePillCode(route)}
                  color={route.color}
                  name={routeShortName(route)}
                  livery={routeLiveryName(route)}
                  detail={
                    <span className="flex items-center gap-1">
                      <Pictogram kind={routeMode(route)} className="size-3 shrink-0" />
                      {ROUTE_MODE_LABEL[routeMode(route)]} · para a {walkLabel(meters)}
                    </span>
                  }
                  onClick={() => onSelectRoute(route.id)}
                />
              ))}
            </List>
            {routes.length > ROUTES_SHOWN && (
              <p className="pt-1 text-center text-[11px] text-muted-foreground">
                + {routes.length - ROUTES_SHOWN} recorridos más
              </p>
            )}
          </>
        </section>
      )}
    </FloatingInfoPanel>
  );
}
