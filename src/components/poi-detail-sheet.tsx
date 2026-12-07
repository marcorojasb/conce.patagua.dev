import { useMemo } from 'react';
import {
  Crosshair,
  ExternalLink,
  GraduationCap,
  HeartPulse,
  ShoppingBag,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { List, ListRow, ListRowText } from '@/components/ui/list';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { PLACE_ACTIONS_ROW, PlanHereButtons } from '@/components/plan-here-buttons';
import { RouteBadge } from '@/components/route-badge';
import { ROUTES, ROUTE_TYPES, useRoutesVersion } from '@/data/routes';
import { distanceMeters } from '@/lib/geo';
import { routePillCode, routeShortName } from '@/lib/route-labels';
import type { Poi, PoiCategory, Route } from '@/types/transport';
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

const NEARBY_RADIUS_M = 400;

function nearbyRoutes(poi: Poi): Array<{ route: Route; minDistance: number }> {
  const matches: Array<{ route: Route; minDistance: number }> = [];
  for (const r of ROUTES) {
    let best = Infinity;
    for (const p of r.path) {
      const d = distanceMeters([poi.lat, poi.lng], [p[0], p[1]]);
      if (d < best) best = d;
      if (best <= 10) break;
    }
    if (best <= NEARBY_RADIUS_M) {
      matches.push({ route: r, minDistance: best });
    }
  }
  matches.sort((a, b) => a.minDistance - b.minDistance);
  return matches;
}

export function PoiDetailSheet({ chrome, poi, onFocus, onSelectRoute, onPlanFrom, onPlanTo }: PoiDetailSheetProps) {
  // `ROUTES` se muta in-place al llegar el chunk de micros: sin la versión en
  // las deps, la lista de recorridos cercanos se queda con lo del primer paint.
  const routesVersion = useRoutesVersion();
  const nearby = useMemo(() => {
    void routesVersion;
    return nearbyRoutes(poi);
  }, [poi, routesVersion]);
  const CategoryIcon = POI_CATEGORY_ICON[poi.category];
  const osmUrl = `https://www.openstreetmap.org/${poi.osmType}/${poi.osmId}`;

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={poi.name}
      eyebrow={
        <>
          <CategoryIcon className="size-3.5" />
          <span>Centro de atracción · {POI_CATEGORY_LABEL[poi.category]}</span>
        </>
      }
      description={
        <span className="font-mono text-xs">
          {poi.lat.toFixed(5)}, {poi.lng.toFixed(5)}
        </span>
      }
      actions={
        <div className={PLACE_ACTIONS_ROW}>
          <PlanHereButtons point={poi} place="este lugar" onPlanFrom={onPlanFrom} onPlanTo={onPlanTo} />
          <Button size="sm" variant="outline" onClick={onFocus}>
            <Crosshair className="size-3.5" />
            Centrar en el mapa
          </Button>
          <Button asChild size="sm" variant="outline">
            <a href={osmUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" aria-hidden />
              Ver en OSM
              <span className="sr-only"> (abre en otra pestaña)</span>
            </a>
          </Button>
        </div>
      }
    >
      <div>
        <SectionLabel aside={`${nearby.length} encontrados`}>
          Recorridos a ≤{NEARBY_RADIUS_M} m
        </SectionLabel>
        {nearby.length === 0 ? (
          <Notice>
            Ningún recorrido del visor pasa a menos de {NEARBY_RADIUS_M} m. Se buscó en
            todas las líneas, no solo en las que tienes en el mapa.
          </Notice>
        ) : (
          <>
            <List className="-mt-1">
              {nearby.slice(0, 20).map(({ route, minDistance }) => {
                const Icon = ROUTE_TYPES[route.type].Icon;
                return (
                  <ListRow key={route.id} onClick={() => onSelectRoute(route.id)}>
                    <RouteBadge code={routePillCode(route)} color={route.color} />
                    <ListRowText title={routeShortName(route)}>
                      <Icon className="size-[11px] shrink-0" />
                      {ROUTE_TYPES[route.type].short}
                      <span aria-hidden>·</span>
                      <span>{Math.round(minDistance)} m</span>
                    </ListRowText>
                  </ListRow>
                );
              })}
            </List>
            {nearby.length > 20 && (
              <p className="pt-1 text-center text-[11px] text-muted-foreground">
                + {nearby.length - 20} recorridos más
              </p>
            )}
          </>
        )}
      </div>

      <Notice>
        Cálculo de proximidad por vértice del trazado. No considera distancia caminable
        ni accesibilidad peatonal, solo proximidad euclidiana al polyline.
      </Notice>
    </FloatingInfoPanel>
  );
}
