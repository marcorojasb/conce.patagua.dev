// Escribir A o B en el planificador: paraderos (por nombre o código) y
// estaciones, lugares (centros de atracción, terminales, el aeropuerto,
// Salud y Educación) y esquinas de OpenStreetMap («O'Higgins con
// Caupolicán»). Sin escribir nada: mi ubicación, elegir en el mapa y los
// paraderos favoritos. Todo se busca en el teléfono: lo escrito no sale a
// ningún servicio. Va en su propio chunk (cmdk, el diálogo y el índice de
// esquinas bajan recién al abrirlo).

import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { GraduationCap, HeartPulse, Locate, MapPin, Milestone, X } from 'lucide-react';
import { Pictogram, TerminalPictogram } from '@/components/brand/pictogram';
import { useFavorites } from '@/components/favorite-button';
import { POI_CATEGORY_ICON, POI_CATEGORY_LABEL } from '@/components/poi-detail-sheet';
import { SCHOOL_KIND_LABEL } from '@/components/schools-layer';
import { StopRowContent } from '@/components/stop-row';
import { Button } from '@/components/ui/button';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { ROUTES_BY_ID, STOPS, useRoutesVersion } from '@/data/routes';
import { TERMINALS } from '@/data/terminals.generated';
import { allPlaces, loadEducationPlaces, loadHealthPlaces, type Place } from '@/lib/places';
import { searchCorners, useCornerIndex, type CornerHit } from '@/lib/street-corners';
import { stopCode } from '@/lib/stop-lines';
import { findStop } from '@/lib/stop-index';
import { searchStops, searchStopsByCode, stopLineRefs, type StopLineRef } from '@/lib/stop-search';
import type { StopWithRoutes } from '@/types/transport';
import type { LatLng } from '@/types/ui-contracts';

const MAX_STOPS = 5;
const MAX_PLACES = 5;
const MAX_CORNERS = 5;

/** Mismo diálogo que el buscador de la cabecera: a pantalla completa en el teléfono. */
const DIALOG_LAYOUT =
  'flex max-h-[calc(82dvh-0.5rem)] flex-col [&>[cmdk-root]]:min-h-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:border-0 max-sm:[&>[cmdk-root]]:flex-1';

interface PlaceHit {
  id: string;
  name: string;
  /** «Hospital», «Universidad», «Terminal». */
  label: string;
  lat: number;
  lng: number;
  Icon: ComponentType<{ className?: string }>;
}

function AirportIcon({ className }: { className?: string }) {
  return <Pictogram kind="aeropuerto" className={className} />;
}

function placeHit(place: Place): PlaceHit {
  const base = { id: place.id, name: place.name, lat: place.lat, lng: place.lng };
  switch (place.source) {
    case 'airport':
      return { ...base, label: 'Aeropuerto', Icon: AirportIcon };
    case 'poi':
      return { ...base, label: POI_CATEGORY_LABEL[place.poi.category], Icon: POI_CATEGORY_ICON[place.poi.category] };
    case 'health':
      return { ...base, label: [place.health.type, place.health.commune].filter(Boolean).join(' · '), Icon: HeartPulse };
    case 'school':
      return { ...base, label: `${SCHOOL_KIND_LABEL.school} · ${place.school.commune}`, Icon: GraduationCap };
    case 'kindergarten':
      return { ...base, label: `${SCHOOL_KIND_LABEL.kindergarten} · ${place.kindergarten.commune}`, Icon: GraduationCap };
    case 'education':
      return { ...base, label: SCHOOL_KIND_LABEL[place.education.kind], Icon: GraduationCap };
  }
}

const TERMINAL_HITS: PlaceHit[] = TERMINALS.map((t) => ({
  id: t.id,
  name: t.name,
  label: 'Terminal',
  lat: t.lat,
  lng: t.lng,
  Icon: TerminalPictogram,
}));

