// A y B del planificador, en una sola tarjeta: el pin, el nombre (que es el
// campo para escribirlo) y, mientras no hay punto, «mi ubicación» y «elegir en
// el mapa» a un toque. Elegidos, el nombre usa todo el ancho y a la derecha
// queda invertir; mi ubicación y el mapa siguen en la búsqueda que abre el nombre.

import { useMemo } from 'react';
import { ArrowUpDown, Locate, LocateFixed, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AIRPORT } from '@/data/airport';
import { GTFS_STOPS } from '@/data/gtfs-stops';
import { POIS } from '@/data/pois.generated';
import { TERMINALS } from '@/data/terminals.generated';
import { describePoint } from '@/lib/point-name';
import { cn } from '@/lib/utils';
import type { LatLng, PlannerPanelProps } from '@/types/ui-contracts';

/** El aeropuerto, los centros de atracción y los terminales: nombran A o B cuando están más cerca que un paradero. */
const PLACES = [AIRPORT, ...POIS, ...TERMINALS];

type PlannerPointsProps = Pick<
  PlannerPanelProps,
  'a' | 'b' | 'pick' | 'pointLabels' | 'onPick' | 'onUseMyLocation' | 'onCancelPick' | 'onSwap'
> & { onSearch: (target: 'a' | 'b') => void };

export function PlannerPoints({ a, b, pick, pointLabels, onPick, onUseMyLocation, onCancelPick, onSwap, onSearch }: PlannerPointsProps) {
  const row = { onSearch, onPick, onUseMyLocation, onCancel: onCancelPick };
  return (
    <div className="flex items-center overflow-hidden rounded-lg border" data-planner-points>
      <div className="min-w-0 flex-1">
        <PointRow target="a" point={a} label={pointLabels.a} active={pick === 'a'} {...row} />
        <PointRow target="b" point={b} label={pointLabels.b} active={pick === 'b'} {...row} />
      </div>
      {(a || b) && pick == null && (
        <Button
          type="button"
          size="iconSm"
          variant="ghost"
          className="mx-1 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={onSwap}
          aria-label="Invertir origen y destino"
          title="Invertir origen y destino"
        >
          <ArrowUpDown className="size-4" aria-hidden />
        </Button>
      )}
    </div>
  );
}

function PointRow({
  target,
  point,
  label,
  active,
  onSearch,
  onPick,
  onUseMyLocation,
  onCancel,
}: {
  target: 'a' | 'b';
  point: LatLng | null;
  /** Lo que se eligió escribiendo; sin él, el paradero o lugar más cerca. */
  label: string | null;
  active: boolean;
  onSearch: (target: 'a' | 'b') => void;
  onPick: (target: 'a' | 'b') => void;
  onUseMyLocation: (target: 'a' | 'b') => void;
  onCancel: () => void;
}) {
  const isOrigin = target === 'a';
  const noun = isOrigin ? 'origen' : 'destino';
  const described = useMemo(() => {
    if (!point) return null;
    const near = describePoint(point, GTFS_STOPS, PLACES);
    return label ? { label, detail: near.detail } : near;
  }, [point, label]);
  return (
    <div
      className={cn(
        // Eligiendo en el mapa, la fila se marca con fondo y una barra del color
        // del pin (el fondo solo mide 1,1:1 sobre blanco).
        'flex min-w-0 items-stretch pl-2.5 transition-colors duration-150 motion-reduce:transition-none',
        active && 'bg-muted',
        active && (isOrigin ? 'shadow-[inset_3px_0_0_hsl(var(--origin))]' : 'shadow-[inset_3px_0_0_hsl(var(--destination))]'),
      )}
      data-planner-point={target}
    >
      {/* Los pines A y B del mapa, unidos por los mismos puntos de la caminata. */}
      <span className="relative flex w-6 shrink-0 items-center justify-center" aria-hidden>
        <span className={cn('walk-dots-y absolute inset-x-0', isOrigin ? 'bottom-0 top-[calc(50%+14px)]' : 'bottom-[calc(50%+14px)] top-0')} />
        <span
          className={cn(
            'inline-flex size-6 items-center justify-center rounded-full text-detalle font-semibold text-white',
            isOrigin ? 'bg-origin' : 'bg-destination',
          )}
        >
          {isOrigin ? 'A' : 'B'}
        </span>
      </span>
      <div className={cn('ml-2.5 flex min-h-11 min-w-0 flex-1 items-center md:min-h-10', !isOrigin && 'border-t')}>
        {active ? (
          <>
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-cuerpo font-medium">
              <LocateFixed className="size-3.5 shrink-0" aria-hidden />
              Eligiendo en el mapa
            </span>
            <Button type="button" size="sm" variant="ghost" className="mr-1 shrink-0" onClick={onCancel}>
              Cancelar
            </Button>
          </>
        ) : (
          <>
            {/* Todo el nombre es el campo para escribir A o B (paradero, lugar o esquina). */}
            <button
              type="button"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-1.5 text-left text-cuerpo outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none md:min-h-10"
              onClick={() => onSearch(target)}
              // Las coordenadas quedan al pasar el puntero; sin paradero cerca son el nombre.
              title={described ? (described.detail ?? described.label) : 'Paradero, lugar o esquina'}
              data-planner-point-search={target}
            >
              {described ? (
                <span className={cn('min-w-0 text-balance break-words font-medium leading-tight', !described.detail && 'tabular-nums')}>
                  <span className="sr-only">{isOrigin ? 'Origen: ' : 'Destino: '}</span>
                  {described.label}
                </span>
              ) : (
                <>
                  <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="text-muted-foreground">Buscar {noun}</span>
                </>
              )}
            </button>
            {!described && (
              <span className="mr-1 flex shrink-0 items-center text-muted-foreground">
                <Button
                  type="button"
                  size="iconSm"
                  variant="ghost"
                  onClick={() => onUseMyLocation(target)}
                  aria-label={`Usar mi ubicación como ${noun}`}
                  title={`Usar mi ubicación como ${noun}`}
                >
                  <Locate className="size-4" aria-hidden />
                </Button>
                <Button type="button" size="iconSm" variant="ghost" onClick={() => onPick(target)} aria-label={`Elegir ${noun}`} title={`Elegir ${noun} en el mapa`}>
                  <MapPin className="size-4" aria-hidden />
                </Button>
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
