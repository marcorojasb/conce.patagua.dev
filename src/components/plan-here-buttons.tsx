import { ArrowDownToDot, ArrowUpFromDot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { LatLng } from '@/types/ui-contracts';

/**
 * «Salir desde aquí» e «Ir hasta aquí»: abren el planificador con el lugar
 * como A o B. Dicen «Desde aquí» y «Hasta aquí» para caber en un tercio de la
 * fila de acciones (SheetActions); el nombre accesible es el largo.
 */
export function PlanHereButtons({
  point,
  place,
  onPlanFrom,
  onPlanTo,
}: {
  point: LatLng;
  /** Para el title: «este paradero», «este lugar». */
  place: string;
  onPlanFrom: (point: LatLng) => void;
  onPlanTo: (point: LatLng) => void;
}) {
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        title={`Abrir el planificador con ${place} como origen (A)`}
        aria-label="Salir desde aquí"
        onClick={() => onPlanFrom({ lat: point.lat, lng: point.lng })}
      >
        <ArrowUpFromDot className="size-4 shrink-0 text-origin" />
        <span className="truncate">Desde aquí</span>
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        title={`Abrir el planificador con ${place} como destino (B)`}
        aria-label="Ir hasta aquí"
        onClick={() => onPlanTo({ lat: point.lat, lng: point.lng })}
      >
        <ArrowDownToDot className="size-4 shrink-0 text-destination" />
        <span className="truncate">Hasta aquí</span>
      </Button>
    </>
  );
}
