// Ficha de lugar: un centro de atracción (hospital, universidad, mall) o un
// establecimiento de las capas Salud y Educación (el aeropuerto tiene la suya,
// airport-sheet.tsx). Debajo, los paraderos y recorridos cerca
// (nearby-service.tsx, igual que en la ficha de una terminal).

import { useEffect, useRef } from 'react';
import {
  Crosshair,
  ExternalLink,
  GraduationCap,
  HeartPulse,
  ShoppingBag,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { AirportSheet } from '@/components/airport-sheet';
import { NearbyService } from '@/components/nearby-service';
import { PLACE_ACTIONS_ROW, PlanHereButtons } from '@/components/plan-here-buttons';
import { SCHOOL_KIND_LABEL, officialSchoolDetail, osmSchoolDetail } from '@/components/schools-layer';
import { usePlace } from '@/hooks/use-place';
import { placeOsmUrl, type Place } from '@/lib/places';
import type { PoiCategory } from '@/types/transport';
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
      <NearbyService point={place} onSelectStop={onSelectStop} onSelectRoute={onSelectRoute} />
    </FloatingInfoPanel>
  );
}