/** Estación si para el Biotrén, como en la barra. */
function stopKind(stop: StopWithRoutes): 'estacion' | 'paradero' {
  return stop.routes.some((id) => ROUTES_BY_ID.get(id)?.type === 'biotren') ? 'estacion' : 'paradero';
}

function stopLines(stop: StopWithRoutes): StopLineRef[] {
  const routes = stop.routes.flatMap((id) => {
    const route = ROUTES_BY_ID.get(id);
    return route ? [route] : [];
  });
  return stopLineRefs(stop.id, routes);
}

/** El nombre que queda en el punto: el de la estación con «Estación» delante. */
function stopLabel(stop: StopWithRoutes): string {
  return stopKind(stop) === 'estacion' && !/^estaci[oó]n\b/i.test(stop.name) ? `Estación ${stop.name}` : stop.name;
}

export interface PointSearchDialogProps {
  open: boolean;
  target: 'a' | 'b';
  onOpenChange: (open: boolean) => void;
  /** Un resultado: el punto y el nombre que se muestra en la fila de A o B. */
  onChoose: (target: 'a' | 'b', point: LatLng, label: string) => void;
  onUseMyLocation: (target: 'a' | 'b') => void;
  onPickOnMap: (target: 'a' | 'b') => void;
}

export default function PointSearchDialog({ open, target, onOpenChange, onChoose, onUseMyLocation, onPickOnMap }: PointSearchDialogProps) {
  const [query, setQuery] = useState('');
  const typed = query.trim();
  // Cada vez que se abre, vacío: es otra búsqueda (quizás del otro punto).
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);
  const noun = target === 'a' ? 'origen' : 'destino';

  // Salud, Educación y las esquinas bajan con lo primero que se escribe.
  const wanted = open && typed.length > 0;
  const corners = useCornerIndex(wanted);
  const [placesVersion, setPlacesVersion] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    void Promise.allSettled([loadHealthPlaces(), loadEducationPlaces()]).then(() => {
      if (!cancelled) setPlacesVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  const routesVersion = useRoutesVersion();
  const stopHits = useMemo(() => {
    void routesVersion;
    if (!typed) return { shown: [] as StopWithRoutes[], more: 0 };
    // El código de la ficha («38520», «P38520») antes que los nombres.
    const byCode = searchStopsByCode(STOPS, typed);
    const all = byCode.concat(searchStops(STOPS, typed).filter((stop) => !byCode.includes(stop)));
    return { shown: all.slice(0, MAX_STOPS), more: Math.max(0, all.length - MAX_STOPS) };
  }, [typed, routesVersion]);
  const placeHits = useMemo(() => {
    void placesVersion;
    if (!typed) return [];
    const places = [...allPlaces().map(placeHit), ...TERMINAL_HITS];
    return searchStops(places, typed).slice(0, MAX_PLACES);
  }, [typed, placesVersion]);
  const cornerHits = useMemo<CornerHit[]>(() => (typed && corners ? searchCorners(corners, typed, MAX_CORNERS) : []), [typed, corners]);

  const favorites = useFavorites();
  const favoriteStops = useMemo(() => {
    void routesVersion;
    return favorites.stops.map((id) => findStop(id)).filter((stop): stop is StopWithRoutes => !!stop);
  }, [favorites, routesVersion]);

  const choose = (point: LatLng, label: string) => {
    onOpenChange(false);
    onChoose(target, { lat: Math.round(point.lat * 1e5) / 1e5, lng: Math.round(point.lng * 1e5) / 1e5 }, label);
  };
  const nothing = typed && stopHits.shown.length === 0 && placeHits.length === 0 && cornerHits.length === 0;

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      shouldFilter={false}
      title={`Buscar ${noun}`}
      description={`Paradero, lugar o esquina como ${noun} del viaje`}
      contentClassName={DIALOG_LAYOUT}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Paradero, lugar o esquina"
        aria-label={`Buscar ${noun}`}
        className="max-sm:pr-10"
        data-point-search-input
      />
      {/* A pantalla completa no queda fondo que tocar para salir. */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => onOpenChange(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.stopPropagation();
        }}
        aria-label={`Cerrar la búsqueda del ${noun}`}
        className="absolute right-0 top-0 text-muted-foreground hover:text-foreground sm:hidden"
      >
        <X className="size-5" />
      </Button>
      <CommandList className="min-h-0 max-sm:max-h-none max-sm:flex-1" data-point-search-results>
        {nothing && (
          <CommandEmpty>
            {corners ? `Sin resultados para «${typed}».` : 'Buscando…'}
            <span className="mt-1 block text-detalle">
              Busca un paradero, un lugar o dos calles: «Colo Colo con Barros Arana».
            </span>
          </CommandEmpty>
        )}
        {!typed && (
          <CommandGroup heading={target === 'a' ? 'Desde' : 'Hasta'}>
            <CommandItem
              value="mi-ubicacion"
              onSelect={() => {
                onOpenChange(false);
                onUseMyLocation(target);
              }}
            >
              <Locate className="size-[15px] shrink-0 text-muted-foreground" />
              <span className="font-medium">Mi ubicación</span>
            </CommandItem>
            <CommandItem
              value="elegir-en-el-mapa"
              onSelect={() => {
                onOpenChange(false);
                onPickOnMap(target);
              }}
            >
              <MapPin className="size-[15px] shrink-0 text-muted-foreground" />
              <span className="font-medium">Elegir en el mapa</span>
            </CommandItem>
          </CommandGroup>
        )}
        {!typed && favoriteStops.length > 0 && (
          <CommandGroup heading="Paraderos favoritos" data-point-search-favorites>
            {favoriteStops.map((stop) => (
              <CommandItem key={stop.id} value={`fav-${stop.id}`} onSelect={() => choose(stop, stopLabel(stop))} className="items-start">
                <StopRowContent name={stop.name} code={stopCode(stop.id)} kind={stopKind(stop)} lines={stopLines(stop)} />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {placeHits.length > 0 && (
          <CommandGroup heading="Lugares">
            {placeHits.map((place) => (
              <CommandItem key={place.id} value={`place-${place.id}`} onSelect={() => choose(place, place.name)} className="items-start" data-point-hit="place">
                <place.Icon className="mt-0.5 size-[15px] shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{place.name}</span>
                  <span className="text-nota text-muted-foreground">{place.label}</span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {stopHits.shown.length > 0 && (
          <CommandGroup heading="Paraderos y estaciones">
            {stopHits.shown.map((stop) => (
              <CommandItem key={stop.id} value={stop.id} onSelect={() => choose(stop, stopLabel(stop))} className="items-start" data-point-hit="stop">
                <StopRowContent name={stop.name} code={stopCode(stop.id)} kind={stopKind(stop)} lines={stopLines(stop)} />
              </CommandItem>
            ))}
            {stopHits.more > 0 && (
              <p className="px-2 pb-1 pt-0.5 text-nota text-muted-foreground">
                {stopHits.more === 1 ? '1 paradero más' : `${stopHits.more} paraderos más`}
              </p>
            )}
          </CommandGroup>
        )}
        {cornerHits.length > 0 && (
          <CommandGroup heading="Esquinas">
            {cornerHits.map((corner) => (
              <CommandItem
                key={`${corner.name}-${corner.lat}-${corner.lng}`}
                value={`corner-${corner.name}-${corner.lat}-${corner.lng}`}
                onSelect={() => choose(corner, corner.commune ? `${corner.name}, ${corner.commune}` : corner.name)}
                className="items-start"
                data-point-hit="corner"
              >
                <Milestone className="mt-0.5 size-[15px] shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{corner.name}</span>
                  {corner.commune && <span className="text-nota text-muted-foreground">{corner.commune}</span>}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
